import { addDays, daysBetween, fromIsoDate, toIsoDate } from "@/src/lib/dates";
import { escapeHtml } from "@/src/lib/pdf-export";
import { WARM_NIGHT, WINDOW_DAYS, type DayValue, type OvulationEstimate } from "@/src/lib/wearables";

export type WearableReport = {
  firstName: string;
  careMode: "cycle" | "pregnancy" | "pma";
  today: string;
  source: "apple" | "android" | "example";
  sleep: DayValue[];
  /** Differences from her usual temperature; empty when it is not shown in the app either. */
  temperature: DayValue[];
  heart: DayValue[];
  steps: DayValue[];
  periodHistory: string[];
  ovulation: OvulationEstimate | null;
  /** Ready-made line (contraceptionLine), or null. */
  contraception: string | null;
};

const SOURCES: Record<WearableReport["source"], string> = {
  apple: "Apple Santé",
  android: "Santé Connect (Android)",
  example: "Valeurs inventées (aperçu)",
};
const MODES: Record<WearableReport["careMode"], string> = {
  cycle: "Cycle et gynécologie",
  pregnancy: "Grossesse",
  pma: "Parcours PMA",
};

const day = (iso: string) => fromIsoDate(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
const longDay = (iso: string) =>
  fromIsoDate(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const number = (value: number, digits = 0) =>
  value.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = (value: number) => {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${number(Math.abs(rounded), 1)}`;
};
const duration = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;

/** Average, lowest, highest and how many days they rest on. */
function summary(values: DayValue[], format: (value: number) => string, unit: string): string {
  if (!values.length) return "Aucune mesure";
  const numbers = values.map(({ value }) => value);
  const mean = Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
  return `${format(mean)}${unit} en moyenne (de ${format(Math.min(...numbers))} à ${format(Math.max(...numbers))}), sur ${numbers.length} jour${numbers.length > 1 ? "s" : ""}`;
}

/** The curve as a drawing, so that it prints without any library. */
function temperatureSvg(nights: DayValue[], periods: string[], today: string): string {
  const width = 640;
  const middle = 75;
  const step = width / WINDOW_DAYS;
  const range = Math.max(0.4, ...nights.map(({ value }) => Math.abs(value)));
  const x = (iso: string) => (WINDOW_DAYS - 1 - daysBetween(fromIsoDate(iso), fromIsoDate(today))) * step;
  const inWindow = (iso: string) => x(iso) >= 0 && iso <= today;
  const bars = nights
    .filter((night) => inWindow(night.day))
    .map(({ day: iso, value }) => {
      const height = Math.max(1.5, (Math.abs(value) / range) * 58);
      return `<rect x="${(x(iso) + 2).toFixed(1)}" y="${(value >= 0 ? middle - height : middle).toFixed(1)}" width="${(step - 4).toFixed(1)}" height="${height.toFixed(1)}" rx="2" fill="${value >= 0 ? "#D87992" : "#0A5C5C"}"/>`;
    })
    .join("");
  const marks = periods
    .filter(inWindow)
    .map(
      (iso) =>
        `<text x="${(x(iso) + step / 2).toFixed(1)}" y="152" font-size="11" text-anchor="middle" fill="#A94866">R</text>`,
    )
    .join("");
  const first = toIsoDate(addDays(today, 1 - WINDOW_DAYS));
  return `<svg viewBox="0 0 ${width} 172" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="Arial"><text x="0" y="11" font-size="10" fill="#566B6B">${signed(range)} °C</text><text x="0" y="142" font-size="10" fill="#566B6B">${signed(-range)} °C</text><line x1="0" x2="${width}" y1="${middle}" y2="${middle}" stroke="#566B6B" stroke-width="1"/>${bars}${marks}<text x="0" y="168" font-size="10" fill="#566B6B">${day(first)}</text><text x="${width}" y="168" font-size="10" text-anchor="end" fill="#566B6B">${day(today)}</text></svg>`;
}

/**
 * Summary of her watch or ring for the doctor, in French whatever the language
 * of the app. It gives the values and how reliable they are, no diagnosis.
 */
