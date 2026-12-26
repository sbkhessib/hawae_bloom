import { upcomingAppointments } from "@/src/lib/appointments";
import { deliveryLandmark, pregnancyProgress, type PregnancySituation } from "@/src/lib/care-timeline";
import { contraceptionLine } from "@/src/lib/contraception";
import { cycleStats } from "@/src/lib/cycle-history";
import { fromIsoDate } from "@/src/lib/dates";
import { frenchSymptomLabel } from "@/src/data/symptoms";
import { formatGlucose } from "@/src/lib/measurement-alerts";
import { bloodType, recordState } from "@/src/lib/record";
import { shareReport } from "@/src/lib/share-report";
import type { CycleSettings } from "@/src/state/cycle-context";
import { associatedSymptomLabels } from "@/src/lib/symptom-entry";
import type { PatientData } from "@/src/types/patient";

const CARE_MODE_LABELS: Record<CycleSettings["careMode"], string> = {
  cycle: "Cycle & gynécologie",
  pregnancy: "Grossesse",
  pma: "Parcours PMA",
};

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
}

/** The report is written in French for the doctor, whatever the language of the app. */
const SITUATION_LABELS: Record<PregnancySituation, string> = {
  standard: "Sans complication indiquée",
  gdm: "Diabète gestationnel équilibré, sans retentissement",
  gdm_impact: "Diabète gestationnel avec retentissement",
  diabetes: "Diabète antérieur à la grossesse",
  hypertension: "HTA gravidique",
  hypertension_chronic: "HTA chronique",
  sga: "Petit pour l’âge gestationnel",
  fgr: "Retard de croissance sévère",
  twins_dc: "Grossesse gémellaire bichoriale",
  twins_mc: "Grossesse gémellaire monochoriale biamniotique",
  twins_ma: "Grossesse gémellaire monoamniotique",
};

const DATING_LABELS: Record<CycleSettings["pregnancyDatingSource"], string> = {
  lmp: "d’après les dernières règles",
  clinician: "d’après le terme donné par l’équipe de soins",
  transfer: "d’après le transfert ou l’insémination",
};

const frenchDate = (value: string | Date) =>
  (typeof value === "string" ? fromIsoDate(value) : value).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const amenorrhoea = (days: number) => `${Math.floor(days / 7)} SA${days % 7 ? ` + ${days % 7} j` : ""}`;

/** Only periods she recorded: the settings hold default values that nobody entered. */
export function periodLines(settings: CycleSettings): string[] {
  const dates = [...settings.periodHistory].sort((a, b) => b.localeCompare(a));
  if (!dates.length) return ["Aucune date de règles notée"];
  const stats = cycleStats(dates);
  return [
    `Dernières règles notées : ${frenchDate(dates[0]!)}`,
    stats.averageLength === null
      ? "Durée des cycles : pas assez de dates pour une moyenne"
      : `Durée moyenne des cycles : ${stats.averageLength} jours (${stats.lengths.length} derniers cycles, écart de ${stats.variation} j)`,
    ...(dates.length > 1 ? [`Débuts précédents : ${dates.slice(1, 12).map(frenchDate).join(" ; ")}`] : []),
  ];
}

/** Empty when there is neither an ongoing pregnancy nor a birth to report. */
export function pregnancyLines(settings: CycleSettings, today = new Date()): string[] {
  const lines: string[] = [];
  if (settings.careMode === "pregnancy") {
    const lmp = settings.pregnancyLastPeriodStart;
    if (!lmp) lines.push("Grossesse non datée dans l’application");
    else {
      const progress = pregnancyProgress(lmp, today);
      const landmark = deliveryLandmark(lmp, settings.pregnancySituation);
      if (progress.beyondTerm) lines.push("Datation à vérifier : plus de 42 SA + 6 j");
      else lines.push(`Âge gestationnel : ${amenorrhoea(progress.gestationalDays)} au ${frenchDate(today)}`);
      lines.push(`Datation : ${DATING_LABELS[settings.pregnancyDatingSource]}`);
      if (settings.pregnancyDatingSource === "lmp")
        lines.push(`Premier jour des dernières règles : ${frenchDate(lmp)}`);
      lines.push(`Terme (41 SA) : ${frenchDate(progress.estimatedDueDate)}`);
      if (settings.pregnancySituation !== "standard") {
        lines.push(`Situation indiquée par la patiente : ${SITUATION_LABELS[settings.pregnancySituation]}`);
        const range =
          landmark.fromDays === landmark.toDays
            ? `${amenorrhoea(landmark.fromDays)}, le ${frenchDate(landmark.from)}`
            : `${amenorrhoea(landmark.fromDays)} à ${amenorrhoea(landmark.toDays)}, du ${frenchDate(landmark.from)} au ${frenchDate(landmark.to)}`;
        lines.push(`Repère de naissance de l’application : ${range}`);
      }
    }
  }
  if (settings.deliveredAt) lines.push(`Dernier accouchement noté : ${frenchDate(settings.deliveredAt)}`);
  return lines;
}

const RECORD_LABELS = { allergies: "Allergies", history: "Antécédents", currentTreatments: "Traitements actuels" };

