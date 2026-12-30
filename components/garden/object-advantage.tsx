import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { AdvantageCode } from "@/components/advantage-code";
import { EmailCheck } from "@/components/email-check";
import { PrimaryButton } from "@/components/journey-ui";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { api, ApiError, OfflineError } from "@/src/lib/api-client";
import { formatFullDate } from "@/src/lib/dates";
import type { Advantage, Advantages } from "@/src/lib/gifts";
import { colors } from "@/src/theme/colors";

/**
 * What an object brings besides its beauty, inside the object's own card.
 * The offer stays folded until she asks for it, and says who pays for it.
 */
export function ObjectAdvantage({
  advantage,
  data,
  offline,
  onChanged,
}: {
  advantage: Advantage;
  data: Advantages;
  offline: boolean;
  onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(advantage.state === "claimed");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { offer, state } = advantage;

  async function run(action: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
      setFailed(false);
      setMessage(done);
    } catch (error) {
      setFailed(true);
      const refused = error instanceof ApiError && [403, 404, 409].includes(error.status);
      setMessage(error instanceof OfflineError ? t("offline") : refused ? t("changed") : t("failed"));
    } finally {
      await onChanged().catch(() => undefined);
      setBusy(false);
    }
  }

  // At the till, the card says "used" by itself as soon as the partner confirms.
  const waiting = state === "claimed" && open && !offline;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void onChanged().catch(() => undefined), 8000);
    return () => clearInterval(timer);
  }, [waiting, onChanged]);

  function toggle() {
    if (!open && !offline)
      // Counted for the campaign, without knowing who.
      void api(`/v1/garden/advantages/${advantage.id}/view`, { method: "POST" }).catch(() => undefined);
    setOpen(!open);
  }

  function claim() {
    if (!offer) return;
    // Sent again after a lost answer, the server gives the same advantage: nothing is spent twice.
    const send = () =>
      void run(
        () =>
          api(`/v1/garden/advantages/${advantage.id}/claim`, {
            method: "POST",
            body: { cost: offer.cost, adult: true },
          }),
        t("received"),
      );
    const text = [
      offer.cost > 0 ? t("confirmCost", { points: offer.cost }) : "",
      t("confirmText", { partner: offer.partner }),
      t("adult"),
    ]
      .filter(Boolean)
      .join(" ");
    if (Platform.OS === "web") {
      if (window.confirm(`${t("confirmTitle")}\n${text}`)) send();
      return;
    }
    Alert.alert(t("confirmTitle"), text, [
      { text: t("cancel"), style: "cancel" },
      { text: t("confirm"), onPress: send },
    ]);
  }

  const lacking = offer ? offer.cost - data.balance : 0;
  return (
    <View style={styles.box}>
      {advantage.points > 0 ? (
        <View style={styles.row}>
          <Ionicons name="star" size={16} color={GOLD} />
          <Text style={styles.points}>
            {advantage.unlocked
              ? t("pointsReceived", { points: advantage.points })
              : t("pointsPlanned", { points: advantage.points })}
          </Text>
        </View>
      ) : null}
      {state === "locked" ? (
        <>
          <Text style={styles.points}>{t("goal", { done: advantage.progress, goal: advantage.goal })}</Text>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: advantage.goal, now: advantage.progress }}
            style={styles.bar}
          >
            <View style={[styles.fill, { width: `${Math.round((100 * advantage.progress) / advantage.goal)}%` }]} />
          </View>
          <Text style={styles.small}>{t("goalText")}</Text>
        </>
      ) : null}

      {offer ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={toggle}
            style={styles.partner}
          >
            <Ionicons name="gift-outline" size={18} color={colors.roseDeep} />
            <Text style={styles.partnerText}>{t("partnerLabel")}</Text>
            <Text style={styles.link}>{open ? t("hide") : t("see")}</Text>
          </Pressable>
          {open ? (
            <View>
              <Text style={styles.sponsored}>
                {`${t(`kind_${offer.kind}`)} · ${t("sponsored", { partner: offer.partner })}`}
              </Text>
              <Text style={styles.title}>{offer.title}</Text>
              <Text style={styles.text}>{offer.description}</Text>
              {offer.conditions ? <Text style={styles.small}>{`${t("conditions")} : ${offer.conditions}`}</Text> : null}
              {state === "available" || state === "locked" ? (
                <Text style={styles.small}>
                  {`${offer.cost > 0 ? t("price", { points: offer.cost }) : t("free")} · ${t("until", { date: formatFullDate(offer.endsOn) })}`}
                </Text>
              ) : null}
              {message ? (
                <Text accessibilityRole="alert" style={[styles.message, failed && styles.failed]}>
                  {message}
                </Text>
              ) : null}
              {state === "available" ? (
                offline ? (
                  <Text style={styles.small}>{t("offline")}</Text>
                ) : data.openFrom ? (
                  <Text style={styles.small}>{t("openFrom", { date: formatFullDate(data.openFrom) })}</Text>
                ) : !data.emailVerified ? (
                  <EmailCheck onVerified={() => void onChanged()} />
                ) : lacking > 0 ? (
                  <Text style={styles.points}>{t("missing", { points: lacking })}</Text>
                ) : (
                  <PrimaryButton label={t("claim")} disabled={busy} onPress={claim} />
                )
              ) : null}
              {state === "claimed" && advantage.code ? (
                <>
                  <AdvantageCode code={advantage.code} qr={advantage.qr} validUntil={offer.validUntil} />
                  <Text style={styles.small}>{t("tillNote")}</Text>
                </>
              ) : null}
              {state === "used" || state === "expired" || state === "unavailable" || state === "refunded" ? (
                <Text style={styles.points}>{t(`state_${state}`)}</Text>
              ) : (
                <Text style={styles.small}>{t("optional")}</Text>
              )}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const GOLD = "#C9A84C";
const styles = StyleSheet.create({
  box: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  points: { flexShrink: 1, color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: "800" },
  bar: { marginTop: 7, height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: GOLD },
  partner: { minHeight: 46, marginTop: 4, flexDirection: "row", alignItems: "center", gap: 8 },
  partnerText: { flex: 1, color: colors.roseDeep, fontSize: 15, lineHeight: 21, fontWeight: "900" },
  link: { color: colors.teal, fontSize: 14, lineHeight: 20, fontWeight: "900" },
  sponsored: { color: colors.muted, fontSize: 13, lineHeight: 18, fontWeight: "800" },
  title: { marginTop: 4, color: colors.ink, fontSize: 17, lineHeight: 24, fontWeight: "900" },
  text: { marginTop: 5, color: colors.inkSoft, fontSize: 15, lineHeight: 22 },
  small: { marginTop: 7, color: colors.muted, fontSize: 14, lineHeight: 20 },
  message: { marginTop: 8, color: colors.teal, fontSize: 14, lineHeight: 20, fontWeight: "800" },
  failed: { color: colors.danger },
});
