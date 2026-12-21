import { ValidationError } from "@repo/shared";
import { z } from "zod";

export type SmsMessage = {
  to: string;
  message: string;
};

export interface SmsProvider {
  send(message: SmsMessage): Promise<void>;
}

export class FakeSmsProvider implements SmsProvider {
  private readonly sentMessages: SmsMessage[] = [];

  async send(message: SmsMessage): Promise<void> {
    this.sentMessages.push(message);
  }

  get messages(): readonly SmsMessage[] {
    return this.sentMessages;
  }

  getLastCode(to: string): string | null {
    const lastMessage = [...this.sentMessages].reverse().find((message) => message.to === to);
    return lastMessage?.message.match(/\b\d{6}\b/)?.[0] ?? null;
  }

  clear(): void {
    this.sentMessages.length = 0;
  }
}

const bulkTechResponseSchema = z.array(
  z.object({
    status_code: z.union([z.string(), z.number()]),
    status_desc: z.string().optional(),
  })
);

export class BulkTechSmsProvider implements SmsProvider {
  constructor(
    private readonly apiKey: string,
    private readonly senderName: string,
    private readonly endpoint = "https://api.bulk.ke/sms/sendsms"
  ) {}

  async send({ to, message }: SmsMessage): Promise<void> {
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        h_api_key: this.apiKey,
      },
      body: JSON.stringify({
        mobile: to.replace(/^\+/, ""),
        response_type: "json",
        sender_name: this.senderName,
        service_id: 0,
        message,
      }),
    });

    const text = await response.text().catch(() => "");
    if (!response.ok) {
      throw new ValidationError(`Failed to send verification SMS: ${text.slice(0, 160)}`);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new ValidationError("Failed to parse SMS provider response");
    }

    const parsed = bulkTechResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ValidationError("Failed to parse SMS provider response");
    }

    const first = parsed.data[0];
    if (!first || String(first.status_code) !== "1000") {
      throw new ValidationError(
        `Failed to send verification SMS: ${first?.status_desc ?? "provider rejected request"}`
      );
    }
  }
}

export function createSmsProvider(env: NodeJS.ProcessEnv = process.env): SmsProvider {
  const provider = env.OTP_SMS_PROVIDER ?? env.SMS_PROVIDER;
  const apiKey = env.BULKTECH_API_KEY ?? env.SMS_API_KEY;
  const senderName = env.BULKTECH_SENDER_NAME ?? env.BULKTECH_SENDER_ID ?? env.SMS_SENDER_ID;
  const wantsBulk = provider === "bulk_technologies";

  if (env.NODE_ENV === "test") {
    return new FakeSmsProvider();
  }

  if (wantsBulk && apiKey && senderName) {
    return new BulkTechSmsProvider(apiKey, senderName);
  }

  if (env.NODE_ENV === "production" && wantsBulk) {
    throw new Error("Bulk Technologies SMS provider is configured but missing BULKTECH_API_KEY or BULKTECH_SENDER_NAME");
  }

  return new FakeSmsProvider();
}

