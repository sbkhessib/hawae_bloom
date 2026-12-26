import { z } from "zod";
import { addDays, toIsoDate } from "@/src/lib/dates";
import { PREGNANCY_SITUATIONS } from "@/src/lib/care-timeline";
import { CONTRACEPTIVE_METHODS } from "@/src/lib/contraception";
import type { CycleSettings } from "@/src/state/cycle-context";
import type { DailyReminder, PatientData } from "@/src/types/patient";

/**
 * Versioned, validated persistence for the data stored on the phone.
 *
 * Stored format: `{ "schemaVersion": N, "data": … }`. Version 0.1.0 of the app
 * wrote the bare object, which is read as version 1 and migrated.
 *
 * Reading never "repairs" invalid data by dropping it: if validation fails the
 * caller gets an error and must not persist anything (see StorageGate), so the
 * raw value stays on the phone untouched.
 */
export const CYCLE_SCHEMA_VERSION = 6;
export const PATIENT_SCHEMA_VERSION = 2;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)), "Invalid date-time");

// ---------------------------------------------------------------------------
// Cycle settings
// ---------------------------------------------------------------------------

export function defaultCycleSettings(today = new Date()): CycleSettings {
  const iso = toIsoDate(today);
  return {
    firstName: "",
    onboardingComplete: false,
    careMode: "cycle",
    lastPeriodStart: iso,
    periodHistory: [],
    cycleLength: 28,
    periodLength: 5,
    pregnancyLastPeriodStart: null,
    pregnancyDatingSource: "lmp",
    pregnancySituation: "standard",
    deliveredAt: null,
    pregnancyEndedAt: null,
    contraception: null,
    latePeriodPrompt: null,
    latePeriodSnoozedUntil: null,
    pmaResultAnsweredFor: null,
    menopauseSuggestionDismissed: false,
    pregnancyTrimester: 1,
    pmaStage: 1,
    pmaTimelineEnabled: false,
    pmaProtocolType: "fiv",
    pmaTreatmentStart: iso,
    pmaProcedureDate: iso,
    pmaResultDate: iso,
  };
}

const cycleSettingsSchema = z.object({
  firstName: z.string().optional(),
  onboardingComplete: z.boolean().optional(),
  careMode: z.enum(["cycle", "pregnancy", "pma"]).optional(),
  lastPeriodStart: isoDate.optional(),
  periodHistory: z.array(isoDate).optional(),
  cycleLength: z.number().finite().optional(),
  periodLength: z.number().finite().optional(),
  pregnancyLastPeriodStart: isoDate.nullable().optional(),
  pregnancyDatingSource: z.enum(["lmp", "clinician", "transfer"]).optional(),
  pregnancySituation: z.enum(PREGNANCY_SITUATIONS).optional(),
  deliveredAt: isoDate.nullable().optional(),
  pregnancyEndedAt: isoDate.nullable().optional(),
  contraception: z
    .object({
      method: z.enum(CONTRACEPTIVE_METHODS),
      startedOn: isoDate.nullable(),
      dueOn: isoDate.nullable(),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      reminderIds: z.array(z.string()),
    })
    .nullable()
    .optional(),
  latePeriodPrompt: z.boolean().nullable().optional(),
  latePeriodSnoozedUntil: isoDate.nullable().optional(),
  pmaResultAnsweredFor: isoDate.nullable().optional(),
  menopauseSuggestionDismissed: z.boolean().optional(),
  pmaTimelineEnabled: z.boolean().optional(),
  pmaProtocolType: z.enum(["fiv", "tec", "iiu"]).optional(),
  pmaTreatmentStart: isoDate.optional(),
  pmaProcedureDate: isoDate.optional(),
  pmaResultDate: isoDate.optional(),
});

type StoredCycleSettings = z.infer<typeof cycleSettingsSchema>;

const cycleMigrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 → v2: the pregnancy gets its own last-menstrual-period date. Before, the
  // cycle's last period was reused for pregnancy dating (and vice versa).
  1: (data) => ({
    ...data,
    pregnancyLastPeriodStart:
      data.careMode === "pregnancy" && typeof data.lastPeriodStart === "string" ? data.lastPeriodStart : null,
  }),
  // v2 → v3: keep a history of period starts so the cycle length is learned.
  // Only a period actually entered (cycle mode, onboarding done) seeds it.
  2: (data) => ({
    ...data,
    periodHistory:
      data.careMode === "cycle" && data.onboardingComplete === true && typeof data.lastPeriodStart === "string"
        ? [data.lastPeriodStart]
        : [],
  }),
  // v3 → v4: pregnancy dating source (LMP or care-team confirmed) and the postpartum transition date.
  3: (data) => ({ pregnancyDatingSource: "lmp", deliveredAt: null, ...data }),
  // v4 → v5: the term moves from 40 SA (280 days) to 41 SA (287 days). A due date
  // given by the care team was turned into a last period 280 days earlier: keep
  // that due date (what the patient entered) by moving the derived date 7 days later.
  4: (data) =>
    data.pregnancyDatingSource === "clinician" && typeof data.pregnancyLastPeriodStart === "string"
      ? { ...data, pregnancyLastPeriodStart: toIsoDate(addDays(data.pregnancyLastPeriodStart, 7)) }
      : data,
  // v5 → v6: gestational diabetes is described by its repercussion, no longer by its
  // treatment. The landmark already shown (40 or 39 SA) stays the same.
  5: (data) => ({
    ...data,
    pregnancySituation:
      { gdm_diet: "gdm", gdm_insulin: "gdm_impact" }[String(data.pregnancySituation)] ?? data.pregnancySituation,
  }),
};

// ---------------------------------------------------------------------------
// Patient data
// ---------------------------------------------------------------------------

export function defaultPatientData(): PatientData {
  return {
    appointments: [],
    reminders: [],
    symptoms: [],
    measurements: [],
    messages: [],
    attachments: [],
    consent: { careTeam: false, documents: false, measurements: false, symptoms: false, updatedAt: null },
    record: {
      bloodType: "Non renseigné",
      allergies: ["Non renseignées"],
      history: ["Non renseignés"],
      currentTreatments: ["Non renseignés"],
    },
    notificationsEnabled: false,
    notificationDetails: false,
  };
}

const appointmentSchema = z.object({
  id: z.string(),
  doctorName: z.string(),
  specialty: z.string(),
  clinic: z.string(),
  startsAt: dateTime,
  status: z.enum(["upcoming", "completed", "cancelled"]),
  notificationId: z.string().optional(),
});

const reminderSchema = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string().optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  type: z.enum(["appointment", "medication", "ultrasound", "lab", "custom"]),
  frequency: z.enum(["once", "daily", "weekly", "monthly"]),
  startDate: isoDate,
  enabled: z.boolean(),
  lastCompletedDate: isoDate.optional(),
  notificationId: z.string().optional(),
});

const symptomSchema = z.object({
  id: z.string(),
  createdAt: dateTime,
  symptom: z.string(),
  severity: z.number().min(0).max(10),
  notes: z.string(),
  duration: z.string().optional(),
  careContext: z.string().optional(),
  guidance: z.string().optional(),
  associatedSymptoms: z.array(z.string()).optional(),
  associatedSeverities: z.array(z.number().min(0).max(10)).optional(),
  alertReasons: z.array(z.string()).optional(),
  alertLevel: z.enum(["none", "contact", "urgent"]),
});

const optionalNumber = z.number().finite().optional();
const measurementSchema = z.object({
  id: z.string(),
  measuredAt: dateTime,
  weightKg: optionalNumber,
  systolic: optionalNumber,
  diastolic: optionalNumber,
  glucoseMgDl: optionalNumber,
  glucoseTiming: z.enum(["fasting", "1h", "2h", "other"]).optional(),
  lhMiUml: optionalNumber,
  fshMiUml: optionalNumber,
  progesteroneNgMl: optionalNumber,
  estradiolPgMl: optionalNumber,
  prolactinNgMl: optionalNumber,
});

const patientDataSchema = z.object({
  appointments: z.array(appointmentSchema),
  reminders: z.array(reminderSchema),
  symptoms: z.array(symptomSchema),
  measurements: z.array(measurementSchema),
  messages: z.array(
    z.object({ id: z.string(), body: z.string(), sentAt: dateTime, sender: z.enum(["patient", "care-team"]) }),
  ),
  attachments: z.array(
    z.object({ id: z.string(), name: z.string(), uri: z.string(), mimeType: z.string().optional(), addedAt: dateTime }),
  ),
  consent: z.object({
    careTeam: z.boolean(),
    documents: z.boolean(),
    measurements: z.boolean(),
    symptoms: z.boolean(),
    updatedAt: dateTime.nullable(),
  }),
  record: z.object({
    bloodType: z.string(),
    allergies: z.array(z.string()),
    history: z.array(z.string()),
    currentTreatments: z.array(z.string()),
  }),
  notificationsEnabled: z.boolean(),
  notificationDetails: z.boolean(),
});

