import { Redirect, router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AdvantageCode } from "@/components/advantage-code";
import { ScreenHeader } from "@/components/content-reader";
import { EmailCheck } from "@/components/email-check";
import { Label, PrimaryButton } from "@/components/journey-ui";
import { Card, DecorativeBackdrop, LoadingView, Page } from "@/components/ui";
import { formatNumber } from "@/src/i18n/core";
import { objectName } from "@/src/i18n/texts/catalog";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { formatFullDate, formatShortDate } from "@/src/lib/dates";
import { useAuth } from "@/src/state/auth-context";
import { useBloom } from "@/src/state/bloom-context";
import { colors } from "@/src/theme/colors";

/**
 * Points, codes in progress and their history. Not a shop: the advantages are
 * found on the objects of the garden, and nothing can be chosen from here.
 */
export default function PointsScreen() {
  const auth = useAuth();
  const { advantages: data, refreshAdvantages, status } = useBloom();
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (status === "ready") void refreshAdvantages();
  }, [refreshAdvantages, status]);
  if (!auth.hydrated) return <LoadingView />;
  if (!auth.user) return <Redirect href="/auth" />;
  const codes = (data?.advantages ?? []).filter(({ state, offer }) => state === "claimed" && offer);
  const older = (data?.older ?? []).filter(({ code }) => code);

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader eyebrow={t("eyebrow")} title={t("title")} accent={t("accent")} />
          {message ? (
            <Text accessibilityRole="alert" style={styles.message}>
              {message}
            </Text>
          ) : null}
          {data?.enabled ? (
            <>
              <Card style={styles.balance}>
                <Text style={styles.balanceLabel}>{t("balanceLabel")}</Text>
                <Text style={styles.balanceValue}>{formatNumber(data.balance)}</Text>
                <Text style={styles.balanceText}>{t("keepGarden")}</Text>
              </Card>
              <Text style={styles.text}>{t("whereText")}</Text>
              {data.openFrom ? (
                <Text style={styles.strong}>{t("openFrom", { date: formatFullDate(data.openFrom) })}</Text>
              ) : data.emailVerified ? null : (
                <EmailCheck
                  onVerified={() => {
                    setMessage(t("verified"));
                    void refreshAdvantages();
                  }}
                />
              )}
            </>
          ) : (
            <Text style={styles.text}>{t("closed")}</Text>
          )}
          <View style={styles.gap}>
            <PrimaryButton label={t("backToGarden")} onPress={() => router.push("/(tabs)/garden" as Href)} />
          </View>

          <Label>{t("codes")}</Label>
          {codes.map(({ id, objectSlug, code, qr, offer }) => (
            <Card key={id} style={styles.card}>
              <Text style={styles.partner}>{`${offer!.partner} · ${objectName(objectSlug)}`}</Text>
              <Text style={styles.title}>{offer!.title}</Text>
              <AdvantageCode code={code!} qr={qr} validUntil={offer!.validUntil} />
            </Card>
          ))}
          {older.map((gift) => (
            <Card key={gift.id} style={styles.card}>
              <Text style={styles.partner}>{gift.partner}</Text>
              <Text style={styles.title}>{gift.title}</Text>
              <AdvantageCode code={gift.code!} qr={null} validUntil={gift.validUntil} />
            </Card>
          ))}
          {codes.length || older.length ? null : <Text style={styles.text}>{t("noCodes")}</Text>}

          {data?.enabled ? (
            <>
              <Label>{t("history")}</Label>
              {data.history.length ? (
                <Card>
                  {data.history.map((line, index) => (
                    <View key={`${line.at}:${index}`} style={[styles.line, index > 0 && styles.divided]}>
                      <View style={styles.copy}>
                        <Text style={styles.lineTitle}>{t(`line_${line.kind}`)}</Text>
                        <Text style={styles.small}>
                          {[formatShortDate(new Date(line.at)), line.objectSlug ? objectName(line.objectSlug) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </View>
                      <Text style={[styles.amount, line.amount < 0 && styles.spent]}>
                        {`\u2066${line.amount > 0 ? "+" : "−"}${formatNumber(Math.abs(line.amount))}\u2069`}
                      </Text>
                    </View>
                  ))}
                </Card>
              ) : (
                <Text style={styles.text}>{t("noHistory")}</Text>
              )}
              <Card style={styles.rules}>
                <Text accessibilityRole="header" style={styles.title}>
                  {t("rulesTitle")}
                </Text>
                {[t("rule1", { max: data.dailyMax ?? 0 }), t("rule2"), t("rule3"), t("rule4"), t("rule5")].map(
                  (rule) => (
                    <Text key={rule} style={styles.rule}>{`• ${rule}`}</Text>
                  ),
                )}
              </Card>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  message: { marginTop: 12, color: colors.teal, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  strong: { marginTop: 10, color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  text: { marginTop: 10, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  small: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  gap: { marginTop: 8 },
  balance: { marginTop: 14, alignItems: "center", backgroundColor: colors.tealSoft },
  balanceLabel: { color: colors.teal, fontSize: 13, fontWeight: "900", letterSpacing: 0.6 },
  balanceValue: { marginTop: 4, color: colors.teal, fontSize: 44, lineHeight: 54, fontWeight: "900" },
  balanceText: { color: colors.ink, fontSize: 14, lineHeight: 20, textAlign: "center" },
  card: { marginTop: 11, shadowOpacity: 0.035 },
  partner: { color: colors.roseDeep, fontSize: 14, lineHeight: 20, fontWeight: "900" },
  title: { marginTop: 2, color: colors.ink, fontSize: 17, lineHeight: 24, fontWeight: "900" },
  copy: { flex: 1 },
  line: { minHeight: 52, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  divided: { borderTopWidth: 1, borderTopColor: colors.border },
  lineTitle: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: "800" },
  amount: { color: colors.teal, fontSize: 17, fontWeight: "900" },
  spent: { color: colors.roseDeep },
  rules: { marginTop: 22, backgroundColor: colors.tealMist, shadowOpacity: 0 },
  rule: { marginTop: 7, color: colors.ink, fontSize: 14, lineHeight: 21 },
});
