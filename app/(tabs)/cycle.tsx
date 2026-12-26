import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActionButton, Card, DecorativeBackdrop, Eyebrow, Page } from "@/components/ui";
import {
  buildMonthGrid,
  formatMonth,
  formatShortDate,
  getCyclePhase,
  toIsoDate,
  type CyclePhase,
} from "@/src/lib/dates";
import { isChronologicalProtocol, pregnancyLmpError, pregnancyProgress } from "@/src/lib/care-timeline";
import { cycleStats, predictionCycleLength } from "@/src/lib/cycle-history";
import { hidesFertileDays, hidesPeriodForecast } from "@/src/lib/contraception";
import { periodDelay, predictionsPausedSince } from "@/src/lib/life-transitions";
import { deliveryLandmarkText } from "@/src/lib/delivery-landmark-text";
import { formatFrenchInputDate, localDateKey, parseFrenchDate } from "@/src/lib/reminders";
import { useCycle, type CycleSettings } from "@/src/state/cycle-context";
import { colors } from "@/src/theme/colors";
import { tContraception } from "@/src/i18n/texts/contraception";
import { tWearable } from "@/src/i18n/texts/wearable";
import { tCycle as t } from "@/src/i18n/texts/cycle";
import { FLIP } from "@/src/i18n/core";

const WEEKDAYS = t("weekdays").split(",");

const PHASE_LABELS: Record<Exclude<CyclePhase, null>, string> = {
  period: t("phasePeriod"),
  predicted: t("phasePredicted"),
  fertile: t("phaseFertile"),
  ovulation: t("phaseOvulation"),
};

const phaseColors: Record<Exclude<CyclePhase, null>, { bg: string; text: string; border?: string }> = {
  period: { bg: colors.period, text: colors.paper },
  predicted: { bg: colors.roseSoft, text: colors.roseDeep, border: colors.rose },
  fertile: { bg: colors.tealSoft, text: colors.teal },
  ovulation: { bg: colors.gold, text: colors.onGold },
};

