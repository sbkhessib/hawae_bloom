import type { ContraceptionSection } from "@/shared/catalog/contraception";
import { addDays, daysBetween, fromIsoDate, toIsoDate } from "@/src/lib/dates";

/** The method she says she uses. Kept with the cycle settings, on the phone, encrypted. */
export const CONTRACEPTIVE_METHODS = [
  "pill",
  "patch",
  "ring",
  "injection",
  "implant",
  "hormonalIud",
  "copperIud",
  "condom",
] as const;
export type ContraceptiveMethod = (typeof CONTRACEPTIVE_METHODS)[number];

export type Contraception = {
  method: ContraceptiveMethod;
  /** First patch or ring of the cycle, last injection, day the implant was placed. */
  startedOn: string | null;
  /** Removal date of an implant or an IUD, as given by the doctor. */
  dueOn: string | null;
  /** Time of the reminders (hh:mm). */
  time: string;
  /** Entries created in "Mes rappels" for this method. */
  reminderIds: string[];
};

const CYCLE = 28;
const RING_OUT_DAY = 21;
/** Twelve weeks: the earliest usual date, so that the reminder never comes too late. */
export const INJECTION_DAYS = 84;
/** Fifteen weeks after the last injection: no longer protected beyond (CDC 2024). */
export const INJECTION_LIMIT_DAYS = 105;
const IMPLANT_YEARS = 3;
/** Six weeks after a birth, a method with oestrogen needs a doctor's advice (risk of blood clots). */
const AFTER_BIRTH_DAYS = 42;

const HORMONAL: ReadonlySet<ContraceptiveMethod> = new Set([
  "pill",
  "patch",
  "ring",
  "injection",
  "implant",
  "hormonalIud",
]);
/** Bleeding follows no calendar with these methods. */
const NO_REGULAR_PERIOD: ReadonlySet<ContraceptiveMethod> = new Set(["injection", "implant", "hormonalIud"]);

type Holder = { contraception?: Contraception | null };

/** No fertile days nor ovulation to show: the calendar estimate means nothing with hormones. */
export function hidesFertileDays({ contraception }: Holder): boolean {
  return Boolean(contraception && HORMONAL.has(contraception.method));
}

/** No expected period either, and no "late period" question. */
export function hidesPeriodForecast({ contraception }: Holder): boolean {
  return Boolean(contraception && NO_REGULAR_PERIOD.has(contraception.method));
}

export const hasOestrogen = (method: ContraceptiveMethod) =>
  method === "pill" || method === "patch" || method === "ring";

/** Sections of the sheet shown for a method; the pill has its own page. */
export function sectionsFor(method: ContraceptiveMethod | null): ContraceptionSection[] {
  if (!method) return ["emergency", "oestrogen"];
  if (method === "pill") return ["emergency", "oestrogen"];
  if (method === "patch" || method === "ring") return [method, "emergency", "oestrogen"];
  if (method === "hormonalIud" || method === "copperIud") return ["iud", "emergency"];
  return [method, "emergency"];
}

export type EventKind =
  "patchStart" | "patchChange" | "patchRemove" | "ringIn" | "ringOut" | "injection" | "book" | "replace";
export type ContraceptionEvent = { day: string; kind: EventKind };

const between = (from: string, to: string) => daysBetween(fromIsoDate(from), fromIsoDate(to));
const shift = (day: string, amount: number) => toIsoDate(addDays(day, amount));

/** Three years later, the same day. */
export function implantDueDate(startedOn: string): string {
  const date = fromIsoDate(startedOn);
  return toIsoDate(new Date(date.getFullYear() + IMPLANT_YEARS, date.getMonth(), date.getDate(), 12));
}

export function dueDate({ method, startedOn, dueOn }: Contraception): string | null {
  if (method === "injection") return startedOn ? shift(startedOn, INJECTION_DAYS) : null;
  if (method === "implant") return dueOn ?? (startedOn ? implantDueDate(startedOn) : null);
  if (method === "hormonalIud" || method === "copperIud") return dueOn;
  return null;
}