export function buildWearableReportHtml(report: WearableReport): string {
  const { temperature, ovulation, today } = report;
  const warm = temperature.filter(({ value }) => value >= WARM_NIGHT);
  const from = toIsoDate(addDays(today, -WINDOW_DAYS));
  const periods = report.periodHistory.filter((iso) => iso >= from && iso <= today).sort();
  const rows: [string, string][] = [
    ["Sommeil", summary(report.sleep, duration, "")],
    ["Cœur au repos", summary(report.heart, (value) => number(value), " bat/min")],
    // Today is not over: it would pull the average down.
    [
      "Pas",
      summary(
        report.steps.filter((item) => item.day !== today),
        (value) => number(value),
        " pas",
      ),
    ],
  ];
  if (report.careMode === "cycle")
    rows.push(["Débuts de règles notés", periods.length ? periods.map(longDay).join(" ; ") : "Aucun sur la période"]);
  const values = new Map<string, string[]>();
  const put = (items: DayValue[], column: number, format: (value: number) => string) =>
    items.forEach((item) => {
      const cells = values.get(item.day) ?? ["—", "—", "—", "—"];
      cells[column] = format(item.value);
      values.set(item.day, cells);
    });
  put(report.sleep, 0, duration);
  put(temperature, 1, signed);
  put(report.heart, 2, (value) => number(value));
  put(report.steps, 3, (value) => number(value));
  const details = [...values]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([iso, cells]) => `<tr><td>${day(iso)}</td>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("");
  const temperatureSection = temperature.length
    ? `<h2>Température de la nuit</h2><p>Écart avec la température cutanée habituelle de la patiente (médiane de ${temperature.length} nuits). « R » : début de règles.</p>${temperatureSvg(temperature, periods, today)}<ul><li>${
        ovulation
          ? `Hausse durable à partir du ${longDay(ovulation.riseFrom)} (${signed(ovulation.rise)} °C). Ovulation estimée après coup entre le ${longDay(ovulation.from)} et le ${longDay(ovulation.to)}, à confirmer.`
          : "Pas de hausse durable reconnue sur la période : cela ne permet pas de conclure à une absence d’ovulation."
      }</li><li>${
        warm.length
          ? `Nuits nettement plus chaudes (+${number(WARM_NIGHT, 1)} °C ou plus) : ${warm.map((item) => `${longDay(item.day)} (${signed(item.value)} °C)`).join(" ; ")}. Fièvre non mesurée.`
          : `Aucune nuit à +${number(WARM_NIGHT, 1)} °C ou plus.`
      }</li></ul>`
    : "";
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Hawae Bloom</title><style>body{font-family:Arial;color:#193B3B;padding:28px}h1{color:#0A5C5C;font-size:22px}h2{color:#A94866;margin-top:24px;font-size:16px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{border-bottom:1px solid #E5ECE9;padding:6px;text-align:left;vertical-align:top}tr{page-break-inside:avoid}.summary td:first-child{font-weight:bold;width:32%}p,li{font-size:12px;line-height:1.5}.notice{margin-top:24px;padding:12px;background:#EFF8F6;font-size:11px}</style></head><body><h1>Hawae Bloom · Mesures de montre ou de bague</h1><p>Patiente : <strong>${escapeHtml(report.firstName || "Non renseigné")}</strong> · ${MODES[report.careMode]} · ${WINDOW_DAYS} derniers jours, au ${longDay(today)}<br>Source : ${SOURCES[report.source]}${report.contraception ? `<br>${escapeHtml(report.contraception)}` : ""}</p><h2>En bref</h2><table class="summary">${rows.map(([label, value]) => `<tr><td>${label}</td><td>${value}</td></tr>`).join("")}</table>${temperatureSection}<h2>Jour par jour</h2><table><thead><tr><th>Date</th><th>Sommeil</th><th>Écart de température (°C)</th><th>Cœur au repos (bat/min)</th><th>Pas</th></tr></thead><tbody>${details || "<tr><td colspan='5'>Aucune mesure</td></tr>"}</tbody></table><p class="notice">Document partagé par la patiente. Mesures d’un appareil de bien-être grand public, non contrôlées. L’estimation de l’ovulation vient d’une règle simple appliquée à la température cutanée : elle ne remplace ni un dosage ni une échographie, et ne sert pas de contraception.</p></body></html>`;
}
