import crypto from "node:crypto";
import type { Redis } from "ioredis";
import { AppError, ValidationError } from "@repo/shared";
import { redis as redisSingleton } from "../redis.js";
import { createSmsProvider, type SmsProvider } from "./sms-provider.js";

export type OtpRecord = {
  hash: string;
  expiresAt: number;
  attempts: number;
};

export interface OtpRedis {
  get(key: string): Promise<string | null>;
  setex(key: string, seconds: number, value: string): Promise<unknown>;
  del(key: string): Promise<number>;
}

const memoryOtp = new Map<string, OtpRecord>();

export function normalizeOtpPhone(phone: string): string {
  let clean = phone.trim().replace(/\D/g, "");
  if (clean.startsWith("0")) clean = `254${clean.slice(1)}`;
  if (!clean.startsWith("254")) clean = `254${clean}`;
  return `+${clean}`;
}

function otpKey(phone: string): string {
  return `otp:${normalizeOtpPhone(phone)}`;
}

function hashOtp(phone: string, code: string): string {
  return crypto
    .createHash("sha256")
    .update(`${normalizeOtpPhone(phone)}:${code}:${process.env.JWT_ACCESS_SECRET ?? "dev"}`)
    .digest("hex");
}

function parseOtpRecord(raw: string | OtpRecord): OtpRecord {
  if (typeof raw !== "string") return raw;
  const parsed = JSON.parse(raw) as Partial<OtpRecord>;
  if (typeof parsed.hash !== "string" || typeof parsed.expiresAt !== "number") {
    // Diagnostic code (permanent): the stored record could not be parsed.
    throw new AppError("Verification code is invalid or expired", "OTP_MALFORMED", 400);
  }
  return {
    hash: parsed.hash,
    expiresAt: parsed.expiresAt,
    attempts: typeof parsed.attempts === "number" ? parsed.attempts : 0,
  };
}

export class OtpService {
  private readonly redis: OtpRedis | null;
  private readonly expiresSeconds: number;
  private readonly debugResponse: boolean;
  private readonly smsProvider: SmsProvider;
  private readonly now: () => number;
  private readonly randomCode: () => string;
  private readonly maxAttempts: number;

  constructor(deps?: {
    redis?: OtpRedis | null;
    expiresSeconds?: number;
    debugResponse?: boolean;
    smsProvider?: SmsProvider;
    now?: () => number;
    randomCode?: () => string;
    maxAttempts?: number;
  }) {
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.expiresSeconds = deps?.expiresSeconds ?? Number(process.env.OTP_EXPIRES_SECONDS ?? "300");
    this.debugResponse = deps?.debugResponse ?? process.env.OTP_DEBUG_RESPONSE === "true";
    this.smsProvider = deps?.smsProvider ?? createSmsProvider();
    this.now = deps?.now ?? Date.now;
    this.randomCode = deps?.randomCode ?? (() => crypto.randomInt(100000, 1000000).toString());
    this.maxAttempts = deps?.maxAttempts ?? Number(process.env.OTP_MAX_ATTEMPTS ?? "3");
  }

  async sendOtp(phone: string): Promise<{ expiresIn: number; debugCode?: string }> {
    const normalized = normalizeOtpPhone(phone);
    const code = this.randomCode();
    if (!/^\d{6}$/.test(code)) {
      throw new ValidationError("Generated verification code is invalid");
    }

    const record: OtpRecord = {
      hash: hashOtp(normalized, code),
      expiresAt: this.now() + this.expiresSeconds * 1000,
      attempts: 0,
    };

    await this.writeRecord(normalized, record);

    try {
      await this.smsProvider.send({
        to: normalized,
        message: `Your Sportsbook Platform verification code is ${code}. It expires in ${Math.ceil(this.expiresSeconds / 60)} minutes.`,
      });
    } catch (error) {
      await this.deleteRecord(normalized);
      throw error;
    }

    if (this.debugResponse || process.env.NODE_ENV !== "production") {
      console.log(`[otp] Code for ${normalized}: ${code}`);
    }

    return {
      expiresIn: this.expiresSeconds,
      ...(this.debugResponse ? { debugCode: code } : {}),
    };
  }

  async verifyOtp(phone: string, code: string): Promise<void> {
    const normalized = normalizeOtpPhone(phone);
    const raw = await this.readRecord(normalized);
    // Diagnostic code (permanent): no record found for this phone at verify time.
    if (!raw) throw new AppError("Verification code is invalid or expired", "OTP_NO_RECORD", 400);

    const record = parseOtpRecord(raw);
    if (record.expiresAt <= this.now()) {
      await this.deleteRecord(normalized);
      // Diagnostic code (permanent): record existed but its TTL had elapsed.
      throw new AppError("Verification code is invalid or expired", "OTP_EXPIRED", 400);
    }

    if (record.attempts >= this.maxAttempts) {
      await this.deleteRecord(normalized);
      throw new ValidationError("Too many invalid verification attempts");
    }

    if (record.hash !== hashOtp(normalized, code)) {
      const updated = { ...record, attempts: record.attempts + 1 };
      if (updated.attempts >= this.maxAttempts) {
        await this.deleteRecord(normalized);
      } else {
        await this.writeRecord(normalized, updated);
      }
      throw new ValidationError("Invalid verification code");
    }

    await this.deleteRecord(normalized);
  }

  private async readRecord(phone: string): Promise<string | OtpRecord | null> {
    const key = otpKey(phone);
    return this.redis ? await this.redis.get(key) : memoryOtp.get(key) ?? null;
  }

  private async writeRecord(phone: string, record: OtpRecord): Promise<void> {
    const key = otpKey(phone);
    if (this.redis) {
      await this.redis.setex(key, this.expiresSeconds, JSON.stringify(record));
    } else {
      memoryOtp.set(key, record);
    }
  }

  private async deleteRecord(phone: string): Promise<void> {
    const key = otpKey(phone);
    if (this.redis) await this.redis.del(key);
    else memoryOtp.delete(key);
  }
}
