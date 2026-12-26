import { addDays, daysBetween, fromIsoDate, toIsoDate } from "@/src/lib/dates";

/**
 * Watches and rings: what Bloom does with the samples read from Apple Health
 * or Health Connect. Pure functions, no access to the phone here.
 *
 * Wellness landmarks: no diagnosis. The ovulation is only estimated afterwards,
 * as a range, and never used for contraception; a much warmer night only leads
 * to the thermometer (decision of 26/12/2026, thresholds to be confirmed by
 * the medical lead).
 */
export type WearableSamples = {
  /** Time actually asleep, possibly cut in stages and written by several apps. */
  sleep: { start: Date; end: Date }[];
  /** Skin temperature at night: in °C, or already a difference from the usual one (relative). */
  temperature: { at: Date; celsius: number; relative: boolean }[];
  restingHeartRate: { at: Date; bpm: number }[];
  /** Totals per day, already without double counting between phone and watch. */
  steps: { day: string; count: number }[];
  /** Days with menstrual bleeding (intermenstrual bleeding is never read). */
  bleedingDays: string[];
};

export type WearableSource = {
  name: "apple" | "android" | "example";
  /** "install": Health Connect is missing or too old on this phone. */
  availability: () => Promise<"ready" | "install" | "unsupported">;
  /** Shows the system's permission screen. False only when we know that everything was refused. */
  connect: () => Promise<boolean>;
  read: (now: Date) => Promise<WearableSamples>;
  /** Opens the system screen where access is changed, when there is one. */
  openSettings?: () => void;
  install?: () => void;
  disconnect: () => Promise<void>;
};

/** Nights shown on the temperature curve. Health Connect opens 30 days of history. */
export const WINDOW_DAYS = 30;
/** Fewer nights than this do not make a usual temperature. */
export const MIN_TEMPERATURE_NIGHTS = 7;
/** Same tolerance as the cycle history: closer dates belong to the same period. */
const SAME_PERIOD_DAYS = 10;

const HOUR = 3_600_000;
/** Longer awake than this, it is another sleep (nap, or sleep after suhoor). */
const SLEEP_GAP = 2 * HOUR;

export type DayValue = { day: string; value: number };

