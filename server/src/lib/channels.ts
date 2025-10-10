// server/src/lib/channels.ts
import { logger } from "../logger";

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

const LOG_ONLY = process.env.CHANNEL_LOG_ONLY !== "0";

export async function sendEmail(payload: EmailPayload): Promise<void> {
  if (LOG_ONLY) {
    logger.info({ payload }, "email_log_only");
    return;
  }

  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === "1",
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    } as any);
    await transport.sendMail({
      from: payload.from ?? process.env.MAIL_FROM ?? "no-reply@example.com",
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
  } catch (error) {
    logger.error({ error, payload }, "email_send_failed_falling_back_to_log");
    logger.info({ payload }, "email_log_only");
  }
}

export async function sendSMS(payload: SmsPayload): Promise<void> {
  if (LOG_ONLY || !process.env.TWILIO_SID) {
    logger.info({ payload }, "sms_log_only");
    return;
  }

  try {
    const twilio = await import("twilio");
    const client = (twilio as any).default(
      process.env.TWILIO_SID,
      process.env.TWILIO_TOKEN
    );
    await client.messages.create({
      from: process.env.TWILIO_FROM,
      to: payload.to,
      body: payload.text,
    });
  } catch (error) {
    logger.error({ error, payload }, "sms_send_failed_falling_back_to_log");
    logger.info({ payload }, "sms_log_only");
  }
}

export default { sendEmail, sendSMS };
