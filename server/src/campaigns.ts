import { randomUUID } from "node:crypto";
import { encode } from "uqr";
import { dayIn } from "../../shared/day";
import type { ServerConfig } from "./config";
import type { Queryable } from "./db";
import { loadPointsConfig } from "./points";
import { countMetric, grantReward, HttpError } from "./services";

/**
 * Partner Campaign Engine: links an object of the garden to an advantage.
 *
 * What it knows about a patient is a number of completed missions, never which
 * ones: a woman who reads about pregnancy and one who reads about sleep move
 * forward in the same way. It never reads a profile, a life stage or a topic.
 */
export const LANGUAGES = ["fr", "ar", "en", "aeb"] as const;
export type Language = (typeof LANGUAGES)[number];
export type OfferText = { title: string; description: string; conditions: string };
export type OfferTexts = { fr: OfferText } & Partial<Record<Language, OfferText>>;

/** Objects of running campaigns: chance must not decide who receives a gift, so they are not drawn. */
export async function objectsInCampaign(db: Queryable, now = new Date()): Promise<Set<string>> {
  if (!(await loadPointsConfig(db)).enabled) return new Set();
  const rows = await db.query<{ object_slug: string }>(
    "SELECT object_slug FROM campaigns WHERE status = 'published' AND starts_on <= $1::date AND ends_on >= $1::date",
    [dayIn(now)],
  );
  return new Set(rows.map((row) => row.object_slug));
}

/** Missions completed since a day (Tunis calendar), whatever their theme. */
const COMPLETED_SINCE = `(SELECT count(*) FROM user_missions m WHERE m.user_id = $1 AND m.state = 'COMPLETED'
  AND (m.updated_at AT TIME ZONE 'Africa/Tunis')::date >= c.starts_on)::int`;

export type Unlocked = { campaignId: string; objectSlug: string; points: number; hasOffer: boolean };

/**
 * After a completed mission, with the user locked: gives the object and the
 * points of the campaigns whose goal is reached. Each part is written once
 * (primary key, idempotency key, ledger key), in the same transaction.
 */
export async function unlockCampaigns(
  tx: Queryable,
  config: ServerConfig,
  userId: string,
  now = new Date(),
): Promise<Unlocked[]> {
  if (!(await loadPointsConfig(tx)).enabled) return [];
  const today = dayIn(now);
  const reached = await tx.query<{ id: string; object_slug: string; points: number; offer_id: string | null }>(
    `SELECT c.id, c.object_slug, c.points, c.offer_id FROM campaigns c
     WHERE c.status = 'published' AND c.starts_on <= $2::date AND c.ends_on >= $2::date
       AND NOT EXISTS (SELECT 1 FROM campaign_unlocks u WHERE u.user_id = $1 AND u.campaign_id = c.id)
       AND ${COMPLETED_SINCE} >= c.goal
     ORDER BY c.created_at`,
    [userId, today],
  );
  const unlocked: Unlocked[] = [];
  for (const campaign of reached) {
    const added = await tx.query(
      "INSERT INTO campaign_unlocks (user_id, campaign_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING campaign_id",
      [userId, campaign.id],
    );
    if (!added.length) continue;
    // Someone who already owns the object keeps hers and receives the rest.
    await grantReward(tx, config, userId, `campaign:${campaign.id}`, "campaign", (_seed, owned, objects) => {
      const object = objects.find(({ slug }) => slug === campaign.object_slug);
      return object && !(owned.get(object.slug) ?? 0)
        ? { type: "object", objectSlug: object.slug, rarity: object.rarity, duplicateAvoided: false }
        : { type: "educational", reason: "collection_complete" };
    });
    if (campaign.points > 0)
      await tx.query(
        "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'object', $4, $5::date) ON CONFLICT (user_id, key) DO NOTHING",
        [randomUUID(), userId, `campaign:${campaign.id}`, campaign.points, today],
      );
    await countMetric(tx, "campaign_unlocked", campaign.id);
    unlocked.push({
      campaignId: campaign.id,
      objectSlug: campaign.object_slug,
      points: campaign.points,
      hasOffer: campaign.offer_id !== null,
    });
  }
  return unlocked;
}

