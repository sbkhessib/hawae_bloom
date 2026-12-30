import { createHash, randomUUID } from "node:crypto";
import { isRewardable, WELCOME_OBJECT } from "../../shared/catalog";
import {
  applyGardenOperation,
  createGarden,
  withUnlockedZones,
  type GardenOperation,
  type GardenState,
  type Inventory,
  type Rotation,
} from "../../shared/garden/engine";
import { dayIn } from "../../shared/day";
import { normaliseLifeStages } from "../../shared/life-stages";
import {
  canOfferMission,
  filterMissions,
  InvalidTransitionError,
  isTerminal,
  selectMission,
  transition,
  validateCompletion,
  type CompletionProof,
  type MissionEvent,
} from "../../shared/missions/engine";
import { createRng } from "../../shared/random";
import { collectionProgress, drawProfileReward, drawReward, type RewardOutcome } from "../../shared/rewards/engine";
import type {
  EducationContent,
  EligibilityProfile,
  GardenObject,
  Mission,
  MissionHistoryEntry,
  MissionState,
} from "../../shared/types";
import { objectsInCampaign, unlockCampaigns } from "./campaigns";
import { loadCurrentContents, loadMissions, loadObjects, loadRewardConfig } from "./catalog";
import type { ServerConfig } from "./config";
import type { Queryable } from "./db";
import { awardMissionPoints, loadMissionPoints, loadPointsConfig, pointsGiven, pointsOf } from "./points";

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Audit and analytics
// ---------------------------------------------------------------------------

export async function audit(
  db: Queryable,
  actorId: string | null,
  action: string,
  target?: string,
  details?: Record<string, unknown>,
): Promise<void> {
  await db.query("INSERT INTO audit_log (actor_id, action, target, details) VALUES ($1, $2, $3, $4::jsonb)", [
    actorId,
    action,
    target ?? null,
    details ? JSON.stringify(details) : null,
  ]);
}

export async function countMetric(db: Queryable, metric: string, dimension = "", by = 1): Promise<void> {
  await db.query(
    `INSERT INTO analytics_daily (day, metric, dimension, value) VALUES ($4::date, $1, $2, $3)
     ON CONFLICT (day, metric, dimension) DO UPDATE SET value = analytics_daily.value + EXCLUDED.value`,
    [metric, dimension, by, dayIn(new Date())],
  );
}

/** Records the day's activity under a salted hash (retention metrics only, no identity). */
export async function recordActivity(db: Queryable, config: ServerConfig, userId: string): Promise<void> {
  const userHash = createHash("sha256").update(`${config.analyticsSalt}:${userId}`).digest("hex");
  await db.query(
    `INSERT INTO activity_days (day, user_hash, first_day)
     VALUES ($2::date, $1, COALESCE((SELECT min(first_day) FROM activity_days WHERE user_hash = $1), $2::date))
     ON CONFLICT (day, user_hash) DO NOTHING`,
    [userHash, dayIn(new Date())],
  );
}

/**
 * Handles one patient's garden, missions and rewards one request at a time.
 * Without it, a reward won while an object is being moved could be
 * overwritten, or two simultaneous launches could draw two daily missions.
 */
