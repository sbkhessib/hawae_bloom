import { Ionicons } from "@expo/vector-icons";
import { Component, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from "react-native";
import type { GardenState } from "@/shared/garden/engine";
import type { Advantage } from "@/src/lib/gifts";
import { getLocalValue, setLocalValue } from "@/src/lib/local-storage";
import { tGarden as t } from "@/src/i18n/texts/garden";
import { colors } from "@/src/theme/colors";
import { AMBIENCES, ambienceAt, type AmbiencePhase } from "./garden-ambience";
import { GardenCanvas, isThreeDSupported } from "./garden-canvas";
import { GardenPlan } from "./garden-plan";

/**
 * The garden view: 3D (isometric, rotation and zoom by accessible buttons) or
 * 2D plan. Falls back to the plan automatically if 3D cannot render, and
 * never blocks the rest of the app.
 */
type Props = {
  garden: GardenState;
  selectedItemId: string | null;
  placing: boolean;
  onSelectItem: (itemId: string) => void;
  onSelectCell: (x: number, z: number) => void;
  onFallback?: () => void;
  onLoaded?: (ms: number) => void;
  compact?: boolean;
  /** Objects that have something for her: a small golden mark. */
  badges?: ReadonlyMap<string, Advantage["badge"]>;
  /** Forces an ambience (previews); otherwise it follows the time of day. */
  phase?: AmbiencePhase;
};

const PREF_KEY = "hawae-garden-view-v1";

class ThreeDBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    // In development, show why the 3D view fell back to the plan view.
    if (__DEV__) console.error("Jardin 3D indisponible, passage en vue plan :", error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function GardenView(props: Props) {
  const [mode, setMode] = useState<"3d" | "2d">(isThreeDSupported() ? "3d" : "2d");
  const [economy, setEconomy] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [azimuth, setAzimuth] = useState(45);
  // Starts close on the open meadow; zoom out to see the zones still to unlock.
  const [zoom, setZoom] = useState(props.compact ? 1.35 : 1.6);
  const [failed, setFailed] = useState(!isThreeDSupported());
  const [started] = useState(() => Date.now());
  const { onLoaded } = props;
  // The garden follows the patient's day: the ambience is re-evaluated every 5 minutes.
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  const ambience = props.phase ? AMBIENCES[props.phase] : ambienceAt(clock);

  useEffect(() => {
    getLocalValue(PREF_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as { mode?: "3d" | "2d"; economy?: boolean };
        if (saved.mode) setMode(saved.mode);
        if (typeof saved.economy === "boolean") setEconomy(saved.economy);
      })
      .catch(() => undefined);
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    onLoaded?.(Date.now() - started);
  }, [onLoaded, started]);

  const save = (next: { mode: "3d" | "2d"; economy: boolean }) => {
    setMode(next.mode);
    setEconomy(next.economy);
    setLocalValue(PREF_KEY, JSON.stringify(next)).catch(() => undefined);
  };

  const showThreeD = mode === "3d" && !failed;
  const fallBack = () => {
    setFailed(true);
    props.onFallback?.();
  };

  return (
    <View>
      <View style={[styles.stage, props.compact && styles.stageCompact]}>
        {showThreeD ? (
          <ThreeDBoundary onError={fallBack}>
            <GardenCanvas
              garden={props.garden}
              now={clock}
              ambience={ambience}
              selectedItemId={props.selectedItemId}
              placing={props.placing}
              onSelectItem={props.onSelectItem}
              onSelectCell={props.onSelectCell}
              azimuth={azimuth}
              zoom={zoom}
              economy={economy}
              reduceMotion={reduceMotion}
              badges={props.badges}
            />
          </ThreeDBoundary>
        ) : (
          <View style={styles.planWrap}>
            <GardenPlan
              garden={props.garden}
              selectedItemId={props.selectedItemId}
              placing={props.placing}
              onSelectItem={props.onSelectItem}
              onSelectCell={props.onSelectCell}
              preview={props.compact}
              badges={props.badges}
            />
          </View>
        )}
      </View>

      {showThreeD && !props.compact ? (
        <Text style={styles.ambience}>{t("ambience", { name: t(`ambience_${ambience.phase}`) })}</Text>
      ) : null}
      {!props.compact ? (
        <View style={styles.controls}>
          {showThreeD ? (
            <>
              <Control icon="refresh" label={t("rotateLeft")} onPress={() => setAzimuth((value) => value - 45)} flip />
              <Control icon="refresh" label={t("rotateRight")} onPress={() => setAzimuth((value) => value + 45)} />
              <Control
                icon="remove"
                label={t("zoomOut")}
                onPress={() => setZoom((value) => Math.max(0.8, value - 0.2))}
              />
              <Control icon="add" label={t("zoomIn")} onPress={() => setZoom((value) => Math.min(2.6, value + 0.2))} />
            </>
          ) : null}
          {!failed ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => save({ mode: mode === "3d" ? "2d" : "3d", economy })}
              style={styles.toggle}
            >
              <Ionicons name={mode === "3d" ? "grid-outline" : "cube-outline"} size={16} color={colors.teal} />
              <Text style={styles.toggleText}>{mode === "3d" ? t("planView") : t("view3d")}</Text>
            </Pressable>
          ) : null}
          {showThreeD ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: economy }}
              onPress={() => save({ mode, economy: !economy })}
              style={[styles.toggle, economy && styles.toggleActive]}
            >
              <Ionicons name="battery-half-outline" size={16} color={economy ? colors.paper : colors.teal} />
              <Text style={[styles.toggleText, economy && styles.toggleTextActive]}>{t("economy")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {failed && !props.compact ? <Text style={styles.note}>{t("no3d")}</Text> : null}
    </View>
  );
}

function Control({
  icon,
  label,
  onPress,
  flip,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  flip?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.control}>
      <Ionicons name={icon} size={18} color={colors.teal} style={flip ? styles.flip : undefined} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ambience: { marginTop: 8, color: colors.muted, fontSize: 13 },
  stage: {
    height: 340,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "#F7F5F0",
    borderWidth: 1,
    borderColor: colors.border,
  },
  stageCompact: { height: 190 },
  planWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  controls: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  control: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  flip: { transform: [{ scaleX: -1 }] },
  toggle: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  toggleActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  toggleText: { color: colors.teal, fontSize: 13, fontWeight: "900" },
  toggleTextActive: { color: colors.paper },
  note: { marginTop: 8, color: colors.muted, fontSize: 13, lineHeight: 18 },
});