/** What she wrote in "Mon dossier". Empty when she filled nothing in. */
export function recordLines(record: PatientData["record"]): string[] {
  const blood = bloodType(record);
  const lines = blood ? [`Groupe sanguin (indiqué par la patiente, à vérifier) : ${blood}`] : [];
  for (const key of ["allergies", "history", "currentTreatments"] as const) {
    const state = recordState(record[key]);
    if (state.kind === "items") lines.push(`${RECORD_LABELS[key]} : ${state.items.join(" ; ")}`);
    if (state.kind === "none") lines.push(`${RECORD_LABELS[key]} : aucun à la connaissance de la patiente`);
  }
  return lines;
}

const list = (lines: string[]) => `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;

/** Builds the HTML of the follow-up report (shared by the PDF export and the web print view). */
export function buildFollowUpHtml(settings: CycleSettings, data: PatientData): string {
  const rows = data.measurements
    .map((item) => {
      const hormones = [
        item.lhMiUml !== undefined ? `LH ${item.lhMiUml} mUI/mL` : "",
        item.fshMiUml !== undefined ? `FSH ${item.fshMiUml} mUI/mL` : "",
        item.progesteroneNgMl !== undefined ? `Progestérone ${item.progesteroneNgMl} ng/mL` : "",
        item.estradiolPgMl !== undefined ? `Œstradiol ${item.estradiolPgMl} pg/mL` : "",
        item.prolactinNgMl !== undefined ? `Prolactinémie ${item.prolactinNgMl} ng/mL` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const glucoseContext =
        item.glucoseTiming === "fasting"
          ? "à jeun"
          : item.glucoseTiming === "1h"
            ? "à 1 h"
            : item.glucoseTiming === "2h"
              ? "à 2 h"
              : "autre";
      return `<tr><td>${new Date(item.measuredAt).toLocaleDateString("fr-FR")}</td><td>${item.weightKg ?? "—"}</td><td>${item.systolic && item.diastolic ? `${item.systolic}/${item.diastolic}` : "—"}</td><td>${item.glucoseMgDl !== undefined ? `${formatGlucose(item.glucoseMgDl)} (${glucoseContext})` : "—"}</td><td>${hormones || "—"}</td></tr>`;
    })
    .join("");
  const symptoms = data.symptoms
    .slice(0, 20)
    .map(
      (item) =>
        `<li><strong>${escapeHtml(frenchSymptomLabel(item.symptom))}</strong> · ${item.severity}/10 · ${new Date(item.createdAt).toLocaleDateString("fr-FR")}${item.associatedSymptoms?.length ? ` · Associé à : ${escapeHtml(associatedSymptomLabels({ ...item, associatedSymptoms: item.associatedSymptoms.map(frenchSymptomLabel) }).join(", "))}` : ""}${item.notes ? ` — ${escapeHtml(item.notes)}` : ""}</li>`,
    )
    .join("");
  const appointments = upcomingAppointments(data.appointments, new Date())
    .map((item) => `<li>${escapeHtml(item.doctorName)} · ${new Date(item.startsAt).toLocaleString("fr-FR")}</li>`)
    .join("");
  const pregnancy = pregnancyLines(settings);
  const record = recordLines(data.record);
  const contraception = contraceptionLine(settings);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial;color:#193B3B;padding:28px}h1{color:#0A5C5C}h2{color:#A94866;margin-top:28px}.badge{display:inline-block;background:#F9E8ED;padding:7px 12px;border-radius:12px}table{width:100%;border-collapse:collapse;font-size:10px}td,th{border-bottom:1px solid #E5ECE9;padding:7px;text-align:left;vertical-align:top}li{margin:7px 0}.notice{margin-top:30px;padding:12px;background:#EFF8F6;font-size:11px}</style></head><body><h1>HawaeMD · Export du suivi</h1><p>Généré le ${escapeHtml(new Date().toLocaleString("fr-FR"))}</p><p>Patiente : <strong>${escapeHtml(settings.firstName || "Non renseigné")}</strong></p><p class="badge">Mode : ${escapeHtml(CARE_MODE_LABELS[settings.careMode])}</p>${record.length ? `<h2>Dossier rempli par la patiente</h2>${list(record)}` : ""}${pregnancy.length ? `<h2>Grossesse</h2>${list(pregnancy)}` : ""}<h2>Règles et cycles</h2>${list([...(contraception ? [contraception] : []), ...periodLines(settings)])}<h2>Mesures</h2><table><thead><tr><th>Date</th><th>Poids (kg)</th><th>Tension (mmHg)</th><th>Glycémie</th><th>Bilan hormonal</th></tr></thead><tbody>${rows || "<tr><td colspan='5'>Aucune mesure</td></tr>"}</tbody></table><h2>Symptômes récents</h2><ul>${symptoms || "<li>Aucune entrée</li>"}</ul><h2>Rendez-vous à venir</h2><ul>${appointments || "<li>Aucun rendez-vous</li>"}</ul><p class="notice">Document généré par la patiente. Ces informations ne remplacent pas le dossier médical ni l’avis d’un professionnel de santé.</p></body></html>`;
  return html;
}

export async function exportFollowUpPdf(settings: CycleSettings, data: PatientData): Promise<void> {
  await shareReport(buildFollowUpHtml(settings, data), "Exporter mon suivi HawaeMD");
}
