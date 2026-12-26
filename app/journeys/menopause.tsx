import { router, type Href } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/content-reader";
import { AcademyLink, Alerts, Check, Label, Notes, Options, PrimaryButton, Scale } from "@/components/journey-ui";
import { Card, DecorativeBackdrop, Page } from "@/components/ui";
import { daysBetween, formatFullDate, fromIsoDate } from "@/src/lib/dates";
import { menopauseAlerts, summariseMenopause, upsertEntry, type MenopauseEntry } from "@/src/lib/journals";
import { buildMenopauseReportHtml } from "@/src/lib/menopause-report";
import { shareReport } from "@/src/lib/share-report";
import { localDateKey } from "@/src/lib/reminders";
import { useCycle } from "@/src/state/cycle-context";
import { useJournals } from "@/src/state/journals-context";
import { colors } from "@/src/theme/colors";
import { tJourneys as t } from "@/src/i18n/texts/journeys";

const PHASES = [
  { title: t("phasePeri"), text: t("phasePeriText") },
  { title: t("phaseMeno"), text: t("phaseMenoText") },
  { title: t("phasePost"), text: t("phasePostText") },
];

export default function MenopauseJourneyScreen() {
  const { settings } = useCycle();
  const { journals, update, ready } = useJournals();
  const today = localDateKey();
  const existing = journals.menopause.find((entry) => entry.date === today);
  const [draft, setDraft] = useState<Omit<MenopauseEntry, "id" | "date">>(
    existing ?? {
      hotFlashes: 0,
      hotFlashIntensity: 0,
      sleepQuality: 3,
      mood: 3,
      vaginalDryness: false,
      painDuringSex: false,
      urinaryUrgency: false,
      bleeding: false,
    },
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [saved, setSaved] = useState<MenopauseEntry | null>(null);
  const [reportError, setReportError] = useState("");

  // Reuses the period history already stored by the app (no duplicate data).
  const lastPeriod = settings.periodHistory[0] ?? null;
  const monthsWithoutPeriod = lastPeriod ? Math.floor(daysBetween(fromIsoDate(lastPeriod), new Date()) / 30.44) : null;
  const summary = summariseMenopause(journals.menopause, today, 90);
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  function save() {
    const entry: MenopauseEntry = { id: today, date: today, ...draft, notes: notes.trim() || undefined };
    update((current) => ({ ...current, menopause: upsertEntry(current.menopause, entry) }));
    setSaved(entry);
  }

  async function share() {
    if (!summary) return;
    setReportError("");
    try {
      await shareReport(
        buildMenopauseReportHtml({
          firstName: settings.firstName,
          summary,
          lastPeriod,
          questions: journals.consultationQuestions.menopause,
        }),
        "Partager mon résumé",
      );
    } catch {
      setReportError(t("reportError"));
    }
  }

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader eyebrow={t("menoEyebrow")} title={t("menoTitle")} accent={t("menoAccent")} />

          <View style={styles.phases}>
            {PHASES.map((phase) => (
              <Card key={phase.title} style={styles.phase}>
                <Text style={styles.phaseTitle}>{phase.title}</Text>
                <Text style={styles.text}>{phase.text}</Text>
              </Card>
            ))}
          </View>

          <Label>{t("transition")}</Label>
          <Card>
            <Text style={styles.text}>
              {lastPeriod
                ? t("lastPeriod", { date: formatFullDate(lastPeriod), elapsed: elapsedLabel(lastPeriod) })
                : t("noPeriod")}
            </Text>
            <Text style={styles.small}>{t("onlyDoctor")}</Text>
            <PrimaryButton label={t("openCalendar")} onPress={() => router.push("/(tabs)/cycle" as Href)} />
          </Card>

          <Label>{t("dailyJournal")}</Label>
          <Card>
            <Options
              label={t("hotFlashes")}
              value={String(draft.hotFlashes >= 10 ? 10 : draft.hotFlashes >= 5 ? 5 : draft.hotFlashes >= 1 ? 1 : 0)}
              onChange={(value) => set("hotFlashes", Number(value ?? 0))}
              options={[
                { value: "0", label: t("none") },
                { value: "1", label: t("range1to4") },
                { value: "5", label: t("range5to9") },
                { value: "10", label: t("range10") },
              ]}
            />
            <Options
              label={t("intensity")}
              value={String(draft.hotFlashIntensity)}
              onChange={(value) => set("hotFlashIntensity", Number(value ?? 0))}
              options={[
                { value: "0", label: "—" },
                { value: "1", label: t("light") },
                { value: "2", label: t("bothersome") },
                { value: "3", label: t("veryBothersome") },
              ]}
            />
            <Scale
              label={t("sleepQuality")}
              value={draft.sleepQuality}
              onChange={(value) => set("sleepQuality", value)}
              low={t("veryBad")}
              high={t("veryGood")}
            />
            <Scale
              label={t("mood")}
              value={draft.mood}
              onChange={(value) => set("mood", value)}
              low={t("hard")}
              high={t("well")}
            />
            <Label>{t("gsm")}</Label>
            <Check
              label={t("dryness")}
              value={draft.vaginalDryness}
              onChange={(value) => set("vaginalDryness", value)}
            />
            <Check label={t("painSex")} value={draft.painDuringSex} onChange={(value) => set("painDuringSex", value)} />
            <Check
              label={t("urgency")}
              value={draft.urinaryUrgency}
              onChange={(value) => set("urinaryUrgency", value)}
            />
            <Check label={t("bleedingToday")} value={draft.bleeding} onChange={(value) => set("bleeding", value)} />
            <Notes
              label={t("notesOptional")}
              value={notes}
              onChange={setNotes}
              placeholder={t("menoNotesPlaceholder")}
            />
            <PrimaryButton label={t("save")} disabled={!ready} onPress={save} />
            {saved ? (
              <>
                <Text style={styles.saved}>{t("saved")}</Text>
                <Alerts alerts={menopauseAlerts(saved, monthsWithoutPeriod)} />
              </>
            ) : null}
          </Card>

          <Label>{t("summaryTitle")}</Label>
          <Card>
            {summary ? (
              <>
                <Text style={styles.text}>{t("summaryDays", { days: summary.days })}</Text>
                <Text style={styles.text}>{t("summaryFlashes", { value: summary.averageHotFlashes })}</Text>
                <Text style={styles.text}>
                  {t("summarySleep", { sleep: summary.averageSleepQuality, mood: summary.averageMood })}
                </Text>
                <Text style={styles.text}>
                  {t("summaryGsm", {
                    days:
                      summary.daysWithVaginalDryness + summary.daysWithPainDuringSex + summary.daysWithUrinaryUrgency,
                  })}
                </Text>
                <Notes
                  label={t("myQuestions")}
                  value={journals.consultationQuestions.menopause}
                  onChange={(value) =>
                    update((current) => ({
                      ...current,
                      consultationQuestions: { ...current.consultationQuestions, menopause: value },
                    }))
                  }
                  placeholder={t("menoQuestionsPlaceholder")}
                />
                <PrimaryButton label={t("shareReport")} onPress={() => void share()} />
                {reportError ? <Text style={styles.error}>{reportError}</Text> : null}
                <Text style={styles.small}>{t("reportNote")}</Text>
              </>
            ) : (
              <Text style={styles.text}>{t("fillJournal")}</Text>
            )}
          </Card>

          <Label>{t("understand")}</Label>
          <AcademyLink slug="perimenopause-hormones" title={t("linkHormones")} />
          <AcademyLink slug="hot-flashes" title={t("linkHotFlashes")} />
          <AcademyLink slug="menopause-sleep" title={t("linkSleep")} />
          <AcademyLink slug="bone-health" title={t("linkBones")} />
          <AcademyLink slug="cardiovascular-prevention" title={t("linkHeart")} />
          <AcademyLink slug="genitourinary-symptoms" title={t("linkGsm")} />
          <AcademyLink slug="sexual-wellness-menopause" title={t("linkIntimacy")} />
          <AcademyLink slug="menopause-treatments" title={t("linkTreatments")} />
          <AcademyLink slug="physical-activity" title={t("linkActivity")} />
          <Text style={styles.small}>{t("noTreatment")}</Text>
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  phases: { marginTop: 14, gap: 8 },
  phase: { padding: 14 },
  phaseTitle: { color: colors.teal, fontSize: 15, fontWeight: "900", marginBottom: 4 },
  text: { marginTop: 2, color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
  small: { marginTop: 8, color: colors.muted, fontSize: 13, lineHeight: 18 },
  saved: { marginTop: 8, color: colors.teal, fontSize: 13, fontWeight: "800" },
  error: { marginTop: 8, color: colors.danger, fontSize: 13, fontWeight: "700" },
});

/** "aujourd'hui", "il y a 12 jours", "il y a environ 3 mois": never "0 mois". */
function elapsedLabel(isoDate: string): string {
  const days = Math.max(0, daysBetween(fromIsoDate(isoDate), new Date()));
  if (days === 0) return t("elapsedToday");
  if (days < 45) return t("elapsedDays", { days });
  return t("elapsedMonths", { months: Math.round(days / 30.44) });
}
