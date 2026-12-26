import { CONTRACEPTION_SECTIONS, CONTRACEPTION_TEXTS } from "@/shared/catalog/contraception";
import {
  CONTRACEPTIVE_METHODS,
  contraceptionLine,
  draftProblem,
  hidesFertileDays,
  hidesPeriodForecast,
  implantDueDate,
  lateStatus,
  nextEvents,
  reminderPlan,
  sectionsFor,
  tooSoonAfterBirth,
  type Contraception,
  type ContraceptiveMethod,
} from "@/src/lib/contraception";
import { addDays, toIsoDate } from "@/src/lib/dates";
import { menopauseSuggestion, periodDelay } from "@/src/lib/life-transitions";
import { defaultCycleSettings, parseCycleSettings, serializeCycleSettings } from "@/src/lib/persisted-state";

const TODAY = "2027-01-28";
const ago = (days: number) => toIsoDate(addDays(TODAY, -days));
const using = (method: ContraceptiveMethod, startedOn: string | null, dueOn: string | null = null): Contraception => ({
  method,
  startedOn,
  dueOn,
  time: "20:00",
  reminderIds: [],
});

describe("patch and ring", () => {
  it("follows three weeks with, one week without", () => {
    expect(nextEvents(using("patch", TODAY), TODAY, 5)).toEqual([
      { day: TODAY, kind: "patchStart" },
      { day: ago(-7), kind: "patchChange" },
      { day: ago(-14), kind: "patchChange" },
      { day: ago(-21), kind: "patchRemove" },
      { day: ago(-28), kind: "patchStart" },
    ]);
    expect(nextEvents(using("ring", ago(10)), TODAY, 3)).toEqual([
      { day: ago(-11), kind: "ringOut" },
      { day: ago(-18), kind: "ringIn" },
      { day: ago(-39), kind: "ringOut" },
    ]);
  });

  it("keeps the rhythm months later, and accepts a start in the coming days", () => {
    expect(nextEvents(using("ring", ago(28 * 5 + 21)), TODAY, 1)).toEqual([{ day: TODAY, kind: "ringOut" }]);
    expect(nextEvents(using("ring", ago(-3)), TODAY, 1)).toEqual([{ day: ago(-3), kind: "ringIn" }]);
  });

  it("rings every week for the patch, and on the exact days for the ring", () => {
    expect(reminderPlan(using("patch", ago(3)), TODAY)).toEqual([
      { startDate: ago(-4), frequency: "weekly", kind: "patchDay" },
    ]);
    const ring = reminderPlan(using("ring", ago(3)), TODAY);
    expect(ring.map(({ kind }) => kind)).toEqual(["ringOut", "ringIn", "ringOut", "ringIn"]);
    expect(ring.every(({ frequency }) => frequency === "once")).toBe(true);
  });
});

describe("injection", () => {
  it("is due after twelve weeks, with a word a week before", () => {
    expect(nextEvents(using("injection", TODAY), TODAY, 4)).toEqual([
      { day: ago(-77), kind: "book" },
      { day: ago(-84), kind: "injection" },
    ]);
  });

  it("still protects until fifteen weeks, not beyond", () => {
    expect(lateStatus(using("injection", ago(84)), TODAY)).toBe("ok");
    expect(lateStatus(using("injection", ago(85)), TODAY)).toBe("injectionLate");
    expect(lateStatus(using("injection", ago(105)), TODAY)).toBe("injectionLate");
    expect(lateStatus(using("injection", ago(106)), TODAY)).toBe("injectionExpired");
  });
});

describe("implant and IUD", () => {
  it("gives three years to an implant, unless the doctor gave a date", () => {
    expect(implantDueDate("2027-01-28")).toBe("2030-01-28");
    expect(nextEvents(using("implant", ago(0)), TODAY, 2).at(-1)).toEqual({ day: "2030-01-28", kind: "replace" });
    expect(nextEvents(using("implant", null, "2029-05-02"), TODAY, 2).at(-1)?.day).toBe("2029-05-02");
  });

  it("only uses the date written on the card for an IUD", () => {
    expect(nextEvents(using("copperIud", ago(10)), TODAY, 2)).toEqual([]);
    expect(lateStatus(using("hormonalIud", null, ago(1)), TODAY)).toBe("deviceExpired");
    expect(lateStatus(using("hormonalIud", null, TODAY), TODAY)).toBe("ok");
  });
});

