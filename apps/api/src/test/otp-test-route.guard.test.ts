/**
 * B-09 — guard for the TEST-ONLY OTP peek mechanism.
 *
 * The E2E funnel reads back the registration OTP via GET /__test__/last-otp/:phone.
 * This proves that mechanism is mounted ONLY in test/e2e and is provably absent in
 * production (the gate that lets the E2E drive OTP can never leak real codes live).
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { FakeSmsProvider } from "../services/sms-provider.js";
import { OtpService } from "../services/otp.service.js";
import {
  otpPeekRoute,
  registerTestOnlyOtpSupport,
  testOnlyOtpEnabled,
} from "../routes/test-only/otp-test-support.js";

test("TO-1: peek route returns the FakeSmsProvider's recorded code (phone normalized)", async () => {
  const smsProvider = new FakeSmsProvider();
  await smsProvider.send({
    to: "+254712345678",
    message: "Your Sportsbook Platform verification code is 654321. It expires in 5 minutes.",
  });

  const app = Fastify({ logger: false });
  await app.register(otpPeekRoute, { prefix: "/__test__", smsProvider });
  await app.ready();
  try {
    // Pass the local "0712345678" form — the route must normalize to +254… to match.
    const res = await app.inject({ method: "GET", url: "/__test__/last-otp/0712345678" });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { success: true, code: "654321" });
  } finally {
    await app.close();
  }
});

test("TO-2: PRODUCTION — registerTestOnlyOtpSupport mounts nothing (route 404, returns undefined)", async () => {
  const app = Fastify({ logger: false });
  const svc = await registerTestOnlyOtpSupport(app, "production");
  await app.ready();
  try {
    assert.equal(svc, undefined, "must not return an OtpService in production");
    const res = await app.inject({ method: "GET", url: "/__test__/last-otp/0712345678" });
    assert.equal(res.statusCode, 404, "peek route must not exist in production");
    // Fastify's default 404 — proves no handler is mounted (not our handler's body).
    assert.notEqual(res.json<{ error?: string }>().error, "No OTP recorded for this phone");
  } finally {
    await app.close();
  }
});

test("TO-3: TEST — registerTestOnlyOtpSupport mounts the route and returns a bound OtpService", async () => {
  const app = Fastify({ logger: false });
  const svc = await registerTestOnlyOtpSupport(app, "test");
  await app.ready();
  try {
    assert.ok(svc instanceof OtpService, "must return an OtpService in test");
    // Route is mounted: an unknown phone hits OUR handler (its 404 body), not Fastify's.
    const res = await app.inject({ method: "GET", url: "/__test__/last-otp/0712345678" });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json<{ error: string }>().error, "No OTP recorded for this phone");
  } finally {
    await app.close();
  }
});

test("TO-4: testOnlyOtpEnabled is true only for test/e2e", () => {
  assert.equal(testOnlyOtpEnabled("test"), true);
  assert.equal(testOnlyOtpEnabled("e2e"), true);
  assert.equal(testOnlyOtpEnabled("production"), false);
  assert.equal(testOnlyOtpEnabled("staging"), false);
  assert.equal(testOnlyOtpEnabled("development"), false);
  assert.equal(testOnlyOtpEnabled(undefined), false);
});
