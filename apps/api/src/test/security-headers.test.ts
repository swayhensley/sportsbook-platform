/**
 * Security-header tests — B-05 regression guard.
 *
 * SH-1: Standard response carries X-Content-Type-Options, X-Frame-Options, CSP
 *        (all @fastify/helmet defaults for a JSON API — no HSTS since dev mode).
 * SH-2: When HSTS is enabled (production mode), Strict-Transport-Security is present
 *        with the configured max-age.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import helmet from "@fastify/helmet";

const CSP_DIRECTIVES = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'none'"],
    frameAncestors: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'none'"],
  },
} as const;

async function buildApp(opts: { hsts: false | { maxAge: number; includeSubDomains: boolean; preload: boolean } }) {
  const app = Fastify({ logger: false });
  await app.register(helmet, {
    contentSecurityPolicy: CSP_DIRECTIVES,
    hsts: opts.hsts,
    frameguard: { action: "deny" },
  });
  app.get("/health", async () => ({ status: "ok" }));
  await app.ready();
  return app;
}

// ── SH-1: Always-on headers (non-production — HSTS disabled) ─────────────────

test("SH-1: security headers present on every response (HSTS disabled / dev mode)", async () => {
  const app = await buildApp({ hsts: false });

  try {
    const res = await app.inject({ method: "GET", url: "/health" });
    assert.equal(res.statusCode, 200);

    // X-Content-Type-Options: nosniff — prevents MIME-type sniffing
    assert.equal(
      res.headers["x-content-type-options"],
      "nosniff",
      "x-content-type-options must be nosniff"
    );

    // X-Frame-Options: DENY — belt-and-suspenders for legacy browsers
    assert.equal(
      res.headers["x-frame-options"],
      "DENY",
      "x-frame-options must be DENY"
    );

    // Content-Security-Policy must include our two key directives
    const csp = res.headers["content-security-policy"] as string;
    assert.ok(csp, "content-security-policy header must be present");
    assert.match(csp, /default-src 'none'/, "CSP must include default-src 'none'");
    assert.match(csp, /frame-ancestors 'none'/, "CSP must include frame-ancestors 'none'");

    // HSTS must NOT be set in non-production mode
    assert.equal(
      res.headers["strict-transport-security"],
      undefined,
      "strict-transport-security must not be set outside production"
    );
  } finally {
    await app.close();
  }
});

// ── SH-2: HSTS header present in production mode ─────────────────────────────

test("SH-2: Strict-Transport-Security header present when HSTS enabled (production mode)", async () => {
  const maxAge = 31536000; // 1 year
  const app = await buildApp({
    hsts: { maxAge, includeSubDomains: true, preload: true },
  });

  try {
    const res = await app.inject({ method: "GET", url: "/health" });
    assert.equal(res.statusCode, 200);

    const sts = res.headers["strict-transport-security"] as string;
    assert.ok(sts, "strict-transport-security must be present in production mode");
    assert.match(sts, new RegExp(`max-age=${maxAge}`), "HSTS max-age must match configured value");
    assert.match(sts, /includeSubDomains/, "HSTS must include includeSubDomains");
  } finally {
    await app.close();
  }
});
