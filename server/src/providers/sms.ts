// src/providers/sms.ts
export type SmsPayload = { to: string; text: string };

export interface SmsProvider {
  send(p: SmsPayload): Promise<{ ok: true }>;
}

/** ماک: فقط روی کنسول چاپ می‌کند */
export class MockSms implements SmsProvider {
  async send(p: SmsPayload) {
    console.log("[SMS][MOCK]", p.to, p.text);
    return { ok: true as const };
  }
}

// TODO: اینجا بعداً می‌تونی Kavenegar/‌Ghasedak/‌Twilio اضافه کنی.
export function getSmsProvider(): SmsProvider {
  const provider = process.env.SMS_PROVIDER || "mock";
  switch (provider) {
    // case "kavenegar": return new KavenegarSms(process.env.KAVENEGAR_API_KEY!);
    default:
      return new MockSms();
  }
}
