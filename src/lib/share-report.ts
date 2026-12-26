import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/** Turns a report into a PDF and opens the phone's share sheet: she chooses who receives it. On the web, prints it. */
export async function shareReport(html: string, dialogTitle: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return;
    const report = window.open("", "_blank");
    if (!report) return;
    report.document.open();
    report.document.write(html);
    report.document.close();
    report.focus();
    report.print();
    return;
  }
  const result = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(result.uri, { mimeType: "application/pdf", dialogTitle });
}
