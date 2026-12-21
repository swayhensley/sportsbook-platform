import { describe, it, expect } from "vitest";
import {
  ApiClientError,
  KILL_SWITCH_CODES,
  isKillSwitchError,
  isAppUpgradeRequiredError,
  appUpgradeDetails,
  parseErrorEnvelope,
} from "./errors.js";

describe("kill-switch code surfacing", () => {
  it("recognises a deposits/withdrawals kill-switch error", () => {
    const deposits = new ApiClientError(503, KILL_SWITCH_CODES.DEPOSITS_PAUSED, "paused");
    const withdrawals = new ApiClientError(503, KILL_SWITCH_CODES.WITHDRAWALS_PAUSED, "paused");
    expect(isKillSwitchError(deposits)).toBe(true);
    expect(isKillSwitchError(withdrawals)).toBe(true);
  });

  it("does not flag ordinary errors or non-errors", () => {
    expect(isKillSwitchError(new ApiClientError(400, "VALIDATION", "bad"))).toBe(false);
    expect(isKillSwitchError(new Error("plain"))).toBe(false);
    expect(isKillSwitchError({ code: "DEPOSITS_PAUSED" })).toBe(false);
  });

  it("exposes the canonical shared codes", () => {
    expect(KILL_SWITCH_CODES.DEPOSITS_PAUSED).toBe("DEPOSITS_PAUSED");
    expect(KILL_SWITCH_CODES.WITHDRAWALS_PAUSED).toBe("WITHDRAWALS_PAUSED");
  });
});

describe("app-version floor (426 APP_UPGRADE_REQUIRED)", () => {
  it("recognises the upgrade rejection and reads its details", () => {
    const err = new ApiClientError(426, "APP_UPGRADE_REQUIRED", "update", {
      minVersion: "1.2.0",
      downloadUrl: "https://sportsbook.example/app",
    });
    expect(isAppUpgradeRequiredError(err)).toBe(true);
    expect(appUpgradeDetails(err)).toEqual({ minVersion: "1.2.0", downloadUrl: "https://sportsbook.example/app" });
  });

  it("does not flag other errors, and returns null details on malformed/absent details", () => {
    expect(isAppUpgradeRequiredError(new ApiClientError(503, "DEPOSITS_PAUSED", "paused"))).toBe(false);
    expect(isAppUpgradeRequiredError(new Error("plain"))).toBe(false);
    expect(appUpgradeDetails(new ApiClientError(426, "APP_UPGRADE_REQUIRED", "update"))).toBeNull();
    expect(appUpgradeDetails(new ApiClientError(426, "APP_UPGRADE_REQUIRED", "update", { minVersion: 1 as unknown as string }))).toBeNull();
  });
});

describe("parseErrorEnvelope", () => {
  it("reads the flat shape", () => {
    expect(parseErrorEnvelope(429, { error: "slow", code: "RATE_LIMITED", details: { retryAfter: 3 } })).toEqual({
      code: "RATE_LIMITED",
      message: "slow",
      details: { retryAfter: 3 },
    });
  });

  it("reads the nested shape", () => {
    expect(
      parseErrorEnvelope(409, { error: { code: "MARKET_SUSPENDED", message: "closed", details: { id: "s1" } } })
    ).toEqual({ code: "MARKET_SUSPENDED", message: "closed", details: { id: "s1" } });
  });

  it("defaults when the body is empty/garbage", () => {
    expect(parseErrorEnvelope(500, undefined)).toEqual({
      code: "UNKNOWN_ERROR",
      message: "Request failed with status 500",
    });
  });

  it("lifts a top-level retryAfter into details (rate-limit path)", () => {
    const out = parseErrorEnvelope(429, {
      error: "Too many requests",
      code: "RATE_LIMITED",
      retryAfter: 42,
    });
    expect(out.code).toBe("RATE_LIMITED");
    expect(out.details).toEqual({ retryAfter: 42 });
  });

  it("does not override a retryAfter already present in details", () => {
    const out = parseErrorEnvelope(429, {
      code: "RATE_LIMITED",
      retryAfter: 42,
      details: { retryAfter: 10, scope: "otp" },
    });
    expect(out.details).toEqual({ retryAfter: 10, scope: "otp" });
  });
});
