import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { derivePmaStage, pregnancyProgress, type PregnancySituation } from "@/src/lib/care-timeline";
import { addPeriodStart, removePeriodStart } from "@/src/lib/cycle-history";
import { toIsoDate } from "@/src/lib/dates";
import { getHealthValue, removeHealthValue, setHealthValue } from "@/src/lib/health-store";
import { defaultCycleSettings, parseCycleSettings, serializeCycleSettings } from "@/src/lib/persisted-state";
import { clearWriteFailure, reportWriteFailure } from "@/src/lib/storage-status";
import type { Contraception } from "@/src/lib/contraception";
import type { CareMode } from "@/src/types/content";

const STORAGE_KEY = "hawae-patient-cycle-v1";

export type CycleSettings = {
  firstName: string;
  onboardingComplete: boolean;
  careMode: CareMode;
  /** Most recent period start (kept equal to periodHistory[0] when the history is not empty). */
  lastPeriodStart: string;
  /** Recorded period starts, most recent first. */
  periodHistory: string[];
  /** Cycle length set by the patient; predictions prefer the learned average (see predictionCycleLength). */
  cycleLength: number;
  periodLength: number;
  /** First day of the last menstrual period used to date the pregnancy; null until dated. */
  pregnancyLastPeriodStart: string | null;
  /**
   * "clinician": dating confirmed by the care team (e.g. first-trimester ultrasound); it takes precedence.
   * "transfer": dated from an embryo transfer or an insemination (assisted reproduction).
   */
  pregnancyDatingSource: "lmp" | "clinician" | "transfer";
  /** Situation reported by the care team (gestational diabetes, growth restriction): changes the delivery landmark. */
  pregnancySituation: PregnancySituation;
  /** Date of birth confirmed by the user (pregnancy → postpartum transition). Stays on the phone. */
  deliveredAt: string | null;
  /** Date the pregnancy follow-up was stopped without a birth: cycle predictions wait for the next period. */
  pregnancyEndedAt: string | null;
  /** Contraceptive method she says she uses; null when none is noted. */
  contraception: Contraception | null;
  /** Late-period question on the home screen; null follows the default (on, off for minors). */
  latePeriodPrompt: boolean | null;
  /** The late-period question is not asked again before this date. */
  latePeriodSnoozedUntil: string | null;
  /** Assisted-reproduction result date already answered (positive or not), so it is asked only once. */
  pmaResultAnsweredFor: string | null;
  /** The suggestion to move from perimenopause to menopause was declined. */
  menopauseSuggestionDismissed: boolean;
  /** Derived from pregnancyLastPeriodStart (1 while the pregnancy is not dated). */
  pregnancyTrimester: 1 | 2 | 3;
  pmaStage: 1 | 2 | 3 | 4 | 5 | 6;
  pmaTimelineEnabled: boolean;
  pmaProtocolType: "fiv" | "tec" | "iiu";
  pmaTreatmentStart: string;
  pmaProcedureDate: string;
  pmaResultDate: string;
};

type CycleContextValue = {
  settings: CycleSettings;
  hydrated: boolean;
  loadFailed: boolean;
  retryLoad: () => void;
  updateSettings: (patch: Partial<CycleSettings>) => void;
  markPeriodStart: (date: string) => void;
  removePeriodStart: (date: string) => void;
  reset: () => Promise<void>;
};

const CycleContext = createContext<CycleContextValue | null>(null);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalize(value: CycleSettings): CycleSettings {
  const normalized: CycleSettings = {
    ...value,
    // Not trimmed here: this runs on every keystroke and would prevent typing
    // compound first names ("Nour El Houda"). Screens trim when editing ends.
    firstName: value.firstName.slice(0, 40),
    careMode: value.careMode === "pregnancy" || value.careMode === "pma" ? value.careMode : "cycle",
    lastPeriodStart: value.periodHistory[0] ?? value.lastPeriodStart,
    cycleLength: clamp(value.cycleLength, 20, 45),
    periodLength: clamp(value.periodLength, 2, 10),
    pregnancyTrimester: value.pregnancyLastPeriodStart
      ? pregnancyProgress(value.pregnancyLastPeriodStart).trimester
      : 1,
    pmaTimelineEnabled: Boolean(value.pmaTimelineEnabled),
    pmaProtocolType: value.pmaProtocolType === "tec" || value.pmaProtocolType === "iiu" ? value.pmaProtocolType : "fiv",
    pmaTreatmentStart: value.pmaTreatmentStart || toIsoDate(new Date()),
    pmaProcedureDate: value.pmaProcedureDate || toIsoDate(new Date()),
    pmaResultDate: value.pmaResultDate || toIsoDate(new Date()),
  };
  return { ...normalized, pmaStage: derivePmaStage(normalized) };
}

export function CycleProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(() => defaultCycleSettings());
  const [hydrated, setHydrated] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getHealthValue(STORAGE_KEY)
      .then((raw) => {
        if (!active) return;
        if (raw) setSettings(normalize(parseCycleSettings(raw)));
        // Never persist after a failed read: it would overwrite real data with defaults.
        setHydrated(true);
      })
      .catch((error: unknown) => {
        if (__DEV__) console.warn("[storage] cycle settings read failed", error);
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  useEffect(() => {
    if (!hydrated) return;
    setHealthValue(STORAGE_KEY, serializeCycleSettings(settings)).then(clearWriteFailure, reportWriteFailure);
  }, [hydrated, settings]);

  const retryLoad = useCallback(() => {
    setLoadFailed(false);
    setLoadAttempt((value) => value + 1);
  }, []);

  const updateSettings = useCallback((patch: Partial<CycleSettings>) => {
    setSettings((current) => normalize({ ...current, ...patch }));
  }, []);

  const markPeriodStart = useCallback((date: string) => {
    setSettings((current) => normalize({ ...current, periodHistory: addPeriodStart(current.periodHistory, date) }));
  }, []);

  const removePeriodStartFromHistory = useCallback((date: string) => {
    setSettings((current) => normalize({ ...current, periodHistory: removePeriodStart(current.periodHistory, date) }));
  }, []);

  const reset = useCallback(async () => {
    await removeHealthValue(STORAGE_KEY);
    setSettings(defaultCycleSettings());
  }, []);

  const effectiveSettings = useMemo(() => normalize(settings), [settings]);
  const value = useMemo(
    () => ({
      settings: effectiveSettings,
      hydrated,
      loadFailed,
      retryLoad,
      updateSettings,
      markPeriodStart,
      removePeriodStart: removePeriodStartFromHistory,
      reset,
    }),
    [
      effectiveSettings,
      hydrated,
      loadFailed,
      retryLoad,
      updateSettings,
      markPeriodStart,
      removePeriodStartFromHistory,
      reset,
    ],
  );

  return <CycleContext.Provider value={value}>{children}</CycleContext.Provider>;
}

export function useCycle(): CycleContextValue {
  const value = useContext(CycleContext);
  if (!value) throw new Error("useCycle must be used inside CycleProvider");
  return value;
}
