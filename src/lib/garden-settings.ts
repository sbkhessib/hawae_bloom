import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { PHASES, type AmbiencePhase } from "@/components/garden/garden-ambience";
import type { QualityChoice } from "@/components/garden/garden-quality";
import { getLocalValue, setLocalValue } from "./local-storage";

export type GardenSettings = {
  mode: "3d" | "2d";
  quality: QualityChoice;
  /** The time of day, or an ambience she keeps. */
  phase: "auto" | AmbiencePhase;
  nature: boolean;
  music: boolean;
  effects: boolean;
};

/** Silent until she chooses otherwise: this is a health application, often opened in public. */
export const DEFAULT_SETTINGS: GardenSettings = {
  mode: "3d",
  quality: "auto",
  phase: "auto",
  nature: false,
  music: false,
  effects: false,
};

// Same place as the previous version, whose choices are kept.
const SETTINGS_KEY = "hawae-garden-view-v1";
export const CAMERA_KEY = "hawae-garden-camera-v1";

export function readSettings(raw: string | null): Partial<GardenSettings> {
  if (!raw) return {};
  let saved: Record<string, unknown>;
  try {
    saved = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
  if (!saved || typeof saved !== "object") return {};
  const kept: Partial<GardenSettings> = {};
  if (saved.mode === "3d" || saved.mode === "2d") kept.mode = saved.mode;
  if (["auto", "low", "medium", "high"].includes(saved.quality as string))
    kept.quality = saved.quality as QualityChoice;
  else if (saved.economy === true) kept.quality = "low";
  if (saved.phase === "auto" || PHASES.includes(saved.phase as AmbiencePhase))
    kept.phase = saved.phase as GardenSettings["phase"];
  for (const key of ["nature", "music", "effects"] as const)
    if (typeof saved[key] === "boolean") kept[key] = saved[key];
  return kept;
}

export function useGardenSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let current = true;
    void (async () => {
      const saved = readSettings(await getLocalValue(SETTINGS_KEY).catch(() => null));
      // The plan is read cell by cell by a screen reader, the 3D view cannot be.
      // (A browser cannot tell, and always answers yes.)
      const spoken = Platform.OS !== "web" && (await AccessibilityInfo.isScreenReaderEnabled().catch(() => false));
      if (current) setSettings((value) => ({ ...value, ...(spoken ? { mode: "2d" as const } : {}), ...saved }));
    })();
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => current && setReduceMotion(value))
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      current = false;
      subscription.remove();
    };
  }, []);
  const change = useCallback((patch: Partial<GardenSettings>) => {
    setSettings((value) => {
      const next = { ...value, ...patch };
      setLocalValue(SETTINGS_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);
  return { settings, change, reduceMotion };
}
