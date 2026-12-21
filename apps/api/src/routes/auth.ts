import { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { Queue } from "bullmq";
import { z } from "zod";
import { AuthService } from "../services/auth.service.js";
import { OtpService } from "../services/otp.service.js";
import { normalizeKenyanPhoneNumber } from "../lib/phone.utils.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import {
  RegisterRequestSchema,
  LoginRequestSchema,
  RefreshRequestSchema,
  ForgotPasswordRequestSchema,
  ResetPasswordRequestSchema,
  USER_REGISTERED_JOB,
  type UserRegisteredJob,
} from "@repo/shared";
import { config } from "../config.js";
import { platformQueue } from "../queues.js";
import {
  parseCookies,
  buildSessionCookies,
  buildClearCookies,
  generateCsrfToken,
  REFRESH_COOKIE,
} from "../lib/cookies.js";
import { redis as redisSingleton } from "../redis.js";
import { makeRedisRateLimit, type RateLimitRedis } from "../lib/rate-limit.js";


export interface AuthRouteOptions {
  redis?: RateLimitRedis | null;
  rateLimitOtpMax?: number;
  rateLimitOtpWindowSecs?: number;
  otpService?: Pick<OtpService, "sendOtp" | "verifyOtp">;
  authService?: Pick<AuthService, "register" | "login" | "refreshSession" | "logout" | "getCurrentUser"> & Partial<Pick<AuthService, "verifyUserExists" | "resetPassword">>;
  // Domain-event queue for the decoupled registration bonus (ADR-0006 B-impl-2).
  // Pass null to disable emission (tests); undefined uses the platform queue.
  queue?: Queue | null;
}

const otpBodySchema = z.object({
  phone: z.string().regex(/^\+254\d{9}$/, "Phone must be in +254XXXXXXXXX format"),
});

