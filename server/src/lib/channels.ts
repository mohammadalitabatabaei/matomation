// server/src/lib/channels.ts
import "dotenv/config";
import nodemailer from "nodemailer";

export type EmailPayload = {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  from?: string;
};

export type SmsPayload = {
  to: string;
  text: string;
};

// اگر بخوای فعلاً فقط لاگ کنیم و چیزی ارسال نشه، این رو در .env بذار:
// CHANNEL_LOG_ONLY=1
const LOG_ONLY = process.env.CHANNEL_LOG_ONLY === "1";

// ---- Nodemailer transporter (SMTP یا JSON) ----
let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (transporter) return transporter;
  if (LOG_ONLY) return null;

  // گزینه 1: کانفیگ JSON در متغیر محیطی
  // مثال:
  // NODEMAILER_TRANSPORT={"host":"smtp.mailtrap.io","port":2525,"auth":{"user":"u","pass":"p"}}
  const json = process.env.NODEMAILER_TRANSPORT;
  if (json) {
    try {
      const conf = JSON.parse(json);
      transporter = nodemailer.createTransport(conf);
      return transporter;
    } catch {
      console.warn("[channels] Invalid NODEMAILER_TRANSPORT JSON, falling back...");
    }
  }

  // گزینه 2: پارامترهای SMTP
  // SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE=1, SMTP_FROM
  if (process.env.SMTP_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === "1",
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    } as any);
    return transporter;
  }

  // در غیر اینصورت، لاگ فقط
  return null;
}

export async function sendEmail(p: EmailPayload): Promise<void> {
  const t = getTransporter();
  if (!t) {
    console.log(`[email:LOG_ONLY] to=${p.to} subject=${p.subject}`);
    if (p.text) console.log(`[email:text] ${p.text}`);
    if (p.html) console.log(`[email:html] ${p.html}`);
    return;
  }
  const from =
    p.from ||
    process.env.MAIL_FROM ||
    process.env.SMTP_FROM ||
    "no-reply@example.com";

  await t.sendMail({
    from,
    to: p.to,
    subject: p.subject,
    html: p.html,
    text: p.text,
  });
}

export async function sendSMS(p: SmsPayload): Promise<void> {
  // پیش‌فرض: فقط لاگ (بدون نیاز به پکیج اضافه)
  if (LOG_ONLY || !process.env.TWILIO_SID) {
    console.log(`[sms:LOG_ONLY] to=${p.to} text=${p.text}`);
    return;
  }

  // اگر واقعاً می‌خوای Twilio استفاده کنی، این متغیرها رو در .env ست کن:
  // TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM
  // و پکیج twilio رو نصب کن:  npm i twilio
  try {
    const twilio = await import("twilio");
    const client = (twilio as any).default(
      process.env.TWILIO_SID,
      process.env.TWILIO_TOKEN
    );
    await client.messages.create({
      from: process.env.TWILIO_FROM,
      to: p.to,
      body: p.text,
    });
  } catch (e) {
    console.log(
      `[sms:FALLBACK_NO_TWILIO] to=${p.to} text=${p.text} (install twilio or set CHANNEL_LOG_ONLY=1)`
    );
  }
}

export default { sendEmail, sendSMS };
