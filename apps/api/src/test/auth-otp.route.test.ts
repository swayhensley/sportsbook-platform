import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { authRoutes } from "../routes/auth.js";
import type { AuthService } from "../services/auth.service.js";
import type { OtpService } from "../services/otp.service.js";
import type { AuthUser, RegisterRequest } from "@repo/shared";

const authUser: AuthUser = {
  id: "user-test",
  publicId: "UNDATEST",
  phone: "+254700000902",
  email: "test@example.com",
  role: "PLAYER",
  status: "ACTIVE",
  verificationStatus: "NOT_STARTED",
  profile: null,
  lastLoginAt: null,
  createdAt: new Date(0).toISOString(),
};

function makeAuthService(): Pick<AuthService, "register" | "login" | "refreshSession" | "logout" | "getCurrentUser"> {
  return {
    register: async (_data: RegisterRequest) => ({ user: authUser }),
    login: async () => ({
      tokens: { accessToken: "access", refreshToken: "refresh", expiresIn: 900 },
      user: authUser,
    }),
    refreshSession: async () => ({ accessToken: "access", refreshToken: "refresh", expiresIn: 900 }),
    logout: async () => undefined,
    getCurrentUser: async () => authUser,
  };
}

test("POST /auth/register requires and verifies OTP before creating account", async () => {
  const verified: Array<{ phone: string; code: string }> = [];
  const otpService: Pick<OtpService, "sendOtp" | "verifyOtp"> = {
    sendOtp: async () => ({ expiresIn: 300 }),
    verifyOtp: async (phone, code) => {
      verified.push({ phone, code });
    },
  };

  const app = Fastify({ logger: false });
  await app.register(authRoutes, {
    prefix: "/auth",
    redis: null,
    authService: makeAuthService(),
    otpService,
  });
  await app.ready();

  try {
    const missingOtp = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { "content-type": "application/json" },
      payload: {
        phone: "+254700000902",
        password: "Password123",
        email: "test@example.com",
        dateOfBirth: "1990-01-01",
      },
    });
    assert.equal(missingOtp.statusCode, 400);
    assert.equal(verified.length, 0);

    const withOtp = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { "content-type": "application/json" },
      payload: {
        phone: "+254700000902",
        password: "Password123",
        email: "test@example.com",
        dateOfBirth: "1990-01-01",
        otpCode: "123456",
      },
    });
    assert.equal(withOtp.statusCode, 201);
    assert.deepEqual(verified, [{ phone: "+254700000902", code: "123456" }]);
  } finally {
    await app.close();
  }
});
