import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Card } from "@/components/ui";
import { FLIP } from "@/src/i18n/core";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { giftsPath, giftsVisible, type GiftShop } from "@/src/lib/gifts";
import { useApiResource } from "@/src/lib/use-api";
import { useBloom } from "@/src/state/bloom-context";
import { colors } from "@/src/theme/colors";

/** Entry to "Mes cadeaux": renders nothing while the gifts are switched off in the dashboard. */
export function GiftsLink({ refreshKey = "" }: { refreshKey?: string }) {
  const bloom = useBloom();
  const { data } = useApiResource<GiftShop>(
    bloom.status === "ready" ? `${giftsPath()}${refreshKey ? `&r=${encodeURIComponent(refreshKey)}` : ""}` : null,
  );
  if (!giftsVisible(data)) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push("/gifts" as Href)}>
      <Card style={styles.card}>
        <View style={styles.icon}>
          <Ionicons name="gift-outline" size={22} color={colors.roseDeep} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>{t("linkTitle")}</Text>
          <Text style={styles.text}>{data.enabled ? t("linkBalance", { points: data.balance }) : t("linkCodes")}</Text>
        </View>
        <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.roseSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1 },
  title: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: "900" },
  text: { marginTop: 2, color: colors.muted, fontSize: 14, lineHeight: 20 },
});
