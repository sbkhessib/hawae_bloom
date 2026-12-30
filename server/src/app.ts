import { checkResetCode, RESET_LANGUAGES, RESET_MAX_REQUESTS, sendResetCode } from "./password-reset";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { renderSVG } from "uqr";
import { z } from "zod";
import { contentUsability } from "../../shared/missions/engine";
import { validateRewardConfig } from "../../shared/rewards/engine";
import { AGE_RANGES, LIFE_STAGES, MISSION_CATEGORIES, RARITIES, SENSITIVE_TOPICS } from "../../shared/types";
import { adminRoutes } from "./admin-routes";
import { dashboardRoutes, publicRoutes } from "./dashboard-routes";
import { giftAdminRoutes, giftRoutes } from "./gift-routes";
import { partnerRoutes } from "./partner-routes";
import { createSender, NEWSLETTER_LANGUAGES, type Mailer, type NewsletterLanguage } from "./newsletter";
import { checkTwoFactor, startTwoFactor } from "./two-factor";
import {
  consumeRefreshToken,
  dummyPasswordHash,
  hashPassword,
  issueTokens,
  revokeRefreshToken,
  verifyAccessToken,
  verifyPassword,
  type AuthUser,
  type Role,
} from "./auth";
import { loadContentVersions, loadCurrentContents } from "./catalog";
import type { ServerConfig } from "./config";
import type { Db } from "./db";
import {
  applyGardenOperations,
  audit,
  changeMission,
  completeMission,
  completeProfileSection,
  countMetric,
  ensureGarden,
  gardenSnapshot,
  HttpError,
  latestConsent,
  missionHistory,
  lockUser,
  missionView,
  missionViews,
  offerMission,
  PROFILE_SECTIONS,
  recordActivity,
} from "./services";

/** The messages of refused fields are shown as they are in the dashboard. */
z.config(z.locales.fr());

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export type AppContext = { db: Db; config: ServerConfig; mailer?: Mailer };

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(200);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new HttpError(
      400,
      "Requête invalide",
      result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    );
  return result.data;
}

/** `roles`: who is allowed besides the administrator, who can do everything ([] = administrator only). */
export function requireAuth(context: AppContext, roles?: Role[]) {
  return async (request: FastifyRequest) => {
    const header = request.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const claims = token ? await verifyAccessToken(context.config, token) : null;
    // The account is checked at each request: a deleted account or a removed role stops working at once.
    const [account] = claims
      ? await context.db.query<{ role: Role; protected: boolean }>(
          `SELECT role, EXISTS (SELECT 1 FROM two_factor f WHERE f.user_id = users.id AND f.enabled_at IS NOT NULL) AS protected
           FROM users WHERE id = $1 AND deleted_at IS NULL`,
          [claims.id],
        )
      : [];
    const user =
      claims && account
        ? { id: claims.id, role: account.role, twoFactor: Boolean(claims.twoFactor && account.protected) }
        : null;
    if (!user) throw new HttpError(401, "Authentification requise");
    if (roles && user.role !== "admin" && !roles.includes(user.role)) throw new HttpError(403, "Accès refusé");
    // The password alone never opens the dashboard.
    if (roles && !user.twoFactor) throw new HttpError(403, "Le code à 6 chiffres est nécessaire.");
    request.user = user;
  };
}

export function userOf(request: FastifyRequest): AuthUser {
  if (!request.user) throw new HttpError(401, "Authentification requise");
  return request.user;
}

export { parse };

