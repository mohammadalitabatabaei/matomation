// src/providers/email.ts
export type EmailPayload = { to: string; subject: string; html?: string; text?: string };

export interface EmailProvider {
  send(p: EmailPayload): Promise<{ ok: true }>;
}

/** ماک: فقط روی کنسول چاپ می‌کند */
export class MockEmail implements EmailProvider {
  async send(p: EmailPayload) {
    console.log("[EMAIL][MOCK]", p.to, p.subject, p.text || p.html);
    return { ok: true as const };
  }
}

// TODO: اینجا بعداً می‌تونی Nodemailer/Mailgun/SES اضافه کنی.
export function getEmailProvider(): EmailProvider {
  const provider = process.env.EMAIL_PROVIDER || "mock";
  switch (provider) {
    // case "mailgun": return new MailgunEmail({ key: process.env.MAILGUN_KEY!, domain: process.env.MAILGUN_DOMAIN! });
    default:
      return new MockEmail();
  }
}
