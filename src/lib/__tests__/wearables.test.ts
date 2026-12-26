import { addDays, toIsoDate } from "@/src/lib/dates";
import {
  average,
  estimateOvulation,
  lastWeek,
  parseWearableChoice,
  periodsToOffer,
  restingHeartByDay,
  sleepByDay,
  temperatureCurve,
  warmNight,
  type PeriodContext,
} from "@/src/lib/wearables";

const at = (day: string, time: string) => new Date(`${day}T${time}:00`);
const TODAY = "2027-01-28";
const ago = (days: number) => toIsoDate(addDays(TODAY, -days));

describe("sleep", () => {
  it("counts a night on the day of waking up, without the time awake", () => {
    expect(
      sleepByDay([
        { start: at("2027-01-27", "23:00"), end: at("2027-01-27", "23:50") },
        { start: at("2027-01-28", "00:10"), end: at("2027-01-28", "06:00") },
      ]),
    ).toEqual([{ day: "2027-01-28", value: 50 + 350 }]);
  });

  it("counts once a night written by both a watch and a ring", () => {
    const night = { start: at("2027-01-27", "23:00"), end: at("2027-01-28", "06:00") };
    const other = { start: at("2027-01-27", "23:30"), end: at("2027-01-28", "06:30") };
    expect(sleepByDay([night, other, night])).toEqual([{ day: "2027-01-28", value: 450 }]);
  });

  it("adds a nap, and the sleep after suhoor, to the same day", () => {
    expect(
      sleepByDay([
        { start: at("2027-02-19", "23:00"), end: at("2027-02-20", "04:00") },
        { start: at("2027-02-20", "06:30"), end: at("2027-02-20", "08:30") },
        { start: at("2027-02-20", "14:00"), end: at("2027-02-20", "14:30") },
      ]),
    ).toEqual([{ day: "2027-02-20", value: 450 }]);
  });

  it("ignores empty or reversed samples", () => {
    expect(sleepByDay([{ start: at(TODAY, "06:00"), end: at(TODAY, "06:00") }])).toEqual([]);
    expect(sleepByDay([{ start: at(TODAY, "07:00"), end: at(TODAY, "06:00") }])).toEqual([]);
  });
});

describe("temperature", () => {
  const nights = (values: number[], relative = false) =>
    values.map((celsius, index) => ({ at: at(ago(index), "06:00"), celsius, relative }));

  it("waits for seven nights", () => {
    expect(temperatureCurve(nights([35, 35, 35, 35, 35, 35]))).toEqual({ nights: [], known: 6 });
  });

  it("shows the difference from her own usual temperature", () => {
    const { nights: curve } = temperatureCurve(nights([35.4, 35.4, 35.1, 35.1, 35.1, 35.1, 35]));
    expect(curve.map(({ value }) => value)).toEqual([-0.1, 0, 0, 0, 0, 0.3, 0.3]);
  });

  it("never mixes degrees with differences", () => {
    const curve = temperatureCurve([
      ...nights([0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], true),
      ...nights([35, 35, 35]),
    ]);
    expect(curve.known).toBe(8);
    expect(Math.max(...curve.nights.map(({ value }) => value))).toBe(0.1);
  });

  it("ignores impossible values (watch left on a table)", () => {
    expect(temperatureCurve(nights([21, 22, 35, 50])).known).toBe(1);
  });
});

it("averages the resting heart rate of a day and ignores impossible values", () => {
  const beat = (time: string, bpm: number) => ({ at: at(TODAY, time), bpm });
  expect(restingHeartByDay([beat("06:00", 60), beat("20:00", 65), beat("21:00", 0), beat("22:00", 900)])).toEqual([
    { day: TODAY, value: 63 },
  ]);
});

it("keeps days without a measurement empty, never zero", () => {
  const week = lastWeek([{ day: TODAY, value: 400 }], TODAY);
  expect(week).toHaveLength(7);
  expect(week[0]).toEqual({ day: ago(6), value: null });
  expect(average(week)).toBe(400);
  expect(average(lastWeek([], TODAY))).toBeNull();
});

