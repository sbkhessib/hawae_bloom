import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { Redirect } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/content-reader";
import { Label, PrimaryButton } from "@/components/journey-ui";
import { Card, DecorativeBackdrop, LoadingView, Page } from "@/components/ui";
import { LANGUAGE } from "@/src/i18n/core";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { api, ApiError } from "@/src/lib/api-client";
import { formatFullDate, toIsoDate } from "@/src/lib/dates";
import {
  giftsPath,
  giftsVisible,
  isExpired,
  offerState,
  type Gift,
  type GiftOffer,
  type GiftShop,
} from "@/src/lib/gifts";
import { useApiResource } from "@/src/lib/use-api";
import { useAuth } from "@/src/state/auth-context";
import { useBloom } from "@/src/state/bloom-context";
import { colors } from "@/src/theme/colors";

/** Points against partners' gifts. The garden is never spent, and a partner only ever sees a code. */
export default function GiftsScreen() {
  const auth = useAuth();
  const bloom = useBloom();
  const shop = useApiResource<GiftShop>(bloom.status === "ready" ? giftsPath() : null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The same request is sent again after a lost answer, so that the points are only spent once.
  const pending = useRef<{ offer: string; requestId: string } | null>(null);
  if (!auth.hydrated) return <LoadingView />;
  if (!auth.user) return <Redirect href="/auth" />;
  const { data } = shop;
  const today = toIsoDate(new Date());

  async function run(action: () => Promise<string>, failure: string, conflict = failure) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      setMessage(await action());
    } catch (reason) {
      const status = reason instanceof ApiError ? reason.status : 0;
      setError(
        status === 422
          ? t("wrongCode")
          : status === 429
            ? t("tooMany")
            : status === 409 || status === 404
              ? conflict
              : failure,
      );
    } finally {
      setBusy(false);
      shop.retry();
    }
  }

  const redeem = (offer: GiftOffer) =>
    void run(
      async () => {
        if (pending.current?.offer !== offer.id) pending.current = { offer: offer.id, requestId: Crypto.randomUUID() };
        try {
          await api(`/v1/gifts/offers/${offer.id}/redeem`, {
            method: "POST",
            body: { requestId: pending.current.requestId, cost: offer.cost, adult: true },
          });
        } catch (reason) {
          // Refused by the server: nothing was spent, the next try is a new request.
          if (reason instanceof ApiError) pending.current = null;
          throw reason;
        }
        pending.current = null;
        return t("received");
      },
      t("failed"),
      t("changed"),
    );

  function ask(offer: GiftOffer) {
    const title = t("confirmTitle", { points: offer.cost });
    const text = `${t("confirmText", { title: offer.title, partner: offer.partner })} ${t("adult")}`;
    if (Platform.OS === "web") {
      if (window.confirm(`${title}\n${text}`)) redeem(offer);
      return;
    }
    Alert.alert(title, text, [
      { text: t("cancel"), style: "cancel" },
      { text: t("confirm"), onPress: () => redeem(offer) },
    ]);
  }

  const ready = Boolean(data?.emailVerified && !data.openFrom);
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
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          {!data && shop.error ? <Text style={styles.error}>{shop.error}</Text> : null}
          {(data && !giftsVisible(data)) || bloom.status === "unavailable" || bloom.status === "not_linked" ? (
            <Text style={styles.text}>{t("closed")}</Text>
          ) : null}

          {data?.enabled ? (
            <>
              <Card style={styles.balance}>
                <Text style={styles.balanceLabel}>{t("balanceLabel")}</Text>
                <Text style={styles.balanceValue}>{data.balance}</Text>
                <Text style={styles.balanceText}>{t("keepGarden")}</Text>
              </Card>
              {data.openFrom ? (
                <Text style={styles.notice}>{t("openFrom", { date: formatFullDate(data.openFrom) })}</Text>
              ) : null}
              {data.emailVerified ? null : <EmailCheck busy={busy} run={run} />}
              <Label>{t("offers")}</Label>
              {data.offers.length ? (
                data.offers.map((offer) => (
                  <Offer
                    key={offer.id}
                    offer={offer}
                    balance={data.balance}
                    disabled={busy || !ready}
                    onChoose={() => ask(offer)}
                  />
                ))
              ) : (
                <Text style={styles.text}>{t("noOffers")}</Text>
              )}
            </>
          ) : null}

          {data?.mine.length ? (
            <>
              <Label>{t("mine")}</Label>
              {data.mine.map((gift) => (
                <OwnedGift
                  key={gift.id}
                  gift={gift}
                  today={today}
                  busy={busy}
                  onUsed={() =>
                    void run(async () => {
                      await api(`/v1/gifts/${gift.id}/used`, { method: "POST" });
                      return "";
                    }, t("failed"))
                  }
                />
              ))}
            </>
          ) : null}

          {data?.enabled ? (
            <Card style={styles.rules}>
              <Text accessibilityRole="header" style={styles.title}>
                {t("rulesTitle")}
              </Text>
              {[t("rule1", { max: data.dailyMax ?? 0 }), t("rule2"), t("rule3"), t("rule4"), t("rule5")].map((rule) => (
                <Text key={rule} style={styles.rule}>{`• ${rule}`}</Text>
              ))}
            </Card>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

function Offer({
  offer,
  balance,
  disabled,
  onChoose,
}: {
  offer: GiftOffer;
  balance: number;
  disabled: boolean;
  onChoose: () => void;
}) {
  const state = offerState(offer, balance);
  return (
    <Card style={styles.card}>
      <Text style={styles.partner}>{offer.partner}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {offer.title}
      </Text>
      <Text style={styles.text}>{offer.description}</Text>
      {offer.conditions ? <Text style={styles.small}>{offer.conditions}</Text> : null}
      <View style={styles.line}>
        <Text style={styles.cost}>{t("cost", { points: offer.cost })}</Text>
        <Text style={styles.small}>{t("until", { date: formatFullDate(offer.endsOn) })}</Text>
      </View>
      {state === "available" ? (
        <PrimaryButton label={t("choose")} disabled={disabled} onPress={onChoose} />
      ) : (
        <Text style={styles.state}>
          {state === "missing" ? t("missing", { points: offer.cost - balance }) : t(state)}
        </Text>
      )}
    </Card>
  );
}

function OwnedGift({ gift, today, busy, onUsed }: { gift: Gift; today: string; busy: boolean; onUsed: () => void }) {
  const expired = gift.status === "active" && isExpired(gift, today);
  return (
    <Card style={styles.card}>
      <Text style={styles.partner}>{gift.partner}</Text>
      <Text style={styles.title}>{gift.title}</Text>
      {gift.code && gift.status === "active" && !expired ? (
        <>
          <Text style={styles.small}>{t("code")}</Text>
          {/* The code reads from left to right in every language. */}
          <Text selectable style={styles.code}>{`\u2066${gift.code}\u2069`}</Text>
          <Text style={styles.small}>{t("validUntil", { date: formatFullDate(gift.validUntil) })}</Text>
          {gift.conditions ? <Text style={styles.small}>{gift.conditions}</Text> : null}
          <PrimaryButton label={t("markUsed")} disabled={busy} onPress={onUsed} />
        </>
      ) : (
        <Text style={styles.state}>
          {expired ? t("expired") : gift.status === "refunded" ? t("refunded") : t("used")}
        </Text>
      )}
    </Card>
  );
}

function EmailCheck({
  busy,
  run,
}: {
  busy: boolean;
  run: (action: () => Promise<string>, failure: string, conflict?: string) => Promise<void>;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  return (
    <Card style={styles.card}>
      <View style={styles.line}>
        <Ionicons name="mail-outline" size={20} color={colors.teal} />
        <Text accessibilityRole="header" style={[styles.title, styles.copy]}>
          {t("verifyTitle")}
        </Text>
      </View>
      <Text style={styles.text}>{t("verifyText")}</Text>
      {sent ? (
        <>
          <TextInput
            accessibilityLabel={t("codeLabel")}
            placeholder={t("codeLabel")}
            placeholderTextColor={colors.muted}
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
            style={styles.input}
          />
          <PrimaryButton
            label={t("verify")}
            disabled={busy || code.length !== 6}
            onPress={() =>
              void run(
                async () => {
                  await api("/v1/me/email/verify", { method: "POST", body: { code } });
                  return t("verified");
                },
                t("wrongCode"),
                t("addressTaken"),
              )
            }
          />
        </>
      ) : (
        <PrimaryButton
          label={t("sendCode")}
          disabled={busy}
          onPress={() =>
            void run(async () => {
              await api("/v1/me/email/send-code", { method: "POST", body: { language: LANGUAGE } });
              setSent(true);
              return t("codeSent");
            }, t("closed"))
          }
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  message: { marginTop: 12, color: colors.teal, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  error: { marginTop: 12, color: colors.danger, fontSize: 15, lineHeight: 22, fontWeight: "800" },
  notice: { marginTop: 12, color: colors.ink, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  text: { marginTop: 7, color: colors.inkSoft, fontSize: 15, lineHeight: 23 },
  small: { marginTop: 7, color: colors.muted, fontSize: 14, lineHeight: 20 },
  balance: { marginTop: 14, alignItems: "center", backgroundColor: colors.tealSoft },
  balanceLabel: { color: colors.teal, fontSize: 13, fontWeight: "900", letterSpacing: 0.6 },
  balanceValue: { marginTop: 4, color: colors.teal, fontSize: 44, lineHeight: 54, fontWeight: "900" },
  balanceText: { color: colors.ink, fontSize: 14, lineHeight: 20, textAlign: "center" },
  card: { marginTop: 11, shadowOpacity: 0.035 },
  partner: { color: colors.roseDeep, fontSize: 14, lineHeight: 20, fontWeight: "900" },
  title: { marginTop: 2, color: colors.ink, fontSize: 17, lineHeight: 24, fontWeight: "900" },
  copy: { flex: 1 },
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cost: { marginTop: 7, color: colors.teal, fontSize: 17, lineHeight: 24, fontWeight: "900" },
  state: { marginTop: 10, color: colors.muted, fontSize: 15, lineHeight: 22, fontWeight: "900" },
  code: { marginTop: 4, color: colors.ink, fontSize: 24, lineHeight: 34, fontWeight: "900", letterSpacing: 1 },
  input: {
    marginTop: 10,
    minHeight: 50,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 20,
  },
  rules: { marginTop: 22, backgroundColor: colors.tealMist, shadowOpacity: 0 },
  rule: { marginTop: 7, color: colors.ink, fontSize: 14, lineHeight: 21 },
});
