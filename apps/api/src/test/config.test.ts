/**
 * B-03: fail-fast on missing JWT secrets.
 *
 * Proves that requireEnv() — which config.ts uses for both JWT secrets
 * with no fallback — throws ConfigurationError when a var is absent or
 * empty, and returns the value when present.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { ConfigurationError } from "@repo/shared";
import { requireEnv } from "../config.js";

test("B-03 requireEnv — missing variable throws ConfigurationError with var name in message", () => {
  const key = "__B03_TEST_MISSING__";
  delete process.env[key];
  assert.throws(
    () => requireEnv(key),
    (err: unknown) => {
      assert.ok(err instanceof ConfigurationError, "must be ConfigurationError");
      assert.match((err as Error).message, /__B03_TEST_MISSING__/);
      return true;
    }
  );
});

test("B-03 requireEnv — empty string throws ConfigurationError", () => {
  const key = "__B03_TEST_EMPTY__";
  process.env[key] = "";
  try {
    assert.throws(
      () => requireEnv(key),
      (err: unknown) => {
        assert.ok(err instanceof ConfigurationError, "empty string must throw ConfigurationError");
        return true;
      }
    );
  } finally {
    delete process.env[key];
  }
});

test("B-03 requireEnv — present variable returns its value", () => {
  const key = "__B03_TEST_PRESENT__";
  process.env[key] = "sentinel-value";
  try {
    assert.strictEqual(requireEnv(key), "sentinel-value");
  } finally {
    delete process.env[key];
  }
});

test("B-03 JWT secrets present in this runtime (boot would fail without them)", () => {
  assert.doesNotThrow(() => requireEnv("JWT_ACCESS_SECRET"));
  assert.doesNotThrow(() => requireEnv("JWT_REFRESH_SECRET"));
});
