import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { dayIn } from "../../shared/day";
import { parse, type AppContext } from "./app";
import type { OfferTexts } from "./campaigns";
import type { Queryable } from "./db";
import { countMetric, HttpError } from "./services";

/**
 * The partner's till: checks a code and confirms that it was used. It answers
 * with the offer only, never with anything about the patient, and it can never
 * touch her garden: the object is hers whatever happens to the code.
 */
const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

/** 24 characters without look-alikes: shown once to the team, only its hash is kept. */
export function newTillKey() {
  const letters = [...randomBytes(24)].map((byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return { key: letters.match(/.{6}/g)!.join("-"), hash: hashOf(letters) };
}

type Found = {
  id: string;
  status: "active" | "used" | "refunded";
  texts: OfferTexts;
  valid_until: string;
  redeemed_at: Date | string | null;
  campaign_id: string | null;
};

export type TillState = "valid" | "used" | "expired" | "refunded" | "unknown" | "shared";

export async function recordEvent(
  tx: Queryable,
  redemptionId: string,
  event: "claimed" | "redeemed" | "refunded",
  actor: "patient" | "partner" | "staff",
) {
  await tx.query(
    "INSERT INTO redemption_events (id, redemption_id, event, actor) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
    [randomUUID(), redemptionId, event, actor],
  );
}

/** What a code of this partner is worth today. An offer that ended keeps honouring the codes already given. */
export async function lookUp(
  db: Queryable,
  partnerId: string,
  code: string,
  now = new Date(),
): Promise<{ state: TillState; found: Found | null }> {
  const [found] = await db.query<Found>(
    `SELECT r.id, r.status, o.texts, o.valid_until::text AS valid_until, r.redeemed_at, r.campaign_id
     FROM redemptions r JOIN offer_codes c ON c.id = r.code_id JOIN offers o ON o.id = r.offer_id
     WHERE o.partner_id = $1 AND c.code = $2 LIMIT 1`,
    [partnerId, code],
  );
  if (!found) {
    // The same code for everyone cannot say who already used it.
    const [shared] = await db.query("SELECT 1 FROM offers WHERE partner_id = $1 AND shared_code = $2", [
      partnerId,
      code,
    ]);
    return { state: (shared ? "shared" : "unknown") as TillState, found: null };
  }
  const state: TillState =
    found.status === "used"
      ? "used"
      : found.status === "refunded"
        ? "refunded"
        : found.valid_until < dayIn(now)
          ? "expired"
          : "valid";
  return { state, found };
}

/** Confirms the use, once: of two simultaneous confirmations, one is told "already used". */
export async function redeemCode(tx: Queryable, partnerId: string, code: string, actor: "partner" | "staff") {
  const before = await lookUp(tx, partnerId, code);
  if (before.state !== "valid") return { ...before, confirmed: false };
  const done = await tx.query(
    "UPDATE redemptions SET status = 'used', redeemed_at = now(), redeemed_by = $2 WHERE id = $1 AND status = 'active' RETURNING id",
    [before.found!.id, actor],
  );
  if (!done.length) return { ...(await lookUp(tx, partnerId, code)), confirmed: false };
  await recordEvent(tx, before.found!.id, "redeemed", actor);
  if (before.found!.campaign_id) await countMetric(tx, "campaign_redeemed", before.found!.campaign_id);
  return { state: "used" as TillState, found: before.found, confirmed: true };
}

export const codeBody = z.object({ code: z.string().trim().toUpperCase().min(3).max(40) }).strict();

export async function partnerRoutes(app: FastifyInstance, { context }: { context: AppContext }) {
  const { db, config } = context;
  // A till never needs more, and it makes guessing a code or a key hopeless.
  const limited = {
    config: { rateLimit: { max: Math.min(30, config.authRateLimitPerMinute), timeWindow: "1 minute" } },
  };

  async function partnerOf(request: FastifyRequest) {
    const given = /^Till\s+(\S+)$/i.exec(request.headers.authorization ?? "")?.[1] ?? "";
    const key = given.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const [partner] =
      key.length === 24
        ? await db.query<{ id: string; name: string }>("SELECT id, name FROM partners WHERE till_key_hash = $1", [
            hashOf(key),
          ])
        : [];
    if (!partner) throw new HttpError(401, "Clé de caisse incorrecte.");
    return partner;
  }
  const answer = ({ state, found }: Awaited<ReturnType<typeof lookUp>>) => ({
    state,
    title: found?.texts.fr.title ?? null,
    conditions: found?.texts.fr.conditions ?? null,
    validUntil: found?.valid_until ?? null,
    usedAt: found?.redeemed_at ? new Date(found.redeemed_at).toISOString() : null,
  });

  app.get("/v1/partner", limited, async (request) => ({ name: (await partnerOf(request)).name }));

  app.post("/v1/partner/check", limited, async (request) => {
    const partner = await partnerOf(request);
    return answer(await lookUp(db, partner.id, parse(codeBody, request.body).code));
  });

  app.post("/v1/partner/redeem", limited, async (request) => {
    const partner = await partnerOf(request);
    const { code } = parse(codeBody, request.body);
    const result = await db.transaction((tx) => redeemCode(tx, partner.id, code, "partner"));
    return { ...answer(result), confirmed: result.confirmed };
  });
}