export async function buildApp(context: AppContext): Promise<FastifyInstance> {
  const { db, config } = context;
  const app = Fastify({
    logger: config.production
      ? {
          level: "info",
          redact: ["req.headers.authorization", "req.body.password", "req.body.refreshToken", "req.body.code"],
        }
      : false,
    bodyLimit: 64 * 1024,
    // Only the addresses added by our own proxies: a client cannot choose its IP and dodge the rate limits.
    trustProxy: config.trustedProxyHops > 0 && ((_address: string, hop: number) => hop < config.trustedProxyHops),
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  });
  await app.register(cors, {
    origin: config.corsOrigins.length ? config.corsOrigins : false,
    credentials: false,
    // By default the plugin only allows GET, HEAD and POST.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  });
  await app.register(rateLimit, { global: false });
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL("../admin/", import.meta.url)),
    prefix: "/admin/",
    index: "index.html",
  });
  // The partners' till has its own address: nothing of the dashboard is needed there.
  await app.register(fastifyStatic, {
    root: fileURLToPath(new URL("../admin/caisse/", import.meta.url)),
    prefix: "/caisse/",
    index: "index.html",
    decorateReply: false,
  });

  // Answers hold personal data: neither the browser nor a proxy keeps a copy.
  app.addHook("onSend", async (request, reply) => {
    if (request.url.startsWith("/v1/")) reply.header("cache-control", "no-store");
  });

  app.setErrorHandler(
    (
      error: { statusCode?: number; message: string; details?: unknown; validation?: unknown },
      request,
      reply: FastifyReply,
    ) => {
      if (error instanceof HttpError)
        return reply.status(error.statusCode).send({ error: error.message, details: error.details });
      if (error.statusCode === 429)
        return reply.status(429).send({ error: "Trop de tentatives, réessayez plus tard." });
      if (error.statusCode && error.statusCode < 500)
        return reply.status(error.statusCode).send({ error: error.message });
      request.log.error(error);
      return reply.status(500).send({ error: "Erreur interne" });
    },
  );

  const authLimit = { config: { rateLimit: { max: config.authRateLimitPerMinute, timeWindow: "1 minute" } } };
  const auth = requireAuth(context);

  const refreshLimit = { config: { rateLimit: { max: config.refreshRateLimitPerMinute, timeWindow: "1 minute" } } };

  /** An address in the audit log, without writing it in clear. */
  const accountKey = (purpose: string, address: string) =>
    createHash("sha256").update(`${config.analyticsSalt}:${purpose}:${address}`).digest("hex");

  /** Checks a password, with a limit of failures per account whatever the IP (known and unknown e-mails alike). */
  async function checkPassword(address: string, userId: string | null, passwordHash: string, candidate: string) {
    const key = accountKey("login", address);
    const [failures] = await db.query<{ count: number }>(
      // Choosing a new password by e-mail clears the earlier failures.
      `SELECT count(*)::int AS count FROM audit_log WHERE action = 'account.login_failed' AND target = $1
          AND created_at > now() - interval '15 minutes'
          AND created_at > COALESCE((SELECT max(created_at) FROM audit_log WHERE action = 'account.password_reset' AND target = $1), '-infinity')`,
      [key],
    );
    if ((failures?.count ?? 0) >= config.maxFailedLogins)
      throw new HttpError(429, "Trop de tentatives, réessayez dans 15 minutes.");
    const valid = await verifyPassword(passwordHash, candidate);
    if (!valid || !userId) await audit(db, userId, "account.login_failed", key);
    return valid && userId !== null;
  }

  app.get("/health", async (_request, reply) => {
    try {
      await db.query("SELECT 1");
      return { ok: true };
    } catch {
      return reply.status(503).send({ ok: false });
    }
  });

  // ------------------------------------------------------------------ Accounts
  app.post("/v1/auth/register", authLimit, async (request, reply) => {
    const body = parse(
      z
        .object({
          email,
          password,
          firstName: z.string().trim().min(1).max(40),
          privacyPolicyVersion: z.string().min(1).max(40),
        })
        .strict(),
      request.body,
    );
    const id = randomUUID();
    const passwordHash = await hashPassword(body.password);
    const tokens = await db.transaction(async (tx) => {
      const existing = await tx.query("SELECT 1 FROM users WHERE lower(email) = $1", [body.email]);
      if (existing.length) throw new HttpError(409, "Un compte existe déjà avec cette adresse e-mail.");
      await tx.query("INSERT INTO users (id, email, password_hash, first_name) VALUES ($1, $2, $3, $4)", [
        id,
        body.email,
        passwordHash,
        body.firstName,
      ]);
      await tx.query(
        "INSERT INTO consents (id, user_id, kind, version, granted) VALUES ($1, $2, 'privacy', $3, true)",
        [randomUUID(), id, body.privacyPolicyVersion],
      );
      await tx.query("INSERT INTO profiles (user_id) VALUES ($1)", [id]);
      await ensureGarden(tx, config, id);
      await audit(tx, id, "account.register");
      await countMetric(tx, "account_created");
      return issueTokens(tx, config, { id, role: "patient" });
    });
    return reply
      .status(201)
      .send({ user: { id, email: body.email, firstName: body.firstName, role: "patient" }, ...tokens });
  });

  app.post("/v1/auth/login", authLimit, async (request) => {
    const body = parse(z.object({ email, password: z.string().min(1).max(200) }).strict(), request.body);
    const rows = await db.query<{ id: string; password_hash: string; first_name: string; role: Role }>(
      "SELECT id, password_hash, first_name, role FROM users WHERE lower(email) = $1 AND deleted_at IS NULL",
      [body.email],
    );
    const user = rows[0];
    const valid = await checkPassword(
      body.email,
      user?.id ?? null,
      user?.password_hash ?? (await dummyPasswordHash()),
      body.password,
    );
    if (!user || !valid) throw new HttpError(401, "Adresse e-mail ou mot de passe incorrect.");
    await audit(db, user.id, "account.login");
    const tokens = await issueTokens(db, config, { id: user.id, role: user.role });
    return { user: { id: user.id, email: body.email, firstName: user.first_name, role: user.role }, ...tokens };
  });

  app.post("/v1/auth/forgot-password", authLimit, async (request) => {
    const body = parse(z.object({ email, language: z.enum(RESET_LANGUAGES).default("fr") }).strict(), request.body);
    const { mailer } = context;
    if (!mailer) throw new HttpError(503, "L'envoi d'e-mails n'est pas disponible pour le moment.");
    const key = accountKey("reset", body.email);
    const [requests] = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM audit_log WHERE action = 'account.reset_requested' AND target = $1 AND created_at > now() - interval '1 hour'",
      [key],
    );
    if ((requests?.count ?? 0) >= RESET_MAX_REQUESTS)
      throw new HttpError(429, "Trop de demandes, réessayez dans une heure.");
    await audit(db, null, "account.reset_requested", key);
    // Not awaited: neither the answer nor its delay says whether the address has an account.
    void sendResetCode(db, config, mailer, body.email, body.language).catch((error: unknown) =>
      request.log.error(error),
    );
    return { ok: true };
  });

  app.post("/v1/auth/reset-password", authLimit, async (request) => {
    const body = parse(z.object({ email, code: z.string().regex(/^\d{8}$/), password }).strict(), request.body);
    // Outside the transaction below: a wrong attempt must stay counted.
    const user = await checkResetCode(db, config, body.email, body.code);
    if (!user) throw new HttpError(422, "Code incorrect ou expiré. Demandez-en un nouveau.");
    const passwordHash = await hashPassword(body.password);
    const tokens = await db.transaction(async (tx) => {
      // The code is used once, even if two requests carry it at the same time.
      const used = await tx.query("DELETE FROM password_resets WHERE user_id = $1 RETURNING user_id", [user.id]);
      if (!used.length) throw new HttpError(422, "Code incorrect ou expiré. Demandez-en un nouveau.");
      await tx.query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [user.id, passwordHash]);
      await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [
        user.id,
      ]);
      await audit(tx, user.id, "account.password_reset", accountKey("login", body.email));
      return issueTokens(tx, config, { id: user.id, role: "patient" });
    });
    return {
      user: { id: user.id, email: body.email, firstName: user.firstName, role: "patient" as const },
      ...tokens,
    };
  });

  app.post("/v1/auth/refresh", refreshLimit, async (request) => {
    const body = parse(z.object({ refreshToken: z.string().min(20).max(200) }).strict(), request.body);
    // The transaction must commit even when the token is refused: revoking every
    // session after a reuse would otherwise be rolled back by the error.
    const result = await db.transaction(async (tx) => {
      const outcome = await consumeRefreshToken(tx, body.refreshToken);
      if (!outcome.ok) {
        if (outcome.reason === "reused") await audit(tx, null, "account.refresh_token_reuse");
        return null;
      }
      return issueTokens(tx, config, outcome.user, outcome.tokenId);
    });
    if (!result) throw new HttpError(401, "Session expirée, reconnectez-vous.");
    return result;
  });

  app.post("/v1/auth/logout", async (request) => {
    const body = parse(z.object({ refreshToken: z.string().min(20).max(200) }).strict(), request.body);
    await revokeRefreshToken(db, body.refreshToken);
    return { ok: true };
  });

  app.get("/v1/me", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const rows = await db.query<{
      email: string;
      first_name: string;
      role: Role;
      newsletter_language: NewsletterLanguage;
    }>("SELECT email, first_name, role, newsletter_language FROM users WHERE id = $1 AND deleted_at IS NULL", [
      user.id,
    ]);
    if (!rows[0]) throw new HttpError(404, "Compte introuvable");
    await recordActivity(db, config, user.id);
    return {
      id: user.id,
      email: rows[0].email,
      firstName: rows[0].first_name,
      role: rows[0].role,
      consents: {
        privacy: await latestConsent(db, user.id, "privacy"),
        personalisation: await latestConsent(db, user.id, "personalisation"),
        newsletter: await latestConsent(db, user.id, "newsletter"),
      },
      newsletterLanguage: rows[0].newsletter_language,
    };
  });

  app.post("/v1/me/consents", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const body = parse(
      z
        .object({
          kind: z.enum(["privacy", "personalisation", "newsletter"]),
          version: z.string().min(1).max(40),
          granted: z.boolean(),
          /** Language of the app, for the newsletter. */
          language: z.enum(NEWSLETTER_LANGUAGES).optional(),
        })
        .strict(),
      request.body,
    );
    await db.transaction(async (tx) => {
      if (body.kind === "newsletter" && body.language)
        await tx.query("UPDATE users SET newsletter_language = $2 WHERE id = $1", [user.id, body.language]);
      await tx.query("INSERT INTO consents (id, user_id, kind, version, granted) VALUES ($1, $2, $3, $4, $5)", [
        randomUUID(),
        user.id,
        body.kind,
        body.version,
        body.granted,
      ]);
      // Withdrawing personalisation deletes the life-stage flags it allowed.
      if (body.kind === "personalisation" && !body.granted)
        await tx.query("UPDATE profiles SET life_stages = '{}', updated_at = now() WHERE user_id = $1", [user.id]);
      await audit(tx, user.id, `consent.${body.kind}.${body.granted ? "granted" : "withdrawn"}`, undefined, {
        version: body.version,
      });
    });
    return { ok: true };
  });

  /** She changed the language of the app: the next newsletter follows. */
  app.put("/v1/me/newsletter-language", { preHandler: auth }, async (request) => {
    const { language } = parse(z.object({ language: z.enum(NEWSLETTER_LANGUAGES) }).strict(), request.body);
    await db.query("UPDATE users SET newsletter_language = $2 WHERE id = $1", [userOf(request).id, language]);
    return { ok: true };
  });

  // ------------------------------------------------------------------ Two-factor sign-in of the team
  /** With the code active, a stolen password must not be enough to take over or delete the account. */
  async function requireSecondFactor(user: AuthUser) {
    if (user.twoFactor) return;
    const active = await db.query("SELECT 1 FROM two_factor WHERE user_id = $1 AND enabled_at IS NOT NULL", [user.id]);
    if (active.length)
      throw new HttpError(403, "Compte de l'équipe : cette action demande une connexion avec le code à 6 chiffres.");
  }
  const staffOnly = (user: AuthUser) => {
    if (user.role === "patient") throw new HttpError(403, "Accès refusé");
    return user;
  };

  app.get("/v1/me/two-factor", { preHandler: auth }, async (request) => {
    const user = staffOnly(userOf(request));
    const active = await db.query("SELECT 1 FROM two_factor WHERE user_id = $1 AND enabled_at IS NOT NULL", [user.id]);
    return { enabled: active.length > 0 };
  });

  app.post("/v1/me/two-factor/setup", { preHandler: auth, ...authLimit }, async (request) => {
    const user = staffOnly(userOf(request));
    const [account] = await db.query<{ email: string }>("SELECT email FROM users WHERE id = $1", [user.id]);
    const { key, uri } = await startTwoFactor(db, config, user.id, account!.email);
    return { key, qr: renderSVG(uri, { border: 2 }) };
  });

  app.post("/v1/me/two-factor/verify", { preHandler: auth, ...authLimit }, async (request) => {
    const user = staffOnly(userOf(request));
    const body = parse(z.object({ code: z.string().min(6).max(40) }).strict(), request.body);
    const result = await checkTwoFactor(db, config, user.id, body.code);
    await audit(db, user.id, "admin.sign_in");
    return { ...result, ...(await issueTokens(db, config, { ...user, twoFactor: true })) };
  });

  app.put("/v1/me/password", { preHandler: auth, ...authLimit }, async (request) => {
    const user = userOf(request);
    await requireSecondFactor(user);
    const body = parse(
      z.object({ current: z.string().min(1).max(200), next: z.string().min(12).max(200) }).strict(),
      request.body,
    );
    const [account] = await db.query<{ email: string; password_hash: string }>(
      "SELECT email, password_hash FROM users WHERE id = $1",
      [user.id],
    );
    if (!account || !(await checkPassword(account.email.toLowerCase(), user.id, account.password_hash, body.current)))
      throw new HttpError(403, "Mot de passe actuel incorrect.");
    const passwordHash = await hashPassword(body.next);
    return db.transaction(async (tx) => {
      await tx.query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [user.id, passwordHash]);
      // Every other session is closed; this one continues with new tokens.
      await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [
        user.id,
      ]);
      await audit(tx, user.id, "account.password_changed");
      return issueTokens(tx, config, user);
    });
  });

  app.get("/v1/me/export", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    await audit(db, user.id, "account.export");
    const [account] = await db.query(
      "SELECT email, first_name, created_at, newsletter_language FROM users WHERE id = $1",
      [user.id],
    );
    return {
      exportedAt: new Date().toISOString(),
      account,
      consents: await db.query(
        "SELECT kind, version, granted, created_at FROM consents WHERE user_id = $1 ORDER BY created_at",
        [user.id],
      ),
      profile:
        (
          await db.query(
            "SELECT age_range, life_stages, opt_out_topics, preferred_categories, completed_sections FROM profiles WHERE user_id = $1",
            [user.id],
          )
        )[0] ?? null,
      garden: await gardenSnapshot(db, user.id).catch(() => null),
      missions: await missionHistory(db, user.id, 10_000),
      rewards: await db.query(
        "SELECT idempotency_key, source, reward_type, object_slug, rarity, created_at FROM reward_transactions WHERE user_id = $1 ORDER BY created_at",
        [user.id],
      ),
      points: await db.query(
        "SELECT kind, amount, mission_slug, created_at FROM point_transactions WHERE user_id = $1 ORDER BY created_at",
        [user.id],
      ),
      gifts: await db.query(
        `SELECT o.texts->'fr'->>'title' AS title, p.name AS partner, r.cost, r.status, r.created_at
         FROM redemptions r JOIN offers o ON o.id = r.offer_id JOIN partners p ON p.id = o.partner_id
         WHERE r.user_id = $1 ORDER BY r.created_at`,
        [user.id],
      ),
    };
  });

  app.delete("/v1/me", { preHandler: auth, ...authLimit }, async (request) => {
    const user = userOf(request);
    await requireSecondFactor(user);
    const body = parse(z.object({ password: z.string().min(1).max(200) }).strict(), request.body);
    const rows = await db.query<{ email: string; password_hash: string }>(
      "SELECT email, password_hash FROM users WHERE id = $1",
      [user.id],
    );
    if (!rows[0] || !(await checkPassword(rows[0].email.toLowerCase(), user.id, rows[0].password_hash, body.password)))
      throw new HttpError(401, "Mot de passe incorrect.");
    await db.transaction(async (tx) => {
      // Cascades to profile, consents, garden, inventory, missions, rewards and sessions.
      await tx.query("DELETE FROM users WHERE id = $1", [user.id]);
      await audit(tx, null, "account.deleted", user.id);
    });
    return { ok: true };
  });

  // ------------------------------------------------------------------ Profile (eligibility flags only)
  const profileSchema = z
    .object({
      ageRange: z.enum(AGE_RANGES).nullable().optional(),
      lifeStages: z.array(z.enum(LIFE_STAGES)).max(LIFE_STAGES.length).default([]),
      optOutTopics: z.array(z.enum(SENSITIVE_TOPICS)).max(SENSITIVE_TOPICS.length).default([]),
      preferredCategories: z.array(z.enum(MISSION_CATEGORIES)).max(MISSION_CATEGORIES.length).default([]),
    })
    .strict();

  app.get("/v1/profile", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const rows = await db.query(
      "SELECT age_range, life_stages, opt_out_topics, preferred_categories, completed_sections FROM profiles WHERE user_id = $1",
      [user.id],
    );
    const personalisation = await latestConsent(db, user.id, "personalisation");
    return { ...(rows[0] ?? {}), personalisationConsent: Boolean(personalisation?.granted) };
  });

  app.put("/v1/profile", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const body = parse(profileSchema, request.body);
    const personalisation = await latestConsent(db, user.id, "personalisation");
    // Life stages are only kept with the personalisation consent.
    const lifeStages = personalisation?.granted ? [...new Set(body.lifeStages)] : [];
    await db.query(
      `INSERT INTO profiles (user_id, age_range, life_stages, opt_out_topics, preferred_categories) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET age_range = EXCLUDED.age_range, life_stages = EXCLUDED.life_stages, opt_out_topics = EXCLUDED.opt_out_topics, preferred_categories = EXCLUDED.preferred_categories, updated_at = now()`,
      [
        user.id,
        body.ageRange ?? null,
        lifeStages,
        [...new Set(body.optOutTopics)],
        [...new Set(body.preferredCategories)],
      ],
    );
    return { ok: true, lifeStagesStored: lifeStages.length === body.lifeStages.length };
  });

  app.post("/v1/profile/sections/:section/complete", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const { section } = parse(z.object({ section: z.enum(PROFILE_SECTIONS) }), request.params);
    const reward = await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      await ensureGarden(tx, config, user.id);
      return completeProfileSection(tx, config, user.id, section);
    });
    return { reward };
  });

  // ------------------------------------------------------------------ Garden
  app.get("/v1/garden", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    // Existing accounts receive their garden on first access, without touching other data.
    await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      await ensureGarden(tx, config, user.id);
    });
    return gardenSnapshot(db, user.id);
  });

  const rotation = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);
  const cell = z.number().int().min(0).max(11);
  const itemId = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/);
  const operation = z.discriminatedUnion("type", [
    z
      .object({ type: z.literal("place"), itemId, objectSlug: z.string().min(1).max(64), x: cell, z: cell, rotation })
      .strict(),
    z.object({ type: z.literal("move"), itemId, x: cell, z: cell, rotation }).strict(),
    z.object({ type: z.literal("store"), itemId }).strict(),
  ]);

  app.post("/v1/garden/operations", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const body = parse(
      z.object({ baseVersion: z.number().int().min(1), operations: z.array(operation).min(1).max(50) }).strict(),
      request.body,
    );
    await db.transaction((tx) => applyGardenOperations(tx, user.id, body.baseVersion, body.operations));
    return gardenSnapshot(db, user.id);
  });

  // ------------------------------------------------------------------ Missions
  app.get("/v1/missions/today", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const result = await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      await ensureGarden(tx, config, user.id);
      return offerMission(tx, config, user.id, "daily");
    });
    return {
      mission: result.row ? await missionView(db, result.row) : null,
      reason: "reason" in result ? result.reason : undefined,
    };
  });

  app.post("/v1/missions/extra", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const result = await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      return offerMission(tx, config, user.id, "extra");
    });
    return {
      mission: result.row ? await missionView(db, result.row) : null,
      reason: "reason" in result ? result.reason : undefined,
    };
  });

  app.get("/v1/missions", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const rows = await missionHistory(db, user.id, 100);
    return { missions: await missionViews(db, rows) };
  });

  const missionId = z.object({ id: z.string().uuid() });
  for (const event of ["accept", "start", "skip", "postpone"] as const) {
    app.post(`/v1/missions/:id/${event}`, { preHandler: auth }, async (request) => {
      const user = userOf(request);
      const { id } = parse(missionId, request.params);
      const row = await db.transaction((tx) => changeMission(tx, user.id, id, event));
      return { mission: await missionView(db, row) };
    });
  }

  const proof = z.discriminatedUnion("type", [
    z.object({ type: z.literal("read"), secondsSpent: z.number().min(0).max(86_400) }).strict(),
    z
      .object({ type: z.literal("quiz"), answers: z.record(z.string().max(20), z.number().int().min(0).max(10)) })
      .strict(),
    z.object({ type: z.literal("self_report"), confirmed: z.boolean() }).strict(),
  ]);

  app.post("/v1/missions/:id/complete", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const { id } = parse(missionId, request.params);
    // `.strict()`: a proof can never carry a health value (mood, symptom, date…).
    const body = parse(z.object({ proof }).strict(), request.body);
    const result = await db.transaction((tx) => completeMission(tx, config, user.id, id, body.proof));
    return {
      mission: await missionView(db, result.row),
      reward: result.reward,
      points: result.points,
      unlocked: result.unlocked,
    };
  });

  app.get("/v1/rewards", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    return {
      rewards: await db.query(
        "SELECT idempotency_key, source, reward_type, object_slug, rarity, created_at FROM reward_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100",
        [user.id],
      ),
    };
  });

  // ------------------------------------------------------------------ Bloom Academy (never locked behind gameplay)
  // Contents in the patient's language (?lang=), falling back to the published French reference.
  const langQuery = z.object({ lang: z.enum(["fr", "ar", "en", "aeb"]).default("fr") });
  app.get("/v1/academy", { preHandler: auth }, async (request) => {
    const { lang } = parse(langQuery, request.query);
    const contents = [...(await loadCurrentContents(db, lang)).values()].filter(
      (content) => !contentUsability(content, new Date(), config.missions),
    );
    return {
      contents: contents.map(
        ({ slug, title, category, summary, status, version, reviewDueAt, validatedAt, reviewer, language }) => ({
          slug,
          language,
          title,
          category,
          summary,
          status,
          version,
          reviewDueAt,
          validatedAt,
          reviewer,
        }),
      ),
    };
  });

  app.get("/v1/academy/:slug", { preHandler: auth }, async (request) => {
    const { slug } = parse(z.object({ slug: z.string().min(1).max(80) }), request.params);
    // "audio" is the app looking for a version to read aloud: not a second reading of the sheet.
    const { audio, ...query } = request.query as Record<string, unknown>;
    const { lang } = parse(langQuery, query);
    const content = (await loadCurrentContents(db, lang)).get(slug);
    if (!content || contentUsability(content, new Date(), config.missions))
      throw new HttpError(404, "Contenu indisponible");
    if (!audio) await countMetric(db, "content_view", content.category);
    return { content };
  });

  app.get(
    "/v1/academy/:slug/versions",
    { preHandler: requireAuth(context, ["medical_reviewer", "game_admin"]) },
    async (request) => {
      const { slug } = parse(z.object({ slug: z.string().min(1).max(80) }), request.params);
      return { versions: await loadContentVersions(db, slug) };
    },
  );

  // ------------------------------------------------------------------ Privacy-conscious analytics (aggregates only)
  app.post(
    "/v1/events",
    { preHandler: auth, config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (request) => {
      const body = parse(
        z
          .object({
            name: z.enum([
              "app_open",
              "garden_view",
              "garden_interaction",
              "collection_view",
              "academy_view",
              "notification_opt_out",
              "garden_load_ms",
              "garden_fallback_2d",
            ]),
            value: z.number().int().min(0).max(120_000).optional(),
          })
          .strict(),
        request.body,
      );
      const user = userOf(request);
      if (body.name === "app_open") await recordActivity(db, config, user.id);
      if (body.name === "garden_load_ms") {
        const bucket =
          body.value === undefined ? "unknown" : body.value < 1000 ? "<1s" : body.value < 3000 ? "1-3s" : ">3s";
        await countMetric(db, "garden_load", bucket);
      } else {
        await countMetric(db, body.name);
      }
      return { ok: true };
    },
  );

  await app.register(adminRoutes, { context, rarityKeys: RARITIES, validateRewardConfig });

  const sender = context.mailer ? createSender(db, config, context.mailer) : null;
  await app.register(publicRoutes, { context });
  await app.register(giftRoutes, { context });
  await app.register(giftAdminRoutes, { context });
  await app.register(partnerRoutes, { context });
  await app.register(dashboardRoutes, { context, sender });
  if (sender) {
    // Finishes a newsletter interrupted by a restart.
    app.addHook("onReady", async () => void sender.run().catch((error: unknown) => app.log.error(error)));
    app.addHook("onClose", () => sender.stop());
  }
  return app;
}
