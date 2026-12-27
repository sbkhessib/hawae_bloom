import { randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { dayIn } from "../../shared/day";
import { parse, requireAuth, userOf, type AppContext } from "./app";
import { loadMissions } from "./catalog";
import type { Queryable } from "./db";
import { confirmEmail, createEmailCode, emailCheckMail } from "./email-check";
import {
  loadMissionPoints,
  loadPointsConfig,
  pointsBalance,
  pointsConfigSchema,
  pointsOf,
  savePointsConfig,
} from "./points";
import { audit, HttpError, lockUser } from "./services";

const LANGUAGES = ["fr", "ar", "en", "aeb"] as const;
type Language = (typeof LANGUAGES)[number];
export const PARTNER_CATEGORIES = ["beauty", "wellbeing", "fashion", "books", "home", "family", "leisure"] as const;

type OfferText = { title: string; description: string; conditions: string };
type OfferTexts = { fr: OfferText } & Partial<Record<Language, OfferText>>;
const idParams = z.object({ id: z.string().uuid() });
const isoDate = z.string().date();

// ---------------------------------------------------------------- The patient's side

type GiftRow = {
  id: string;
  status: "active" | "used" | "refunded";
  cost: number;
  created_at: Date | string;
  code: string;
  texts: OfferTexts;
  valid_until: string;
  partner: string;
};

async function giftsOf(db: Queryable, userId: string, lang: Language) {
  const rows = await db.query<GiftRow>(
    `SELECT r.id, r.status, r.cost, r.created_at, c.code, o.texts, o.valid_until::text AS valid_until, p.name AS partner
     FROM redemptions r JOIN offers o ON o.id = r.offer_id JOIN partners p ON p.id = o.partner_id JOIN offer_codes c ON c.id = r.code_id
     WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    cost: row.cost,
    // A refunded code belongs to nobody any more.
    code: row.status === "refunded" ? null : row.code,
    ...(row.texts[lang] ?? row.texts.fr),
    partner: row.partner,
    validUntil: row.valid_until,
    createdAt: new Date(row.created_at).toISOString(),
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

  /** Date from which this account can receive a gift. */
  const openOn = (createdAt: Date | string, days: number) =>
    dayIn(new Date(new Date(createdAt).getTime() + days * 86_400_000));

  app.get("/v1/gifts", { preHandler: auth }, async (request) => {
    const user = userOf(request);
    const { lang } = parse(z.object({ lang: z.enum(LANGUAGES).default("fr") }), request.query);
    const points = await loadPointsConfig(db);
    // Codes already obtained stay readable, even when the gifts are switched off.
    const mine = await giftsOf(db, user.id, lang);
    if (!points.enabled) return { enabled: false, balance: 0, offers: [], mine };
    const today = dayIn(new Date());
    const [account] = await db.query<{ created_at: Date | string; email_verified_at: Date | string | null }>(
      "SELECT created_at, email_verified_at FROM users WHERE id = $1",
      [user.id],
    );
    const offers = await db.query<{
      id: string;
      texts: OfferTexts;
      cost: number;
      per_user: number;
      ends_on: string;
      valid_until: string;
      partner: string;
      category: string;
      website: string;
      available: number;
      taken: number;
    }>(
      `SELECT o.id, o.texts, o.cost, o.per_user, o.ends_on::text AS ends_on, o.valid_until::text AS valid_until,
         p.name AS partner, p.category, p.website,
         (SELECT count(*) FROM offer_codes c WHERE c.offer_id = o.id AND c.taken_at IS NULL)::int AS available,
         (SELECT count(*) FROM redemptions r WHERE r.offer_id = o.id AND r.user_id = $2 AND r.status <> 'refunded')::int AS taken
       FROM offers o JOIN partners p ON p.id = o.partner_id
       WHERE o.status = 'published' AND p.active AND o.starts_on <= $1::date AND o.ends_on >= $1::date
       ORDER BY o.cost, o.created_at`,
      [today, user.id],
    );
    const from = openOn(account!.created_at, points.minAccountDays);
    return {
      enabled: true,
      balance: await pointsBalance(db, user.id),
      dailyMax: points.dailyMax,
      emailVerified: Boolean(account!.email_verified_at),
      openFrom: from > today ? from : null,
      offers: offers.map((offer) => ({
        id: offer.id,
        ...(offer.texts[lang] ?? offer.texts.fr),
        cost: offer.cost,
        endsOn: offer.ends_on,
        validUntil: offer.valid_until,
        partner: offer.partner,
        category: offer.category,
        website: offer.website,
        soldOut: offer.available === 0,
        alreadyTaken: offer.taken >= offer.per_user,
      })),
      mine,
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

  /** `requestId` is chosen by the app: sending it again after a lost answer gives the same gift, once. */
  app.post("/v1/gifts/offers/:id/redeem", { preHandler: auth, ...strict }, async (request) => {
    const user = userOf(request);
    const { id } = parse(idParams, request.params);
    const { requestId, cost } = parse(
      z
        .object({
          requestId: z.string().uuid(),
          /** Price she saw and accepted. */
          cost: z.number().int().min(1),
          /** She declared being 18 or over. */
          adult: z.literal(true),
        })
        .strict(),
      request.body,
    );
    await db.transaction(async (tx) => {
      await lockUser(tx, user.id);
      const key = `gift:${requestId}`;
      if ((await tx.query("SELECT 1 FROM point_transactions WHERE user_id = $1 AND key = $2", [user.id, key])).length)
        return;
      const points = await loadPointsConfig(tx);
      if (!points.enabled) throw new HttpError(409, "Les cadeaux ne sont pas ouverts pour le moment.");
      const today = dayIn(new Date());
      const [account] = await tx.query<{
        created_at: Date | string;
        email_verified_at: unknown;
        age_range: string | null;
      }>(
        "SELECT u.created_at, u.email_verified_at, p.age_range FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1",
        [user.id],
      );
      if (account!.age_range === "13-17") throw new HttpError(403, "Les cadeaux sont réservés aux adultes.");
      if (!account!.email_verified_at) throw new HttpError(403, "Confirmez d'abord votre adresse e-mail.");
      if (openOn(account!.created_at, points.minAccountDays) > today)
        throw new HttpError(403, "Votre compte est trop récent pour recevoir un cadeau.");
      const [offer] = await tx.query<{ cost: number; per_user: number }>(
        `SELECT o.cost, o.per_user FROM offers o JOIN partners p ON p.id = o.partner_id
         WHERE o.id = $1 AND o.status = 'published' AND p.active AND o.starts_on <= $2::date AND o.ends_on >= $2::date`,
        [id, today],
      );
      if (!offer) throw new HttpError(404, "Cette offre n'est plus disponible.");
      if (offer.cost !== cost) throw new HttpError(409, "Le prix de cette offre vient de changer.");
      const [taken] = await tx.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM redemptions WHERE user_id = $1 AND offer_id = $2 AND status <> 'refunded'",
        [user.id, id],
      );
      if (taken!.n >= offer.per_user) throw new HttpError(409, "Vous avez déjà reçu ce cadeau.");
      if ((await pointsBalance(tx, user.id)) < offer.cost) throw new HttpError(409, "Il vous manque des points.");
      // Two people at the same moment never receive the same code.
      const [code] = await tx.query<{ id: string }>(
        `UPDATE offer_codes SET taken_at = now() WHERE id = (
           SELECT id FROM offer_codes WHERE offer_id = $1 AND taken_at IS NULL LIMIT 1 FOR UPDATE SKIP LOCKED
         ) RETURNING id`,
        [id],
      );
      if (!code) throw new HttpError(409, "Il n'y a plus de cadeau disponible pour cette offre.");
      await tx.query("INSERT INTO redemptions (id, user_id, offer_id, code_id, cost) VALUES ($1, $2, $3, $4, $5)", [
        randomUUID(),
        user.id,
        id,
        code.id,
        offer.cost,
      ]);
      await tx.query(
        "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'gift', $4, $5::date)",
        [randomUUID(), user.id, key, -offer.cost, today],
      );
    });
    return { ok: true, balance: await pointsBalance(db, user.id) };
  });

  /** She tidies her own list: the partner keeps the only valid record of a code. */
  app.post("/v1/gifts/:id/used", { preHandler: auth }, async (request) => {
    const { id } = parse(idParams, request.params);
    const updated = await db.query(
      "UPDATE redemptions SET status = 'used' WHERE id = $1 AND user_id = $2 AND status IN ('active', 'used') RETURNING id",
      [id, userOf(request).id],
    );
    if (!updated.length) throw new HttpError(404, "Cadeau introuvable");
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
const offerBody = z
  .object({
    partnerId: z.string().uuid(),
    texts: z
      .object({ fr: offerText, ar: offerText.optional(), en: offerText.optional(), aeb: offerText.optional() })
      .strict(),
    cost: z.number().int().min(1).max(100_000),
    perUser: z.number().int().min(1).max(20),
    startsOn: isoDate,
    endsOn: isoDate,
    validUntil: isoDate,
  })
  .strict()
  .refine((offer) => offer.startsOn <= offer.endsOn, { path: ["endsOn"], message: "La fin est avant le début" })
  .refine((offer) => offer.endsOn <= offer.validUntil, {
    path: ["validUntil"],
    message: "Le code doit rester utilisable jusqu'à la fin de l'offre",
  });

/** Without the letters and digits that are mistaken for one another (0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => `BLOOM-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;
const CODE = /^[A-Z0-9][A-Z0-9-]{2,38}[A-Z0-9]$/;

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
      })),
      partners: await db.query(
        "SELECT id, name, category, website, contact, active FROM partners ORDER BY lower(name)",
      ),
      offers: await db.query(
        `SELECT o.id, o.partner_id AS "partnerId", p.name AS partner, p.active AS "partnerActive", o.texts, o.cost, o.per_user AS "perUser",
           o.starts_on::text AS "startsOn", o.ends_on::text AS "endsOn", o.valid_until::text AS "validUntil", o.status,
           (SELECT count(*) FROM offer_codes c WHERE c.offer_id = o.id)::int AS codes,
           (SELECT count(*) FROM offer_codes c WHERE c.offer_id = o.id AND c.taken_at IS NULL)::int AS available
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
      for (const [slug, value] of Object.entries(points)) {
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
      offer.perUser,
      offer.startsOn,
      offer.endsOn,
      offer.validUntil,
    ];
    if (id) {
      // A code already given was promised until this date.
      const [current] = await db.query<{
        valid_until: string;
        given: boolean;
        partner_id: string;
        codes: boolean;
      }>(
        `SELECT valid_until::text AS valid_until, partner_id,
           EXISTS (SELECT 1 FROM redemptions r WHERE r.offer_id = offers.id AND r.status = 'active') AS given,
           EXISTS (SELECT 1 FROM offer_codes c WHERE c.offer_id = offers.id) AS codes
         FROM offers WHERE id = $1`,
        [id],
      );
      if (current?.codes && current.partner_id !== offer.partnerId)
        throw new HttpError(409, "Cette offre a déjà des codes : créez une nouvelle offre pour l'autre partenaire.");
      if (current?.given && offer.validUntil < current.valid_until)
        throw new HttpError(409, "Des patientes ont déjà un code : sa date limite ne peut pas être avancée.");
    }
    const saved = await db.query<{ id: string }>(
      id
        ? "UPDATE offers SET partner_id = $2, texts = $3::jsonb, cost = $4, per_user = $5, starts_on = $6::date, ends_on = $7::date, valid_until = $8::date, updated_at = now() WHERE id = $1 RETURNING id"
        : "INSERT INTO offers (id, partner_id, texts, cost, per_user, starts_on, ends_on, valid_until) VALUES ($1, $2, $3::jsonb, $4, $5, $6::date, $7::date, $8::date) RETURNING id",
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
         (SELECT count(*) FROM offer_codes c WHERE c.offer_id = o.id AND c.taken_at IS NULL)::int AS available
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
    const [offer] = await db.query<{ title: string }>(
      "SELECT texts->'fr'->>'title' AS title FROM offers WHERE id = $1",
      [id],
    );
    if (!offer) throw new HttpError(404, "Offre introuvable");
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
      `SELECT c.code, CASE WHEN r.status = 'refunded' THEN 'refunded' WHEN c.taken_at IS NULL THEN 'free' ELSE 'given' END AS state
       FROM offer_codes c LEFT JOIN redemptions r ON r.code_id = c.id WHERE c.offer_id = $1 ORDER BY c.code`,
      [id],
    );
    await audit(db, userOf(request).id, "admin.offer.export", id);
    return { codes };
  });

  /** The partner refused a code: the points come back, the code is never given again. */
  app.post("/v1/admin/offers/:id/refund", admin, async (request) => {
    const { id } = parse(idParams, request.params);
    const { code } = parse(z.object({ code: z.string().trim().toUpperCase().min(3).max(40) }).strict(), request.body);
    await db.transaction(async (tx) => {
      const [gift] = await tx.query<{ id: string; user_id: string; cost: number }>(
        `UPDATE redemptions r SET status = 'refunded' FROM offer_codes c
         WHERE c.id = r.code_id AND c.offer_id = $1 AND c.code = $2 AND r.status <> 'refunded' RETURNING r.id, r.user_id, r.cost`,
        [id, code],
      );
      if (!gift) throw new HttpError(404, "Aucun cadeau en cours avec ce code.");
      await tx.query(
        "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'refund', $4, $5::date)",
        [randomUUID(), gift.user_id, `refund:${gift.id}`, gift.cost, dayIn(new Date())],
      );
      await audit(tx, userOf(request).id, "admin.offer.refund", code);
    });
    return { ok: true };
  });
}