export default function CycleScreen() {
  const { settings, markPeriodStart, removePeriodStart, updateSettings } = useCycle();
  const [periodSaved, setPeriodSaved] = useState("");
  const cycleLength = predictionCycleLength(settings);
  const stats = cycleStats(settings.periodHistory);
  // No prediction after a pregnancy until a new period is recorded, nor beyond a late period.
  const paused = predictionsPausedSince(settings) !== null;
  const noFertileDays = hidesFertileDays(settings);
  const noForecast = hidesPeriodForecast(settings);
  const delay = periodDelay(settings);
  const predictionsUntil = delay ? delay.expected : null;

  function savePeriodStart() {
    markPeriodStart(selected);
    setPeriodSaved(t("periodSaved", { date: formatShortDate(selected) }));
  }

  function confirmRemove(date: string) {
    const message = t("removeQuestion", { date: formatShortDate(date) });
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(message)) removePeriodStart(date);
      return;
    }
    Alert.alert(t("removeTitle"), message, [
      { text: t("cancel"), style: "cancel" },
      { text: t("remove"), style: "destructive", onPress: () => removePeriodStart(date) },
    ]);
  }
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState(settings.lastPeriodStart);
  const cells = useMemo(() => buildMonthGrid(month), [month]);
  const today = toIsoDate(new Date());

  function moveMonth(direction: -1 | 1) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + direction, 1));
  }

  if (settings.careMode !== "cycle") {
    return <CareJourney settings={settings} onUpdate={updateSettings} />;
  }

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Eyebrow>{t("eyebrow")}</Eyebrow>
          <Text style={styles.title}>
            {t("titleStart")}
            <Text style={styles.titleAccent}>{t("titleAccent")}</Text>
          </Text>
          <Text style={styles.subtitle}>{t("subtitle")}</Text>

          <Card style={styles.calendarCard}>
            <View style={styles.monthNav}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("previousMonth")}
                onPress={() => moveMonth(-1)}
                style={styles.navButton}
              >
                <Ionicons name="chevron-back" style={FLIP} size={20} color={colors.teal} />
              </Pressable>
              <Text style={styles.monthTitle}>{formatMonth(month)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("nextMonth")}
                onPress={() => moveMonth(1)}
                style={styles.navButton}
              >
                <Ionicons name="chevron-forward" style={FLIP} size={20} color={colors.teal} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekday}>
                  {day}
                </Text>
              ))}
            </View>

            <View style={styles.grid}>
              {cells.map((cell) => {
                const rawPhase = getCyclePhase(cell.date, settings.lastPeriodStart, cycleLength, settings.periodLength);
                const phase =
                  (noFertileDays && (rawPhase === "fertile" || rawPhase === "ovulation")) ||
                  (noForecast && rawPhase === "predicted")
                    ? null
                    : rawPhase !== "period" && (paused || (predictionsUntil !== null && cell.iso >= predictionsUntil))
                      ? null
                      : rawPhase;
                const tone = phase ? phaseColors[phase] : null;
                const isSelected = selected === cell.iso;
                const isToday = today === cell.iso;
                const isFuture = cell.iso > today;
                return (
                  <Pressable
                    key={cell.iso}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatShortDate(cell.date)}${phase ? `, ${PHASE_LABELS[phase]}` : ""}${isToday ? `, ${t("today")}` : ""}`}
                    accessibilityState={{ selected: isSelected, disabled: isFuture }}
                    disabled={isFuture}
                    onPress={() => setSelected(cell.iso)}
                    style={styles.dayCell}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        tone && { backgroundColor: tone.bg, borderColor: tone.border ?? tone.bg },
                        isToday && !tone && styles.todayCircle,
                        isSelected && styles.selectedCircle,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          !cell.inMonth && styles.outsideText,
                          isFuture && styles.futureText,
                          tone && { color: tone.text },
                          isToday && !tone && styles.todayText,
                        ]}
                      >
                        {cell.date.getDate()}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.legend}>
              <Legend color={colors.period} label={t("legendPeriod")} />
              {noForecast ? null : <Legend color={colors.roseSoft} border={colors.rose} label={t("legendPredicted")} />}
              {noFertileDays ? null : (
                <>
                  <Legend color={colors.tealSoft} label={t("legendFertile")} />
                  <Legend color={colors.gold} label={t("legendOvulation")} />
                </>
              )}
            </View>
            {noFertileDays ? (
              <Text style={styles.contraceptionNote}>
                {noForecast ? tContraception("forecastNote") : tContraception("calendarNote")}
              </Text>
            ) : null}
          </Card>

          <Card style={styles.selectedCard}>
            <View style={styles.selectedIcon}>
              <Ionicons name="calendar-clear-outline" size={22} color={colors.roseDeep} />
            </View>
            <View style={styles.selectedCopy}>
              <Text style={styles.selectedLabel}>{t("selectedDate")}</Text>
              <Text style={styles.selectedDate}>{formatShortDate(selected)}</Text>
            </View>
          </Card>

          <View style={styles.action}>
            <ActionButton label={t("setPeriodStart")} icon="water-outline" onPress={savePeriodStart} />
            {periodSaved ? (
              <Text accessibilityRole="alert" style={styles.savedText}>
                {periodSaved}
              </Text>
            ) : null}
          </View>

          <Text style={styles.historyLabel}>{t("history")}</Text>
          <Card>
            <Text style={styles.historySummary}>
              {stats.averageLength !== null
                ? `${t("averageCycle", { days: stats.averageLength, count: stats.lengths.length })}${stats.variation !== null && stats.variation > 7 ? ` ${t("irregular", { days: stats.variation })}` : ""}`
                : t("defaultCycle", { days: settings.cycleLength })}
            </Text>
            {settings.periodHistory.map((date, index) => (
              <View key={date} style={styles.historyRow}>
                <Ionicons name="water" size={16} color={colors.roseDeep} />
                <Text style={styles.historyDate}>
                  {formatShortDate(date)}
                  {index === 0 ? t("lastPeriod") : ""}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("removeDate", { date: formatShortDate(date) })}
                  onPress={() => confirmRemove(date)}
                  hitSlop={8}
                  style={styles.historyRemove}
                >
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            ))}
          </Card>

          <FollowUpLinks />

          <Card style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={21} color={colors.teal} />
            <Text style={styles.infoText}>{t("estimatesNotice")}</Text>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

function CareJourney({
  settings,
  onUpdate,
}: {
  settings: CycleSettings;
  onUpdate: (patch: Partial<CycleSettings>) => void;
}) {
  const isPregnancy = settings.careMode === "pregnancy";
  const progress = settings.pregnancyLastPeriodStart ? pregnancyProgress(settings.pregnancyLastPeriodStart) : null;
  const [pregnancyDate, setPregnancyDate] = useState(
    settings.pregnancyLastPeriodStart
      ? formatFrenchInputDate(new Date(`${settings.pregnancyLastPeriodStart}T12:00:00`))
      : "",
  );
  const [datingError, setDatingError] = useState("");
  const [protocolType, setProtocolType] = useState(settings.pmaProtocolType);
  const [treatmentDate, setTreatmentDate] = useState(
    formatFrenchInputDate(new Date(`${settings.pmaTreatmentStart}T12:00:00`)),
  );
  const [procedureDate, setProcedureDate] = useState(
    formatFrenchInputDate(new Date(`${settings.pmaProcedureDate}T12:00:00`)),
  );
  const [resultDate, setResultDate] = useState(formatFrenchInputDate(new Date(`${settings.pmaResultDate}T12:00:00`)));
  const procedureLabel =
    protocolType === "iiu" ? t("procedureIui") : protocolType === "tec" ? t("procedureFet") : t("procedureIvf");
  const steps = isPregnancy
    ? [
        [t("t1"), t("t1Text")],
        [t("t2"), t("t2Text")],
        [t("t3"), t("t3Text")],
      ]
    : [
        [t("pma1"), t("pma1Text")],
        [t("pma2"), t("pma2Text")],
        [t("pma3"), t("pma3Text")],
        [t("pma4", { procedure: procedureLabel }), t("pma4Text")],
        [t("pma5"), t("pma5Text")],
        [t("pma6"), t("pma6Text")],
      ];

  function savePregnancyDating() {
    const parsed = parseFrenchDate(pregnancyDate);
    const error = pregnancyLmpError(parsed);
    setDatingError(error ?? "");
    if (error || !parsed) return Alert.alert(t("checkDate"), error ?? "");
    onUpdate({ pregnancyLastPeriodStart: localDateKey(parsed) });
    Alert.alert(t("datingUpdated"), t("datingUpdatedText"));
  }

  function savePmaTimeline() {
    const treatment = parseFrenchDate(treatmentDate);
    const procedure = parseFrenchDate(procedureDate);
    const result = parseFrenchDate(resultDate);
    if (!treatment || !procedure || !result) return Alert.alert(t("checkDates"), t("dateFormat"));
    const treatmentIso = localDateKey(treatment);
    const procedureIso = localDateKey(procedure);
    const resultIso = localDateKey(result);
    if (!isChronologicalProtocol(treatmentIso, procedureIso, resultIso))
      return Alert.alert(t("wrongOrder"), t("wrongOrderText"));
    onUpdate({
      pmaTimelineEnabled: true,
      pmaProtocolType: protocolType,
      pmaTreatmentStart: treatmentIso,
      pmaProcedureDate: procedureIso,
      pmaResultDate: resultIso,
    });
    Alert.alert(t("protocolSynced"), t("protocolSyncedText"));
  }

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Eyebrow>{isPregnancy ? t("eyebrowPregnancy") : t("eyebrowPma")}</Eyebrow>
          <Text style={styles.title}>
            {isPregnancy ? t("titlePregnancyStart") : t("titlePmaStart")}
            <Text style={styles.titleAccent}>{isPregnancy ? t("titlePregnancyAccent") : t("titlePmaAccent")}</Text>
          </Text>
          <Text style={styles.subtitle}>{isPregnancy ? t("subtitlePregnancy") : t("subtitlePma")}</Text>

          {isPregnancy ? (
            <Card style={styles.timelineCard}>
              <View style={styles.timelineHero}>
                <View>
                  <Text style={styles.timelineEyebrow}>{t("gestationalAgeLabel")}</Text>
                  <Text style={styles.timelineValue}>
                    {progress
                      ? t("gestationalAge", { weeks: progress.weeks, days: progress.extraDays })
                      : t("notDated")}
                  </Text>
                </View>
                {progress ? (
                  <View style={styles.trimesterBadge}>
                    <Text style={styles.trimesterBadgeText}>T{progress.trimester}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.dueDate}>
                {progress && settings.pregnancyLastPeriodStart
                  ? deliveryLandmarkText(
                      settings.pregnancyLastPeriodStart,
                      settings.pregnancySituation,
                      formatShortDate,
                    )
                  : t("needsLmp")}
              </Text>
              {progress?.beyondTerm ? (
                <Text accessibilityRole="alert" style={styles.datingError}>
                  {t("beyondTerm")}
                </Text>
              ) : null}
              <Text style={styles.timelineLabel}>{t("lmpLabel")}</Text>
              <TextInput
                value={pregnancyDate}
                onChangeText={(value) => {
                  setPregnancyDate(value);
                  setDatingError("");
                }}
                accessibilityLabel={t("lmp")}
                keyboardType="numbers-and-punctuation"
                placeholder={t("datePlaceholder")}
                placeholderTextColor={colors.muted}
                style={styles.timelineInput}
              />
              {datingError ? (
                <Text accessibilityRole="alert" style={styles.datingError}>
                  {datingError}
                </Text>
              ) : null}
              <Pressable accessibilityRole="button" onPress={savePregnancyDating} style={styles.timelineSave}>
                <Text style={styles.timelineSaveText}>{progress ? t("recalculate") : t("datePregnancy")}</Text>
              </Pressable>
            </Card>
          ) : (
            <Card style={styles.timelineCard}>
              <Text style={styles.timelineTitle}>{t("syncProtocol")}</Text>
              <View style={styles.protocolTypes}>
                {(["fiv", "tec", "iiu"] as const).map((item) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: Boolean(protocolType === item) }}
                    key={item}
                    onPress={() => setProtocolType(item)}
                    style={[styles.protocolType, protocolType === item && styles.protocolTypeActive]}
                  >
                    <Text style={[styles.protocolTypeText, protocolType === item && styles.protocolTypeTextActive]}>
                      {item === "fiv" ? "FIV / ICSI" : item.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <ProtocolDate label={t("treatmentStart")} value={treatmentDate} onChange={setTreatmentDate} />
              <ProtocolDate label={procedureLabel} value={procedureDate} onChange={setProcedureDate} />
              <ProtocolDate label={t("resultCheck")} value={resultDate} onChange={setResultDate} />
              <Pressable accessibilityRole="button" onPress={savePmaTimeline} style={styles.timelineSave}>
                <Text style={styles.timelineSaveText}>
                  {settings.pmaTimelineEnabled ? t("updateProtocol") : t("enableSync")}
                </Text>
              </Pressable>
            </Card>
          )}

          <View style={styles.journeyList}>
            {steps.map(([title, description], index) => {
              const active = isPregnancy ? index + 1 === progress?.trimester : index + 1 === settings.pmaStage;
              return (
                <Card key={title} style={[styles.journeyCard, active && styles.journeyCardActive]}>
                  <View style={[styles.journeyDot, active && styles.journeyDotActive]}>
                    <Ionicons
                      name={active ? "checkmark" : isPregnancy ? "heart-outline" : "ellipse-outline"}
                      size={17}
                      color={active ? colors.paper : colors.roseDeep}
                    />
                  </View>
                  <View style={styles.journeyCopy}>
                    <Text style={[styles.journeyTitle, active && styles.journeyTitleActive]}>{title}</Text>
                    <Text style={styles.journeyText}>{description}</Text>
                    {!isPregnancy && active ? <Text style={styles.stageHint}>{t("autoStep")}</Text> : null}
                  </View>
                </Card>
              );
            })}
          </View>

          <FollowUpLinks />

          <Card style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={21} color={colors.teal} />
            <Text style={styles.infoText}>{t("stepsNotice")}</Text>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

function ProtocolDate({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={styles.protocolDate}>
      <Text style={styles.timelineLabel}>{label.toUpperCase()}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="numbers-and-punctuation"
        placeholder={t("datePlaceholder")}
        placeholderTextColor={colors.muted}
        style={styles.timelineInput}
      />
    </View>
  );
}

function FollowUpLinks() {
  const { settings } = useCycle();
  return (
    <View style={styles.followLinks}>
      <Pressable accessibilityRole="button" onPress={() => router.push("/measurements")} style={styles.followLink}>
        <Ionicons name="analytics-outline" size={21} color={colors.teal} />
        <Text style={styles.followLinkTitle}>{t("curves")}</Text>
        <Text style={styles.followLinkText}>
          {settings.careMode === "pregnancy" ? t("curvesPregnancy") : t("curvesOther")}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/symptoms")} style={styles.followLink}>
        <Ionicons name="pulse-outline" size={21} color={colors.roseDeep} />
        <Text style={styles.followLinkTitle}>{t("symptoms")}</Text>
        <Text style={styles.followLinkText}>{t("symptomsText")}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/wearable" as Href)}
        style={[styles.followLink, styles.followLinkWide]}
      >
        <Ionicons name="watch-outline" size={21} color={colors.teal} />
        <Text style={styles.followLinkTitle}>{tWearable("linkTitle")}</Text>
        <Text style={styles.followLinkText}>{tWearable("linkHint")}</Text>
      </Pressable>
    </View>
  );
}

function Legend({ color, label, border }: { color: string; label: string; border?: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color, borderColor: border ?? color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  savedText: { marginTop: 10, color: colors.teal, fontSize: 13, lineHeight: 19, fontWeight: "800" },
  historyLabel: {
    marginTop: 24,
    marginBottom: 9,
    color: colors.muted,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1,
  },
  historySummary: { color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
  historyRow: { marginTop: 6, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  historyDate: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: "700" },
  historyRemove: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  datingError: { marginTop: 8, color: colors.danger, fontSize: 13, lineHeight: 18, fontWeight: "700" },
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 36 },
  title: { marginTop: 8, color: colors.ink, fontSize: 30, lineHeight: 36, fontWeight: "900", letterSpacing: -1 },
  titleAccent: { color: colors.roseDeep },
  subtitle: { marginTop: 10, color: colors.inkSoft, fontSize: 13, lineHeight: 20, maxWidth: 340 },
  calendarCard: { marginTop: 22, padding: 14 },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 15 },
  monthTitle: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  navButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.tealMist,
  },
  weekRow: { flexDirection: "row", marginBottom: 5 },
  weekday: { width: `${100 / 7}%`, textAlign: "center", color: colors.muted, fontSize: 12, fontWeight: "900" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  dayText: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  outsideText: { color: colors.outsideDay },
  futureText: { opacity: 0.62 },
  todayCircle: { borderColor: colors.teal },
  todayText: { color: colors.teal, fontWeight: "900" },
  selectedCircle: { borderWidth: 2.5, borderColor: colors.plum, transform: [{ scale: 1.05 }] },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 13,
    marginTop: 9,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1 },
  legendText: { color: colors.inkSoft, fontSize: 12, fontWeight: "700" },
  selectedCard: { marginTop: 16, flexDirection: "row", alignItems: "center", shadowOpacity: 0 },
  selectedIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.roseSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  selectedCopy: { marginStart: 12 },
  selectedLabel: { color: colors.muted, fontSize: 13, fontWeight: "900", letterSpacing: 0.9 },
  selectedDate: { marginTop: 3, color: colors.ink, fontSize: 16, fontWeight: "900" },
  action: { marginTop: 13 },
  infoCard: {
    marginTop: 17,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: colors.tealMist,
    shadowOpacity: 0,
  },
  infoText: { flex: 1, color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
  journeySelector: { marginTop: 20, flexDirection: "row", gap: 7 },
  journeySelectorButton: {
    flex: 1,
    minHeight: 45,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  journeySelectorActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  journeySelectorText: { textAlign: "center", color: colors.inkSoft, fontSize: 13, fontWeight: "900" },
  journeySelectorTextActive: { color: colors.paper },
  timelineCard: { marginTop: 20, shadowOpacity: 0.04 },
  timelineHero: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  timelineEyebrow: { color: colors.muted, fontSize: 13, fontWeight: "900", letterSpacing: 0.7 },
  timelineValue: { marginTop: 4, color: colors.roseDeep, fontSize: 24, fontWeight: "900" },
  trimesterBadge: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: colors.roseSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  trimesterBadgeText: { color: colors.roseDeep, fontSize: 15, fontWeight: "900" },
  dueDate: { marginTop: 6, color: colors.teal, fontSize: 13, fontWeight: "800" },
  timelineTitle: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  timelineLabel: {
    marginTop: 12,
    marginBottom: 5,
    color: colors.muted,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.65,
  },
  timelineInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    paddingHorizontal: 11,
    color: colors.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  timelineSave: {
    marginTop: 13,
    minHeight: 44,
    borderRadius: 13,
    backgroundColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  timelineSaveText: { color: colors.paper, fontSize: 13, fontWeight: "900" },
  protocolTypes: { marginTop: 12, flexDirection: "row", gap: 6 },
  protocolType: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  protocolTypeActive: { backgroundColor: colors.roseDeep, borderColor: colors.roseDeep },
  protocolTypeText: { color: colors.inkSoft, fontSize: 13, fontWeight: "900" },
  protocolTypeTextActive: { color: colors.paper },
  protocolDate: { marginTop: 1 },
  journeyList: { marginTop: 18, gap: 10 },
  journeyCard: { flexDirection: "row", alignItems: "center", shadowOpacity: 0.045 },
  journeyCardActive: { borderColor: colors.rose, backgroundColor: colors.roseSoft },
  journeyDot: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.blush,
    alignItems: "center",
    justifyContent: "center",
  },
  journeyDotActive: { backgroundColor: colors.roseDeep },
  journeyCopy: { flex: 1, marginStart: 12 },
  journeyTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  journeyTitleActive: { color: colors.roseDeep },
  journeyText: { marginTop: 4, color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
  stageHint: { marginTop: 6, color: colors.teal, fontSize: 13, fontWeight: "900" },
  contraceptionNote: { marginTop: 10, color: colors.muted, fontSize: 14, lineHeight: 20 },
  followLinks: { marginTop: 17, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  followLinkWide: { flexBasis: "100%" },
  followLink: {
    flex: 1,
    minHeight: 105,
    padding: 14,
    borderRadius: 19,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
  },
  followLinkTitle: { marginTop: 10, color: colors.ink, fontSize: 14, fontWeight: "900" },
  followLinkText: { marginTop: 3, color: colors.muted, fontSize: 13 },
});
