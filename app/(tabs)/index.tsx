import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useEffect, useRef, type ComponentProps } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BloomHomeCard } from "@/components/bloom-home-card";
import { HomeAnnouncements } from "@/components/home-announcements";
import { RamadanHomeCard } from "@/components/ramadan-card";
import { BrandMark } from "@/components/brand";
import { MascotCompanion } from "@/components/mascot";
import { TransitionCards } from "@/components/transition-cards";
import { Card, DecorativeBackdrop, Page, SectionTitle } from "@/components/ui";
import { tipsForMode } from "@/src/data/care-content";
import { hidesPeriodForecast, nextEvents } from "@/src/lib/contraception";
import {
  daysBetween,
  formatFullDate,
  formatShortDate,
  fromIsoDate,
  getNextPeriodStart,
  toIsoDate,
} from "@/src/lib/dates";
import { tContraception } from "@/src/i18n/texts/contraception";
import { upcomingAppointments, useNow } from "@/src/lib/appointments";
import { pregnancyProgress } from "@/src/lib/care-timeline";
import { predictionCycleLength } from "@/src/lib/cycle-history";
import { periodDelay, predictionsPausedSince } from "@/src/lib/life-transitions";
import { deliveryLandmarkText } from "@/src/lib/delivery-landmark-text";
import { tTransitions } from "@/src/i18n/texts/transitions";
import { isReminderDueOn, localDateKey } from "@/src/lib/reminders";
import { useCycle, type CycleSettings } from "@/src/state/cycle-context";
import { useContraception } from "@/src/state/use-contraception";
import { usePatientData } from "@/src/state/patient-data-context";
import { usePreferences } from "@/src/state/preferences-context";
import { colors } from "@/src/theme/colors";
import { DATE_LOCALE, FLIP } from "@/src/i18n/core";
import { tHome as t } from "@/src/i18n/texts/home";

