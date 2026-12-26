import { Ionicons } from "@expo/vector-icons";
import { Redirect } from "expo-router";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/content-reader";
import { PrimaryButton } from "@/components/journey-ui";
import { Card, DecorativeBackdrop, DemoNotice, LoadingView, Page } from "@/components/ui";
import { TemperatureChart, WeekBars } from "@/components/wearable-charts";
import { formatNumber } from "@/src/i18n/core";
import { tFamily } from "@/src/i18n/texts/family";
import { tWearable as t } from "@/src/i18n/texts/wearable";
import { formatShortDate, toIsoDate } from "@/src/lib/dates";
import {
  average,
  estimateOvulation,
  lastWeek,
  MIN_TEMPERATURE_NIGHTS,
  periodsToOffer,
  restingHeartByDay,
  sleepByDay,
  temperatureCurve,
  warmNight,
  type DayValue,
  type WearableSamples,
} from "@/src/lib/wearables";
import { contraceptionLine, hidesFertileDays } from "@/src/lib/contraception";
import { shareReport } from "@/src/lib/share-report";
import { buildWearableReportHtml } from "@/src/lib/wearable-report";
import { useAuth } from "@/src/state/auth-context";
import { useBloom } from "@/src/state/bloom-context";
import { useCycle } from "@/src/state/cycle-context";
import { usePatientData } from "@/src/state/patient-data-context";
import { useWearable } from "@/src/state/use-wearable";
import { colors } from "@/src/theme/colors";

type IconName =
  | "moon-outline"
  | "thermometer-outline"
  | "heart-outline"
  | "walk-outline"
  | "calendar-outline"
  | "document-text-outline";

