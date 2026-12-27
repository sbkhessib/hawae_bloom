import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { ServerConfig } from "./config";
import type { Queryable } from "./db";
import type { MailMessage } from "./newsletter";
import type { ResetLanguage } from "./password-reset";

const MINUTES = 15;
const MAX_ATTEMPTS = 5;
/** Codes sent to one address in an hour. */
const MAX_SENT = 5;

const TEXTS: Record<ResetLanguage, { subject: string; intro: string; valid: string; ignore: string }> = {
  fr: {
    subject: "Confirmez votre adresse, Hawae Bloom",
    intro: "Voici le code pour confirmer votre adresse e-mail et ouvrir vos cadeaux :",
    valid: `Il est valable ${MINUTES} minutes. Ne le donnez à personne.`,
    ignore: "Vous n'avez rien demandé ? Ignorez cet e-mail.",
  },
  en: {
    subject: "Confirm your address, Hawae Bloom",
    intro: "Here is the code to confirm your e-mail address and open your gifts:",
    valid: `It is valid for ${MINUTES} minutes. Do not give it to anyone.`,
    ignore: "You did not ask for this? Ignore this e-mail.",
  },
  ar: {
    subject: "أكّدي عنوانكِ، Hawae Bloom",
    intro: "هذا هو الرمز لتأكيد بريدكِ الإلكتروني وفتح هداياكِ:",
    valid: `الرمز صالح لمدة ${MINUTES} دقيقة. لا تعطيه لأحد.`,
    ignore: "لم تطلبي شيئًا؟ تجاهلي هذه الرسالة.",
  },
  aeb: {
    subject: "أكّد الإيمايل متاعك، Hawae Bloom",
    intro: "هاذا الكود باش تأكّد الإيمايل متاعك وتحلّ الهدايا متاعك:",
    valid: `يصلح ${MINUTES} دقيقة. ما تعطيه لحتى حد.`,
    ignore: "ما طلبت شي؟ ما تعمل شي.",
  },
};

export function emailCheckMail(to: string, code: string, language: ResetLanguage): MailMessage {
  const text = TEXTS[language];
  const rtl = language === "ar" || language === "aeb";
  return {
    to,
    subject: text.subject,
    text: [text.intro, code, text.valid, text.ignore, "Hawae Bloom"].join("\n\n"),
    html: `<div dir="${rtl ? "rtl" : "ltr"}" style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#17383a">
<p>${text.intro}</p>
<p dir="ltr" style="font-size:30px;font-weight:bold;letter-spacing:4px">${code}</p>
<p>${text.valid}</p>
<p>${text.ignore}</p>
<p>Hawae Bloom</p></div>`,
  };
}

const hashCode = (config: ServerConfig, userId: string, code: string) =>
  createHmac("sha256", config.jwtSecret).update(`email-check:${userId}:${code}`).digest("hex");

/** A new code, or null when too many were asked for within the hour. */
export async function createEmailCode(db: Queryable, config: ServerConfig, userId: string): Promise<string | null> {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const rows = await db.query(
    `INSERT INTO email_verifications AS v (user_id, code_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3))
     ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0,
       sent_count = CASE WHEN v.sent_at < now() - interval '1 hour' THEN 1 ELSE v.sent_count + 1 END,
       sent_at = CASE WHEN v.sent_at < now() - interval '1 hour' THEN now() ELSE v.sent_at END
     WHERE v.sent_at < now() - interval '1 hour' OR v.sent_count < $4
     RETURNING user_id`,
    [userId, hashCode(config, userId, code), MINUTES, MAX_SENT],
  );
  return rows.length ? code : null;
}

/** The mailbox behind an address: "+tag" is ignored everywhere, and dots too at Gmail. */
export function mailboxOf(address: string): string {
  const [name = "", domain = ""] = address.trim().toLowerCase().split("@");
  const base = name.split("+")[0]!;
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${base.replaceAll(".", "")}@gmail.com`
    : `${base}@${domain}`;
}

/**
 * The attempt is counted before the comparison, so that simultaneous guesses
 * all count. "taken": another account already confirmed this mailbox.
 */
export async function confirmEmail(
  db: Queryable,
  config: ServerConfig,
  userId: string,
  code: string,
): Promise<"ok" | "wrong" | "taken"> {
  const [row] = await db.query<{ code_hash: string; email: string }>(
    `UPDATE email_verifications v SET attempts = v.attempts + 1 FROM users u
     WHERE u.id = v.user_id AND v.user_id = $1 AND v.expires_at > now() AND v.attempts < $2 RETURNING v.code_hash, u.email`,
    [userId, MAX_ATTEMPTS],
  );
  if (!row || !timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(config, userId, code)))) return "wrong";
  const mailbox = mailboxOf(row.email);
  try {
    const updated = await db.query(
      `UPDATE users SET email_verified_at = now(), verified_mailbox = $2
       WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM users other WHERE other.verified_mailbox = $2 AND other.id <> $1) RETURNING id`,
      [userId, mailbox],
    );
    if (!updated.length) return "taken";
  } catch (error) {
    // Two accounts confirming at the same moment: the unique index lets only one through.
    if ((error as { code?: string }).code === "23505") return "taken";
    throw error;
  }
  await db.query("DELETE FROM email_verifications WHERE user_id = $1", [userId]);
  return "ok";
}
