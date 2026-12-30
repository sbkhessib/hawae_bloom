import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ContentReader, ScreenHeader } from "@/components/content-reader";
import { CATEGORY_LABELS } from "@/components/life-stage-settings";
import { Card, DecorativeBackdrop, Page } from "@/components/ui";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import type { EducationContent } from "@/shared/types";
import { useApiResource } from "@/src/lib/use-api";
import { useBloom, type GrantedReward, type MissionView } from "@/src/state/bloom-context";
import { colors } from "@/src/theme/colors";
import { RARITY_COLORS, rarityLabel } from "@/components/garden/rarity";
import { DATE_LOCALE } from "@/src/i18n/core";
import { tGifts } from "@/src/i18n/texts/gifts";
import { tBloom as t } from "@/src/i18n/texts/bloom";
import { objectDescription, objectName } from "@/src/i18n/texts/catalog";
import { academyContentPath } from "@/src/lib/academy";
import { localizeMission } from "@/src/i18n/texts/missions-data";

const REASONS: Record<string, () => string> = {
  daily_done: () => t("reasonDailyDone"),
  limit_reached: () => t("reasonLimit"),
  no_eligible_mission: () => t("reasonNone"),
};

export default function MissionsScreen() {
  const bloom = useBloom();
  const [extra, setExtra] = useState<MissionView | null>(null);
  const [message, setMessage] = useState("");
  const [reward, setReward] = useState<GrantedReward | null>(null);
  const current = extra ?? bloom.today;
  // Missions come from the server in French; their texts are shown in the interface language.
  const active = current ? { ...current, mission: localizeMission(current.mission) } : null;
  const history = useApiResource<{ missions: MissionView[] }>(
    bloom.status === "ready" ? `/v1/missions?r=${reward?.idempotencyKey ?? ""}` : null,
  );

  async function act(action: () => Promise<unknown>, done?: string) {
    setMessage("");
    try {
      await action();
      if (done) setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("actionFailed"));
    }
  }

  if (bloom.status === "unavailable" || bloom.status === "not_linked") {
    return (
      <Shell>
        <Card style={[styles.row, styles.state]}>
          <Ionicons name="leaf-outline" size={22} color={colors.teal} />
          <Text style={styles.muted}>{t("activateFirst")}</Text>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell>
      {reward ? <RewardReveal reward={reward} onClose={() => setReward(null)} /> : null}
      {message ? (
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
      ) : null}

      <Text style={styles.sectionLabel}>{extra ? t("extraLabel") : t("todayLabel")}</Text>
      {active && active.state !== "COMPLETED" ? (
        <ActiveMission
          key={`${active.id}-${active.state}`}
          view={active}
          onAccept={() =>
            act(async () => {
              const accepted = await bloom.missionAction(active.id, "accept");
              if (extra && accepted) setExtra(accepted);
            })
          }
          onPostpone={() =>
            act(async () => {
              await bloom.missionAction(active.id, "postpone");
              setExtra(null);
            }, t("postponed"))
          }
          onSkip={() =>
            act(async () => {
              await bloom.missionAction(active.id, "skip");
              setExtra(null);
            }, t("skipped"))
          }
          onComplete={(proof) =>
            act(async () => {
              const granted = await bloom.completeMission(active.id, proof);
              setReward(granted);
              setExtra(null);
            })
          }
        />
      ) : active?.state === "COMPLETED" ? (
        <Card style={styles.row}>
          <Ionicons name="checkmark-circle" size={22} color={colors.teal} />
          <Text style={styles.muted}>{t("completedToday", { title: active.mission.title })}</Text>
        </Card>
      ) : (
        <Card>
          <Text style={styles.muted}>{REASONS[bloom.todayReason ?? ""]?.() ?? t("reasonDefault")}</Text>
        </Card>
      )}

      {!extra ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            act(async () => {
              const drawn = await bloom.drawExtraMission();
              if (drawn) setExtra(drawn);
              else setMessage(t("noExtra"));
            })
          }
          style={styles.secondary}
        >
          <Ionicons name="shuffle-outline" size={18} color={colors.teal} />
          <Text style={styles.secondaryText}>{t("drawExtra")}</Text>
        </Pressable>
      ) : null}

      <Text style={styles.note}>{t("optionalNote")}</Text>

      <Text style={styles.sectionLabel}>{t("historyLabel")}</Text>
      {history.data?.missions.filter((mission) => mission.state === "COMPLETED").length ? (
        history.data.missions
          .filter((mission) => mission.state === "COMPLETED")
          .map((mission) => (
            <Card key={mission.id} style={styles.historyItem}>
              <Ionicons name="flower-outline" size={18} color={colors.roseDeep} />
              <View style={styles.flex}>
                <Text style={styles.historyTitle}>{localizeMission(mission.mission).title}</Text>
                <Text style={styles.historyMeta}>
                  {CATEGORY_LABELS[mission.mission.category]} ·{" "}
                  {new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: "medium" }).format(
                    new Date(`${mission.offeredOn}T12:00:00`),
                  )}
                </Text>
              </View>
            </Card>
          ))
      ) : (
        <Card>
          <Text style={styles.muted}>{t("historyEmpty")}</Text>
        </Card>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader eyebrow={t("missionsEyebrow")} title={t("missionsTitle")} accent={t("missionsAccent")} />
          {children}
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

type Proof =
  | { type: "read"; secondsSpent: number }
  | { type: "quiz"; answers: Record<string, number> }
  | { type: "self_report"; confirmed: boolean };

function ActiveMission({
  view,
  onAccept,
  onPostpone,
  onSkip,
  onComplete,
}: {
  view: MissionView;
  onAccept: () => void;
  onPostpone: () => void;
  onSkip: () => void;
  onComplete: (proof: Proof) => void;
}) {
  const started = view.state === "ACCEPTED" || view.state === "IN_PROGRESS";
  const content = useApiResource<{ content: EducationContent }>(
    started ? academyContentPath(view.mission.contentSlug) : null,
  );
  const [openedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const completion = view.mission.completion;

  useEffect(() => {
    if (!started || completion.type !== "read") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [started, completion.type]);

  const elapsed = Math.floor((now - openedAt) / 1000);
  const remaining = completion.type === "read" ? Math.max(0, completion.minSeconds - elapsed) : 0;

  return (
    <Card>
      <Text style={styles.category}>{CATEGORY_LABELS[view.mission.category]}</Text>
      {view.points ? <Text style={styles.points}>{tGifts("missionPoints", { points: view.points })}</Text> : null}
      <Text style={styles.missionTitle}>{view.mission.title}</Text>
      <Text style={styles.objective}>{view.mission.objective}</Text>

      {!started ? (
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onAccept} style={styles.primary}>
            <Text style={styles.primaryText}>{t("start")}</Text>
          </Pressable>
          <View style={styles.actionRow}>
            <Pressable accessibilityRole="button" onPress={onPostpone} style={styles.ghost}>
              <Text style={styles.ghostText}>{t("later")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onSkip} style={styles.ghost}>
              <Text style={styles.ghostText}>{t("skip")}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View>
          {content.loading ? (
            <ActivityIndicator color={colors.rose} style={styles.loader} />
          ) : content.data ? (
            <ContentReader content={content.data.content} />
          ) : (
            <Text style={styles.muted}>{content.error}</Text>
          )}

          {completion.type === "quiz" ? (
            <View style={styles.quiz}>
              {completion.questions.map((question) => (
                <View key={question.id} style={styles.question}>
                  <Text style={styles.questionText}>{question.question}</Text>
                  {question.choices.map((choice, index) => {
                    const selected = answers[question.id] === index;
                    return (
                      <Pressable
                        key={choice}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => setAnswers((current) => ({ ...current, [question.id]: index }))}
                        style={[styles.choice, selected && styles.choiceActive]}
                      >
                        <Text style={[styles.choiceText, selected && styles.choiceTextActive]}>{choice}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <Text style={styles.note}>{t("quizNote")}</Text>
            </View>
          ) : null}

          {completion.type === "self_report" ? <Text style={styles.prompt}>{completion.prompt}</Text> : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={
                remaining > 0 ||
                (completion.type === "quiz" && Object.keys(answers).length < completion.questions.length)
              }
              onPress={() =>
                onComplete(
                  completion.type === "read"
                    ? { type: "read", secondsSpent: elapsed }
                    : completion.type === "quiz"
                      ? { type: "quiz", answers }
                      : { type: "self_report", confirmed: true },
                )
              }
              style={[
                styles.primary,
                (remaining > 0 ||
                  (completion.type === "quiz" && Object.keys(answers).length < completion.questions.length)) &&
                  styles.disabled,
              ]}
            >
              <Text style={styles.primaryText}>
                {remaining > 0
                  ? t("readTimer", { seconds: remaining })
                  : completion.type === "self_report"
                    ? t("done")
                    : t("finish")}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onSkip} style={styles.ghost}>
              <Text style={styles.ghostText}>{t("skipThis")}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </Card>
  );
}

function RewardReveal({ reward, onClose }: { reward: GrantedReward; onClose: () => void }) {
  const object = reward.outcome.type === "object" ? GARDEN_OBJECTS_BY_SLUG.get(reward.outcome.objectSlug) : undefined;
  return (
    <Card style={styles.reward}>
      <Ionicons name="sparkles" size={26} color="#C9A84C" />
      {object && reward.outcome.type === "object" ? (
        <>
          <Text style={[styles.rewardRarity, { color: RARITY_COLORS[reward.outcome.rarity] }]}>
            {rarityLabel(reward.outcome.rarity)}
          </Text>
          <Text style={styles.rewardTitle}>{t("rewardJoins", { name: objectName(object.slug) })}</Text>
          <Text style={styles.rewardText}>{objectDescription(object.slug)}</Text>
        </>
      ) : (
        <>
          <Text style={styles.rewardTitle}>{t("rewardAllOwned")}</Text>
          <Text style={styles.rewardText}>{t("rewardAcademy")}</Text>
        </>
      )}
      {reward.points ? <Text style={styles.points}>{tGifts("earned", { points: reward.points })}</Text> : null}
      {(reward.unlocked ?? []).map((item) => (
        <View key={item.campaignId} style={styles.unlocked}>
          <Text style={styles.rewardTitle}>{tGifts("unlockedTitle", { name: objectName(item.objectSlug) })}</Text>
          {item.points ? (
            <Text style={styles.rewardText}>{tGifts("unlockedPoints", { points: item.points })}</Text>
          ) : null}
          {item.hasOffer ? <Text style={styles.rewardText}>{tGifts("unlockedOffer")}</Text> : null}
        </View>
      ))}
      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/(tabs)/garden" as Href)}
          style={styles.primarySmall}
        >
          <Text style={styles.primaryText}>{t("seeGarden")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.ghost}>
          <Text style={styles.ghostText}>{t("close")}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  state: { marginTop: 16 },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  muted: { flex: 1, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  message: { marginTop: 12, color: colors.teal, fontSize: 14, fontWeight: "800" },
  sectionLabel: {
    marginTop: 22,
    marginBottom: 9,
    color: colors.muted,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1,
  },
  category: { color: colors.roseDeep, fontSize: 13, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.5 },
  unlocked: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  points: { marginTop: 6, color: colors.roseDeep, fontSize: 15, lineHeight: 21, fontWeight: "900" },
  missionTitle: { marginTop: 4, color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: "900" },
  objective: { marginTop: 6, color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
  actions: { marginTop: 18, gap: 8 },
  actionRow: { alignSelf: "stretch", flexDirection: "row", gap: 8, marginTop: 4 },
  primary: {
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  primarySmall: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: colors.paper, fontSize: 15, fontWeight: "900", textAlign: "center" },
  disabled: { opacity: 0.55 },
  ghost: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostText: { color: colors.teal, fontSize: 14, fontWeight: "900" },
  secondary: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.tealSoft,
    backgroundColor: colors.tealMist,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryText: { color: colors.teal, fontSize: 14, fontWeight: "900" },
  note: { marginTop: 12, color: colors.muted, fontSize: 13, lineHeight: 18 },
  loader: { marginVertical: 20 },
  quiz: { marginTop: 18 },
  question: { marginBottom: 14 },
  questionText: { color: colors.ink, fontSize: 15, fontWeight: "900", lineHeight: 21 },
  choice: {
    marginTop: 8,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    justifyContent: "center",
  },
  choiceActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  choiceText: { color: colors.ink, fontSize: 14 },
  choiceTextActive: { color: colors.paper, fontWeight: "800" },
  prompt: {
    marginTop: 18,
    padding: 12,
    borderRadius: 13,
    backgroundColor: colors.tealMist,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
  },
  reward: {
    marginTop: 14,
    alignItems: "flex-start",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.warningSoft,
  },
  rewardRarity: { fontSize: 13, fontWeight: "900", textTransform: "uppercase" },
  rewardTitle: { color: colors.ink, fontSize: 18, fontWeight: "900" },
  rewardText: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  historyItem: { marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  historyTitle: { color: colors.ink, fontSize: 14, fontWeight: "800" },
  historyMeta: { marginTop: 2, color: colors.inkSoft, fontSize: 13 },
});