/** Rows of 0 and 1, drawn by the app without any library. */
const qrOf = (code: string) =>
  encode(code, { border: 0 }).data.map((row) => row.map((on) => (on ? "1" : "0")).join(""));

/** Codes still available: separate codes not given, or what is left of the quota. */
export const AVAILABLE = `(CASE WHEN o.shared_code IS NULL
  THEN (SELECT count(*) FROM offer_codes k WHERE k.offer_id = o.id AND k.taken_at IS NULL)
  ELSE GREATEST(0, o.quota - (SELECT count(*) FROM redemptions q WHERE q.offer_id = o.id AND q.status <> 'refunded')) END)::int`;

type CampaignRow = {
  id: string;
  object_slug: string;
  points: number;
  goal: number;
  badge: string;
  running: boolean;
  ends_on: string;
  unlocked: boolean;
  progress: number;
  offer_id: string | null;
  texts: OfferTexts | null;
  kind: string | null;
  cost: number | null;
  offer_open: boolean | null;
  offer_ends_on: string | null;
  valid_until: string | null;
  partner: string | null;
  available: number | null;
  redemption_id: string | null;
  redemption_status: "active" | "used" | "refunded" | null;
  code: string | null;
  show_qr: boolean | null;
};

export type AdvantageState =
  /** The goal is not reached yet. */
  | "locked"
  /** Points only: already in her balance. */
  | "received"
  | "available"
  | "claimed"
  | "used"
  | "refunded"
  | "expired"
  /** Out of stock, or stopped by the partner. */
  | "unavailable";

function stateOf(row: CampaignRow, today: string): AdvantageState {
  if (row.redemption_status === "refunded") return "refunded";
  if (row.redemption_status === "used") return "used";
  if (row.redemption_status === "active") return row.valid_until! < today ? "expired" : "claimed";
  if (!row.unlocked) return "locked";
  if (!row.offer_id) return "received";
  if (row.offer_ends_on! < today) return "expired";
  return row.running && row.offer_open && row.available ? "available" : "unavailable";
}

/**
 * The advantages of her objects: running campaigns, and those she unlocked
 * even if they are over (the object stays, the advantage says "expired").
 */
export async function advantagesOf(db: Queryable, userId: string, lang: Language, now = new Date()) {
  const today = dayIn(now);
  const rows = await db.query<CampaignRow>(
    `SELECT c.id, c.object_slug, c.points, c.goal, c.badge, c.ends_on::text AS ends_on,
       (c.status = 'published' AND c.starts_on <= $2::date AND c.ends_on >= $2::date) AS running,
       (u.user_id IS NOT NULL) AS unlocked, LEAST(c.goal, ${COMPLETED_SINCE}) AS progress,
       o.id AS offer_id, o.texts, o.kind, o.cost, o.ends_on::text AS offer_ends_on, o.valid_until::text AS valid_until, o.show_qr,
       (o.status = 'published' AND p.active AND o.starts_on <= $2::date AND o.ends_on >= $2::date) AS offer_open,
       p.name AS partner, CASE WHEN o.id IS NULL THEN NULL ELSE ${AVAILABLE} END AS available,
       r.id AS redemption_id, r.status AS redemption_status, COALESCE(r.shared_code, k.code) AS code
     FROM campaigns c
       LEFT JOIN campaign_unlocks u ON u.campaign_id = c.id AND u.user_id = $1
       LEFT JOIN offers o ON o.id = c.offer_id LEFT JOIN partners p ON p.id = o.partner_id
       LEFT JOIN redemptions r ON r.campaign_id = c.id AND r.user_id = $1 LEFT JOIN offer_codes k ON k.id = r.code_id
     WHERE u.user_id IS NOT NULL OR (c.status = 'published' AND c.starts_on <= $2::date AND c.ends_on >= $2::date)
     ORDER BY c.created_at DESC LIMIT 200`,
    [userId, today],
  );
  return rows.map((row) => {
    const state = stateOf(row, today);
    const code = state === "claimed" ? row.code : null;
    return {
      id: row.id,
      objectSlug: row.object_slug,
      badge: row.badge,
      points: row.points,
      goal: row.goal,
      progress: row.unlocked ? row.goal : row.progress,
      unlocked: row.unlocked,
      state,
      endsOn: row.ends_on,
      offer: row.texts
        ? {
            kind: row.kind!,
            ...(row.texts[lang] ?? row.texts.fr),
            partner: row.partner!,
            cost: row.cost!,
            endsOn: row.offer_ends_on!,
            validUntil: row.valid_until!,
          }
        : null,
      redemptionId: row.redemption_id,
      code,
      qr: code && row.show_qr ? qrOf(code) : null,
    };
  });
}