const formatSleep = (minutes: number) =>
  t("hours", { hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") });
const formatHeart = (value: number) => t("bpm", { value });
const formatSteps = (value: number) => t("stepsValue", { value: formatNumber(value) });

/** Watch or ring: read from Apple Health or Health Connect when this screen opens, never copied nor sent. */
export default function WearableScreen() {
  const auth = useAuth();
  const { settings, hydrated } = useCycle();
  const wearable = useWearable();
  const [message, setMessage] = useState("");
  if (!auth.hydrated || !hydrated || wearable.status === "loading") return <LoadingView />;
  if (!auth.user) return <Redirect href="/auth" />;
  const { status, samples, problem, source } = wearable;
  const cycleMode = settings.careMode === "cycle";

  async function disconnect() {
    await wearable.disconnect();
    setMessage(source.name === "apple" ? t("disconnectedApple") : t("disconnected"));
  }

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content}>
          <ScreenHeader
            eyebrow={t("eyebrow")}
            title={t("title")}
            accent={t("accent")}
            right={
              <View style={styles.private}>
                <Ionicons name="lock-closed" size={13} color={colors.teal} />
                <Text style={styles.privateText}>{t("private")}</Text>
              </View>
            }
          />
          {message ? (
            <Text accessibilityRole="alert" style={styles.message}>
              {message}
            </Text>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {t(problem)}
            </Text>
          ) : null}

          {status === "on" ? (
            <>
              {samples ? (
                <Measurements samples={samples} example={source.name === "example"} wearable={wearable} />
              ) : (
                <View style={styles.gap}>
                  <PrimaryButton label={t("retry")} onPress={() => void wearable.retry()} />
                </View>
              )}
              <View style={styles.links}>
                {source.openSettings ? (
                  <TextButton label={t("manage")} color={colors.teal} onPress={source.openSettings} />
                ) : null}
                <TextButton label={t("disconnect")} color={colors.danger} onPress={() => void disconnect()} />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.intro}>{t("intro")}</Text>
              <Card style={styles.card}>
                <Text accessibilityRole="header" style={styles.cardTitle}>
                  {t("reads")}
                </Text>
                <ReadRow icon="moon-outline" label={t("sleep")} />
                {cycleMode ? <ReadRow icon="thermometer-outline" label={t("temperature")} /> : null}
                <ReadRow icon="heart-outline" label={t("heart")} />
                <ReadRow icon="walk-outline" label={t("steps")} />
                {cycleMode ? <ReadRow icon="calendar-outline" label={t("periods")} /> : null}
                <Text style={styles.hint}>{t("readsHint")}</Text>
              </Card>
              <Card style={styles.card}>
                <Text accessibilityRole="header" style={styles.cardTitle}>
                  {t("worksWith")}
                </Text>
                <Text style={styles.body}>{Platform.OS === "ios" ? t("worksApple") : t("worksAndroid")}</Text>
                <Text style={styles.hint}>{t("varies")}</Text>
              </Card>
              <View style={styles.gap}>
                {status === "unsupported" ? (
                  <Text style={styles.message}>{t("unsupported")}</Text>
                ) : status === "install" ? (
                  <>
                    <Text style={styles.message}>{t("installText")}</Text>
                    <PrimaryButton label={t("install")} onPress={() => source.install?.()} />
                  </>
                ) : (
                  <PrimaryButton
                    label={wearable.busy ? t("connecting") : t("connect")}
                    disabled={wearable.busy}
                    onPress={() => {
                      setMessage("");
                      void wearable.connect();
                    }}
                  />
                )}
              </View>
            </>
          )}
          <Card style={styles.notice}>
            <Ionicons name="information-circle-outline" size={21} color={colors.teal} />
            <Text style={styles.noticeText}>{t("notice")}</Text>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

function Measurements({
  samples,
  example,
  wearable,
}: {
  samples: WearableSamples;
  example: boolean;
  wearable: ReturnType<typeof useWearable>;
}) {
  const { settings, markPeriodStart } = useCycle();
  const { profile } = useBloom();
  const { data } = usePatientData();
  const [shareFailed, setShareFailed] = useState(false);
  const [added, setAdded] = useState("");
  const today = toIsoDate(new Date());
  const sleep = sleepByDay(samples.sleep);
  const heart = restingHeartByDay(samples.restingHeartRate);
  const steps = samples.steps.map(({ day, count }) => ({ day, value: count }));
  const cycleMode = settings.careMode === "cycle";
  const temperature = cycleMode ? temperatureCurve(samples.temperature) : { nights: [], known: 0 };
  const missing = MIN_TEMPERATURE_NIGHTS - temperature.known;
  const menopause = profile?.lifeStages.includes("menopause") ?? false;
  const offer = periodsToOffer(samples.bleedingDays, {
    careMode: settings.careMode,
    menopause,
    periodHistory: settings.periodHistory,
    pregnancyOver:
      [settings.deliveredAt, settings.pregnancyEndedAt]
        .filter((day) => day !== null)
        .sort()
        .at(-1) ?? null,
    ignored: wearable.choice.ignoredPeriods,
    today,
  })[0];
  // Hormonal contraception and menopause: a rise in temperature is not an ovulation.
  const onPill = data.reminders.some(
    ({ type, title, enabled }) => enabled && type === "medication" && title === tFamily("reminderName"),
  );
  const ovulation =
    menopause || onPill || hidesFertileDays(settings)
      ? null
      : estimateOvulation(temperature.nights, { periodHistory: settings.periodHistory });
  const warm = warmNight(temperature.nights, today);
  const nothing = !sleep.length && !heart.length && !steps.length && !temperature.known;

  async function share() {
    setShareFailed(false);
    try {
      await shareReport(
        buildWearableReportHtml({
          firstName: settings.firstName,
          careMode: settings.careMode,
          today,
          source: wearable.source.name,
          sleep,
          temperature: temperature.nights,
          heart,
          steps,
          periodHistory: settings.periodHistory,
          ovulation,
          contraception: contraceptionLine(settings),
        }),
        t("shareButton"),
      );
    } catch {
      setShareFailed(true);
    }
  }

  return (
    <>
      {example ? (
        <View style={styles.gap}>
          <DemoNotice title={t("example")}>{t("exampleText")}</DemoNotice>
        </View>
      ) : null}
      {added ? (
        <Text accessibilityRole="alert" style={styles.message}>
          {t("offerAdded", { date: formatShortDate(added) })}
        </Text>
      ) : null}
      {offer ? (
        <Card style={[styles.card, styles.offer]}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            {t("offerTitle")}
          </Text>
          <Text style={styles.body}>{t("offerText", { date: formatShortDate(offer) })}</Text>
          <View style={styles.offerActions}>
            <TextButton
              label={t("offerAdd")}
              color={colors.teal}
              onPress={() => {
                markPeriodStart(offer);
                setAdded(offer);
              }}
            />
            <TextButton
              label={t("offerIgnore")}
              color={colors.muted}
              onPress={() => void wearable.ignorePeriod(offer)}
            />
          </View>
        </Card>
      ) : null}
      {nothing ? (
        <Card style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            {t("emptyTitle")}
          </Text>
          <Text style={styles.body}>{t("emptyText")}</Text>
        </Card>
      ) : null}
      {sleep.length ? (
        <WeekCard
          icon="moon-outline"
          title={t("sleep")}
          values={sleep}
          today={today}
          color={colors.teal}
          format={formatSleep}
          latestLabel={(day) => (day === today ? t("lastNight") : t("nightOf", { date: formatShortDate(day) }))}
        />
      ) : null}
      {temperature.known ? (
        <Card style={styles.card}>
          <CardHead icon="thermometer-outline" title={t("temperature")} />
          {temperature.nights.length ? (
            <>
              <Text style={styles.hint}>{t("temperatureHint")}</Text>
              <TemperatureChart nights={temperature.nights} periods={settings.periodHistory} today={today} />
              {warm ? (
                <View accessibilityRole="alert" style={styles.warm}>
                  <Text style={styles.cardTitle}>{t("warmTitle")}</Text>
                  <Text style={styles.warmText}>{t("warmText")}</Text>
                </View>
              ) : null}
              {ovulation ? (
                <View style={styles.estimate}>
                  <Text style={styles.cardTitle}>{t("ovulationTitle")}</Text>
                  <Text style={styles.estimateValue}>
                    {t("ovulationRange", {
                      from: formatShortDate(ovulation.from),
                      to: formatShortDate(ovulation.to),
                    })}
                  </Text>
                  <Text style={styles.warmText}>{t("ovulationText")}</Text>
                </View>
              ) : null}
              <Text style={styles.body}>{t("temperatureExplain")}</Text>
              <Text style={[styles.body, styles.strong]}>{t("temperatureLimits")}</Text>
            </>
          ) : (
            <Text style={styles.body}>
              {missing === 1 ? t("temperatureWaitOne") : t("temperatureWait", { count: missing })}
            </Text>
          )}
        </Card>
      ) : null}
      {heart.length ? (
        <WeekCard
          icon="heart-outline"
          title={t("heart")}
          values={heart}
          today={today}
          color={colors.rose}
          format={formatHeart}
          latestLabel={(day) => (day === today ? t("today") : formatShortDate(day))}
        >
          {settings.careMode === "pregnancy" ? <Text style={styles.body}>{t("pregnancyHint")}</Text> : null}
        </WeekCard>
      ) : null}
      {steps.length ? (
        <WeekCard
          icon="walk-outline"
          title={t("steps")}
          values={steps}
          today={today}
          color={colors.gold}
          format={formatSteps}
          latestLabel={(day) => (day === today ? t("today") : formatShortDate(day))}
        />
      ) : null}
      {nothing ? null : (
        <Card style={styles.card}>
          <CardHead icon="document-text-outline" title={t("shareTitle")} />
          <Text style={styles.body}>{t("shareText")}</Text>
          <View style={styles.gap}>
            <PrimaryButton label={t("shareButton")} onPress={() => void share()} />
          </View>
          {shareFailed ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {t("shareFailed")}
            </Text>
          ) : null}
        </Card>
      )}
    </>
  );
}

