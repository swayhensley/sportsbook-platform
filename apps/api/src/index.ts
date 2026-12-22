import "dotenv/config";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyError } from "fastify";
import type { HealthResponse } from "@repo/shared";
import { config } from "./config.js";
import { redis, connectRedis } from "./redis.js";
import { platformQueue } from "./queues.js";
import { oddsRoutes } from "./routes/odds.js";
import { riskRoutes } from "./routes/risk.js";
import { authRoutes } from "./routes/auth.js";
import { registerTestOnlyOtpSupport } from "./routes/test-only/otp-test-support.js";
import { walletRoutes } from "./routes/wallets.js";
import { paymentRoutes } from "./routes/payments.js";
import { gamesRoutes } from "./routes/games.js";
import { demoGamesRoutes } from "./routes/demo-games.js";
import { betsPlaceRoute } from "./routes/bets/place.route.js";
import { betsV1Routes } from "./routes/bets.v1.js";
// TODO(phase-3): generic seamless-wallet casino webhook is UNMOUNTED until the
// Phase-3 provider work lands. It has no signature/HMAC verification (Foundation
// Audit risk #5 — an exposed unauthenticated wallet debit/credit/rollback path).
// Re-enable only once provider signature verification is implemented.
// import { casinoWebhooksRoutes } from "./routes/webhooks/casino.js";
import { palaceWebhooksRoutes } from "./routes/webhooks/palace.js";
import { mpesaPaymentRoute } from "./routes/payments/mpesa.route.js";
import { withdrawalRoute } from "./routes/payments/withdrawal.route.js";
import { mpesaWebhookRoute } from "./routes/webhooks/mpesa.route.js";
import { mpesaB2CWebhookRoute } from "./routes/webhooks/mpesa-b2c.route.js";
import { resultsWebhookRoute } from "./routes/webhooks/results.route.js";
import { adminResultsRoute } from "./routes/admin/results.route.js";
import { adminMetricsRoute } from "./routes/admin/metrics.route.js";
import { adminBetsRoute } from "./routes/admin/bets.route.js";
import { adminUsersRoute } from "./routes/admin/users.route.js";
import { catalogRoutes } from "./routes/catalog.js";
import { initOddsJobs } from "./jobs/odds-ingest.job.js";
import {
  createPlatformWorker,
  mergeJobHandlers,
  NOTIFICATION_ONLY_HANDLERS,
} from "./workers/platform.worker.js";
import { settlementHandlers } from "./workers/settlement.worker.js";
import { settleBetHandlers } from "./workers/settle-bet.worker.js";
import { webhookRetryHandlers } from "./workers/webhook-retry.worker.js";
import { platformBonusHandlers, schedulePlatformBonusJobs } from "./workers/platform-bonus.worker.js";
import { dlqRoute } from "./routes/admin/dlq.route.js";
import { ledgerReconciliationRoute } from "./routes/admin/ledger-reconciliation.route.js";
import { paymentSwitchesRoute } from "./routes/admin/payment-switches.route.js";
import { appVersionFloorRoute } from "./routes/admin/app-version-floor.route.js";
import { initReconciliationJob } from "./jobs/reconciliation.job.js";
import { initPalaceWalletSweepJob } from "./jobs/palace-wallet-sweep.job.js";
import { initPalaceSyncJob } from "./jobs/palace-sync.job.js";
import { initResultsIngestJob } from "./jobs/results-ingest.job.js";

const app = Fastify({
  logger: true
});

await app.register(helmet, {
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
    },
  },
  // HSTS: production only — dev/staging should not pin browsers to HTTPS
  hsts: config.nodeEnv === "production"
    ? { maxAge: config.helmetHstsMaxAgeSecs, includeSubDomains: true, preload: true }
    : false,
  // Belt-and-suspenders alongside frame-ancestors CSP directive for legacy browsers
  frameguard: { action: "deny" },
});

await app.register(rateLimit, {
  global: false,
  ...(redis ? { redis } : {}),
  keyGenerator: (req) => req.ip,
  addHeadersOnExceeding: {
    "x-ratelimit-limit": true,
    "x-ratelimit-remaining": true,
    "x-ratelimit-reset": true,
  },
  addHeaders: {
    "x-ratelimit-limit": true,
    "x-ratelimit-remaining": true,
    "x-ratelimit-reset": true,
    "retry-after": true,
  },
  onExceeded: (req, key) => {
    app.log.warn({ key, ip: req.ip, url: req.url }, "[rate-limit] IP limit exceeded");
  },
});

app.setErrorHandler((error: FastifyError, req, reply) => {
  if (error.statusCode === 429) {
    const retryAfterHeader = reply.getHeader("retry-after") as string | undefined;
    const retryAfter = retryAfterHeader ? parseInt(retryAfterHeader, 10) : 60;
    return reply.status(429).send({
      success: false,
      error: error.message,
      code: "RATE_LIMITED",
      retryAfter,
    });
  }
  const statusCode = error.statusCode ?? 500;
  // §4: never leak internal error messages. 5xx/unexpected errors may carry
  // DB/stack-derived detail — log the full error server-side (Pino) and return a
  // generic message. 4xx errors are deliberate, client-safe (validation, auth,
  // CSRF, typed AppErrors); their messages are intended for the caller.
  if (statusCode >= 500) {
    req.log.error(error, "[error-handler] unhandled server error");
    return reply.status(statusCode).send({
      success: false,
      error: "Internal server error",
    });
  }
  return reply.status(statusCode).send({
    success: false,
    error: error.message,
  });
});