/**
 * Offer Redemption Engine, with the user locked. Claiming twice gives the same
 * advantage once: there is one line per person and per campaign.
 */
export async function claimAdvantage(
  tx: Queryable,
  userId: string,
  campaignId: string,
  seenCost: number,
  now = new Date(),
) {
  if (
    (await tx.query("SELECT 1 FROM redemptions WHERE user_id = $1 AND campaign_id = $2", [userId, campaignId])).length
  )
    return;
  const today = dayIn(now);
  // The offer is locked: a shared quota is counted by one person at a time.
  const [offer] = await tx.query<{ id: string; cost: number; shared_code: string | null; quota: number | null }>(
    `SELECT o.id, o.cost, o.shared_code, o.quota FROM campaigns c JOIN offers o ON o.id = c.offer_id JOIN partners p ON p.id = o.partner_id
     WHERE c.id = $1 AND c.status = 'published' AND c.starts_on <= $2::date AND c.ends_on >= $2::date
       AND o.status = 'published' AND p.active AND o.starts_on <= $2::date AND o.ends_on >= $2::date
     FOR UPDATE OF o`,
    [campaignId, today],
  );
  if (!offer) throw new HttpError(404, "Cet avantage n'est plus disponible.");
  if (
    !(await tx.query("SELECT 1 FROM campaign_unlocks WHERE user_id = $1 AND campaign_id = $2", [userId, campaignId]))
      .length
  )
    throw new HttpError(403, "Terminez d'abord les missions demandées.");
  if (offer.cost !== seenCost) throw new HttpError(409, "Les conditions de cet avantage viennent de changer.");
  if (offer.cost > 0) {
    const [row] = await tx.query<{ balance: number }>(
      "SELECT COALESCE(sum(amount), 0)::int AS balance FROM point_transactions WHERE user_id = $1",
      [userId],
    );
    if (row!.balance < offer.cost) throw new HttpError(409, "Il vous manque des points.");
  }
  let codeId: string | null = null;
  if (offer.shared_code !== null) {
    const [given] = await tx.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM redemptions WHERE offer_id = $1 AND status <> 'refunded'",
      [offer.id],
    );
    if (given!.n >= offer.quota!) throw new HttpError(409, "Cet avantage est épuisé.");
  } else {
    const [code] = await tx.query<{ id: string }>(
      `UPDATE offer_codes SET taken_at = now() WHERE id = (
         SELECT id FROM offer_codes WHERE offer_id = $1 AND taken_at IS NULL LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING id`,
      [offer.id],
    );
    if (!code) throw new HttpError(409, "Cet avantage est épuisé.");
    codeId = code.id;
  }
  const redemptionId = randomUUID();
  await tx.query(
    "INSERT INTO redemptions (id, user_id, offer_id, code_id, shared_code, cost, campaign_id) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [redemptionId, userId, offer.id, codeId, offer.shared_code, offer.cost, campaignId],
  );
  await tx.query(
    "INSERT INTO redemption_events (id, redemption_id, event, actor) VALUES ($1, $2, 'claimed', 'patient')",
    [randomUUID(), redemptionId],
  );
  if (offer.cost > 0)
    await tx.query(
      "INSERT INTO point_transactions (id, user_id, key, kind, amount, day) VALUES ($1, $2, $3, 'gift', $4, $5::date)",
      [randomUUID(), userId, `gift:${campaignId}`, -offer.cost, today],
    );
  await countMetric(tx, "campaign_claimed", campaignId);
}

/** Below this, a number could point to someone: the partner is told "fewer than five". */
export const SMALL_NUMBER = 5;
export const hideSmall = (value: number): number | null => (value > 0 && value < SMALL_NUMBER ? null : value);