export default function HomeScreen() {
  const { settings } = useCycle();
  const { mascotVisible } = usePreferences();
  const { data, toggleReminder } = usePatientData();
  // A patch, ring or injection reminder must not go on ringing during a pregnancy.
  const { current: contraception, stop: stopContraception } = useContraception();
  const stopping = useRef(false);
  const outdated =
    settings.careMode === "pregnancy" &&
    contraception !== null &&
    ["patch", "ring", "injection"].includes(contraception.method);
  useEffect(() => {
    if (!outdated || stopping.current) return;
    stopping.current = true;
    void stopContraception().finally(() => {
      stopping.current = false;
    });
  }, [outdated, stopContraception]);
  const displayName = settings.firstName || t("you");
  const tips = tipsForMode(settings.careMode, settings.pregnancyTrimester);
  const featuredTip = tips.find((tip) => tip.featured) ?? tips[0];
  const now = useNow();
  const nextAppointment = upcomingAppointments(data.appointments, now)[0];
  const todayKey = localDateKey();
  const todayReminders = data.reminders
    .filter((item) => isReminderDueOn(item))
    .sort((a, b) => a.time.localeCompare(b.time));
  const dayLabel = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: "long", day: "numeric", month: "long" }).format(
    new Date(),
  );

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.topbar}>
            {mascotVisible ? <MascotCompanion side="start" /> : <BrandMark compact />}
            <View style={styles.greeting}>
              <Text accessibilityRole="header" numberOfLines={1} style={styles.hello}>
                {t("hello", { name: displayName })}
              </Text>
              <Text style={styles.date}>{dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("openProfile")}
              onPress={() => router.push("/(tabs)/profile")}
              style={styles.avatar}
            >
              <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
            </Pressable>
          </View>

          <ModeHero settings={settings} />
          <TransitionCards />

          <View style={styles.quickRow}>
            <QuickAction
              icon="pulse-outline"
              label={t("quickSymptom")}
              onPress={() => router.push("/(tabs)/symptoms")}
            />
            <QuickAction icon="alarm-outline" label={t("quickReminders")} onPress={() => router.push("/reminders")} />
            <QuickAction
              icon="git-branch-outline"
              label={t("quickJourneys")}
              onPress={() => router.push("/journeys" as Href)}
            />
          </View>

          <HomeAnnouncements />

          <View style={styles.section}>
            <View style={styles.sectionHeading}>
              <SectionTitle title={t("today")} />
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => router.push("/reminders")}
                style={styles.manage}
              >
                <Text style={styles.manageText}>{t("manage")}</Text>
              </Pressable>
            </View>
            <Card style={styles.todayCard}>
              {todayReminders.map((reminder) => {
                const completed = reminder.lastCompletedDate === todayKey;
                return (
                  <Pressable
                    accessibilityRole="checkbox"
                    aria-checked={completed}
                    key={reminder.id}
                    onPress={() => toggleReminder(reminder.id)}
                    style={[styles.todayRow, styles.todayDivided]}
                  >
                    <Ionicons
                      name={completed ? "checkmark-circle" : "ellipse-outline"}
                      size={25}
                      color={completed ? colors.teal : colors.muted}
                    />
                    <Text style={[styles.todayTitle, completed && styles.todayDone]}>{reminder.title}</Text>
                    <Text style={styles.todayTime}>{reminder.time}</Text>
                  </Pressable>
                );
              })}
              {!todayReminders.length ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/reminders")}
                  style={[styles.todayRow, styles.todayDivided]}
                >
                  <Ionicons name="add-circle-outline" size={25} color={colors.teal} />
                  <Text style={[styles.todayTitle, styles.todayLink]}>{t("scheduleReminder")}</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/(tabs)/appointments")}
                style={styles.todayRow}
              >
                <Ionicons name="calendar-outline" size={25} color={colors.roseDeep} />
                {nextAppointment ? (
                  <View style={styles.todayCopy}>
                    <Text style={styles.todayTitle}>{nextAppointment.doctorName}</Text>
                    <Text style={styles.todayMeta}>
                      {new Intl.DateTimeFormat(DATE_LOCALE, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(new Date(nextAppointment.startsAt))}
                      {nextAppointment.clinic ? ` · ${nextAppointment.clinic}` : ""}
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.todayTitle, styles.todayLink]}>{t("noAppointment")}</Text>
                )}
                <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
              </Pressable>
            </Card>
          </View>

          <RamadanHomeCard />
          <BloomHomeCard />

          {featuredTip ? (
            <View style={styles.section}>
              <SectionTitle title={t("tipOfDay")} />
              <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/tips")}>
                <Card style={styles.tipCard}>
                  <View style={styles.tipBody}>
                    <Text style={styles.tipCategory}>{featuredTip.category}</Text>
                    <Text style={styles.tipTitle}>{featuredTip.title}</Text>
                    <Text style={styles.tipSummary}>{featuredTip.summary}</Text>
                  </View>
                  <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
                </Card>
              </Pressable>
            </View>
          ) : null}

          <Text style={styles.reassurance}>
            <Text style={styles.reassuranceTitle}>{t("reassuranceTitle")}. </Text>
            {t("reassuranceText")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/(tabs)/profile")}
            style={styles.changeMode}
          >
            <Ionicons name="options-outline" size={18} color={colors.teal} />
            <Text style={styles.manageText}>{t("changeMode")}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.quick, pressed && styles.quickPressed]}
    >
      <Ionicons name={icon} size={24} color={colors.teal} />
      <Text style={styles.quickText}>{label}</Text>
    </Pressable>
  );
}