function handleError(error: unknown, reply: FastifyReply): ReturnType<FastifyReply["send"]> {
  const err = error as { statusCode?: number; message?: string; code?: string; details?: unknown };
  if (err.statusCode) {
    return reply.status(err.statusCode).send({
      success: false,
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }
  return reply.status(500).send({
    success: false,
    error: err.message || "Internal Server Error",
  });
}

export const authRoutes: FastifyPluginAsync<AuthRouteOptions> = async (
  fastify: FastifyInstance,
  opts: AuthRouteOptions
) => {
  const authService = opts.authService ?? new AuthService();
  const otpService = opts.otpService ?? new OtpService();
  const bonusQueue = opts.queue !== undefined ? opts.queue : platformQueue;
  const redisClient = opts.redis !== undefined ? opts.redis : redisSingleton;
  const otpMax = opts.rateLimitOtpMax ?? config.rateLimitOtpMax;
  const otpWindowSecs = opts.rateLimitOtpWindowSecs ?? config.rateLimitOtpWindowSecs;

  const otpRateLimit = redisClient
    ? makeRedisRateLimit({
        redis: redisClient,
        maxRequests: otpMax,
        windowSecs: otpWindowSecs,
        keyPrefix: "rl:otp",
        keyExtractor: (req) => {
          const parsed = otpBodySchema.safeParse(req.body);
          return parsed.success ? parsed.data.phone : null;
        },
      })
    : null;

  /**
   * POST /auth/register
   * Rate-limited: RATE_LIMIT_REGISTER_MAX/min per IP via @fastify/rate-limit
   */
  fastify.post(
    "/register",
    {
      config: {
        rateLimit: {
          max: config.rateLimitRegisterMax,
          timeWindow: config.rateLimitRegisterWindowSecs * 1000,
        },
      },
    },
    async (request, reply) => {
      const parseResult = RegisterRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const firstIssue = parseResult.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parseResult.error.format(),
        });
      }
      try {
        await otpService.verifyOtp(parseResult.data.phone, parseResult.data.otpCode);
        const { otpCode: _otpCode, ...registrationData } = parseResult.data;
        void _otpCode;
        const { user } = await authService.register(registrationData);

        // Registration bonus (ADR-0006 B-impl-2): emit USER_REGISTERED OUT-OF-BAND,
        // after register() has committed. Fire-and-forget so a bonus/queue failure
        // can never roll back or fail a registration that already succeeded — the
        // bonus worker creates the PENDING grant idempotently and retries via BullMQ.
        if (bonusQueue) {
          const payload: UserRegisteredJob = { userId: user.id };
          bonusQueue
            .add(USER_REGISTERED_JOB, payload, {
              jobId: `user-registered-${user.id}`,
              attempts: 5,
              backoff: { type: "exponential", delay: 2000 },
            })
            .catch((queueErr: Error) => {
              fastify.log.error(
                { err: queueErr },
                `[auth] failed to enqueue ${USER_REGISTERED_JOB} for ${user.id}`
              );
            });
        }

        return reply.status(201).send({ success: true, user });
      } catch (error) {
        fastify.log.error(error);
        return handleError(error, reply);
      }
    }
  );

  /**
   * POST /auth/login
   * Rate-limited: RATE_LIMIT_LOGIN_MAX/min per IP via @fastify/rate-limit
   */
  fastify.post(
    "/login",
    {
      config: {
        rateLimit: {
          max: config.rateLimitLoginMax,
          timeWindow: config.rateLimitLoginWindowSecs * 1000,
        },
      },
    },
    async (request, reply) => {
      const parseResult = LoginRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const firstIssue = parseResult.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parseResult.error.format(),
        });
      }
      try {
        const ipAddress = request.ip;
        const userAgent = request.headers["user-agent"];
        const { tokens, user } = await authService.login(parseResult.data, ipAddress, userAgent);
        // Set the session in HttpOnly cookies (access + refresh) plus a readable
        // CSRF token. Tokens remain in the body for non-browser API clients; the
        // web app ignores them and relies solely on the cookies.
        const csrfToken = generateCsrfToken();
        reply.header("set-cookie", buildSessionCookies({ ...tokens, csrfToken }));
        return reply.status(200).send({ success: true, tokens, user, csrfToken });
      } catch (error) {
        fastify.log.error(error);
        return handleError(error, reply);
      }
    }
  );

  /**
   * POST /auth/refresh
   */
  fastify.post("/refresh", async (request, reply) => {
    // Prefer the HttpOnly refresh cookie (browser flow); fall back to a body
    // token for non-browser API clients.
    const cookies = parseCookies(request.headers.cookie);
    let refreshToken = cookies[REFRESH_COOKIE];
    if (!refreshToken) {
      const parseResult = RefreshRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const firstIssue = parseResult.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parseResult.error.format(),
        });
      }
      refreshToken = parseResult.data.refreshToken;
    }
    try {
      const tokens = await authService.refreshSession(refreshToken);
      // Rotate the cookies (and CSRF token) so the new access JWT is in place
      // before the old one expires — no silent mid-session logout.
      const csrfToken = generateCsrfToken();
      reply.header("set-cookie", buildSessionCookies({ ...tokens, csrfToken }));
      return reply.status(200).send({ success: true, tokens, csrfToken });
    } catch (error) {
      fastify.log.error(error);
      return handleError(error, reply);
    }
  });

  /**
   * POST /auth/logout
   */
  fastify.post("/logout", async (request, reply) => {
    // Take the refresh token from the cookie (browser) or body (API client).
    // Logout is best-effort: always clear cookies, even with no/invalid token.
    const cookies = parseCookies(request.headers.cookie);
    let refreshToken = cookies[REFRESH_COOKIE];
    if (!refreshToken) {
      const parseResult = RefreshRequestSchema.safeParse(request.body);
      if (parseResult.success) refreshToken = parseResult.data.refreshToken;
    }
    try {
      if (refreshToken) await authService.logout(refreshToken);
      reply.header("set-cookie", buildClearCookies());
      return reply.status(200).send({ success: true, message: "Logged out successfully" });
    } catch (error) {
      fastify.log.error(error);
      reply.header("set-cookie", buildClearCookies());
      return reply.status(200).send({ success: true, message: "Logged out successfully" });
    }
  });

  /**
   * GET /auth/me
   */
  fastify.get("/me", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    try {
      const userId = request.user!.userId;
      const user = await authService.getCurrentUser(userId);
      return reply.status(200).send({ success: true, data: user });
    } catch (error) {
      fastify.log.error(error);
      return handleError(error, reply);
    }
  });

  /**
   * POST /auth/otp/send
   * Rate-limited: RATE_LIMIT_OTP_MAX/min keyed by normalized phone.
   */
  fastify.post(
    "/otp/send",
    { preHandler: otpRateLimit ? [otpRateLimit] : [] },
    async (request, reply) => {
      const parsed = otpBodySchema.safeParse(request.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parsed.error.format(),
        });
      }
      const result = await otpService.sendOtp(parsed.data.phone);
      return reply.status(200).send({ success: true, ...result });
    }
  );

  /**
   * POST /auth/otp/verify
   * Rate-limited: RATE_LIMIT_OTP_MAX/min keyed by normalized phone.
   */
  fastify.post(
    "/otp/verify",
    { preHandler: otpRateLimit ? [otpRateLimit] : [] },
    async (request, reply) => {
      const verifySchema = otpBodySchema.extend({ code: z.string().length(6) });
      const parsed = verifySchema.safeParse(request.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parsed.error.format(),
        });
      }
      await otpService.verifyOtp(parsed.data.phone, parsed.data.code);
      return reply.status(200).send({ success: true });
    }
  );

  /**
   * POST /auth/password/forgot
   */
  fastify.post(
    "/password/forgot",
    async (request, reply) => {
      const parseResult = ForgotPasswordRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const firstIssue = parseResult.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parseResult.error.format(),
        });
      }
      try {
        await authService.verifyUserExists!(parseResult.data.phone);
        const result = await otpService.sendOtp(parseResult.data.phone);
        return reply.status(200).send({ success: true, ...result });
      } catch (error) {
        fastify.log.error(error);
        return handleError(error, reply);
      }
    }
  );

  /**
   * POST /auth/password/reset
   */
  fastify.post(
    "/password/reset",
    async (request, reply) => {
      const parseResult = ResetPasswordRequestSchema.safeParse(request.body);
      if (!parseResult.success) {
        const firstIssue = parseResult.error.issues[0];
        return reply.status(400).send({
          success: false,
          error: firstIssue ? firstIssue.message : "Validation error",
          details: parseResult.error.format(),
        });
      }
      try {
        await otpService.verifyOtp(parseResult.data.phone, parseResult.data.otpCode);
        await authService.resetPassword!(parseResult.data.phone, parseResult.data.newPassword);
        return reply.status(200).send({ success: true, message: "Password reset successfully" });
      } catch (error) {
        fastify.log.error(error);
        return handleError(error, reply);
      }
    }
  );
};