/** What comes next, from today included, soonest first. */
export function nextEvents(contraception: Contraception, today: string, count: number): ContraceptionEvent[] {
  const { method, startedOn } = contraception;
  if (method === "patch" || method === "ring") {
    if (!startedOn) return [];
    const steps: { at: number; kind: EventKind }[] =
      method === "patch"
        ? [
            { at: 0, kind: "patchStart" },
            { at: 7, kind: "patchChange" },
            { at: 14, kind: "patchChange" },
            { at: RING_OUT_DAY, kind: "patchRemove" },
          ]
        : [
            { at: 0, kind: "ringIn" },
            { at: RING_OUT_DAY, kind: "ringOut" },
          ];
    const events: ContraceptionEvent[] = [];
    for (let cycle = Math.max(0, Math.floor(between(startedOn, today) / CYCLE)); events.length < count; cycle += 1)
      for (const { at, kind } of steps) {
        const day = shift(startedOn, cycle * CYCLE + at);
        if (day >= today && events.length < count) events.push({ day, kind });
      }
    return events;
  }
  const due = dueDate(contraception);
  if (!due) return [];
  const events: ContraceptionEvent[] =
    method === "injection"
      ? [
          { day: shift(due, -7), kind: "book" },
          { day: due, kind: "injection" },
        ]
      : [
          { day: shift(due, -60), kind: "book" },
          { day: due, kind: "replace" },
        ];
  return events.filter(({ day }) => day >= today).slice(0, count);
}

/**
 * Reminders to create. The patch day is the same every week, the off week
 * included; the ring gets its next two cycles, topped up when the page opens.
 */
export function reminderPlan(
  contraception: Contraception,
  today: string,
): { startDate: string; frequency: "once" | "weekly"; kind: EventKind | "patchDay" }[] {
  if (contraception.method === "patch") {
    const [next] = nextEvents(contraception, today, 1);
    return next ? [{ startDate: next.day, frequency: "weekly", kind: "patchDay" }] : [];
  }
  return nextEvents(contraception, today, contraception.method === "ring" ? 4 : 2).map(({ day, kind }) => ({
    startDate: day,
    frequency: "once" as const,
    kind,
  }));
}

export type LateStatus = "ok" | "injectionLate" | "injectionExpired" | "deviceExpired";

export function lateStatus(contraception: Contraception, today: string): LateStatus {
  const due = dueDate(contraception);
  if (!due || due >= today) return "ok";
  if (contraception.method !== "injection") return "deviceExpired";
  return between(contraception.startedOn!, today) > INJECTION_LIMIT_DAYS ? "injectionExpired" : "injectionLate";
}

/** Method with oestrogen chosen in the six weeks after a birth. */
export function tooSoonAfterBirth(
  method: ContraceptiveMethod | null,
  deliveredAt: string | null,
  today: string,
): boolean {
  return Boolean(method && hasOestrogen(method) && deliveredAt && between(deliveredAt, today) < AFTER_BIRTH_DAYS);
}

export type DraftProblem = "date" | "future" | "past" | "time";

/** Checks what she typed before saving it. */
export function draftProblem(draft: Contraception, today: string): DraftProblem | null {
  const { method, startedOn, dueOn, time } = draft;
  if (method === "pill" || method === "condom") return null;
  if ((method === "patch" || method === "ring" || method === "injection") && !startedOn) return "date";
  if (method === "implant" && !startedOn && !dueOn) return "date";
  if ((method === "hormonalIud" || method === "copperIud") && !dueOn) return "date";
  // A patch or a ring may start in the coming days; an injection or an implant is already done.
  if ((method === "injection" || method === "implant") && startedOn && startedOn > today) return "future";
  if (startedOn && between(startedOn, today) > 366 * 6) return "past";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "time";
  return null;
}

const FRENCH_NAMES: Record<ContraceptiveMethod, string> = {
  pill: "Pilule",
  patch: "Patch",
  ring: "Anneau vaginal",
  injection: "Injection trimestrielle",
  implant: "Implant",
  hormonalIud: "DIU hormonal",
  copperIud: "DIU au cuivre",
  condom: "Préservatif",
};

/** Line of the doctor's report, in French whatever the language of the app. */
export function contraceptionLine({ contraception }: Holder): string | null {
  if (!contraception) return null;
  const date = (iso: string) =>
    fromIsoDate(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const { method, startedOn } = contraception;
  const due = dueDate(contraception);
  const details = [
    startedOn && method === "injection" ? `dernière injection le ${date(startedOn)}` : "",
    startedOn && method === "implant" ? `posé le ${date(startedOn)}` : "",
    due ? `${method === "injection" ? "prochaine" : "échéance"} le ${date(due)}` : "",
  ].filter(Boolean);
  return `Contraception indiquée par la patiente : ${[FRENCH_NAMES[method], ...details].join(", ")}`;
}
