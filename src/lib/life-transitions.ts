import { addDays, daysBetween, fromIsoDate, toIsoDate } from "@/src/lib/dates";
import { hidesPeriodForecast } from "@/src/lib/contraception";
import { pregnancyProgress } from "@/src/lib/care-timeline";
import { predictionCycleLength } from "@/src/lib/cycle-history";
import type { CycleSettings } from "@/src/state/cycle-context";
import type { LifeStage } from "@/shared/types";

/**
 * Transitions between care journeys (cycle, pregnancy, assisted reproduction,
 * postpartum, menopause).
 *
 * The app only ever *proposes* a transition: it never decides on its own that
 * a woman is pregnant, has given birth or is menopausal. Every function here
 * is pure and only reads what the patient entered herself.
 */

/** Days of delay after which the home screen asks about a late period. Validated by the medical lead on 23/12/2026. */
export const LATE_PERIOD_PROMPT_DAYS = 7;
/** Days before the late-period question comes back after "Not now". */
export const LATE_PERIOD_SNOOZE_DAYS = 7;
/** After a birth, cycle predictions stay paused at most this long without a recorded period. */
const POSTPARTUM_PAUSE_DAYS = 52 * 7;
/** Gestational age (days) from which the app asks whether the baby is born. */
export const BIRTH_CHECK_DAYS = 42 * 7;
/** Months without a period after which the menopause journey is suggested (12 months, as in the definition). */
const MENOPAUSE_MONTHS = 12;

type Settings = Pick<
  CycleSettings,
  | "careMode"
  | "onboardingComplete"
  | "lastPeriodStart"
  | "periodHistory"
  | "cycleLength"
  | "deliveredAt"
  | "pregnancyEndedAt"
  | "latePeriodPrompt"
  | "latePeriodSnoozedUntil"
> &
  Partial<Pick<CycleSettings, "contraception">>;

/**
 * Date since which cycle predictions are meaningless: a birth (for a year at
 * most) or a pregnancy that ended, with no period recorded since. Predictions
 * from the period before the pregnancy would be wrong.
 */
export function predictionsPausedSince(
  settings: Pick<CycleSettings, "deliveredAt" | "pregnancyEndedAt" | "periodHistory">,
  today = new Date(),
): string | null {
  const events: string[] = [];
  if (settings.deliveredAt && daysBetween(fromIsoDate(settings.deliveredAt), today) < POSTPARTUM_PAUSE_DAYS)
    events.push(settings.deliveredAt);
  if (settings.pregnancyEndedAt) events.push(settings.pregnancyEndedAt);
  const latest = events.sort()[events.length - 1];
  if (!latest) return null;
  return settings.periodHistory.some((date) => date > latest) ? null : latest;
}

export type PeriodDelay = {
  /** Expected first day of the period (ISO date). */
  expected: string;
  daysLate: number;
  /** Day of the current cycle, counted from the last period (never wrapped). */
  cycleDay: number;
};

/** How late the period is, in cycle mode, from the periods actually recorded. Null when not late. */
export function periodDelay(settings: Settings, today = new Date()): PeriodDelay | null {
  if (settings.careMode !== "cycle" || !settings.onboardingComplete) return null;
  if (settings.periodHistory.length === 0) return null;
  // Injection, implant, hormonal IUD: no period is expected on a given day.
  if (hidesPeriodForecast(settings)) return null;
  if (predictionsPausedSince(settings, today)) return null;
  const expected = addDays(settings.lastPeriodStart, predictionCycleLength(settings));
  const daysLate = daysBetween(expected, today);
  if (daysLate <= 0) return null;
  return {
    expected: toIsoDate(expected),
    daysLate,
    cycleDay: daysBetween(fromIsoDate(settings.lastPeriodStart), today) + 1,
  };
}

/** Whether the late-period question is on: off by default for minors, always the patient's choice. */
export function latePeriodPromptEnabled(settings: Pick<CycleSettings, "latePeriodPrompt">, minor: boolean): boolean {
  return settings.latePeriodPrompt ?? !minor;
}

/** The late-period question to show on the home screen (never in a notification), or null. */
export function latePeriodQuestion(
  settings: Settings,
  context: { minor: boolean; lifeStages: readonly LifeStage[] },
  today = new Date(),
): PeriodDelay | null {
  if (!latePeriodPromptEnabled(settings, context.minor)) return null;
  // Long gaps are expected in the menopause: no pregnancy question there.
  if (context.lifeStages.includes("menopause")) return null;
  if (settings.latePeriodSnoozedUntil && toIsoDate(today) < settings.latePeriodSnoozedUntil) return null;
  const delay = periodDelay(settings, today);
  return delay && delay.daysLate >= LATE_PERIOD_PROMPT_DAYS ? delay : null;
}

export function latePeriodSnoozeDate(today = new Date()): string {
  return toIsoDate(addDays(today, LATE_PERIOD_SNOOZE_DAYS));
}

/** Embryo age at transfer (days after fertilisation); 0 for an insemination. */
export type EmbryoAge = 0 | 2 | 3 | 5 | 6;
export const EMBRYO_AGES: EmbryoAge[] = [0, 2, 3, 5, 6];

/**
 * First day of the "equivalent" last period for a pregnancy obtained by
 * assisted reproduction: fertilisation is taken as day 14 of the cycle, so the
 * gestational age at transfer is 14 days + the embryo's age.
 */
export function lmpFromTransfer(transferDate: string, embryoAge: EmbryoAge): string {
  return toIsoDate(addDays(transferDate, -(14 + embryoAge)));
}

/** The assisted-reproduction result date has come and the patient has not said yet how it went. */
export function pmaResultQuestion(
  settings: Pick<CycleSettings, "careMode" | "pmaTimelineEnabled" | "pmaResultDate" | "pmaResultAnsweredFor">,
  today = new Date(),
): boolean {
  return (
    settings.careMode === "pma" &&
    settings.pmaTimelineEnabled &&
    toIsoDate(today) >= settings.pmaResultDate &&
    settings.pmaResultAnsweredFor !== settings.pmaResultDate
  );
}

/** From 42 weeks of amenorrhoea, ask whether the baby is born instead of going on counting weeks. */
export function birthQuestion(
  settings: Pick<CycleSettings, "careMode" | "pregnancyLastPeriodStart">,
  today = new Date(),
): boolean {
  if (settings.careMode !== "pregnancy" || !settings.pregnancyLastPeriodStart) return false;
  return pregnancyProgress(settings.pregnancyLastPeriodStart, today).gestationalDays >= BIRTH_CHECK_DAYS;
}

/**
 * Suggest the menopause journey to a woman who said she is in perimenopause
 * and has recorded no period for 12 months. Never inferred from age.
 */
export function menopauseSuggestion(
  settings: Pick<CycleSettings, "periodHistory" | "menopauseSuggestionDismissed"> &
    Partial<Pick<CycleSettings, "contraception">>,
  lifeStages: readonly LifeStage[],
  today = new Date(),
): boolean {
  if (settings.menopauseSuggestionDismissed) return false;
  // A method that stops the periods says nothing about the menopause.
  if (hidesPeriodForecast(settings)) return false;
  if (!lifeStages.includes("perimenopause") || lifeStages.includes("menopause")) return false;
  const last = settings.periodHistory[0];
  if (!last) return false;
  const start = fromIsoDate(last);
  const anniversary = new Date(start.getFullYear(), start.getMonth() + MENOPAUSE_MONTHS, start.getDate(), 12);
  return daysBetween(anniversary, today) >= 0;
}