function WeekCard({
  icon,
  title,
  values,
  today,
  color,
  format,
  latestLabel,
  children,
}: {
  icon: IconName;
  title: string;
  values: DayValue[];
  today: string;
  color: string;
  format: (value: number) => string;
  latestLabel: (day: string) => string;
  children?: ReactNode;
}) {
  const week = lastWeek(values, today);
  const latest = [...values].sort((a, b) => b.day.localeCompare(a.day))[0]!;
  const mean = average(week);
  return (
    <Card style={styles.card}>
      <CardHead icon={icon} title={title} />
      <Text style={styles.value}>{format(latest.value)}</Text>
      <Text style={styles.hint}>{latestLabel(latest.day)}</Text>
      {mean === null ? null : (
        <>
          <WeekBars days={week} color={color} format={format} />
          <Text style={styles.hint}>{t("weekAverage", { value: format(mean) })}</Text>
        </>
      )}
      {children}
    </Card>
  );
}

function CardHead({ icon, title }: { icon: IconName; title: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={20} color={colors.teal} />
      </View>
      <Text accessibilityRole="header" style={[styles.cardTitle, styles.copy]}>
        {title}
      </Text>
    </View>
  );
}

function ReadRow({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.readRow}>
      <Ionicons name={icon} size={19} color={colors.teal} />
      <Text style={[styles.readText, styles.copy]}>{label}</Text>
    </View>
  );
}

function TextButton({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.textButton}>
      <Text style={[styles.textButtonLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  private: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 16,
    backgroundColor: colors.tealMist,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  privateText: { color: colors.teal, fontSize: 13, fontWeight: "900" },
  intro: { marginTop: 10, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  message: { marginTop: 12, color: colors.teal, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  error: { marginTop: 12, color: colors.danger, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  gap: { marginTop: 14 },
  card: { marginTop: 12, shadowOpacity: 0.035 },
  offer: { backgroundColor: colors.roseSoft },
  offerActions: { marginTop: 6, flexDirection: "row", flexWrap: "wrap", gap: 18 },
  cardTitle: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: "900" },
  row: { flexDirection: "row", alignItems: "center", gap: 11 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.tealMist,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1 },
  value: { marginTop: 10, color: colors.ink, fontSize: 26, lineHeight: 34, fontWeight: "900" },
  hint: { marginTop: 6, color: colors.muted, fontSize: 14, lineHeight: 20 },
  body: { marginTop: 10, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  warm: { marginTop: 12, padding: 13, borderRadius: 14, backgroundColor: colors.warningSoft },
  warmText: { marginTop: 5, color: colors.ink, fontSize: 15, lineHeight: 22 },
  estimate: { marginTop: 12, padding: 13, borderRadius: 14, backgroundColor: colors.tealMist },
  estimateValue: { marginTop: 5, color: colors.teal, fontSize: 18, lineHeight: 26, fontWeight: "900" },
  strong: { color: colors.ink, fontWeight: "800" },
  readRow: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 11 },
  readText: { color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  links: { marginTop: 14, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 18 },
  textButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: "center" },
  textButtonLabel: { fontSize: 15, fontWeight: "900" },
  notice: { marginTop: 18, flexDirection: "row", gap: 10, backgroundColor: colors.tealMist, shadowOpacity: 0 },
  noticeText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 21 },
});
