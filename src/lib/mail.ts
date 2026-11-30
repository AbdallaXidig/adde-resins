import "server-only";
import nodemailer from "nodemailer";

/**
 * Email goes out one of two ways:
 * - Brevo's HTTPS API when BREVO_API_KEY is set. Use this on Render's free plan,
 *   which blocks the SMTP ports (25, 465, 587).
 * - SMTP when SMTP_HOST is set (works on hosts that allow it).
 * With neither, nothing is sent and callers fall back (reset requests go to the super admin).
 */
export const mailConfigured = () => !!(process.env.BREVO_API_KEY || process.env.SMTP_HOST);

const TIMEOUT_MS = 10_000;

/** "Name <a@b.com>" or "a@b.com" → { name, email }. */
function parseSender(from: string) {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].replace(/^"|"$/g, "") || undefined, email: m[2].trim() } : { email: from.trim() };
}

function sender() {
  const { MAIL_FROM, SMTP_FROM, SMTP_USER } = process.env;
  return MAIL_FROM || SMTP_FROM || SMTP_USER || "";
}

async function sendViaBrevo(to: string, subject: string, text: string) {
  const from = parseSender(sender());
  if (!from.email) throw new Error("Set MAIL_FROM to the sender address verified in Brevo.");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: from.name ?? "Adde General", email: from.email }, to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

async function sendViaSmtp(to: string, subject: string, text: string) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  const port = Number(SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    // Without these a blocked port leaves the form spinning for minutes.
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  await transport.sendMail({ from: sender(), to, subject, text });
}

/** Sends one email to one person. Returns false (and logs why) when email isn't set up or sending fails. */
export async function sendMail(to: string, subject: string, text: string) {
  if (!mailConfigured()) return false;
  try {
    if (process.env.BREVO_API_KEY) await sendViaBrevo(to, subject, text);
    else await sendViaSmtp(to, subject, text);
    return true;
  } catch (error) {
    console.error("Email failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

/** Best effort: submissions are saved first, so a mail failure never loses a customer's request. */
export async function notifyStaff(subject: string, lines: Record<string, string | undefined | null>) {
  const to = process.env.NOTIFY_EMAIL;
  if (!to) return { sent: false as const };
  const text = Object.entries(lines)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return { sent: await sendMail(to, subject, text) };
}