export async function lockUser(tx: Queryable, userId: string): Promise<void> {
  const rows = await tx.query("SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [userId]);
  if (!rows.length) throw new HttpError(401, "Authentification requise");
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function latestConsent(
  db: Queryable,
  userId: string,
  kind: "privacy" | "personalisation" | "newsletter",
): Promise<{ version: string; granted: boolean } | null> {
  const rows = await db.query<{ version: string; granted: boolean }>(
    "SELECT version, granted FROM consents WHERE user_id = $1 AND kind = $2 ORDER BY created_at DESC, id DESC LIMIT 1",
    [userId, kind],
  );
  return rows[0] ?? null;
}

export async function loadEligibilityProfile(db: Queryable, userId: string): Promise<EligibilityProfile> {
  const rows = await db.query<{
    age_range: EligibilityProfile["ageRange"] | null;
    life_stages: string[];
    opt_out_topics: EligibilityProfile["optOutTopics"];
    preferred_categories: EligibilityProfile["preferredCategories"];
  }>("SELECT age_range, life_stages, opt_out_topics, preferred_categories FROM profiles WHERE user_id = $1", [userId]);
  const consent = await latestConsent(db, userId, "personalisation");
  const row = rows[0];
  return {
    lifeStages: normaliseLifeStages(row?.life_stages ?? []),
    ageRange: row?.age_range ?? undefined,
    optOutTopics: row?.opt_out_topics ?? [],
    preferredCategories: row?.preferred_categories ?? [],
    personalisationConsent: Boolean(consent?.granted),
  };
}

// ---------------------------------------------------------------------------
// Inventory and rewards
// ---------------------------------------------------------------------------

export async function loadInventory(db: Queryable, userId: string): Promise<Inventory> {
  const rows = await db.query<{ object_slug: string; quantity: number }>(
    "SELECT object_slug, quantity FROM inventory WHERE user_id = $1",
    [userId],
  );
  return new Map(rows.map((row) => [row.object_slug, row.quantity]));
}

/** Everything the user owns (placed + inventory), used for duplicate handling and collections. */
export async function loadOwnership(db: Queryable, userId: string): Promise<Map<string, number>> {
  const rows = await db.query<{ object_slug: string; count: string | number }>(
    `SELECT object_slug, sum(n)::int AS count FROM (
       SELECT object_slug, quantity AS n FROM inventory WHERE user_id = $1
       UNION ALL
       SELECT i.object_slug, 1 FROM garden_items i JOIN gardens g ON g.id = i.garden_id WHERE g.user_id = $1
     ) owned GROUP BY object_slug`,
    [userId],
  );
  return new Map(rows.map((row) => [row.object_slug, Number(row.count)]));
}

export type GrantedReward = {
  idempotencyKey: string;
  outcome: RewardOutcome;
  alreadyGranted: boolean;
  createdAt: string;
};

/**
 * Grants a reward exactly once per idempotency key. Must run inside a
 * transaction: the ledger row and the inventory change commit together.
 */
export async function grantReward(
  tx: Queryable,
  config: ServerConfig,
  userId: string,
  idempotencyKey: string,
  source: "mission" | "profile" | "welcome" | "campaign",
  draw: (seed: number, owned: Map<string, number>, objects: GardenObject[]) => Promise<RewardOutcome> | RewardOutcome,
): Promise<GrantedReward> {
  const existing = await tx.query<{
    reward_type: "object" | "educational";
    object_slug: string | null;
    rarity: string | null;
    created_at: Date;
  }>(
    "SELECT reward_type, object_slug, rarity, created_at FROM reward_transactions WHERE user_id = $1 AND idempotency_key = $2",
    [userId, idempotencyKey],
  );
  if (existing[0]) {
    const row = existing[0];
    const outcome: RewardOutcome =
      row.reward_type === "object"
        ? { type: "object", objectSlug: row.object_slug!, rarity: row.rarity as never, duplicateAvoided: false }
        : { type: "educational", reason: "collection_complete" };
    return { idempotencyKey, outcome, alreadyGranted: true, createdAt: new Date(row.created_at).toISOString() };
  }
  const seed = config.randomSeed();
  // Only objects that can be won now (current catalogue, seasonal ones in their season).
  const now = new Date();
  // The object of a campaign is earned, never drawn; and it can be given out of season.
  const reserved = source === "campaign" ? null : await objectsInCampaign(tx, now);
  const objects = (await loadObjects(tx)).filter((object) =>
    reserved ? isRewardable(object, now) && !reserved.has(object.slug) : true,
  );
  const outcome = await draw(seed, await loadOwnership(tx, userId), objects);
  const inserted = await tx.query<{ created_at: Date }>(
    `INSERT INTO reward_transactions (id, user_id, idempotency_key, source, reward_type, object_slug, rarity, draw_seed)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING created_at`,
    [
      randomUUID(),
      userId,
      idempotencyKey,
      source,
      outcome.type,
      outcome.type === "object" ? outcome.objectSlug : null,
      outcome.type === "object" ? outcome.rarity : null,
      seed,
    ],
  );
  if (!inserted[0]) return grantReward(tx, config, userId, idempotencyKey, source, draw); // concurrent duplicate: return the stored one
  if (outcome.type === "object") {
    await tx.query(
      `INSERT INTO inventory (user_id, object_slug, quantity) VALUES ($1, $2, 1)
       ON CONFLICT (user_id, object_slug) DO UPDATE SET quantity = inventory.quantity + 1, updated_at = now()`,
      [userId, outcome.objectSlug],
    );
  }
  await countMetric(tx, "reward_granted", outcome.type === "object" ? outcome.rarity : "educational");
  return { idempotencyKey, outcome, alreadyGranted: false, createdAt: new Date(inserted[0].created_at).toISOString() };
}

export const PROFILE_SECTIONS = [
  "account",
  "preferences",
  "cycle",
  "wellness",
  "health_optional",
  "profile_complete",
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/**
 * Profile-completion rewards. Every section gives the same common decorative
 * reward: sensitive sections are never rewarded more, and the data itself
 * (cycle, health) is never sent — only the fact that the section was filled.
 */
export async function completeProfileSection(
  tx: Queryable,
  config: ServerConfig,
  userId: string,
  section: ProfileSection,
): Promise<GrantedReward> {
  await tx.query(
    `INSERT INTO profiles (user_id, completed_sections) VALUES ($1, ARRAY[$2]::text[])
     ON CONFLICT (user_id) DO UPDATE SET completed_sections = (SELECT array_agg(DISTINCT s) FROM unnest(profiles.completed_sections || EXCLUDED.completed_sections) s), updated_at = now()`,
    [userId, section],
  );
  return grantReward(tx, config, userId, `profile:${section}`, "profile", (seed, owned, objects) =>
    drawProfileReward(createRng(seed), objects, owned),
  );
}

// ---------------------------------------------------------------------------
// Garden
// ---------------------------------------------------------------------------

type GardenRow = {
  id: string;
  seed: string | number;
  version: number;
  terrain: GardenState["terrain"];
  unlocked_zones: GardenState["unlockedZones"];
};

async function completedMissionCount(db: Queryable, userId: string): Promise<number> {
  const rows = await db.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM user_missions WHERE user_id = $1 AND state = 'COMPLETED'",
    [userId],
  );
  return rows[0]?.count ?? 0;
}

/** Creates the user's garden if it does not exist (new or existing accounts). Exactly one garden per user. */
export async function ensureGarden(tx: Queryable, config: ServerConfig, userId: string): Promise<string> {
  const existing = await tx.query<{ id: string }>("SELECT id FROM gardens WHERE user_id = $1", [userId]);
  if (existing[0]) return existing[0].id;
  const seed = config.randomSeed();
  const objects = await loadObjects(tx);
  const garden = createGarden(seed, objects, new Date());
  const id = randomUUID();
  const inserted = await tx.query<{ id: string }>(
    `INSERT INTO gardens (id, user_id, seed, version, terrain, unlocked_zones) VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     ON CONFLICT (user_id) DO NOTHING RETURNING id`,
    [id, userId, seed, garden.version, JSON.stringify(garden.terrain), garden.unlockedZones],
  );
  if (!inserted[0]) return ensureGarden(tx, config, userId);
  for (const item of garden.items) {
    await tx.query(
      "INSERT INTO garden_items (garden_id, item_id, object_slug, x, z, rotation, planted_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [id, item.id, item.objectSlug, item.x, item.z, item.rotation, item.plantedAt],
    );
  }
  // Welcome gift: a "seed of life" pouch (account creation reward).
  await grantReward(tx, config, userId, "welcome:starter-seed", "welcome", () => ({
    type: "object",
    objectSlug: WELCOME_OBJECT,
    rarity: "common",
    duplicateAvoided: false,
  }));
  await countMetric(tx, "garden_created");
  return id;
}

export async function loadGarden(db: Queryable, userId: string): Promise<{ id: string; state: GardenState }> {
  const rows = await db.query<GardenRow>(
    "SELECT id, seed, version, terrain, unlocked_zones FROM gardens WHERE user_id = $1",
    [userId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, "Jardin introuvable");
  const items = await db.query<{
    item_id: string;
    object_slug: string;
    x: number;
    z: number;
    rotation: Rotation;
    planted_at: Date;
  }>(
    "SELECT item_id, object_slug, x, z, rotation, planted_at FROM garden_items WHERE garden_id = $1 ORDER BY item_id",
    [row.id],
  );
  return {
    id: row.id,
    state: {
      seed: Number(row.seed),
      version: row.version,
      terrain: row.terrain,
      unlockedZones: row.unlocked_zones,
      items: items.map((item) => ({
        id: item.item_id,
        objectSlug: item.object_slug,
        x: item.x,
        z: item.z,
        rotation: item.rotation,
        plantedAt: new Date(item.planted_at).toISOString(),
      })),
    },
  };
}

export async function gardenSnapshot(db: Queryable, userId: string) {
  const { state } = await loadGarden(db, userId);
  const objects = await loadObjects(db);
  const owned = await loadOwnership(db, userId);
  const inventory = await loadInventory(db, userId);
  return {
    garden: state,
    inventory: Object.fromEntries([...inventory].filter(([, quantity]) => quantity > 0)),
    collections: collectionProgress(objects, owned),
    completedMissions: await completedMissionCount(db, userId),
  };
}

/**
 * Applies garden operations atomically, with optimistic concurrency: the
 * client sends the version it based its changes on; a stale version returns
 * 409 with the current garden so the client can rebase.
 */
export async function applyGardenOperations(
  tx: Queryable,
  userId: string,
  baseVersion: number,
  operations: GardenOperation[],
) {
  // Two concurrent requests cannot both pass the version check.
  await lockUser(tx, userId);
  const { id, state } = await loadGarden(tx, userId);
  if (state.version !== baseVersion)
    throw new HttpError(409, "Le jardin a été modifié ailleurs", { currentVersion: state.version });
  // Every object, retired ones included: a garden keeps and moves what it already owns.
  const catalogue = new Map((await loadObjects(tx, { activeOnly: false })).map((object) => [object.slug, object]));
  let current = state;
  let inventory = await loadInventory(tx, userId);
  const now = new Date();
  for (const operation of operations) {
    const result = applyGardenOperation(current, inventory, operation, catalogue, now);
    if (!result.ok) throw new HttpError(422, result.error, { operation });
    current = result.state;
    inventory = result.inventory;
  }
  await tx.query("DELETE FROM garden_items WHERE garden_id = $1", [id]);
  for (const item of current.items) {
    await tx.query(
      "INSERT INTO garden_items (garden_id, item_id, object_slug, x, z, rotation, planted_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [id, item.id, item.objectSlug, item.x, item.z, item.rotation, item.plantedAt],
    );
  }
  for (const [slug, quantity] of inventory) {
    await tx.query(
      `INSERT INTO inventory (user_id, object_slug, quantity) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, object_slug) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now()`,
      [userId, slug, quantity],
    );
  }
  await tx.query("UPDATE gardens SET version = $2, updated_at = now() WHERE id = $1", [id, current.version]);
  await countMetric(tx, "garden_interaction", "", operations.length);
  return current;
}

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

type UserMissionRow = {
  id: string;
  mission_slug: string;
  kind: "daily" | "extra";
  state: MissionState;
  offered_on: string;
  history: { state: MissionState; at: string }[];
  updated_at: Date;
};

const USER_MISSION_COLUMNS = "id, mission_slug, kind, state, offered_on::text AS offered_on, history, updated_at";

function toHistory(rows: UserMissionRow[]): MissionHistoryEntry[] {
  return rows.map((row) => ({
    missionSlug: row.mission_slug,
    state: row.state,
    at: new Date(row.updated_at).toISOString(),
  }));
}

export async function missionView(db: Queryable, row: UserMissionRow) {
  return (await missionViews(db, [row]))[0]!;
}

/** Views of several missions: contents and missions are read once for all of them. */
export async function missionViews(db: Queryable, rows: UserMissionRow[]) {
  const contents = await loadCurrentContents(db);
  const missions = new Map((await loadMissions(db)).map((mission) => [mission.slug, mission]));
  const points = await loadPointsConfig(db);
  const custom = points.enabled ? await loadMissionPoints(db) : null;
  return rows.map((row) => {
    const mission = missions.get(row.mission_slug)!;
    // Present only when the points are switched on: the app shows nothing otherwise.
    return {
      ...toMissionView(row, mission, contents),
      ...(custom ? { points: pointsOf(mission, points, custom) } : {}),
    };
  });
}

function toMissionView(row: UserMissionRow, mission: Mission, contents: ReadonlyMap<string, EducationContent>) {
  const content = contents.get(mission.contentSlug);
  return {
    id: row.id,
    kind: row.kind,
    state: row.state,
    offeredOn: row.offered_on,
    mission: { ...mission, completion: publicCompletion(mission.completion) },
    content: content
      ? {
          slug: content.slug,
          version: content.version,
          title: content.title,
          status: content.status,
          reviewDueAt: content.reviewDueAt,
        }
      : null,
  };
}

/** Quiz answers are never sent to the client before completion. */
function publicCompletion(completion: Mission["completion"]) {
  if (completion.type !== "quiz") return completion;
  return {
    type: "quiz" as const,
    minCorrect: completion.minCorrect,
    questions: completion.questions.map(({ id, question, choices }) => ({ id, question, choices })),
  };
}

export async function expireOldOffers(tx: Queryable, userId: string): Promise<void> {
  const stale = await tx.query<UserMissionRow>(
    `SELECT ${USER_MISSION_COLUMNS} FROM user_missions WHERE user_id = $1 AND state IN ('OFFERED', 'ACCEPTED', 'IN_PROGRESS') AND offered_on < $2::date - 6`,
    [userId, dayIn(new Date())],
  );
  for (const row of stale) await setMissionState(tx, row, "expire");
}

async function setMissionState(tx: Queryable, row: UserMissionRow, event: MissionEvent): Promise<UserMissionRow> {
  let next: MissionState;
  try {
    next = transition(row.state, event);
  } catch (error) {
    if (error instanceof InvalidTransitionError) throw new HttpError(409, error.message);
    throw error;
  }
  const at = new Date().toISOString();
  const updated = await tx.query<UserMissionRow>(
    `UPDATE user_missions SET state = $2, history = history || $3::jsonb, updated_at = now() WHERE id = $1 AND state = $4 RETURNING ${USER_MISSION_COLUMNS}`,
    [row.id, next, JSON.stringify([{ state: next, at, event }]), row.state],
  );
  if (!updated[0]) throw new HttpError(409, "La mission a changé d'état entre-temps");
  return updated[0];
}

export async function missionHistory(db: Queryable, userId: string, limit = 200): Promise<UserMissionRow[]> {
  return db.query<UserMissionRow>(
    `SELECT ${USER_MISSION_COLUMNS} FROM user_missions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [userId, limit],
  );
}

/**
 * Server-side random selection (algorithm of the specification): profile and
 * consents → published missions → eligibility → safety exclusions → cooldown →
 * preferences → random draw among the eligible pool. The seed is stored.
 */
export async function offerMission(tx: Queryable, config: ServerConfig, userId: string, kind: "daily" | "extra") {
  await expireOldOffers(tx, userId);
  const active = await tx.query<UserMissionRow>(
    `SELECT ${USER_MISSION_COLUMNS} FROM user_missions WHERE user_id = $1 AND kind = $2 AND state IN ('OFFERED', 'ACCEPTED', 'IN_PROGRESS') ORDER BY created_at DESC LIMIT 1`,
    [userId, kind],
  );
  if (active[0]) return { row: active[0], created: false };
  const history = await missionHistory(tx, userId);
  const entries = toHistory(history);
  const now = new Date();
  if (
    kind === "daily" &&
    history.some(
      (row) =>
        row.kind === "daily" && row.offered_on === dayIn(now) && row.state !== "SKIPPED" && row.state !== "AVAILABLE",
    )
  ) {
    return { row: null, created: false, reason: "daily_done" as const };
  }
  if (!canOfferMission(entries, now, kind, config.missions))
    return { row: null, created: false, reason: "limit_reached" as const };
  const profile = await loadEligibilityProfile(tx, userId);
  const { eligible } = filterMissions(await loadMissions(tx), {
    profile,
    contents: await loadCurrentContents(tx),
    history: entries,
    now,
    config: config.missions,
  });
  const seed = config.randomSeed();
  const mission = selectMission(eligible, profile, createRng(seed), config.missions);
  if (!mission) return { row: null, created: false, reason: "no_eligible_mission" as const };
  const at = now.toISOString();
  const inserted = await tx.query<UserMissionRow>(
    `INSERT INTO user_missions (id, user_id, mission_slug, kind, state, offered_on, selection_seed, history)
     VALUES ($1, $2, $3, $4, 'OFFERED', $7::date, $5, $6::jsonb) RETURNING ${USER_MISSION_COLUMNS}`,
    [
      randomUUID(),
      userId,
      mission.slug,
      kind,
      seed,
      JSON.stringify([{ state: "OFFERED", at, event: "offer" }]),
      dayIn(now),
    ],
  );
  await countMetric(tx, "mission_offered", mission.category);
  return { row: inserted[0]!, created: true };
}

async function ownedMission(tx: Queryable, userId: string, id: string): Promise<UserMissionRow> {
  // Scoped by user: another user's mission id is indistinguishable from a missing one (no IDOR).
  const rows = await tx.query<UserMissionRow>(
    `SELECT ${USER_MISSION_COLUMNS} FROM user_missions WHERE id = $1 AND user_id = $2 FOR UPDATE`,
    [id, userId],
  );
  if (!rows[0]) throw new HttpError(404, "Mission introuvable");
  return rows[0];
}

export async function changeMission(
  tx: Queryable,
  userId: string,
  id: string,
  event: "accept" | "start" | "skip" | "postpone",
) {
  await lockUser(tx, userId);
  const row = await ownedMission(tx, userId, id);
  // Skipping or postponing never has any consequence beyond freeing the slot.
  const updated = await setMissionState(tx, row, event);
  await countMetric(tx, `mission_${event}`);
  // A postponed mission returns to AVAILABLE: the slot is freed and it comes back in a later draw.
  return updated;
}

/**
 * Validates and completes a mission, then grants its reward. Idempotent: a
 * repeated request returns the same reward and never grants a second one.
 */
export async function completeMission(
  tx: Queryable,
  config: ServerConfig,
  userId: string,
  id: string,
  proof: CompletionProof,
) {
  await lockUser(tx, userId);
  const row = await ownedMission(tx, userId, id);
  if (row.state === "COMPLETED") {
    const reward = await grantReward(tx, config, userId, `mission:${row.id}`, "mission", () => {
      throw new HttpError(500, "Récompense manquante");
    });
    return { row, reward, points: await pointsGiven(tx, userId, row.id), unlocked: [] };
  }
  if (isTerminal(row.state)) throw new HttpError(409, "Mission déjà clôturée");
  const mission = (await loadMissions(tx)).find((entry) => entry.slug === row.mission_slug);
  if (!mission) throw new HttpError(404, "Mission introuvable");
  const check = validateCompletion(mission, proof);
  if (!check.valid) throw new HttpError(422, check.reason);
  const accepted = row.state === "OFFERED" ? await setMissionState(tx, row, "accept") : row;
  const completed = await setMissionState(tx, accepted, "complete");
  const rewardConfig = await loadRewardConfig(tx);
  const reward = await grantReward(tx, config, userId, `mission:${row.id}`, "mission", (seed, owned, objects) =>
    drawReward(createRng(seed), objects, owned, {
      config: rewardConfig,
      affinity: mission.collectionAffinity,
    }),
  );
  // Engagement opens new garden zones (never health status).
  const { id: gardenId, state } = await loadGarden(tx, userId);
  const opened = withUnlockedZones(state, await completedMissionCount(tx, userId));
  if (opened !== state)
    await tx.query("UPDATE gardens SET unlocked_zones = $2, version = $3, updated_at = now() WHERE id = $1", [
      gardenId,
      opened.unlockedZones,
      opened.version,
    ]);
  await countMetric(tx, "mission_completed", mission.category);
  const points = await awardMissionPoints(tx, userId, completed, mission);
  return { row: completed, reward, points, unlocked: await unlockCampaigns(tx, config, userId) };
}
