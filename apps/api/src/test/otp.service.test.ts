import assert from "node:assert/strict";
import test from "node:test";
import { OtpService, normalizeOtpPhone, type OtpRedis } from "../services/otp.service.js";
import { createSmsProvider, FakeSmsProvider } from "../services/sms-provider.js";

class FakeRedis implements OtpRedis {
  readonly store = new Map<string, string>();
  readonly ttl = new Map<string, number>();

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async setex(key: string, seconds: number, value: string): Promise<"OK"> {
    this.store.set(key, value);
    this.ttl.set(key, seconds);
    return "OK";
  }

  async del(key: string): Promise<number> {
    const existed = this.store.delete(key);
    this.ttl.delete(key);
    return existed ? 1 : 0;
  }
}

const phone = "+254700000901";
const otpKey = `otp:${normalizeOtpPhone(phone)}`;

test("OTP send stores only a hashed 6-digit code with expiry and uses fake SMS", async () => {
  const redis = new FakeRedis();
  const smsProvider = new FakeSmsProvider();
  const now = 1_800_000_000_000;
  const service = new OtpService({
    redis,
    smsProvider,
    now: () => now,
    randomCode: () => "123456",
    expiresSeconds: 600,
  });

  const result = await service.sendOtp(phone);
  const raw = redis.store.get(otpKey);
  assert.equal(result.expiresIn, 600);
  assert.ok(raw, "OTP record must be persisted");

  const record = JSON.parse(raw) as { hash?: string; expiresAt?: number; attempts?: number };
  assert.equal(typeof record.hash, "string");
  assert.notEqual(record.hash, "123456", "stored OTP must not be plaintext");
  assert.equal(record.expiresAt, now + 600_000);
  assert.equal(record.attempts, 0);
  assert.equal(redis.ttl.get(otpKey), 600);
  assert.equal(smsProvider.getLastCode(phone), "123456");
});

test("OTP verify accepts matching code once and then invalidates it", async () => {
  const redis = new FakeRedis();
  const smsProvider = new FakeSmsProvider();
  const service = new OtpService({ redis, smsProvider, randomCode: () => "234567" });

  await service.sendOtp(phone);
  await service.verifyOtp(phone, "234567");
  assert.equal(await redis.get(otpKey), null);
  await assert.rejects(service.verifyOtp(phone, "234567"), /invalid or expired/i);
});

test("OTP verify rejects wrong codes and enforces attempt cap", async () => {
  const redis = new FakeRedis();
  const service = new OtpService({
    redis,
    smsProvider: new FakeSmsProvider(),
    randomCode: () => "345678",
    maxAttempts: 2,
  });

  await service.sendOtp(phone);
  await assert.rejects(service.verifyOtp(phone, "000000"), /Invalid verification code/);
  const afterFirst = JSON.parse((await redis.get(otpKey)) ?? "{}") as { attempts?: number };
  assert.equal(afterFirst.attempts, 1);

  await assert.rejects(service.verifyOtp(phone, "111111"), /Invalid verification code/);
  assert.equal(await redis.get(otpKey), null, "record is deleted once attempts are exhausted");
  await assert.rejects(service.verifyOtp(phone, "345678"), /invalid or expired/i);
});

test("OTP verify rejects expired codes and deletes the record", async () => {
  const redis = new FakeRedis();
  let currentTime = 1_800_000_000_000;
  const service = new OtpService({
    redis,
    smsProvider: new FakeSmsProvider(),
    now: () => currentTime,
    randomCode: () => "456789",
    expiresSeconds: 1,
  });

  await service.sendOtp(phone);
  currentTime += 1_001;
  await assert.rejects(service.verifyOtp(phone, "456789"), /invalid or expired/i);
  assert.equal(await redis.get(otpKey), null);
});

test("SMS provider factory always uses fake in test even when Bulk credentials exist", () => {
  const provider = createSmsProvider({
    NODE_ENV: "test",
    OTP_SMS_PROVIDER: "bulk_technologies",
    BULKTECH_API_KEY: "present",
    BULKTECH_SENDER_NAME: "SPORTSBOOK",
  });

  assert.ok(provider instanceof FakeSmsProvider);
});
