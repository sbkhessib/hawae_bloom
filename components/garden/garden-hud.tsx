import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { tGarden as t } from "@/src/i18n/texts/garden";
import type { GardenSettings } from "@/src/lib/garden-settings";
import { colors } from "@/src/theme/colors";
import { PHASES } from "./garden-ambience";
import type { CameraMode } from "./garden-camera";
import type { QualityChoice } from "./garden-quality";

/** Pieces floating over the garden: small, and all of them can be hidden. */
export type Icon = keyof typeof Ionicons.glyphMap;

export function RoundButton({
  icon,
  label,
  onPress,
  active,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      onPress={onPress}
      style={[styles.round, active && styles.active]}
    >
      <Ionicons name={icon} size={21} color={active ? colors.paper : colors.teal} />
    </Pressable>
  );
}

export function DockButton({
  icon,
  label,
  onPress,
  active,
  dot,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
  active?: boolean;
  /** Something is waiting for her. */
  dot?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      onPress={onPress}
      style={[styles.dockButton, active && styles.active]}
    >
      <View>
        <Ionicons name={icon} size={21} color={active ? colors.paper : colors.teal} />
        {dot ? <View style={styles.dot} /> : null}
      </View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.dockText, active && styles.activeText]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Panel rising from the bottom: the garden stays visible above it. */
export function Sheet({
  title,
  onClose,
  children,
  height,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  height: number;
}) {
  return (
    <View style={[styles.sheet, { maxHeight: height }]} accessibilityViewIsModal={false}>
      <View style={styles.sheetHead}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>
          {title}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("close")} onPress={onClose} style={styles.close}>
          <Ionicons name="close" size={23} color={colors.muted} />
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
        {children}
      </ScrollView>
    </View>
  );
}

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.group}>{label}</Text>
      <View style={styles.choices}>
        {options.map(([key, text]) => (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === key }}
            onPress={() => onChange(key)}
            style={[styles.choice, value === key && styles.active]}
          >
            <Text style={[styles.choiceText, value === key && styles.activeText]}>{text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const QUALITIES: readonly QualityChoice[] = ["auto", "low", "medium", "high"];

export function SettingsPanel({
  settings,
  change,
  cameraMode,
  onCameraMode,
}: {
  settings: GardenSettings;
  change: (patch: Partial<GardenSettings>) => void;
  cameraMode: CameraMode;
  onCameraMode: (mode: "explore" | "aerial" | "walk") => void;
}) {
  const view = settings.mode === "2d" ? "plan" : cameraMode;
  return (
    <>
      <Choices
        label={t("cameraTitle")}
        value={view}
        options={(["explore", "aerial", "walk", "plan"] as const).map((mode) => [mode, t(`mode_${mode}`)] as const)}
        onChange={(mode) => {
          change({ mode: mode === "plan" ? "2d" : "3d" });
          if (mode === "explore" || mode === "aerial" || mode === "walk") onCameraMode(mode);
        }}
      />
      <Text style={styles.note}>{t("gestures")}</Text>
      <Choices
        label={t("lightTitle")}
        value={settings.phase}
        options={(["auto", ...PHASES] as const).map((phase) => [phase, t(`ambience_${phase}`)] as const)}
        onChange={(phase) => change({ phase })}
      />
      <Text style={styles.group}>{t("soundTitle")}</Text>
      <View style={styles.choices}>
        {(["nature", "music", "effects"] as const).map((sound) => (
          <Pressable
            key={sound}
            accessibilityRole="switch"
            accessibilityState={{ checked: settings[sound] }}
            onPress={() => change({ [sound]: !settings[sound] })}
            style={[styles.choice, styles.switch, settings[sound] && styles.active]}
          >
            <Ionicons
              name={settings[sound] ? "volume-high" : "volume-mute-outline"}
              size={16}
              color={settings[sound] ? colors.paper : colors.muted}
            />
            <Text style={[styles.choiceText, settings[sound] && styles.activeText]}>{t(`sound_${sound}`)}</Text>
          </Pressable>
        ))}
        {settings.nature || settings.music || settings.effects ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => change({ nature: false, music: false, effects: false })}
            style={styles.choice}
          >
            <Text style={styles.choiceText}>{t("silence")}</Text>
          </Pressable>
        ) : null}
      </View>
      <Choices
        label={t("qualityTitle")}
        value={settings.quality}
        options={QUALITIES.map((quality) => [quality, t(`quality_${quality}`)] as const)}
        onChange={(quality) => change({ quality })}
      />
      <Text style={styles.note}>{t("qualityNote")}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.94,
  },
  active: { backgroundColor: colors.teal, borderColor: colors.teal },
  activeText: { color: colors.paper },
  dockButton: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 2,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  dockText: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  dot: {
    position: "absolute",
    top: -2,
    end: -6,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#C9A84C",
  },
  sheet: { borderRadius: 24, backgroundColor: colors.paper, overflow: "hidden" },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingStart: 18, paddingEnd: 6, paddingTop: 4 },
  sheetTitle: { flex: 1, color: colors.ink, fontSize: 17, lineHeight: 24, fontWeight: "900" },
  close: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  sheetBody: { paddingHorizontal: 18, paddingBottom: 18 },
  group: { marginTop: 12, marginBottom: 7, color: colors.muted, fontSize: 13, lineHeight: 18, fontWeight: "900" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  switch: { flexDirection: "row", gap: 7 },
  choiceText: { color: colors.ink, fontSize: 14, fontWeight: "800" },
  note: { marginTop: 7, color: colors.muted, fontSize: 14, lineHeight: 20 },
});
