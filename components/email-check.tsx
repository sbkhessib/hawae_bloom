import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { PrimaryButton } from "@/components/journey-ui";
import { LANGUAGE } from "@/src/i18n/core";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { api, ApiError } from "@/src/lib/api-client";
import { colors } from "@/src/theme/colors";

/** Asked once, before the first advantage: a gift has a real value. */
export function EmailCheck({ onVerified }: { onVerified: () => void }) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, failure: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
      setFailed(false);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setFailed(true);
      setMessage(
        status === 422 ? t("wrongCode") : status === 429 ? t("tooMany") : status === 409 ? t("addressTaken") : failure,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("verifyTitle")}
      </Text>
      <Text style={styles.text}>{t("verifyText")}</Text>
      {message ? (
        <Text accessibilityRole="alert" style={[styles.message, failed && styles.failed]}>
          {message}
        </Text>
      ) : null}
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
              void run(async () => {
                await api("/v1/me/email/verify", { method: "POST", body: { code } });
                onVerified();
              }, t("mailDown"))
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
              setMessage(t("codeSent"));
            }, t("mailDown"))
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, padding: 13, borderRadius: 14, backgroundColor: colors.tealMist },
  title: { color: colors.ink, fontSize: 15, lineHeight: 21, fontWeight: "900" },
  text: { marginTop: 5, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  message: { marginTop: 8, color: colors.teal, fontSize: 14, lineHeight: 20, fontWeight: "800" },
  failed: { color: colors.danger },
  input: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 20,
  },
});
