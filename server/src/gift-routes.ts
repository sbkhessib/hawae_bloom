import { randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { dayIn } from "../../shared/day";
import { parse, requireAuth, userOf, type AppContext } from "./app";
import {
  advantagesOf,
  AVAILABLE,
  claimAdvantage,
  hideSmall,
  LANGUAGES,
  type Language,
  type OfferTexts,
} from "./campaigns";
import { loadMissions, loadObjects } from "./catalog";
import type { Queryable } from "./db";
import { confirmEmail, createEmailCode, emailCheckMail } from "./email-check";
import {
  isPersonalised,
  loadMissionPoints,
  loadPointsConfig,
  pointsBalance,
  pointsConfigSchema,
  pointsOf,
  savePointsConfig,
} from "./points";
import { codeBody, newTillKey, recordEvent, redeemCode } from "./partner-routes";
import { audit, countMetric, HttpError, lockUser } from "./services";

export const PARTNER_CATEGORIES = ["beauty", "wellbeing", "fashion", "books", "home", "family", "leisure"] as const;

const idParams = z.object({ id: z.string().uuid() });
const isoDate = z.string().date();

// ---------------------------------------------------------------- The patient's side

/** Advantages received before the garden knew about campaigns: their codes stay readable. */
async function olderGifts(db: Queryable, userId: string, lang: Language) {
  const rows = await db.query<{
    id: string;
    status: string;
    code: string;
    texts: OfferTexts;
    valid_until: string;
    partner: string;
  }>(
    `SELECT r.id, r.status, COALESCE(r.shared_code, c.code) AS code, o.texts, o.valid_until::text AS valid_until, p.name AS partner
     FROM redemptions r JOIN offers o ON o.id = r.offer_id JOIN partners p ON p.id = o.partner_id LEFT JOIN offer_codes c ON c.id = r.code_id
     WHERE r.user_id = $1 AND r.campaign_id IS NULL ORDER BY r.created_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    code: row.status === "active" ? row.code : null,
    ...(row.texts[lang] ?? row.texts.fr),
    partner: row.partner,
    validUntil: row.valid_until,
  }));
}

export async function giftRoutes(app: FastifyInstance, { context }: { context: AppContext }) {
  const { db, config } = context;
  const auth = requireAuth(context);
  // Counted per session, not per address: many patients share the one of their mobile operator.
  const strict = {
    config: {
      rateLimit: {
        max: config.authRateLimitPerMinute,
        timeWindow: "1 minute",
        keyGenerator: (request: { headers: { authorization?: string }; ip: string }) =>
          request.headers.authorization ?? request.ip,
      },
    },
  };

  /** Date from which this account can claim a partner's offer. */
  const openOn = (createdAt: Date | string, days: number) =>
    dayIn(new Date(new Date(createdAt).getTime() + days * 86_400_000));

  /** Everything the garden needs to show the advantages of its objects. */
  app.get("/v1/gifts", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const { lang } = parse(z.object({ lang: z.enum(LANGUAGES).default("fr") }), request.query);
    const points = await loadPointsConfig(db);
    const advantages = await advantagesOf(db, user.id, lang);
    const older = await olderGifts(db, user.id, lang);
    if (!points.enabled)
      // Switched off: what she already unlocked stays readable, nothing new is announced.
      return {
        enabled: false,
        balance: 0,
        advantages: advantages
          .filter(({ unlocked }) => unlocked)
          .map((item) => (item.state === "available" ? { ...item, state: "unavailable" as const } : item)),
        older,
        history: [],
      };
    const today = dayIn(new Date());
    const [account] = await db.query<{ created_at: Date | string; email_verified_at: Date | string | null }>(
      "SELECT created_at, email_verified_at FROM users WHERE id = $1",
      [user.id],
    );
    const from = openOn(account!.created_at, points.minAccountDays);
    return {
      enabled: true,
      balance: await pointsBalance(db, user.id),
      dailyMax: points.dailyMax,
      emailVerified: Boolean(account!.email_verified_at),
      openFrom: from > today ? from : null,
      advantages,
      older,
      history: (
        await db.query<{ kind: string; amount: number; created_at: Date | string; object: string | null }>(
          `SELECT t.kind, t.amount, t.created_at, c.object_slug AS object FROM point_transactions t
           LEFT JOIN campaigns c ON t.key IN ('campaign:' || c.id::text, 'gift:' || c.id::text)
           WHERE t.user_id = $1 ORDER BY t.created_at DESC, t.id LIMIT 50`,
          [user.id],
        )
      ).map((line) => ({
        kind: line.kind,
        amount: line.amount,
        objectSlug: line.object,
        at: new Date(line.created_at).toISOString(),
      })),
    };
  });

  app.post("/v1/me/email/send-code", { preHandler: auth, ...strict }, async (request) => {
    const user = userOf(request);
    const { language } = parse(z.object({ language: z.enum(LANGUAGES).default("fr") }).strict(), request.body);
    if (!context.mailer) throw new HttpError(503, "L'envoi d'e-mails n'est pas disponible pour le moment.");
    const [account] = await db.query<{ email: string; email_verified_at: unknown }>(
      "SELECT email, email_verified_at FROM users WHERE id = $1",
      [user.id],
    );
    if (account!.email_verified_at) return { ok: true, verified: true };
    const code = await createEmailCode(db, config, user.id);
    if (!code) throw new HttpError(429, "Trop de codes demandés. Réessayez dans une heure.");
    await context.mailer.send(emailCheckMail(account!.email, code, language)).catch((error: unknown) => {
      request.log.error(error);
      throw new HttpError(503, "L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
    });
    return { ok: true, verified: false };
  });

  app.post("/v1/me/email/verify", { preHandler: auth, ...strict }, async (request) => {
    const { code } = parse(z.object({ code: z.string().regex(/^\d{6}$/) }).strict(), request.body);
    const result = await confirmEmail(db, config, userOf(request).id, code);
    if (result === "wrong") throw new HttpError(422, "Code incorrect ou expiré.");
    if (result === "taken") throw new HttpError(409, "Cette adresse est déjà confirmée sur un autre compte.");
    return { ok: true };
  });

  /** Claims the offer of an object. Sent twice (double tap, lost answer), it gives the same advantage once. */
  app.post("/v1/garden/advantages/:id/claim", { preHandler: auth, ...strict }, async (request) => {
    const user = userOf(request);
    const { id } = parse(idParams, request.params);
    const { cost } = parse(
      z
        .object({
          /** Price she saw and accepted, in points (0: the object is enough). */
          cost: z.number().int().min(0),
          /** She declared being 18 or over. */
          adult: z.literal(true),
        })
        .strict(),
      request.body,
    );
    await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      const points = await loadPointsConfig(tx);
      if (!points.enabled) throw new HttpError(409, "Les avantages ne sont pas ouverts pour le moment.");
      const [account] = await tx.query<{
        created_at: Date | string;
        email_verified_at: unknown;
        age_range: string | null;
      }>(
        "SELECT u.created_at, u.email_verified_at, p.age_range FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1",
        [user.id],
      );
      if (account!.age_range === "13-17") throw new HttpError(403, "Les avantages sont réservés aux adultes.");
      if (!account!.email_verified_at) throw new HttpError(403, "Confirmez d'abord votre adresse e-mail.");
      if (openOn(account!.created_at, points.minAccountDays) > dayIn(new Date()))
        throw new HttpError(403, "Votre compte est trop récent pour recevoir un avantage.");
      await claimAdvantage(tx, user.id, id, cost);
    });
    return { ok: true, balance: await pointsBalance(db, user.id) };
  });

  /** She opened the conditions of an offer: counted for the campaign, without knowing who. */
  app.post("/v1/garden/advantages/:id/view", { preHandler: auth, ...strict }, async (request) => {
    const { id } = parse(idParams, request.params);
    if ((await db.query("SELECT 1 FROM campaigns WHERE id = $1", [id])).length)
      await countMetric(db, "campaign_viewed", id);
    return { ok: true };
  });
}

// ---------------------------------------------------------------- Dashboard, administrator only

const partnerBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    category: z.enum(PARTNER_CATEGORIES),
    website: z.union([
      z.literal(""),
      z.string().trim().url().startsWith("https://", "Le lien doit commencer par https://").max(300),
    ]),
    contact: z.string().trim().max(300),
    /** Neither medicine, laboratory, supplement nor clinic. */
    attest: z.literal(true, { error: "Confirmez que ce partenaire est autorisé" }),
  })
  .strict();

const offerText = z
  .object({
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().min(3).max(600),
    conditions: z.string().trim().max(600).default(""),
  })
  .strict();
const CODE = /^[A-Z0-9][A-Z0-9-]{2,38}[A-Z0-9]$/;
export const OFFER_KINDS = ["coupon", "gift", "experience", "service"] as const;
const offerBody = z
  .object({
    partnerId: z.string().uuid(),
    texts: z
      .object({ fr: offerText, ar: offerText.optional(), en: offerText.optional(), aeb: offerText.optional() })
      .strict(),
    kind: z.enum(OFFER_KINDS),
    /** 0: earning the object is enough. */
    cost: z.number().int().min(0).max(100_000),
    /** One code for everybody, with a quota; null: a separate code for each person. */
    sharedCode: z.string().trim().toUpperCase().regex(CODE, "Code invalide").nullable(),
    quota: z.number().int().min(1).max(100_000).nullable(),
    showQr: z.boolean(),
    startsOn: isoDate,
    endsOn: isoDate,
    validUntil: isoDate,
  })
  .strict()
  .refine((offer) => offer.sharedCode === null || offer.quota !== null, {
    path: ["quota"],
    message: "Un code partagé demande une quantité",
  })
  .refine((offer) => offer.startsOn <= offer.endsOn, { path: ["endsOn"], message: "La fin est avant le début" })
  .refine((offer) => offer.endsOn <= offer.validUntil, {
    path: ["validUntil"],
    message: "Le code doit rester utilisable jusqu'à la fin de l'offre",
  });

/** Without the letters and digits that are mistaken for one another (0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => `BLOOM-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

export async function giftAdminRoutes(app: FastifyInstance, { context }: { context: AppContext }) {
  const { db } = context;
  const admin = { preHandler: requireAuth(context, []) };

  app.get("/v1/admin/gifts", admin, async () => {
    const config = await loadPointsConfig(db);
    const custom = await loadMissionPoints(db);
    const [totals] = await db.query(
      `SELECT
         (SELECT COALESCE(sum(amount), 0) FROM point_transactions)::int AS "inHands",
         (SELECT COALESCE(sum(amount), 0) FROM point_transactions WHERE kind = 'mission' AND day > current_date - 30)::int AS "earned30",
         (SELECT count(DISTINCT user_id) FROM point_transactions)::int AS people,
         (SELECT count(*) FROM redemptions WHERE status <> 'refunded')::int AS gifts`,
    );
    return {
      config,
      mailReady: Boolean(context.mailer),
      totals,
      missions: (await loadMissions(db)).map((mission) => ({
        slug: mission.slug,
        title: mission.title,
        category: mission.category,
        type: mission.completion.type,
        status: mission.status,
        points: custom.get(mission.slug) ?? null,
        value: pointsOf(mission, config, custom),
        locked: isPersonalised(mission),
      })),
      objects: (await loadObjects(db))
        // A seed turns into its plant once in the ground: the advantage would lose its object.
        .filter(({ kind }) => kind !== "seed")
        .map(({ slug, name, description, rarity, season }) => ({ slug, name, description, rarity, season })),
      campaigns: (
        await db.query<{ unlocked: number; viewed: number; claimed: number; used: number }>(
          `SELECT c.id, c.name, c.object_slug AS "objectSlug", c.offer_id AS "offerId", c.points, c.goal, c.badge,
             c.starts_on::text AS "startsOn", c.ends_on::text AS "endsOn", c.status,
             (SELECT count(*) FROM campaign_unlocks u WHERE u.campaign_id = c.id)::int AS unlocked,
             (SELECT COALESCE(sum(value), 0) FROM analytics_daily a WHERE a.metric = 'campaign_viewed' AND a.dimension = c.id::text)::int AS viewed,
             (SELECT count(*) FROM redemptions r WHERE r.campaign_id = c.id AND r.status <> 'refunded')::int AS claimed,
             (SELECT count(*) FROM redemptions r WHERE r.campaign_id = c.id AND r.status = 'used')::int AS used
           FROM campaigns c ORDER BY (c.status = 'published') DESC, c.created_at DESC`,
        )
      ).map((campaign) => ({
        ...campaign,
        unlocked: hideSmall(campaign.unlocked),
        viewed: hideSmall(campaign.viewed),
        claimed: hideSmall(campaign.claimed),
        used: hideSmall(campaign.used),
      })),
      partners: await db.query(
        `SELECT id, name, category, website, contact, active, till_key_hash IS NOT NULL AS "hasTill" FROM partners ORDER BY lower(name)`,
      ),
      offers: await db.query(
        `SELECT o.id, o.partner_id AS "partnerId", p.name AS partner, p.active AS "partnerActive", o.texts, o.cost, o.kind, o.shared_code AS "sharedCode", o.quota, o.show_qr AS "showQr",
           o.starts_on::text AS "startsOn", o.ends_on::text AS "endsOn", o.valid_until::text AS "validUntil", o.status,
           (CASE WHEN o.shared_code IS NULL THEN (SELECT count(*) FROM offer_codes c WHERE c.offer_id = o.id) ELSE o.quota END)::int AS codes,
           ${AVAILABLE} AS available,
           (SELECT count(*) FROM campaigns c WHERE c.offer_id = o.id AND c.status = 'published')::int AS campaigns
         FROM offers o JOIN partners p ON p.id = o.partner_id ORDER BY (o.status = 'archived'), o.created_at DESC`,
      ),
    };
  });

  app.put("/v1/admin/gifts/config", admin, async (request) => {
    const body = parse(pointsConfigSchema, request.body);
    const before = await loadPointsConfig(db);
    await savePointsConfig(db, body);
    const action =
      body.enabled === before.enabled
        ? "admin.points.config"
        : body.enabled
          ? "admin.points.enabled"
          : "admin.points.disabled";
    await audit(db, userOf(request).id, action, undefined, body);
    return { ok: true };
  });

  /** Points of several missions at once; null goes back to the default of the type. */
  app.put("/v1/admin/gifts/missions", admin, async (request) => {
    const { points } = parse(
      z
        .object({
          points: z.record(z.string().regex(/^[a-z0-9-]{3,64}$/), z.number().int().min(0).max(1000).nullable()),
        })
        .strict(),
      request.body,
    );
    await db.transaction(async (tx) => {
      const personalised = new Set((await loadMissions(tx)).filter(isPersonalised).map(({ slug }) => slug));
      for (const [slug, value] of Object.entries(points)) {
        if (value !== null && personalised.has(slug))
          throw new HttpError(
            422,
            "Une mission liée à une étape de vie ou à un sujet sensible garde les points de son type.",
          );
        const updated = await tx.query("UPDATE missions SET points = $2 WHERE slug = $1 RETURNING slug", [slug, value]);
        if (!updated.length) throw new HttpError(404, `Mission introuvable : ${slug}`);
      }
      await audit(tx, userOf(request).id, "admin.points.missions", undefined, points);
    });
    return { ok: true };
  });

  const savePartner = async (request: { body: unknown; user?: unknown }, actor: string, id?: string) => {
    const { attest: _attest, ...partner } = parse(partnerBody, request.body);
    const values = [id ?? randomUUID(), partner.name, partner.category, partner.website, partner.contact];
    const saved = await db.query<{ id: string }>(
      id
        ? "UPDATE partners SET name = $2, category = $3, website = $4, contact = $5, updated_at = now() WHERE id = $1 RETURNING id"
        : "INSERT INTO partners (id, name, category, website, contact) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      values,
    );
    if (!saved.length) throw new HttpError(404, "Partenaire introuvable");
    await audit(db, actor, "admin.partner.save", partner.name);
    return { id: saved[0]!.id };
  };
  app.post("/v1/admin/partners", admin, (request) => savePartner(request, userOf(request).id));
  app.put("/v1/admin/partners/:id", admin, (request) =>
    savePartner(request, userOf(request).id, parse(idParams, request.params).id),
  );
  app.post("/v1/admin/partners/:id/active", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { active } = parse(z.object({ active: z.boolean() }).strict(), request.body);
    const [partner] = await db.query<{ name: string }>(
      "UPDATE partners SET active = $2, updated_at = now() WHERE id = $1 RETURNING name",
      [id, active],
    );
    if (!partner) throw new HttpError(404, "Partenaire introuvable");
    await audit(db, userOf(request).id, active ? "admin.partner.active" : "admin.partner.inactive", partner.name);
    return { ok: true };
  });

  const saveOffer = async (body: unknown, actor: string, id?: string) => {
    const offer = parse(offerBody, body);
    if (!(await db.query("SELECT 1 FROM partners WHERE id = $1", [offer.partnerId])).length)
      throw new HttpError(422, "Partenaire introuvable");
    const values = [
      id ?? randomUUID(),
      offer.partnerId,
      JSON.stringify(offer.texts),
      offer.cost,
      offer.startsOn,
      offer.endsOn,
      offer.validUntil,
      offer.kind,
      offer.sharedCode,
      offer.sharedCode === null ? null : offer.quota,
      offer.showQr,
    ];
    if (id) {
      // A code already given was promised until this date.
      const [current] = await db.query<{
        valid_until: string;
        given: boolean;
        partner_id: string;
        codes: boolean;
        shared_code: string | null;
      }>(
        `SELECT valid_until::text AS valid_until, partner_id, shared_code,
           EXISTS (SELECT 1 FROM redemptions r WHERE r.offer_id = offers.id AND r.status = 'active') AS given,
           EXISTS (SELECT 1 FROM offer_codes c WHERE c.offer_id = offers.id) AS codes
         FROM offers WHERE id = $1`,
        [id],
      );
      if (current?.codes && current.partner_id !== offer.partnerId)
        throw new HttpError(409, "Cette offre a déjà des codes : créez une nouvelle offre pour l'autre partenaire.");
      if (current?.given && current.shared_code !== offer.sharedCode)
        throw new HttpError(409, "Des patientes ont déjà un code : créez une nouvelle offre pour changer de code.");
      if (current?.given && offer.validUntil < current.valid_until)
        throw new HttpError(409, "Des patientes ont déjà un code : sa date limite ne peut pas être avancée.");
    }
    const saved = await db.query<{ id: string }>(
      id
        ? "UPDATE offers SET partner_id = $2, texts = $3::jsonb, cost = $4, starts_on = $5::date, ends_on = $6::date, valid_until = $7::date, kind = $8, shared_code = $9, quota = $10, show_qr = $11, updated_at = now() WHERE id = $1 RETURNING id"
        : "INSERT INTO offers (id, partner_id, texts, cost, starts_on, ends_on, valid_until, kind, shared_code, quota, show_qr) VALUES ($1, $2, $3::jsonb, $4, $5::date, $6::date, $7::date, $8, $9, $10, $11) RETURNING id",
      values,
    );
    if (!saved.length) throw new HttpError(404, "Offre introuvable");
    await audit(db, actor, "admin.offer.save", offer.texts.fr.title);
    return { id: saved[0]!.id };
  };
  app.post("/v1/admin/offers", admin, (request) => saveOffer(request.body, userOf(request).id));
  app.put("/v1/admin/offers/:id", admin, (request) =>
    saveOffer(request.body, userOf(request).id, parse(idParams, request.params).id),
  );

  app.post("/v1/admin/offers/:id/status", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { status } = parse(z.object({ status: z.enum(["draft", "published", "archived"]) }).strict(), request.body);
    const [offer] = await db.query<{ title: string; over: boolean; available: number; active: boolean }>(
      `SELECT o.texts->'fr'->>'title' AS title, o.ends_on < $2::date AS over, p.active,
         ${AVAILABLE} AS available
       FROM offers o JOIN partners p ON p.id = o.partner_id WHERE o.id = $1`,
      [id, dayIn(new Date())],
    );
    if (!offer) throw new HttpError(404, "Offre introuvable");
    if (status === "published") {
      if (offer.over) throw new HttpError(409, "La date de fin est passée : changez-la avant de publier.");
      if (!offer.active) throw new HttpError(409, "Ce partenaire est désactivé.");
      if (!offer.available) throw new HttpError(409, "Ajoutez d'abord des codes à cette offre.");
    }
    await db.query("UPDATE offers SET status = $2, updated_at = now() WHERE id = $1", [id, status]);
    await audit(db, userOf(request).id, `admin.offer.${status}`, offer.title);
    return { ok: true };
  });

  /** Either the partner's own codes, or codes made here and handed to the partner. */
  app.post("/v1/admin/offers/:id/codes", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const body = parse(
      z.union([
        z.object({ generate: z.number().int().min(1).max(1000) }).strict(),
        z
          .object({ codes: z.array(z.string().trim().toUpperCase().regex(CODE, "Code invalide")).min(1).max(1000) })
          .strict(),
      ]),
      request.body,
    );
    const codes = "generate" in body ? Array.from({ length: body.generate }, newCode) : [...new Set(body.codes)];
    const [offer] = await db.query<{ title: string; shared: boolean }>(
      "SELECT texts->'fr'->>'title' AS title, shared_code IS NOT NULL AS shared FROM offers WHERE id = $1",
      [id],
    );
    if (!offer) throw new HttpError(404, "Offre introuvable");
    if (offer.shared) throw new HttpError(409, "Cette offre utilise un code partagé : changez sa quantité.");
    const added = await db.query(
      `INSERT INTO offer_codes (id, offer_id, code)
       SELECT item.id::uuid, $1::uuid, item.code FROM jsonb_to_recordset($2::jsonb) AS item(id text, code text)
       -- A code already used in another offer of the same partner would be given twice.
       WHERE NOT EXISTS (
         SELECT 1 FROM offer_codes c JOIN offers o ON o.id = c.offer_id
         WHERE c.code = item.code AND o.partner_id = (SELECT partner_id FROM offers WHERE id = $1::uuid)
       )
       ON CONFLICT (offer_id, code) DO NOTHING RETURNING id`,
      [id, JSON.stringify(codes.map((code) => ({ id: randomUUID(), code })))],
    );
    await audit(db, userOf(request).id, "admin.offer.codes", offer.title, { added: added.length });
    return { added: added.length, ignored: codes.length - added.length };
  });

  /** List for the partner: the codes and their state, never who has them. */
  app.get("/v1/admin/offers/:id/codes", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const codes = await db.query(
      `SELECT c.code, CASE WHEN r.status IN ('refunded', 'used') THEN r.status WHEN c.taken_at IS NULL THEN 'free' ELSE 'given' END AS state
       FROM offer_codes c LEFT JOIN redemptions r ON r.code_id = c.id WHERE c.offer_id = $1 ORDER BY c.code`,
      [id],
    );
    await audit(db, userOf(request).id, "admin.offer.export", id);
    return { codes };
  });

  /** For a partner without internet: the team confirms the codes of the list it sends back. */
  app.post("/v1/admin/offers/:id/redeem", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { code } = parse(codeBody, request.body);
    const [offer] = await db.query<{ partner_id: string }>("SELECT partner_id FROM offers WHERE id = $1", [id]);
    if (!offer) throw new HttpError(404, "Offre introuvable");
    await db.transaction(async (tx) => {
      const { state, confirmed } = await redeemCode(tx, offer.partner_id, code, "staff");
      if (!confirmed)
        throw new HttpError(
          409,
          {
            used: "Ce code est déjà utilisé.",
            expired: "Ce code a dépassé sa date limite.",
            refunded: "Ce code a été annulé.",
            shared: "Un code partagé ne se valide pas un par un.",
            unknown: "Aucune patiente n'a reçu ce code.",
            valid: "Ce code vient de changer. Réessayez.",
          }[state],
        );
      await audit(tx, userOf(request).id, "admin.offer.redeem", code);
    });
    return { ok: true };
  });

  /** A new key for the partner's till; the previous one stops working at once. */
  app.post("/v1/admin/partners/:id/till-key", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { key, hash } = newTillKey();
    const [partner] = await db.query<{ name: string }>(
      "UPDATE partners SET till_key_hash = $2, updated_at = now() WHERE id = $1 RETURNING name",
      [id, hash],
    );
    if (!partner) throw new HttpError(404, "Partenaire introuvable");
    await audit(db, userOf(request).id, "admin.partner.key", partner.name);
    return { key };
  });

  /** The partner refused a code: the points come back, the code is never given again. */
  app.post("/v1/admin/offers/:id/refund", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { code } = parse(z.object({ code: z.string().trim().toUpperCase().min(3).max(40) }).strict(), request.body);
    await db.transaction(async (tx) => {
      const [gift] = await tx.query<{ id: string; user_id: string; cost: number }>(
        `UPDATE redemptions r SET status = 'refunded' FROM offer_codes c
         WHERE c.id = r.code_id AND c.offer_id = $1 AND c.code = $2 AND r.status = 'active' RETURNING r.id, r.user_id, r.cost`,
        [id, code],
      );
      if (!gift)
        throw new HttpError(404, "Aucun cadeau en cours avec ce code : il est inconnu, déjà utilisé ou déjà annulé.");
      await tx.query(
        "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'refund', $4, $5::date)",
        [randomUUID(), gift.user_id, `refund:${gift.id}`, gift.cost, dayIn(new Date())],
      );
      await recordEvent(tx, gift.id, "refunded", "staff");
      await audit(tx, userOf(request).id, "admin.offer.refund", code);
    });
    return { ok: true };
  });

  // ---------------------------------------------------------------- Campaigns: an object and its advantage
  const campaignBody = z
    .object({
      name: z.string().trim().min(3).max(80),
      objectSlug: z.string().min(1).max(64),
      offerId: z.string().uuid().nullable(),
      points: z.number().int().min(0).max(1000),
      goal: z.number().int().min(1).max(60),
      badge: z.enum(["star", "gift", "halo"]),
      startsOn: isoDate,
      endsOn: isoDate,
    })
    .strict()
    .refine((campaign) => campaign.points > 0 || campaign.offerId !== null, {
      path: ["points"],
      message: "Choisissez des points, une offre, ou les deux",
    })
    .refine((campaign) => campaign.startsOn <= campaign.endsOn, {
      path: ["endsOn"],
      message: "La fin est avant le début",
    });

  const saveCampaign = async (body: unknown, actor: string, id?: string) => {
    const campaign = parse(campaignBody, body);
    const object = (await loadObjects(db)).find(({ slug }) => slug === campaign.objectSlug);
    if (!object || object.kind === "seed") throw new HttpError(422, "Choisissez un objet actif du jardin.");
    if (campaign.offerId && !(await db.query("SELECT 1 FROM offers WHERE id = $1", [campaign.offerId])).length)
      throw new HttpError(422, "Offre introuvable");
    if (id) {
      const [current] = await db.query<{
        object_slug: string;
        offer_id: string | null;
        points: number;
        goal: number;
        starts_on: string;
        unlocked: boolean;
      }>(
        `SELECT object_slug, offer_id, points, goal, starts_on::text AS starts_on,
           EXISTS (SELECT 1 FROM campaign_unlocks u WHERE u.campaign_id = campaigns.id) AS unlocked FROM campaigns WHERE id = $1`,
        [id],
      );
      if (!current) throw new HttpError(404, "Campagne introuvable");
      // What some patients already received cannot become something else for them, nor harder for the next ones.
      if (
        current.unlocked &&
        (current.object_slug !== campaign.objectSlug ||
          current.offer_id !== campaign.offerId ||
          current.points !== campaign.points ||
          current.goal < campaign.goal ||
          current.starts_on < campaign.startsOn)
      )
        throw new HttpError(
          409,
          "Des patientes ont déjà débloqué cet objet : créez une nouvelle campagne pour changer l'objet, l'offre, les points ou l'objectif.",
        );
    }
    const values = [
      id ?? randomUUID(),
      campaign.name,
      campaign.objectSlug,
      campaign.offerId,
      campaign.points,
      campaign.goal,
      campaign.badge,
      campaign.startsOn,
      campaign.endsOn,
    ];
    try {
      await db.query(
        id
          ? "UPDATE campaigns SET name = $2, object_slug = $3, offer_id = $4, points = $5, goal = $6, badge = $7, starts_on = $8::date, ends_on = $9::date, updated_at = now() WHERE id = $1"
          : "INSERT INTO campaigns (id, name, object_slug, offer_id, points, goal, badge, starts_on, ends_on) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9::date)",
        values,
      );
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new HttpError(409, BUSY);
      throw error;
    }
    await audit(db, actor, "admin.campaign.save", campaign.name);
    return { id: values[0] };
  };
  const BUSY = "Cet objet a déjà une campagne en cours : mettez-la en pause d'abord.";
  app.post("/v1/admin/campaigns", admin, (request) => saveCampaign(request.body, userOf(request).id));
  app.put("/v1/admin/campaigns/:id", admin, (request) =>
    saveCampaign(request.body, userOf(request).id, parse(idParams, request.params).id),
  );

  app.post("/v1/admin/campaigns/:id/status", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { status } = parse(z.object({ status: z.enum(["published", "paused"]) }).strict(), request.body);
    const [campaign] = await db.query<{
      name: string;
      over: boolean;
      offer_id: string | null;
      offer_ready: boolean | null;
      available: number | null;
    }>(
      `SELECT c.name, c.ends_on < $2::date AS over, c.offer_id, (o.status = 'published' AND p.active AND o.ends_on >= $2::date) AS offer_ready,
         CASE WHEN o.id IS NULL THEN NULL ELSE ${AVAILABLE} END AS available
       FROM campaigns c LEFT JOIN offers o ON o.id = c.offer_id LEFT JOIN partners p ON p.id = o.partner_id WHERE c.id = $1`,
      [id, dayIn(new Date())],
    );
    if (!campaign) throw new HttpError(404, "Campagne introuvable");
    if (status === "published") {
      if (campaign.over) throw new HttpError(409, "La date de fin est passée : changez-la avant d'activer.");
      if (campaign.offer_id && !campaign.offer_ready)
        throw new HttpError(409, "L'offre liée n'est pas publiée, ou elle est terminée.");
      if (campaign.offer_id && !campaign.available) throw new HttpError(409, "L'offre liée n'a plus de codes.");
    }
    try {
      await db.query("UPDATE campaigns SET status = $2, updated_at = now() WHERE id = $1", [id, status]);
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new HttpError(409, BUSY);
      throw error;
    }
    await audit(db, userOf(request).id, `admin.campaign.${status}`, campaign.name);
    return { ok: true };
  });
}
