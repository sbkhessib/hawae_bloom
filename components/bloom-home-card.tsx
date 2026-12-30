import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GardenView } from "@/components/garden/garden-view";
import { rarityLabel } from "@/components/garden/rarity";
import { CATEGORY_LABELS } from "@/components/life-stage-settings";
import { Card, SectionTitle } from "@/components/ui";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { useBloom } from "@/src/state/bloom-context";
import { colors } from "@/src/theme/colors";
import { tBloom as t } from "@/src/i18n/texts/bloom";
import { objectName } from "@/src/i18n/texts/catalog";
import { FLIP } from "@/src/i18n/core";
import { localizeMission } from "@/src/i18n/texts/missions-data";

/**
 * Home screen entry to Bloom: compact garden preview, today's mission,
 * recent reward and progress. Hidden entirely when Bloom is not configured,
 * so it never stands between the patient and her health features.
 */
export function BloomHomeCard() {
  const bloom = useBloom();
  if (bloom.status === "unavailable") return null;
  const openGarden = () => router.push("/(tabs)/garden" as Href);

  if (bloom.status === "not_linked" || !bloom.snapshot) {
    return (
      <View style={styles.section}>
        <SectionTitle title={t("homeTitle")} />
        <Pressable accessibilityRole="button" onPress={openGarden}>
          <Card style={styles.row}>
            <View style={styles.icon}>
              <Ionicons name="leaf" size={22} color={colors.teal} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.title}>{t("homeIntroTitle")}</Text>
              <Text style={styles.text}>{t("homeIntroText")}</Text>
            </View>
            <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
          </Card>
        </Pressable>
      </View>
    );
  }

  const today = bloom.today ? { ...bloom.today, mission: localizeMission(bloom.today.mission) } : null;
  const reward = bloom.lastReward?.outcome.type === "object" ? bloom.lastReward.outcome : null;
  const rewardObject = reward ? GARDEN_OBJECTS_BY_SLUG.get(reward.objectSlug) : undefined;

  return (
    <View style={styles.section}>
      <SectionTitle title={t("homeTitle")} />
      <Card style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("openGarden")} onPress={openGarden}>
          <View pointerEvents="none">
            <GardenView
              compact
              garden={bloom.snapshot.garden}
              selectedItemId={null}
              placing={null}
              onSelectItem={() => undefined}
              onSelectCell={() => undefined}
            />
          </View>
        </Pressable>
        <View style={styles.progress}>
          <Text style={styles.text}>
            {t("homeProgress", {
              missions: bloom.snapshot.completedMissions,
              items: bloom.snapshot.garden.items.length,
              zones: bloom.snapshot.garden.unlockedZones.length,
            })}
          </Text>
        </View>

        <Pressable accessibilityRole="button" onPress={() => router.push("/missions" as Href)} style={styles.mission}>
          <Ionicons
            name={today?.state === "COMPLETED" ? "checkmark-circle" : "flag-outline"}
            size={20}
            color={colors.roseDeep}
          />
          <View style={styles.flex}>
            <Text style={styles.label}>{t("todayLabel")}</Text>
            <Text style={styles.title}>
              {today
                ? today.state === "COMPLETED"
                  ? t("homeCompleted", { title: today.mission.title })
                  : today.mission.title
                : t("homeSeeMissions")}
            </Text>
            {today && today.state !== "COMPLETED" ? (
              <Text style={styles.text}>
                {CATEGORY_LABELS[today.mission.category]} · {t("optional")}
              </Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
        </Pressable>

        {rewardObject && reward ? (
          <View style={styles.reward}>
            <Ionicons name="sparkles" size={18} color="#C9A84C" />
            <Text style={styles.text}>
              {t("lastDiscovery")}
              <Text style={styles.strong}>{objectName(rewardObject.slug)}</Text> (
              {rarityLabel(reward.rarity).toLowerCase()})
            </Text>
          </View>
        ) : null}

        <Pressable accessibilityRole="button" onPress={openGarden} style={styles.open}>
          <Text style={styles.openText}>{t("openGarden")}</Text>
          <Ionicons name="arrow-forward" style={FLIP} size={16} color={colors.paper} />
        </Pressable>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 27 },
  card: { padding: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.tealMist,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  text: { color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
  strong: { color: colors.ink, fontWeight: "900" },
  label: { color: colors.muted, fontSize: 12, fontWeight: "900", letterSpacing: 0.8 },
  progress: { marginTop: 8 },
  mission: {
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.roseSoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  reward: { marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  open: {
    marginTop: 12,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: colors.teal,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  openText: { color: colors.paper, fontSize: 14, fontWeight: "900" },
});
