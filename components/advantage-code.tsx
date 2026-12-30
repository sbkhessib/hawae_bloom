import { StyleSheet, Text, View } from "react-native";
import { tGifts as t } from "@/src/i18n/texts/gifts";
import { formatFullDate } from "@/src/lib/dates";
import { qrRuns } from "@/src/lib/gifts";
import { colors } from "@/src/theme/colors";

const QR_SIZE = 176;

/** The code to show, large, and its QR code when the partner scans it. */
export function AdvantageCode({ code, qr, validUntil }: { code: string; qr: string[] | null; validUntil: string }) {
  const unit = qr ? QR_SIZE / qr.length : 0;
  return (
    <View style={styles.box}>
      <Text style={styles.small}>{t("code")}</Text>
      {/* The code reads from left to right in every language. */}
      <Text selectable adjustsFontSizeToFit numberOfLines={1} style={styles.code}>{`\u2066${code}\u2069`}</Text>
      {qr ? (
        // Always dark on white, so that a scanner reads it in dark mode too.
        <View accessible accessibilityRole="image" accessibilityLabel={t("qrLabel")} style={styles.qr}>
          <View style={styles.qrInner}>
            {qr.flatMap((row, y) =>
              qrRuns(row).map(({ start, length }) => (
                <View
                  key={`${y}:${start}`}
                  style={[
                    styles.module,
                    // Slightly larger than the cell: no white line between two rows.
                    { left: start * unit, top: y * unit, width: length * unit + 0.4, height: unit + 0.4 },
                  ]}
                />
              )),
            )}
          </View>
        </View>
      ) : null}
      <Text style={styles.small}>{t("validUntil", { date: formatFullDate(validUntil) })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 10, alignItems: "center" },
  small: { marginTop: 4, color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  code: { marginVertical: 4, color: colors.ink, fontSize: 23, lineHeight: 32, fontWeight: "900", letterSpacing: 1 },
  qr: { marginVertical: 8, padding: 14, borderRadius: 14, backgroundColor: "#FFFFFF" },
  qrInner: { width: QR_SIZE, height: QR_SIZE, direction: "ltr" },
  module: { position: "absolute", backgroundColor: "#102526" },
});