function ModeHero({ settings }: { settings: CycleSettings }) {
  if (settings.careMode === "pregnancy") {
    const progress = settings.pregnancyLastPeriodStart ? pregnancyProgress(settings.pregnancyLastPeriodStart) : null;
    const needsDating = !progress || progress.beyondTerm;
    return (
      <View style={styles.modeHero}>
        <View style={styles.modeIcon}>
          <Ionicons name="heart" size={36} color={colors.roseDeep} />
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{t("currentMarker")}</Text>
          <Text style={styles.modeTitle}>
            {progress
              ? t("gestationalAge", { weeks: progress.weeks, days: progress.extraDays, trimester: progress.trimester })
              : t("pregnancyToDate")}
          </Text>
          <Text style={styles.modeText}>
            {!progress
              ? t("pregnancyNeedsLmp")
              : progress.beyondTerm
                ? t("pregnancyBeyond")
                : deliveryLandmarkText(
                    settings.pregnancyLastPeriodStart!,
                    settings.pregnancySituation,
                    formatShortDate,
                  )}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(needsDating ? "/(tabs)/cycle" : "/(tabs)/tips")}
            style={styles.modeLink}
          >
            <Text style={styles.modeLinkText}>{needsDating ? t("datePregnancy") : t("seeFollowUp")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }

  if (settings.careMode === "pma") {
    return (
      <View style={styles.modeHero}>
        <View style={styles.modeIcon}>
          <Ionicons name="flask" size={36} color={colors.roseDeep} />
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{t("yourJourney")}</Text>
          <Text style={styles.modeTitle}>{t("pmaStep", { stage: settings.pmaStage })}</Text>
          <Text style={styles.modeText}>{t("pmaText")}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/tips")} style={styles.modeLink}>
            <Text style={styles.modeLinkText}>{t("seeSteps")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }

  // In the year after a birth, cycle predictions are not meaningful: show the postpartum journey instead.
  const weeksSinceBirth = settings.deliveredAt
    ? Math.floor(daysBetween(fromIsoDate(settings.deliveredAt), new Date()) / 7)
    : null;
  if (
    weeksSinceBirth !== null &&
    weeksSinceBirth < 52 &&
    settings.periodHistory.every((date) => date < settings.deliveredAt!)
  ) {
    return (
      <View style={styles.modeHero}>
        <View style={styles.modeIcon}>
          <Ionicons name="flower" size={36} color={colors.roseDeep} />
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{t("postpartum")}</Text>
          <Text style={styles.modeTitle}>
            {weeksSinceBirth === 0 ? t("firstWeek") : t("weeksSinceBirth", { weeks: weeksSinceBirth })}
          </Text>
          <Text style={styles.modeText}>{t("postpartumText")}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/journeys/postpartum" as Href)}
            style={styles.modeLink}
          >
            <Text style={styles.modeLinkText}>{t("postpartumLink")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }

  // After a pregnancy that did not end in a birth, wait for a new period before predicting anything.
  if (settings.pregnancyEndedAt && predictionsPausedSince(settings)) {
    return (
      <View style={styles.modeHero}>
        <View style={styles.modeIcon}>
          <Ionicons name="calendar-outline" size={36} color={colors.roseDeep} />
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{tTransitions("pausedLabel")}</Text>
          <Text style={styles.modeTitle}>{tTransitions("pausedTitle")}</Text>
          <Text style={styles.modeText}>{tTransitions("pausedText")}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/cycle")} style={styles.modeLink}>
            <Text style={styles.modeLinkText}>{tTransitions("pausedLink")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }

  // Injection, implant, hormonal IUD: her method and its next date, instead of a period nobody can predict.
  if (settings.contraception && hidesPeriodForecast(settings)) {
    const [next] = nextEvents(settings.contraception, toIsoDate(new Date()), 1);
    return (
      <View style={styles.modeHero}>
        <View style={styles.modeIcon}>
          <Ionicons name="shield-checkmark-outline" size={36} color={colors.roseDeep} />
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{tContraception("homeLabel")}</Text>
          <Text style={styles.modeTitle}>{tContraception(settings.contraception.method)}</Text>
          <Text style={styles.modeText}>
            {next
              ? `${next.kind === "injection" ? tContraception("injectionEvent") : tContraception(next.kind)} · ${formatFullDate(next.day)}`
              : tContraception("homeText")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/contraception" as Href)}
            style={styles.modeLink}
          >
            <Text style={styles.modeLinkText}>{tContraception("homeLink")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }

  const cycleLength = predictionCycleLength(settings);
  // A late period is shown as late: the cycle day is never wrapped into a new cycle.
  const delay = periodDelay(settings);
  if (delay) {
    return (
      <View style={styles.modeHero}>
        <View style={styles.cycleCircle}>
          <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleSmall}>
            {t("cycleDayLabel")}
          </Text>
          <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleDay}>
            {delay.cycleDay}
          </Text>
          <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleMeta}>
            {t("cycleOf", { length: cycleLength })}
          </Text>
        </View>
        <View style={styles.modeCopy}>
          <Text style={styles.modeLabel}>{tTransitions("expectedLabel")}</Text>
          <Text style={styles.modeTitle}>{formatShortDate(delay.expected)}</Text>
          <Text style={styles.modeText}>{tTransitions("daysLate", { days: delay.daysLate })}</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/cycle")} style={styles.modeLink}>
            <Text style={styles.modeLinkText}>{t("seeCalendar")}</Text>
            <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
          </Pressable>
        </View>
      </View>
    );
  }
  const nextPeriod = getNextPeriodStart(settings.lastPeriodStart, cycleLength);
  const daysUntil = Math.max(0, daysBetween(new Date(), nextPeriod));
  const elapsed = Math.max(0, daysBetween(fromIsoDate(settings.lastPeriodStart), new Date()));
  const cycleDay = (elapsed % cycleLength) + 1;
  return (
    <View style={styles.modeHero}>
      <View style={styles.cycleCircle}>
        <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleSmall}>
          {t("cycleDayLabel")}
        </Text>
        <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleDay}>
          {cycleDay}
        </Text>
        <Text maxFontSizeMultiplier={CIRCLE_TEXT} style={styles.cycleMeta}>
          {t("cycleOf", { length: cycleLength })}
        </Text>
      </View>
      <View style={styles.modeCopy}>
        <Text style={styles.modeLabel}>{t("nextPeriod")}</Text>
        <Text style={styles.modeTitle}>{formatShortDate(nextPeriod)}</Text>
        <Text style={styles.modeText}>{t("inDays", { days: daysUntil })}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/cycle")} style={styles.modeLink}>
          <Text style={styles.modeLinkText}>{t("seeCalendar")}</Text>
          <Ionicons name="arrow-forward" style={FLIP} size={15} color="#A8E0DA" />
        </Pressable>
      </View>
    </View>
  );
}

/** The circle has a fixed size: with large characters, its text grows only as far as it fits. */
const CIRCLE_TEXT = 1.15;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 34 },
  // Above the page, for the flights of the mascot.
  topbar: { zIndex: 10, flexDirection: "row", alignItems: "center", gap: 11, paddingTop: 8 },
  greeting: { flex: 1 },
  hello: { color: colors.ink, fontSize: 21, lineHeight: 27, fontWeight: "900", letterSpacing: -0.4 },
  date: { marginTop: 1, color: colors.inkSoft, fontSize: 14 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.roseSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.blush,
  },
  avatarText: { color: colors.roseDeep, fontSize: 17, fontWeight: "900" },
  quickRow: { marginTop: 14, flexDirection: "row", gap: 9 },
  quick: {
    flex: 1,
    minHeight: 84,
    paddingHorizontal: 6,
    paddingVertical: 11,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  quickPressed: { backgroundColor: colors.tealMist },
  quickText: { color: colors.ink, fontSize: 13, lineHeight: 17, fontWeight: "800", textAlign: "center" },
  modeHero: {
    marginTop: 17,
    borderRadius: 26,
    backgroundColor: colors.tealDeep,
    padding: 19,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  modeIcon: {
    width: 102,
    height: 102,
    borderRadius: 51,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 8,
    borderColor: "rgba(255,255,255,0.12)",
  },
  cycleCircle: {
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  cycleSmall: { color: colors.muted, fontSize: 12, lineHeight: 15, fontWeight: "900", textAlign: "center" },
  cycleDay: { color: colors.roseDeep, fontSize: 35, lineHeight: 39, fontWeight: "900" },
  cycleMeta: { color: colors.inkSoft, fontSize: 12, lineHeight: 16, fontWeight: "700", textAlign: "center" },
  modeCopy: { flex: 1 },
  modeLabel: { color: "#BBD2CF", fontSize: 13, fontWeight: "900", letterSpacing: 0.6, lineHeight: 18 },
  modeTitle: { marginTop: 5, color: "#FFFFFF", fontSize: 20, lineHeight: 24, fontWeight: "900" },
  modeText: { marginTop: 6, color: "#D7E8E5", fontSize: 13, lineHeight: 19 },
  modeLink: { marginTop: 4, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  modeLinkText: { color: "#A8E0DA", fontSize: 14, fontWeight: "900" },
  section: { marginTop: 24 },
  sectionHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  manage: { minHeight: 30, justifyContent: "center" },
  manageText: { color: colors.teal, fontSize: 14, fontWeight: "900" },
  todayCard: { paddingVertical: 4, shadowOpacity: 0.035 },
  todayRow: { minHeight: 56, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  todayDivided: { borderBottomWidth: 1, borderBottomColor: colors.border },
  todayCopy: { flex: 1 },
  todayTitle: { flexGrow: 1, flexShrink: 1, color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  todayDone: { color: colors.muted, textDecorationLine: "line-through" },
  todayLink: { color: colors.teal },
  todayTime: { color: colors.inkSoft, fontSize: 14, fontWeight: "700" },
  todayMeta: { marginTop: 2, color: colors.inkSoft, fontSize: 13, lineHeight: 18 },
  tipCard: { flexDirection: "row", alignItems: "center", padding: 14 },
  tipBody: { flex: 1, paddingEnd: 12 },
  tipCategory: {
    color: colors.roseDeep,
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: 0.55,
  },
  tipTitle: { marginTop: 4, color: colors.ink, fontSize: 15, fontWeight: "900" },
  tipSummary: { marginTop: 4, color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
  reassurance: { marginTop: 26, color: colors.inkSoft, fontSize: 13, lineHeight: 19, textAlign: "center" },
  reassuranceTitle: { color: colors.teal, fontWeight: "900" },
  changeMode: {
    marginTop: 6,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
