import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { FakeSmsProvider } from "../../services/sms-provider.js";
import { OtpService, normalizeOtpPhone } from "../../services/otp.service.js";

/**
 * TEST-ONLY OTP support.
 *
 * Registration enforces a real OTP (`otpCode` required at /auth/register). To let
 * the E2E funnel drive that gate without an SMS round-trip, we expose the code the
 * in-memory FakeSmsProvider recorded — but ONLY in test/e2e environments.
 *
 * Security: `registerTestOnlyOtpSupport` is the single mount point and is a no-op
 * unless NODE_ENV is "test"/"e2e". It is therefore provably absent in production
 * (asserted by otp-test-route.guard.test.ts). Nothing here ever talks to a real
 * SMS provider — the recorded codes come from FakeSmsProvider only.
 */

/** Whether the test-only OTP routes may be mounted. Never true in production. */
export function testOnlyOtpEnabled(nodeEnv: string | undefined): boolean {
  return nodeEnv === "test" || nodeEnv === "e2e";
}

export interface OtpPeekOptions {
  smsProvider: FakeSmsProvider;
}

/**
 * GET /last-otp/:phone → { success, code } — the last 6-digit code the
 * FakeSmsProvider "sent" to that phone. Mounted under a /__test__ prefix.
 */
export const otpPeekRoute: FastifyPluginAsync<OtpPeekOptions> = async (fastify, opts) => {
  fastify.get<{ Params: { phone: string } }>("/last-otp/:phone", async (req, reply) => {
    const code = opts.smsProvider.getLastCode(normalizeOtpPhone(req.params.phone));
    if (!code) {
      return reply.status(404).send({ success: false, error: "No OTP recorded for this phone" });
    }
    return reply.send({ success: true, code });
  });
};

/**
 * Mounts the test-only OTP peek route and returns an OtpService bound to the same
 * FakeSmsProvider, for the caller to inject into the auth routes so sent codes are
 * readable back. Returns `undefined` (and mounts nothing) outside test/e2e.
 */
export async function registerTestOnlyOtpSupport(
  app: FastifyInstance,
  nodeEnv: string | undefined
): Promise<OtpService | undefined> {
  if (!testOnlyOtpEnabled(nodeEnv)) return undefined;
  const smsProvider = new FakeSmsProvider();
  await app.register(otpPeekRoute, { prefix: "/__test__", smsProvider });
  return new OtpService({ smsProvider });
}