describe("periods noted in another app", () => {
  const context: PeriodContext = {
    careMode: "cycle",
    menopause: false,
    periodHistory: [ago(33)],
    pregnancyOver: null,
    ignored: [],
    today: TODAY,
  };
  const bleeding = [ago(2), ago(3), ago(4), ago(5)];

  it("offers the first day only", () => {
    expect(periodsToOffer(bleeding, context)).toEqual([ago(5)]);
  });

  it("offers nothing already known or declined", () => {
    expect(periodsToOffer(bleeding, { ...context, periodHistory: [ago(6)] })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, ignored: [ago(5)] })).toEqual([]);
  });

  it("offers nothing when bleeding has another meaning", () => {
    expect(periodsToOffer(bleeding, { ...context, careMode: "pregnancy" })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, careMode: "pma" })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, menopause: true })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, periodHistory: [ago(400)] })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, pregnancyOver: ago(20) })).toEqual([]);
    expect(periodsToOffer(bleeding, { ...context, pregnancyOver: ago(60) })).toEqual([ago(5)]);
  });

  it("does not take the edge of the readable history for a first day", () => {
    expect(periodsToOffer([ago(30), ago(29), ago(28)], { ...context, periodHistory: [] })).toEqual([]);
  });

  it("ignores dates in the future", () => {
    expect(periodsToOffer([ago(-2)], { ...context, periodHistory: [] })).toEqual([]);
  });
});

it("reads the saved choice, and stays disconnected when it is damaged", () => {
  expect(parseWearableChoice(null)).toEqual({ connected: false, ignoredPeriods: [] });
  expect(parseWearableChoice("{")).toEqual({ connected: false, ignoredPeriods: [] });
  expect(parseWearableChoice('{"connected":true,"ignoredPeriods":["2027-01-01",3,"x"]}')).toEqual({
    connected: true,
    ignoredPeriods: ["2027-01-01"],
  });
});

describe("ovulation, estimated afterwards", () => {
  /** Nights ending today, oldest first. */
  const curve = (values: (number | null)[]) =>
    values.flatMap((value, index) => (value === null ? [] : [{ day: ago(values.length - 1 - index), value }]));
  const LOW = [0, 0.05, -0.05, 0, 0.05, -0.05, 0, 0.05];
  const none = { periodHistory: [] };

  it("gives a range around the night before a lasting rise", () => {
    const estimate = estimateOvulation(curve([...LOW, 0.3, 0.35, 0.3, 0.3, 0.35]), none);
    expect(estimate).toMatchObject({ riseFrom: ago(4), from: ago(7), to: ago(3) });
    expect(estimate!.rise).toBeGreaterThanOrEqual(0.3);
  });

  it("stays silent while the third warm night is missing", () => {
    expect(estimateOvulation(curve([...LOW, 0.3, 0.35]), none)).toBeNull();
  });

  it("stays silent without a clear and lasting rise", () => {
    expect(estimateOvulation(curve([...LOW, ...LOW]), none)).toBeNull();
    expect(estimateOvulation(curve([...LOW, 0.1, 0.1, 0.15, 0.1]), none)).toBeNull();
    expect(estimateOvulation(curve([...LOW, 0.3, 0.3, 0.3, 0, 0, 0]), none)).toBeNull();
  });

  it("does not take a feverish peak for an ovulation", () => {
    expect(estimateOvulation(curve([...LOW, 0.8, 1.6, 0.9]), none)).toBeNull();
  });

  it("stays silent when the nights are irregular", () => {
    expect(estimateOvulation(curve([0.3, -0.3, 0.2, -0.2, 0.3, -0.3, 0.4, 0.2, 0.5]), none)).toBeNull();
  });

  it("keeps the estimate when the next period has just started", () => {
    const nights = curve([...LOW, 0.3, 0.35, 0.3]);
    expect(estimateOvulation(nights, { periodHistory: [TODAY, ago(16)] })).not.toBeNull();
  });

  it("needs nights without gaps around the rise", () => {
    expect(estimateOvulation(curve([...LOW, 0.3, null, 0.3, 0.3]), none)).toBeNull();
    expect(estimateOvulation(curve([0, 0, 0, null, null, null, 0, 0, 0, 0.3, 0.3, 0.3]), none)).toBeNull();
  });

  it("needs the eighth day of the cycle", () => {
    const nights = curve([...LOW, 0.3, 0.35, 0.3]);
    expect(estimateOvulation(nights, { periodHistory: [ago(14)] })).not.toBeNull();
    expect(estimateOvulation(nights, { periodHistory: [ago(6)] })).toBeNull();
  });
});

it("points out a much warmer night, only while it is recent", () => {
  expect(warmNight([{ day: TODAY, value: 1.2 }], TODAY)?.value).toBe(1.2);
  expect(warmNight([{ day: ago(1), value: 1 }], TODAY)).not.toBeNull();
  expect(warmNight([{ day: ago(2), value: 1.5 }], TODAY)).toBeNull();
  expect(warmNight([{ day: TODAY, value: 0.4 }], TODAY)).toBeNull();
  expect(warmNight([], TODAY)).toBeNull();
});