/** Minutes asleep for each day of waking up. Overlapping sources are counted once. */
export function sleepByDay(samples: WearableSamples["sleep"]): DayValue[] {
  const sorted = samples
    .filter(({ start, end }) => end.getTime() > start.getTime())
    .map(({ start, end }) => ({ start: start.getTime(), end: end.getTime() }))
    .sort((a, b) => a.start - b.start);
  const sleeps: { end: number; asleep: number }[] = [];
  for (const { start, end } of sorted) {
    const current = sleeps[sleeps.length - 1];
    if (!current || start - current.end > SLEEP_GAP) {
      sleeps.push({ end, asleep: end - start });
    } else if (end > current.end) {
      current.asleep += end - Math.max(start, current.end);
      current.end = end;
    }
  }
  const days = new Map<string, number>();
  for (const { end, asleep } of sleeps) {
    const day = toIsoDate(new Date(end));
    days.set(day, (days.get(day) ?? 0) + asleep);
  }
  return [...days]
    .map(([day, asleep]) => ({ day, value: Math.round(asleep / 60_000) }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function meanByDay(items: { at: Date; value: number }[]): DayValue[] {
  const days = new Map<string, number[]>();
  for (const { at, value } of items) {
    if (!Number.isFinite(value)) continue;
    const day = toIsoDate(at);
    days.set(day, [...(days.get(day) ?? []), value]);
  }
  return [...days]
    .map(([day, values]) => ({ day, value: values.reduce((sum, value) => sum + value, 0) / values.length }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Difference of each night from her own usual temperature (median of the
 * window), in °C. Empty until there are enough nights. The two kinds of values
 * (absolute, relative) are never mixed: the better filled one is used.
 */
export function temperatureCurve(samples: WearableSamples["temperature"]): { nights: DayValue[]; known: number } {
  const plausible = samples.filter(({ celsius, relative }) =>
    relative ? Math.abs(celsius) <= 5 : celsius >= 28 && celsius <= 42,
  );
  const [absolute, relative] = [false, true].map((kind) =>
    meanByDay(plausible.filter((item) => item.relative === kind).map(({ at, celsius }) => ({ at, value: celsius }))),
  ) as [DayValue[], DayValue[]];
  const nights = relative.length > absolute.length ? relative : absolute;
  if (nights.length < MIN_TEMPERATURE_NIGHTS) return { nights: [], known: nights.length };
  const usual = median(nights.map(({ value }) => value));
  return {
    nights: nights.map(({ day, value }) => ({ day, value: Math.round((value - usual) * 100) / 100 })),
    known: nights.length,
  };
}

/**
 * A night this much above her usual one (°C) is pointed out. Well beyond the
 * rise of the second half of the cycle (about 0.3 °C); skin temperature does
 * not measure fever, so the app only asks to use a thermometer.
 */
export const WARM_NIGHT = 1;

/** The latest night when it was much warmer than usual, today or yesterday only. */
export function warmNight(nights: DayValue[], today: string): DayValue | null {
  const latest = nights.at(-1);
  return latest && latest.value >= WARM_NIGHT && daysBetween(fromIsoDate(latest.day), fromIsoDate(today)) <= 1
    ? latest
    : null;
}

export type OvulationEstimate = {
  /** First of the warmer nights. */
  riseFrom: string;
  rise: number;
  /** Range shown to her: two days around the night before the rise. */
  from: string;
  to: string;
};

const LOW_NIGHTS = 6;
const HIGH_NIGHTS = 3;
/** Rise usually linked to ovulation, also the threshold of the wrist studies (doi 10.1093/humrep/deaf005). */
const OVULATION_RISE = 0.2;
/** Variation from night to night (°C, standard deviation) beyond which nothing is estimated. */
const IRREGULAR_NIGHTS = 0.14;
/** Before this day of the cycle, a rise is more likely the end of the previous one, or noise. */
const EARLIEST_CYCLE_DAY = 8;

/**
 * Latest ovulation, estimated once it is over: three nights in a
 * row warmer than the six before ("three over six"), by 0.2 °C on average.
 * Null whenever the pattern is not clear: too many missing nights, a feverish
 * peak, irregular nights, a rise that does not last. This simple rule is not a
 * validated algorithm: the range is wide and the screen says it is an estimate.
 */
export function estimateOvulation(nights: DayValue[], context: { periodHistory: string[] }): OvulationEstimate | null {
  const since = (from: string, to: string) => daysBetween(fromIsoDate(from), fromIsoDate(to));
  /** Period before the rise: the one that follows it belongs to the next cycle. */
  const periodBefore = (day: string) =>
    [...context.periodHistory]
      .sort()
      .filter((start) => start <= day)
      .at(-1);
  const mean = (values: DayValue[]) => values.reduce((sum, { value }) => sum + value, 0) / values.length;
  let best: { index: number; rise: number } | null = null;
  for (let index = LOW_NIGHTS; index + HIGH_NIGHTS <= nights.length; index += 1) {
    const low = nights.slice(index - LOW_NIGHTS, index);
    const high = nights.slice(index, index + HIGH_NIGHTS);
    const after = nights.slice(index + HIGH_NIGHTS, index + 2 * HIGH_NIGHTS);
    // At most two missing nights before the rise, none during it.
    if (since(low[0]!.day, high[0]!.day) > LOW_NIGHTS + 2) continue;
    if (since(low.at(-1)!.day, high[0]!.day) !== 1) continue;
    if (since(high[0]!.day, high[2]!.day) !== HIGH_NIGHTS - 1) continue;
    const period = periodBefore(high[0]!.day);
    // Day 1 is the first day of the period.
    if (period && since(period, high[0]!.day) + 1 < EARLIEST_CYCLE_DAY) continue;
    if ([...low, ...high, ...after].some(({ value }) => value >= WARM_NIGHT)) continue;
    const usual = mean(low);
    const rise = mean(high) - usual;
    if (rise < OVULATION_RISE - 0.001) continue;
    // Irregular nights: the rise must stand out from the usual variation.
    const spread = Math.sqrt(
      [...low.map(({ value }) => value - usual), ...high.map(({ value }) => value - usual - rise)].reduce(
        (sum, gap) => sum + gap * gap,
        0,
      ) /
        (LOW_NIGHTS + HIGH_NIGHTS - 2),
    );
    if (spread > IRREGULAR_NIGHTS || rise < 2 * spread) continue;
    if (high.some(({ value }) => value < usual + OVULATION_RISE / 2)) continue;
    if (after.length && mean(after) < usual + OVULATION_RISE / 2) continue;
    if (!best || rise > best.rise + 0.001) best = { index, rise };
  }
  if (!best) return null;
  const riseFrom = nights[best.index]!.day;
  return {
    riseFrom,
    rise: Math.round(best.rise * 100) / 100,
    from: toIsoDate(addDays(riseFrom, -3)),
    to: toIsoDate(addDays(riseFrom, 1)),
  };
}

export function restingHeartByDay(samples: WearableSamples["restingHeartRate"]): DayValue[] {
  return meanByDay(samples.filter(({ bpm }) => bpm >= 30 && bpm <= 200).map(({ at, bpm }) => ({ at, value: bpm }))).map(
    ({ day, value }) => ({ day, value: Math.round(value) }),
  );
}

/** The seven days ending today; null when nothing was recorded that day. */
export function lastWeek(values: DayValue[], today: string): { day: string; value: number | null }[] {
  const byDay = new Map(values.map(({ day, value }) => [day, value]));
  return Array.from({ length: 7 }, (_, index) => {
    const day = toIsoDate(addDays(today, index - 6));
    return { day, value: byDay.get(day) ?? null };
  });
}

export function average(values: { value: number | null }[]): number | null {
  const known = values.flatMap(({ value }) => (value === null ? [] : [value]));
  return known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null;
}

export type PeriodContext = {
  careMode: "cycle" | "pregnancy" | "pma";
  /** Postmenopausal bleeding is not a period: it must be seen by a doctor. */
  menopause: boolean;
  periodHistory: string[];
  /** Birth or end of a pregnancy: the bleeding that follows is not a period. */
  pregnancyOver: string | null;
  ignored: string[];
  today: string;
};

/** Six weeks after a birth or the end of a pregnancy. */
const AFTER_PREGNANCY_DAYS = 42;
/** Bleeding after twelve months without a period needs a doctor, not a calendar entry. */
const NO_PERIOD_DAYS = 365;

/**
 * Period starts noted in another app and unknown to Bloom, most recent first.
 * They are only offered: the patient decides. Nothing is offered where bleeding
 * has another meaning: pregnancy and the six weeks after it, assisted
 * reproduction, menopause, or twelve months without a period.
 */
export function periodsToOffer(bleedingDays: string[], context: PeriodContext): string[] {
  if (context.careMode !== "cycle" || context.menopause) return [];
  const last = [...context.periodHistory].sort().at(-1);
  const since = (from: string, to: string) => daysBetween(fromIsoDate(from), fromIsoDate(to));
  const windowStart = toIsoDate(addDays(context.today, -WINDOW_DAYS));
  const days = [...new Set(bleedingDays)].filter((day) => day <= context.today).sort();
  const starts: string[] = [];
  let previous: string | null = null;
  for (const day of days) {
    if (!previous || since(previous, day) > SAME_PERIOD_DAYS) starts.push(day);
    previous = day;
  }
  const near = (a: string, b: string) => Math.abs(since(a, b)) <= SAME_PERIOD_DAYS;
  return starts
    .filter(
      (start) =>
        // At the very edge of what the phone lets us read, the real first day may be earlier.
        since(windowStart, start) > 1 &&
        !(last && since(last, start) >= NO_PERIOD_DAYS) &&
        !(context.pregnancyOver && since(context.pregnancyOver, start) < AFTER_PREGNANCY_DAYS) &&
        !context.periodHistory.some((known) => near(known, start)) &&
        !context.ignored.some((ignored) => near(ignored, start)),
    )
    .reverse();
}

// -------------------------------------------------------------- Saved choice

/** All that is kept: the choice to connect and the dates she declined. Measurements are read again each time. */
export type WearableChoice = { connected: boolean; ignoredPeriods: string[] };
export const NO_CHOICE: WearableChoice = { connected: false, ignoredPeriods: [] };

export function parseWearableChoice(raw: string | null): WearableChoice {
  try {
    const stored = raw ? (JSON.parse(raw) as Partial<WearableChoice>) : {};
    return {
      connected: stored.connected === true,
      ignoredPeriods: Array.isArray(stored.ignoredPeriods)
        ? stored.ignoredPeriods.filter((day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)).slice(0, 24)
        : [],
    };
  } catch {
    return NO_CHOICE;
  }
}
