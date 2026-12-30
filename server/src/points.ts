import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dayIn } from "../../shared/day";
import type { Mission } from "../../shared/types";
import type { Queryable } from "./db";

/**
 * Points of the missions. Fixed for each mission and never drawn: with a value
 * attached to chance, the garden would be a lottery. Nothing here looks at a
 * health answer, only at the fact that the mission was completed.
 */
const amount = z.number().int().min(0).max(1000);
export const pointsConfigSchema = z
  .object({
    /** Off: no point is given, and the app shows nothing. */
    enabled: z.boolean(),
    defaults: z.object({ read: amount, quiz: amount, self_report: amount }).strict(),
    /** Most points one person can earn in a day. */
    dailyMax: z.number().int().min(1).max(5000),
    /** Days between the creation of the account and the first gift. */
    minAccountDays: z.number().int().min(0).max(365),
  })
  .strict();
export type PointsConfig = z.infer<typeof pointsConfigSchema>;

export const DEFAULT_POINTS_CONFIG: PointsConfig = {
  enabled: false,
  defaults: { read: 10, quiz: 15, self_report: 5 },
  dailyMax: 30,
  minAccountDays: 7,
};
const KEY = "points_config";

export async function loadPointsConfig(db: Queryable): Promise<PointsConfig> {
  const [row] = await db.query<{ value: string }>("SELECT value FROM app_settings WHERE key = $1", [KEY]);
  if (!row) return DEFAULT_POINTS_CONFIG;
  // Damaged settings close the shop rather than open it, and never stop the missions.
  try {
    return pointsConfigSchema.parse(JSON.parse(row.value));
  } catch {
    return DEFAULT_POINTS_CONFIG;
  }
}

export async function savePointsConfig(db: Queryable, config: PointsConfig): Promise<void> {
  await db.query(
    "INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
    [KEY, JSON.stringify(config)],
  );
}

/** Points set for each mission; null follows the default of its type. */
export async function loadMissionPoints(db: Queryable): Promise<Map<string, number | null>> {
  const rows = await db.query<{ slug: string; points: number | null }>("SELECT slug, points FROM missions");
  return new Map(rows.map((row) => [row.slug, row.points]));
}

/**
 * Missions chosen from her life stage, or on a sensitive topic. The commercial
 * side treats them all alike: same points as any mission of their type, no
 * special number, and their name is not written in the points ledger.
 */
export const isPersonalised = ({ eligibility }: Pick<Mission, "eligibility">): boolean =>
  eligibility.requiresPersonalisation || eligibility.lifeStagesAny.length > 0 || Boolean(eligibility.topic);

export const pointsOf = (
  mission: Pick<Mission, "slug" | "completion" | "eligibility">,
  config: PointsConfig,
  custom: ReadonlyMap<string, number | null>,
): number => (isPersonalised(mission) ? null : custom.get(mission.slug)) ?? config.defaults[mission.completion.type];

export async function pointsBalance(db: Queryable, userId: string): Promise<number> {
  const [row] = await db.query<{ balance: number }>(
    "SELECT COALESCE(sum(amount), 0)::int AS balance FROM point_transactions WHERE user_id = $1",
    [userId],
  );
  return row!.balance;
}

type Step = { event?: string; at?: string };

/**
 * Points for a mission just completed (call it with the user locked). The time
 * is measured by the server, from the moment she started: an app that claims
 * to have read a sheet in one second earns its object, but no points.
 */
export async function awardMissionPoints(
  tx: Queryable,
  userId: string,
  row: { id: string; history: unknown },
  mission: Mission,
  now = new Date(),
): Promise<number> {
  const config = await loadPointsConfig(tx);
  if (!config.enabled) return 0;
  const steps = Array.isArray(row.history) ? (row.history as Step[]) : [];
  const started = steps.findLast(({ event }) => event === "accept")?.at;
  const needed = mission.completion.type === "read" ? mission.completion.minSeconds : 3;
  // One second of tolerance: the phone and the server do not start counting together.
  if (!started || now.getTime() - Date.parse(started) < (needed - 1) * 1000) return 0;
  const today = dayIn(now);
  const [earned] = await tx.query<{ total: number }>(
    "SELECT COALESCE(sum(amount), 0)::int AS total FROM point_transactions WHERE user_id = $1 AND day = $2::date AND kind = 'mission'",
    [userId, today],
  );
  const points = Math.min(pointsOf(mission, config, await loadMissionPoints(tx)), config.dailyMax - earned!.total);
  if (points <= 0) return 0;
  await tx.query(
    "INSERT INTO point_transactions (id, user_id, key, kind, amount, mission_slug, day) VALUES ($1, $2, $3, 'mission', $4, $5, $6::date) ON CONFLICT (user_id, key) DO NOTHING",
    [randomUUID(), userId, `mission:${row.id}`, points, isPersonalised(mission) ? null : mission.slug, today],
  );
  return points;
}

/** Points already given for this mission: a repeated request says the same thing. */
export async function pointsGiven(db: Queryable, userId: string, missionId: string): Promise<number> {
  const [row] = await db.query<{ amount: number }>(
    "SELECT amount FROM point_transactions WHERE user_id = $1 AND key = $2",
    [userId, `mission:${missionId}`],
  );
  return row?.amount ?? 0;
}
