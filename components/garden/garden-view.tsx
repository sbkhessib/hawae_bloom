import { useIsFocused } from "expo-router";
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, ScrollView, StyleSheet, View } from "react-native";
import type { GardenState } from "@/shared/garden/engine";
import { CAMERA_KEY, type GardenSettings } from "@/src/lib/garden-settings";
import type { Advantage } from "@/src/lib/gifts";
import { getLocalValue, setLocalValue } from "@/src/lib/local-storage";
import { AMBIENCES, ambienceAt } from "./garden-ambience";
import { GardenCamera } from "./garden-camera";
import { GardenCanvas, isThreeDSupported } from "./garden-canvas";
import { GardenGestures } from "./garden-gestures";
import { GardenPlan } from "./garden-plan";
import type { Quality } from "./garden-quality";

/**
 * The garden view: the 3D landscape, or the simple plan. Falls back to the plan
 * by itself if 3D cannot be drawn, and never blocks the rest of the app.
 */
type Props = {
  garden: GardenState;
  selectedItemId: string | null;
  building?: boolean;
  /** Object being placed. */
  placing: string | null;
  onSelectItem: (itemId: string | null) => void;
  onSelectCell: (x: number, z: number) => void;
  onFallback?: () => void;
  onLoaded?: (ms: number) => void;
  /** Small still view of the home page. */
  compact?: boolean;
  camera?: GardenCamera;
  settings?: Pick<GardenSettings, "mode" | "quality" | "phase">;
  reduceMotion?: boolean;
  /** Objects that have something for her: a small golden mark. */
  badges?: ReadonlyMap<string, Advantage["badge"]>;
};

class ThreeDBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    // Says why the 3D view fell back to the plan (nothing about the patient).
    console.warn("Jardin 3D indisponible, passage en vue plan :", error instanceof Error ? error.message : error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** False when nothing is on screen: another tab, or the app in the background. */
function useOnScreen() {
  const focused = useIsFocused();
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setAwake(state !== "background"));
    return () => subscription.remove();
  }, []);
  return focused && awake;
}

export function GardenView(props: Props) {
  const { compact = false, onLoaded, onFallback, settings } = props;
  const [failed, setFailed] = useState(() => !isThreeDSupported());
  const [started] = useState(() => Date.now());
  const [own] = useState(() => {
    const camera = new GardenCamera();
    if (compact) camera.goal = camera.current = { ...camera.goal, distance: 9.5, polar: 1.18 };
    return camera;
  });
  const camera = props.camera ?? own;
  const active = useOnScreen();
  // The level found by measuring, when she leaves the choice to the app.
  const [measured, setMeasured] = useState<Quality>("medium");
  const choice = compact ? "low" : (settings?.quality ?? "auto");

  // The garden follows the patient's day: the ambience is re-evaluated every 5 minutes.
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const phase = settings?.phase ?? "auto";
  const ambience = useMemo(() => (phase === "auto" ? ambienceAt(clock) : AMBIENCES[phase]), [phase, clock]);

  useEffect(() => {
    onLoaded?.(Date.now() - started);
  }, [onLoaded, started]);

  // She finds the garden where she left it.
  const [restored, setRestored] = useState(compact);
  useEffect(() => {
    if (compact) return;
    let current = true;
    getLocalValue(CAMERA_KEY)
      .then((raw) => current && raw && camera.restore(JSON.parse(raw)))
      .catch(() => undefined)
      .finally(() => current && setRestored(true));
    return () => {
      current = false;
    };
  }, [camera, compact]);
  const saving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSettle = useCallback(() => {
    if (saving.current) clearTimeout(saving.current);
    saving.current = setTimeout(
      () => void setLocalValue(CAMERA_KEY, JSON.stringify(camera.save())).catch(() => undefined),
      900,
    );
  }, [camera]);
  useEffect(
    () => () => {
      if (saving.current) clearTimeout(saving.current);
    },
    [],
  );

  if (failed || settings?.mode === "2d")
    return (
      <View style={[styles.stage, compact && styles.compact]}>
        <ScrollView contentContainerStyle={styles.plan} scrollEnabled={!compact}>
          <GardenPlan
            garden={props.garden}
            selectedItemId={props.selectedItemId}
            placing={Boolean(props.placing)}
            onSelectItem={props.onSelectItem}
            onSelectCell={props.onSelectCell}
            preview={compact}
            badges={props.badges}
          />
        </ScrollView>
      </View>
    );

  return (
    <View style={[styles.stage, compact && styles.compact, { backgroundColor: ambience.sky[2] }]}>
      {restored ? (
        <ThreeDBoundary
          onError={() => {
            setFailed(true);
            onFallback?.();
          }}
        >
          <GardenCanvas
            garden={props.garden}
            now={clock}
            ambience={ambience}
            selectedItemId={props.selectedItemId}
            building={props.building ?? false}
            placing={props.placing}
            onSelectItem={props.onSelectItem}
            onSelectCell={props.onSelectCell}
            camera={camera}
            quality={choice === "auto" ? measured : choice}
            onQuality={choice === "auto" ? setMeasured : undefined}
            reduceMotion={props.reduceMotion ?? false}
            badges={props.badges}
            active={active}
          />
        </ThreeDBoundary>
      ) : null}
      {compact ? null : <GardenGestures camera={camera} onSettle={onSettle} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: "hidden", backgroundColor: "#EAF1EA" },
  compact: { flex: 0, height: 190, borderRadius: 24 },
  plan: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: 90 },
});