describe("calendar", () => {
  it("shows no fertile day with hormones, and no expected period where there is none", () => {
    const hidden = (check: typeof hidesFertileDays) =>
      CONTRACEPTIVE_METHODS.filter((method) => check({ contraception: using(method, null) }));
    expect(hidden(hidesFertileDays)).toEqual(["pill", "patch", "ring", "injection", "implant", "hormonalIud"]);
    expect(hidden(hidesPeriodForecast)).toEqual(["injection", "implant", "hormonalIud"]);
    expect(hidesFertileDays({ contraception: null })).toBe(false);
  });

  it("asks neither about a late period nor about the menopause when the method stops the periods", () => {
    const settings = {
      ...defaultCycleSettings(),
      onboardingComplete: true,
      lastPeriodStart: ago(400),
      periodHistory: [ago(400)],
    };
    const today = new Date(2027, 0, 28, 12);
    expect(periodDelay(settings, today)).not.toBeNull();
    expect(menopauseSuggestion(settings, ["perimenopause"], today)).toBe(true);
    const withImplant = { ...settings, contraception: using("implant", ago(300)) };
    expect(periodDelay(withImplant, today)).toBeNull();
    expect(menopauseSuggestion(withImplant, ["perimenopause"], today)).toBe(false);
    expect(periodDelay({ ...settings, contraception: using("copperIud", null, ago(-900)) }, today)).not.toBeNull();
  });
});

it("asks for a doctor's advice on oestrogen in the six weeks after a birth", () => {
  expect(tooSoonAfterBirth("patch", ago(41), TODAY)).toBe(true);
  expect(tooSoonAfterBirth("patch", ago(42), TODAY)).toBe(false);
  expect(tooSoonAfterBirth("implant", ago(10), TODAY)).toBe(false);
  expect(tooSoonAfterBirth("pill", null, TODAY)).toBe(false);
});

it("checks the dates before saving", () => {
  expect(draftProblem(using("injection", null), TODAY)).toBe("date");
  expect(draftProblem(using("injection", ago(-1)), TODAY)).toBe("future");
  expect(draftProblem(using("ring", ago(-3)), TODAY)).toBeNull();
  expect(draftProblem(using("copperIud", null), TODAY)).toBe("date");
  expect(draftProblem(using("implant", ago(366 * 7)), TODAY)).toBe("past");
  expect(draftProblem({ ...using("ring", TODAY), time: "25:00" }, TODAY)).toBe("time");
  expect(draftProblem(using("condom", null), TODAY)).toBeNull();
});

it("keeps the method when the app restarts, and reads older data without it", () => {
  const settings = { ...defaultCycleSettings(), contraception: using("ring", TODAY) };
  expect(parseCycleSettings(serializeCycleSettings(settings)).contraception).toEqual(settings.contraception);
  const { contraception: _none, ...older } = settings;
  expect(parseCycleSettings(JSON.stringify({ schemaVersion: 6, data: older })).contraception).toBeNull();
});

it("tells the doctor the method and its dates", () => {
  expect(contraceptionLine({ contraception: using("injection", "2027-01-04") })).toBe(
    "Contraception indiquée par la patiente : Injection trimestrielle, dernière injection le 4 janvier 2027, prochaine le 29 mars 2027",
  );
  expect(contraceptionLine({ contraception: null })).toBeNull();
});

it("has the same sections in every language, and emergency contraception for every method", () => {
  for (const texts of Object.values(CONTRACEPTION_TEXTS)) {
    expect(texts.sections).toHaveLength(CONTRACEPTION_SECTIONS.length);
    expect(texts.warningSigns).toHaveLength(4);
    // The thresholds must not differ from one language to the other.
    const numbers = texts.sections.map(({ body }) => (body.match(/\d+/g) ?? []).sort().join(" "));
    expect(numbers).toEqual(
      CONTRACEPTION_TEXTS.fr.sections.map(({ body }) => (body.match(/\d+/g) ?? []).sort().join(" ")),
    );
  }
  for (const method of CONTRACEPTIVE_METHODS) expect(sectionsFor(method)).toContain("emergency");
});