// Demo entries shipped by version 0.1.0 and stored as if they were the
// patient's own data.
const LEGACY_DEMO_IDS = new Set(["appointment-initial", "measure-1", "measure-2", "measure-3", "message-welcome"]);
const LEGACY_DEMO_RECORD_VALUES = new Set([
  "Aucune allergie connue",
  "Dossier médical synchronisé avec HawaeMD",
  "Aucun traitement renseigné",
]);

type LegacyReminder = Partial<DailyReminder> & {
  kind?: "treatment" | "appointment" | "wellbeing";
  completed?: boolean;
};

function migrateLegacyReminder(reminder: LegacyReminder): Partial<DailyReminder> {
  const { kind, completed: _completed, ...rest } = reminder;
  const legacyType = kind === "treatment" ? "medication" : kind === "appointment" ? "appointment" : "custom";
  return {
    ...rest,
    type: rest.type ?? legacyType,
    frequency: rest.frequency ?? "daily",
    startDate: rest.startDate ?? toIsoDate(new Date()),
    enabled: rest.enabled ?? true,
  };
}

const patientMigrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 → v2: drop the 0.1.0 demo entries, migrate legacy reminders, add the
  // lock-screen privacy setting (details hidden by default).
  1: (data) => {
    const withoutDemo = (value: unknown) =>
      Array.isArray(value) ? value.filter((item: { id?: unknown }) => !LEGACY_DEMO_IDS.has(String(item?.id))) : value;
    const defaults = defaultPatientData();
    const record = data.record as Partial<PatientData["record"]> | undefined;
    const cleanList = (values: unknown, fallback: string[]) => {
      if (!Array.isArray(values)) return fallback;
      const kept = values.filter((value) => !LEGACY_DEMO_RECORD_VALUES.has(String(value)));
      return kept.length ? kept : fallback;
    };
    return {
      ...data,
      appointments: withoutDemo(data.appointments),
      measurements: withoutDemo(data.measurements),
      messages: withoutDemo(data.messages),
      reminders: Array.isArray(data.reminders)
        ? (data.reminders as LegacyReminder[]).map(migrateLegacyReminder)
        : data.reminders,
      record: record && {
        ...record,
        allergies: cleanList(record.allergies, defaults.record.allergies),
        history: cleanList(record.history, defaults.record.history),
        currentTreatments: cleanList(record.currentTreatments, defaults.record.currentTreatments),
      },
      notificationDetails: false,
    };
  },
};

// ---------------------------------------------------------------------------
// Envelope + migrations
// ---------------------------------------------------------------------------

function unwrap(raw: string): { version: number; data: Record<string, unknown> } {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Stored value is not an object");
  const record = parsed as Record<string, unknown>;
  if (
    typeof record.schemaVersion === "number" &&
    record.data &&
    typeof record.data === "object" &&
    !Array.isArray(record.data)
  ) {
    return { version: record.schemaVersion, data: record.data as Record<string, unknown> };
  }
  return { version: 1, data: record };
}

function migrate(
  raw: string,
  currentVersion: number,
  migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>>,
): Record<string, unknown> {
  let { version, data } = unwrap(raw);
  if (version > currentVersion)
    throw new Error(`Stored schema version ${version} is newer than supported version ${currentVersion}`);
  while (version < currentVersion) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from schema version ${version}`);
    data = step(data);
    version += 1;
  }
  return data;
}

function withoutUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

/** Parses stored cycle settings. Throws on invalid data. Derived fields are recomputed by the caller. */
export function parseCycleSettings(raw: string): CycleSettings {
  const data = migrate(raw, CYCLE_SCHEMA_VERSION, cycleMigrations);
  const stored: StoredCycleSettings = cycleSettingsSchema.parse(data);
  return { ...defaultCycleSettings(), ...withoutUndefined(stored) };
}

export function serializeCycleSettings(settings: CycleSettings): string {
  return JSON.stringify({ schemaVersion: CYCLE_SCHEMA_VERSION, data: settings });
}

/** Parses stored patient data. Throws on invalid data. */
export function parsePatientData(raw: string): PatientData {
  const data = migrate(raw, PATIENT_SCHEMA_VERSION, patientMigrations);
  return patientDataSchema.parse({ ...defaultPatientData(), ...withoutUndefined(data) });
}

export function serializePatientData(data: PatientData): string {
  return JSON.stringify({ schemaVersion: PATIENT_SCHEMA_VERSION, data });
}
