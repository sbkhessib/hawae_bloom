import { addDays, toIsoDate } from "@/src/lib/dates";
import { buildWearableReportHtml, type WearableReport } from "@/src/lib/wearable-report";

jest.mock("expo-print", () => ({}));
jest.mock("expo-sharing", () => ({}));

const TODAY = "2027-01-28";
const ago = (days: number) => toIsoDate(addDays(TODAY, -days));
const report: WearableReport = {
  firstName: "Nour <b>",
  careMode: "cycle",
  today: TODAY,
  source: "apple",
  sleep: [
    { day: ago(1), value: 420 },
    { day: TODAY, value: 480 },
  ],
  temperature: [
    { day: ago(1), value: 0.3 },
    { day: TODAY, value: 1.2 },
  ],
  heart: [{ day: TODAY, value: 64 }],
  steps: [
    { day: ago(1), value: 6000 },
    { day: TODAY, value: 100 },
  ],
  periodHistory: [ago(20), ago(90)],
  contraception: "Contraception indiquée par la patiente : Préservatif",
  ovulation: { riseFrom: ago(4), rise: 0.31, from: ago(7), to: ago(3) },
};

it("sums up the measurements for the doctor, in French", () => {
  const html = buildWearableReportHtml(report);
  expect(html).toContain("Nour &lt;b&gt;");
  expect(html).toContain("7 h 30 en moyenne (de 7 h 00 à 8 h 00), sur 2 jours");
  expect(html).toContain("Ovulation estimée après coup entre le 21 janvier 2027 et le 25 janvier 2027");
  expect(html).toContain("28 janvier 2027 (+1,2 °C)");
  expect(html).toContain("ne sert pas de contraception");
  // The period of 90 days ago is outside the report.
  expect(html).toContain("8 janvier 2027");
  expect(html).not.toContain(" octobre 2026");
});

it("leaves the unfinished day out of the average steps", () => {
  expect(buildWearableReportHtml(report)).toMatch(/6\s000 pas en moyenne/);
});

it("never concludes from the absence of a rise", () => {
  expect(buildWearableReportHtml({ ...report, ovulation: null })).toContain(
    "cela ne permet pas de conclure à une absence d’ovulation",
  );
});

it("has no temperature nor period section in pregnancy", () => {
  const html = buildWearableReportHtml({ ...report, careMode: "pregnancy", temperature: [], ovulation: null });
  expect(html).not.toContain("Température de la nuit");
  expect(html).not.toContain("Débuts de règles");
  expect(html).toContain("Grossesse");
});