await app.register(cors, {
  origin: (origin, callback) => {
    // Allow requests with no Origin (server-to-server, curl, health checks)
    if (!origin) return callback(null, true);
    if (config.corsAllowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error(`Origin not allowed by CORS: ${origin}`), false);
  },
  credentials: true,
  allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  preflightContinue: false,
  optionsSuccessStatus: 204,
});

// Canonical API routes: /api/v1 only
await app.register(oddsRoutes, { prefix: "/api/v1/odds" });
await app.register(riskRoutes, { prefix: "/api/v1/risk" });
// TEST-ONLY (test/e2e): mount the OTP peek route and bind the auth routes to its
// FakeSmsProvider so the E2E funnel can read back the registration OTP it sends.
// Returns undefined and mounts nothing in production — auth then uses its own
// OtpService. The registration OTP gate itself is unchanged.
const testOtpService = await registerTestOnlyOtpSupport(app, config.nodeEnv);
await app.register(authRoutes, { prefix: "/api/v1/auth", otpService: testOtpService });
await app.register(walletRoutes, { prefix: "/api/v1/wallets" });
await app.register(gamesRoutes, { prefix: "/api/v1/games" });
await app.register(demoGamesRoutes, { prefix: "/api/v1/games" });

// Payments are canonical at /api/v1 ONLY (B-08 / ADR-0001 — single prefix to
// prevent the /api vs /api/v1 divergence that caused prior route bugs).
await app.register(paymentRoutes, { prefix: "/api/v1/payments" });

// Public catalog routes at the §3.4 spec paths (ADR-0001).
await app.register(catalogRoutes, { prefix: "/api/v1" });

await app.register(betsV1Routes, { prefix: "/api/v1/bets" });
await app.register(betsPlaceRoute, { prefix: "/api/v1/bets" });
await app.register(mpesaPaymentRoute, { prefix: "/api/v1/payments/mpesa" });
await app.register(withdrawalRoute, {
  prefix: "/api/v1/payments/withdrawal",
  redis,
  rateLimitPaymentMax: config.rateLimitPaymentMax,
  rateLimitPaymentWindowSecs: config.rateLimitPaymentWindowSecs,
});
// TODO(phase-3): unmounted until provider signature verification exists — see
// import note above (Foundation Audit risk #5). Palace is the only live casino
// and is unaffected (it authenticates via the Callback-Token header).
// await app.register(casinoWebhooksRoutes, { prefix: "/api/v1/webhooks" });
await app.register(palaceWebhooksRoutes, { prefix: "/api/v1/webhooks" });
await app.register(mpesaWebhookRoute, { prefix: "/api/v1/webhooks/mpesa" });
await app.register(mpesaB2CWebhookRoute, { prefix: "/api/v1/webhooks/mpesa-b2c" });
await app.register(resultsWebhookRoute, { prefix: "/api/v1/webhooks/results" });
await app.register(adminResultsRoute, { prefix: "/api/v1/admin/results" });
await app.register(adminMetricsRoute, { prefix: "/api/v1/admin/metrics" });
await app.register(adminBetsRoute, { prefix: "/api/v1/admin/bets" });
await app.register(adminUsersRoute, { prefix: "/api/v1/admin/users" });
await app.register(dlqRoute, { prefix: "/api/v1/admin/dlq" });
await app.register(ledgerReconciliationRoute, { prefix: "/api/v1/admin/reconciliation/ledger" });
await app.register(paymentSwitchesRoute, { prefix: "/api/v1/admin/payments/switches" });
await app.register(appVersionFloorRoute, { prefix: "/api/v1/admin/app-version-floor" });

function getHealth(): HealthResponse {
  return {
    status: "ok",
    service: "api",
    dependencies: {
      database: "configured",
      redis: platformQueue ? "configured" : "not_configured"
    },
    timestamp: new Date().toISOString()
  };
}

app.get("/", async (): Promise<HealthResponse> => {
  return getHealth();
});

app.get("/health", async (): Promise<HealthResponse> => {
  return getHealth();
});

app.get("/api", async (): Promise<HealthResponse> => {
  return getHealth();
});

app.get("/api/health", async (): Promise<HealthResponse> => {
  return getHealth();
});


// Initialize background schedules/jobs — skip in test mode to avoid
// calling external APIs (OddsPapi, Daraja) during E2E tests.
if (config.nodeEnv !== "test") {
  // One worker for the whole queue; it picks the handler by job name.
  createPlatformWorker(
    mergeJobHandlers(
      await initOddsJobs(),
      settlementHandlers(),
      settleBetHandlers(),
      webhookRetryHandlers(),
      platformBonusHandlers(),
      NOTIFICATION_ONLY_HANDLERS
    )
  );
  await schedulePlatformBonusJobs();
  initReconciliationJob();
  initPalaceWalletSweepJob();
  initPalaceSyncJob();
  initResultsIngestJob();
} else {
  app.log.info("[jobs] NODE_ENV=test — skipping background jobs");
}

// Connect the rate-limit store BEFORE accepting traffic. @fastify/rate-limit
// uses this client with enableOfflineQueue:false, so a request that races an
// unconnected client 500s with "Stream isn't writeable" (B-16 cold-start bug).
// Fail fast if Redis is unreachable: the money-endpoint limiters must not run
// unguarded. (Unit tests don't run this entrypoint, so their lazy/mock Redis
// behaviour is unaffected.)
if (redis) {
  try {
    await connectRedis(redis);
    app.log.info("[redis] connected — rate-limit store ready");
  } catch (error) {
    app.log.error(error, "[redis] failed to connect at startup — refusing to serve traffic");
    process.exit(1);
  }
} else {
  app.log.warn("[redis] REDIS_URL not set — rate limiting uses in-memory store (non-production only)");
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
