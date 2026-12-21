import { ApiClientError, ApiNetworkError } from "@repo/api-client";
import { mapAuthError, mapLoginError, retryAfterFrom, otpThrottleCopy } from "../lib/auth-errors";

describe("mapAuthError — typed code → copy (en/sw)", () => {
  it("maps OTP_EXPIRED in en and sw", () => {
    const err = new ApiClientError(400, "OTP_EXPIRED", "Verification code is invalid or expired");
    expect(mapAuthError(err, "en")).toBe("That code has expired — tap resend for a new one.");
    expect(mapAuthError(err, "sw")).toBe("Msimbo umepitwa na muda — gusa 'Tuma tena' upate mpya.");
  });

  it("renders a 429 throttle with the API's retry-after interpolated (en/sw)", () => {
    const err = new ApiClientError(429, "RATE_LIMITED", "Too many requests", { retryAfter: 42 });
    expect(mapAuthError(err, "en")).toBe("Too many attempts. Try again in 42s.");
    expect(mapAuthError(err, "sw")).toBe("Majaribio mengi. Jaribu tena baada ya sekunde 42.");
  });

  it("falls back to a generic throttle when retry-after is absent", () => {
    const err = new ApiClientError(429, "UNKNOWN_ERROR", "Too Many Requests");
    expect(mapAuthError(err, "en")).toBe("Too many attempts. Please try again shortly.");
  });

  it("surfaces the server message for generic 4xx auth errors (mirrors web)", () => {
    const err = new ApiClientError(400, "VALIDATION_ERROR", "Incorrect password");
    expect(mapAuthError(err, "en")).toBe("Incorrect password");
  });

  it("hides 5xx behind the generic copy", () => {
    const err = new ApiClientError(500, "UNKNOWN_ERROR", "boom");
    expect(mapAuthError(err, "en")).toBe("Something went wrong. Please try again.");
    expect(mapAuthError(err, "sw")).toBe("Hitilafu imetokea. Tafadhali jaribu tena.");
  });

  it("keeps the generic copy for an untyped Error (a real unknown, not a network fault)", () => {
    // An arbitrary Error is NOT evidence of a reachability problem — only the
    // transport's typed ApiNetworkError is (see the reachability suite below).
    expect(mapAuthError(new Error("boom"), "en")).toBe("Something went wrong. Please try again.");
  });
});

describe("reachability — the bug that shipped the preview APK", () => {
  // The preview build had no EXPO_PUBLIC_API_URL, so it fell back to
  // http://localhost:3001 — on a handset that is the phone itself. Every request
  // rejected at the fetch layer, which is NOT an ApiClientError, so it fell through
  // every branch into GENERIC: real credentials produced "Something went wrong."
  it("maps an unreachable API to reachability copy, NOT the generic (en/sw)", () => {
    const err = new ApiNetworkError(new TypeError("Network request failed"));
    expect(mapAuthError(err, "en")).toBe("Can't reach Sportsbook Platform — check your connection and try again.");
    expect(mapAuthError(err, "sw")).toBe("Imeshindwa kufikia Sportsbook Platform — angalia mtandao wako kisha ujaribu tena.");
    expect(mapLoginError(err, "en")).toBe("Can't reach Sportsbook Platform — check your connection and try again.");
  });

  it("does not report a network fault as the generic fallback", () => {
    const err = new ApiNetworkError(new TypeError("Failed to fetch"));
    expect(mapLoginError(err, "en")).not.toBe("Something went wrong. Please try again.");
  });
});

describe("mapLoginError — three DISTINCT copies", () => {
  // The API has no INVALID_CREDENTIALS code: auth.service.login throws
  // ValidationError (400 VALIDATION_ERROR) for BOTH an unknown identifier AND a
  // wrong password, with two different messages. We collapse them into one
  // ambiguous copy — both to match the spec and to stop the server's distinct
  // messages from enumerating which accounts exist.
  const unknownUser = new ApiClientError(400, "VALIDATION_ERROR", "Phone number or email is not registered");
  const wrongPassword = new ApiClientError(400, "VALIDATION_ERROR", "Incorrect password");
  const unreachable = new ApiNetworkError(new TypeError("Network request failed"));
  const unmapped = new ApiClientError(500, "UNKNOWN_ERROR", "boom");

  it("bad credentials → one non-enumerating copy (en/sw)", () => {
    expect(mapLoginError(wrongPassword, "en")).toBe("Wrong phone/email or password. Please check and try again.");
    expect(mapLoginError(wrongPassword, "sw")).toBe("Nambari ya simu/barua pepe au nenosiri si sahihi. Tafadhali angalia ujaribu tena.");
  });

  it("does not leak WHICH half was wrong (no account enumeration)", () => {
    expect(mapLoginError(unknownUser, "en")).toBe(mapLoginError(wrongPassword, "en"));
    expect(mapLoginError(unknownUser, "en")).not.toContain("not registered");
  });

  it("credentials, network and unknown are three different messages", () => {
    const copies = [
      mapLoginError(wrongPassword, "en"),
      mapLoginError(unreachable, "en"),
      mapLoginError(unmapped, "en"),
    ];
    expect(new Set(copies).size).toBe(3);
    expect(copies[2]).toBe("Something went wrong. Please try again."); // generic ONLY here
  });

  it("still surfaces actionable non-credential 4xx verbatim", () => {
    // Distinct codes, so the credentials branch must not swallow them.
    const legacy = new ApiClientError(400, "LEGACY_USER_SETUP", "Welcome! Please verify your phone number.");
    const suspended = new ApiClientError(401, "UNAUTHORIZED", "Account is suspended");
    expect(mapLoginError(legacy, "en")).toBe("Welcome! Please verify your phone number.");
    expect(mapLoginError(suspended, "en")).toBe("Account is suspended");
  });
});

describe("retryAfterFrom + otpThrottleCopy", () => {
  it("reads details.retryAfter and floors it", () => {
    expect(retryAfterFrom(new ApiClientError(429, "RATE_LIMITED", "x", { retryAfter: 12.9 }))).toBe(12);
    expect(retryAfterFrom(new ApiClientError(429, "RATE_LIMITED", "x", {}))).toBeNull();
    expect(retryAfterFrom(new Error("x"))).toBeNull();
  });

  it("formats the throttle countdown per locale", () => {
    expect(otpThrottleCopy(30, "en")).toBe("Too many attempts. Try again in 30s.");
    expect(otpThrottleCopy(30, "sw")).toBe("Majaribio mengi. Jaribu tena baada ya sekunde 30.");
  });
});
