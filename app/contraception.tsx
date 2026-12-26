import { Ionicons } from "@expo/vector-icons";
import { Redirect, router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/content-reader";
import { Label, Options, PrimaryButton } from "@/components/journey-ui";
import { ListenButtons } from "@/components/listen-buttons";
import { Card, DecorativeBackdrop, LoadingView, Page } from "@/components/ui";
import { CONTRACEPTION_SECTIONS, CONTRACEPTION_SHEET_SLUG, CONTRACEPTION_TEXTS } from "@/shared/catalog/contraception";
import { LANGUAGE } from "@/src/i18n/core";
import { tContraception as t } from "@/src/i18n/texts/contraception";
import { tFamily } from "@/src/i18n/texts/family";
import {
  CONTRACEPTIVE_METHODS,
  draftProblem,
  hidesFertileDays,
  hidesPeriodForecast,
  lateStatus,
  nextEvents,
  sectionsFor,
  tooSoonAfterBirth,
  type Contraception,
  type ContraceptiveMethod,
} from "@/src/lib/contraception";
import { formatFullDate, fromIsoDate, toIsoDate } from "@/src/lib/dates";
import { formatFrenchInputDate, localDateKey, parseFrenchDate } from "@/src/lib/reminders";
import { useSheetReviewer } from "@/src/lib/sheet-review";
import { useAuth } from "@/src/state/auth-context";
import { useCycle } from "@/src/state/cycle-context";
import { usePatientData } from "@/src/state/patient-data-context";
import { usePreferences } from "@/src/state/preferences-context";
import { useContraception } from "@/src/state/use-contraception";
import { colors } from "@/src/theme/colors";

const PROBLEMS = { date: "problemDate", future: "problemFuture", past: "problemPast", time: "problemTime" } as const;
const DATE_LABELS = {
  patch: "patchDate",
  ring: "ringDate",
  injection: "injectionDate",
  implant: "implantDate",
  hormonalIud: "iudDate",
  copperIud: "iudDate",
} as const;
type DatedMethod = keyof typeof DATE_LABELS;
const isDated = (method: ContraceptiveMethod | undefined): method is DatedMethod =>
  Boolean(method && method in DATE_LABELS);
const usesDueDate = (method: ContraceptiveMethod) => method === "hormonalIud" || method === "copperIud";

const input = (iso: string | null | undefined) => (iso ? formatFrenchInputDate(fromIsoDate(iso)) : "");
const savedDate = (value: Contraception | null) =>
  value ? (usesDueDate(value.method) ? value.dueOn : value.startedOn) : null;

/** The method chosen with her doctor: dates, reminders and what to do when late. Bloom never recommends one. */
export default function ContraceptionScreen() {
  const auth = useAuth();
  const { hydrated } = useCycle();
  const { hydrated: patientReady } = usePatientData();
  if (!auth.hydrated || !hydrated || !patientReady) return <LoadingView />;
  if (!auth.user) return <Redirect href="/auth" />;
  return <Content />;
}

function Content() {
  const { settings } = useCycle();
  const { data } = usePatientData();
  const { emergency } = usePreferences();
  const { current, save, stop } = useContraception();
  const [method, setMethod] = useState<ContraceptiveMethod | undefined>(current?.method);
  const [date, setDate] = useState(input(savedDate(current)));
  const [time, setTime] = useState(current?.time ?? "20:00");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const today = toIsoDate(new Date());
  const sheet = CONTRACEPTION_TEXTS[LANGUAGE];
  const reviewer = useSheetReviewer(CONTRACEPTION_SHEET_SLUG, sheet);
  const paused = settings.careMode !== "cycle";
  const pillReminder = data.reminders.some(
    ({ type, title, enabled }) => enabled && type === "medication" && title === tFamily("reminderName"),
  );

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setMessage(await action());
    } finally {
      setBusy(false);
    }
  }

  const keep = (next: Omit<Contraception, "reminderIds">) =>
    run(async () => ((await save(next)) ? t("saved") : `${t("saved")} ${t("noNotification")}`));

  function submit() {
    if (!method) return;
    const parsed = isDated(method) ? parseFrenchDate(date) : null;
    const iso = parsed ? localDateKey(parsed) : null;
    const next = {
      method,
      startedOn: usesDueDate(method) ? null : iso,
      dueOn: usesDueDate(method) ? iso : null,
      time,
    };
    const problem = draftProblem({ ...next, reminderIds: [] }, today);
    setMessage("");
    if (problem) return setError(t(PROBLEMS[problem]));
    void keep(next);
  }

  // The ring has reminders for two cycles only: opening the page adds the following ones.
  const topUp = useRef(false);
  useEffect(() => {
    if (topUp.current || paused || current?.method !== "ring") return;
    topUp.current = true;
    const waiting = data.reminders.filter(
      ({ id, startDate }) => current.reminderIds.includes(id) && startDate >= today,
    );
    if (waiting.length < 2) void save(current);
  }, [current, data.reminders, paused, save, today]);

  const events = current ? nextEvents(current, today, 3) : [];
  const status = current ? lateStatus(current, today) : "ok";
  const sections = sectionsFor(method ?? current?.method ?? null);
  const shown = sections.map((id) => sheet.sections[CONTRACEPTION_SECTIONS.indexOf(id)]!);

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
          <Text style={styles.intro}>{t("intro")}</Text>

          {paused ? <Text style={styles.strong}>{t("paused")}</Text> : null}
          {message ? (
            <Text accessibilityRole="alert" style={styles.message}>
              {message}
            </Text>
          ) : null}

          {current && !paused ? (
            <Card style={styles.card}>
              <Text accessibilityRole="header" style={styles.method}>
                {t(current.method)}
              </Text>
              {status !== "ok" ? (
                <Text accessibilityRole="alert" style={styles.alert}>
                  {t(status)}
                </Text>
              ) : null}
              {events.length ? <Text style={styles.small}>{t("next")}</Text> : null}
              {events.map(({ day, kind }) => (
                <View key={day + kind} style={styles.event}>
                  <Ionicons name="calendar-outline" size={18} color={colors.teal} />
                  <View style={styles.copy}>
                    <Text style={styles.eventTitle}>{kind === "injection" ? t("injectionEvent") : t(kind)}</Text>
                    <Text style={styles.small}>{day === today ? t("todayLabel") : formatFullDate(day)}</Text>
                  </View>
                </View>
              ))}
              {current.method === "injection" ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setDate(input(today));
                    void keep({ ...current, startedOn: today });
                  }}
                  style={styles.done}
                >
                  <Ionicons name="checkmark-circle-outline" size={20} color={colors.teal} />
                  <Text style={styles.link}>{t("injectionDone")}</Text>
                </Pressable>
              ) : null}
              {hidesPeriodForecast(settings) ? (
                <Text style={styles.small}>{t("forecastNote")}</Text>
              ) : hidesFertileDays(settings) ? (
                <Text style={styles.small}>{t("calendarNote")}</Text>
              ) : null}
            </Card>
          ) : null}

          {paused ? null : (
            <>
              <Options
                label={t("methodLabel")}
                value={method}
                options={CONTRACEPTIVE_METHODS.map((value) => ({ value, label: t(value) }))}
                onChange={(value) => {
                  setMethod(value);
                  setDate(value === current?.method ? input(savedDate(current)) : "");
                  setError("");
                  setMessage("");
                }}
              />
              {tooSoonAfterBirth(method ?? null, settings.deliveredAt, today) ? (
                <Text accessibilityRole="alert" style={styles.alert}>
                  {t("birth")}
                </Text>
              ) : null}
              {method === "pill" ? <Text style={styles.text}>{t("pillText")}</Text> : null}
              {method === "pill" || pillReminder ? (
                <Pressable accessibilityRole="button" onPress={() => router.push("/pill" as Href)} style={styles.done}>
                  <Text style={styles.link}>
                    {method === "pill" ? t("pillLink") : `${t("pillStill")} ${t("pillLink")}`}
                  </Text>
                </Pressable>
              ) : null}
              {isDated(method) ? (
                <Card style={styles.card}>
                  <Text style={styles.small}>{t(DATE_LABELS[method])}</Text>
                  <TextInput
                    accessibilityLabel={t(DATE_LABELS[method])}
                    value={date}
                    onChangeText={setDate}
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                    style={styles.input}
                  />
                  <Text style={styles.small}>{t("time")}</Text>
                  <TextInput
                    accessibilityLabel={t("time")}
                    value={time}
                    onChangeText={setTime}
                    keyboardType="numbers-and-punctuation"
                    maxLength={5}
                    style={styles.input}
                  />
                </Card>
              ) : null}
              {error ? (
                <Text accessibilityRole="alert" style={styles.alert}>
                  {error}
                </Text>
              ) : null}
              {method ? <PrimaryButton label={t("save")} disabled={busy} onPress={submit} /> : null}
              <Text style={styles.small}>{t("notChoice")}</Text>
            </>
          )}
          {current ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await stop();
                  setMethod(undefined);
                  setDate("");
                  return t("stopped");
                })
              }
              style={styles.stop}
            >
              <Text style={styles.stopText}>{t("stop")}</Text>
            </Pressable>
          ) : null}

          <Label>{t("todo")}</Label>
          <Text style={styles.small}>{reviewer ? t("reviewed", { reviewer }) : t("inReview")}</Text>
          <ListenButtons content={{ ...sheet, sections: shown }} />
          {shown.map((section) => (
            <Card key={section.heading} style={styles.card}>
              <Text accessibilityRole="header" style={styles.eventTitle}>
                {section.heading}
              </Text>
              <Text style={styles.text}>{section.body}</Text>
            </Card>
          ))}
          <View style={styles.warning}>
            <Text accessibilityRole="header" style={styles.warningTitle}>
              {t("warning")}
            </Text>
            <Text style={styles.warningText}>{t("warningIntro")}</Text>
            {sheet.warningSigns.map((sign) => (
              <Text key={sign} style={styles.warningText}>{`• ${sign}`}</Text>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openURL(`tel:${emergency.medical}`)}
              style={styles.call}
            >
              <Ionicons name="call" size={16} color="#FFFFFF" />
              <Text style={styles.callText}>{t("call", { label: emergency.medicalLabel })}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Page>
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
  intro: { marginTop: 10, marginBottom: 6, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  strong: { marginTop: 10, color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  message: { marginTop: 10, color: colors.teal, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  alert: { marginTop: 10, color: colors.danger, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  card: { marginTop: 11, shadowOpacity: 0.035 },
  method: { color: colors.roseDeep, fontSize: 22, lineHeight: 29, fontWeight: "900" },
  small: { marginTop: 8, color: colors.muted, fontSize: 14, lineHeight: 20 },
  text: { marginTop: 7, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  event: { marginTop: 10, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  eventTitle: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: "900" },
  copy: { flex: 1 },
  done: { minHeight: 46, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  link: { flexShrink: 1, color: colors.teal, fontSize: 15, lineHeight: 21, fontWeight: "900" },
  input: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 16,
  },
  stop: { minHeight: 46, marginTop: 6, alignItems: "center", justifyContent: "center" },
  stopText: { color: colors.danger, fontSize: 15, fontWeight: "900" },
  warning: {
    marginTop: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSoft,
  },
  warningTitle: { color: colors.danger, fontSize: 16, lineHeight: 22, fontWeight: "900" },
  warningText: { marginTop: 6, color: colors.ink, fontSize: 15, lineHeight: 22 },
  call: {
    marginTop: 13,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.callRed,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  callText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
});
