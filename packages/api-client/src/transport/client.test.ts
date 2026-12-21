import { describe, it, expect, vi } from "vitest";
import { createApiClient } from "./client.js";
import { ApiClientError, ApiNetworkError, isNetworkError } from "./errors.js";
import type { ApiClientConfig, HttpMethod } from "./config.js";

/** JSON Response helper. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeConfig(overrides: Partial<ApiClientConfig> = {}): {
  config: ApiClientConfig;
  fetchMock: ReturnType<typeof vi.fn>;
} {
  const fetchMock = vi.fn(async () => jsonResponse({ success: true, data: null }));
  const config: ApiClientConfig = {
    resolveBaseUrl: () => "http://localhost:3000/api/v1",
    fetch: fetchMock as unknown as typeof fetch,
    ...overrides,
  };
  return { config, fetchMock };
}

function lastInit(fetchMock: ReturnType<typeof vi.fn>): RequestInit & { headers: Record<string, string> } {
  const call = fetchMock.mock.calls.at(-1);
  if (!call) throw new Error("fetch was not called");
  return call[1] as RequestInit & { headers: Record<string, string> };
}

describe("createApiClient — URL + body building", () => {
  it("joins base + path and serializes query params", async () => {
    const { config, fetchMock } = makeConfig();
    const client = createApiClient(config);
    await client.get("/wallets/balance", { page: 2, active: true, skip: undefined });
    const url = fetchMock.mock.calls[0]![0] as string;
    expect(url).toBe("http://localhost:3000/api/v1/wallets/balance?page=2&active=true");
  });

  it("sends no body on GET but `{}` on a bodiless POST", async () => {
    const { config, fetchMock } = makeConfig();
    const client = createApiClient(config);
    await client.get("/x");
    expect(lastInit(fetchMock).body).toBeUndefined();
    await client.post("/y");
    expect(lastInit(fetchMock).body).toBe("{}");
  });
});

describe("createApiClient — cookie/session (web) mode", () => {
  function webConfig() {
    return makeConfig({
      credentials: "include",
      getAuthHeaders: (method: HttpMethod): Record<string, string> =>
        method === "GET" ? {} : { "X-CSRF-Token": "tok-123" },
    });
  }

  it("sends credentials:include and never an Authorization header", async () => {
    const { config, fetchMock } = webConfig();
    await createApiClient(config).get("/wallets/balance");
    const init = lastInit(fetchMock);
    expect(init.credentials).toBe("include");
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.headers.authorization).toBeUndefined();
  });

  it("echoes the CSRF token on mutations but not on GET", async () => {
    const { config, fetchMock } = webConfig();
    const client = createApiClient(config);
    await client.post("/bets/place", { stake: 1 });
    expect(lastInit(fetchMock).headers["X-CSRF-Token"]).toBe("tok-123");
    await client.get("/wallets/balance");
    expect(lastInit(fetchMock).headers["X-CSRF-Token"]).toBeUndefined();
  });
});

describe("createApiClient — Bearer (mobile) mode", () => {
  it("attaches Authorization: Bearer from getAuthHeaders and omits credentials", async () => {
    const { config, fetchMock } = makeConfig({
      credentials: "omit",
      getAuthHeaders: () => ({ Authorization: "Bearer secret-token" }),
    });
    await createApiClient(config).get("/wallets/balance");
    const init = lastInit(fetchMock);
    expect(init.headers.Authorization).toBe("Bearer secret-token");
    expect(init.credentials).toBe("omit");
  });
});

describe("createApiClient — error envelope → ApiClientError", () => {
  it("maps the flat { error, code, details } shape", async () => {
    const { config } = makeConfig({
      fetch: vi.fn(async () =>
        jsonResponse({ error: "Too many requests", code: "RATE_LIMITED", details: { retryAfter: 10 } }, 429)
      ) as unknown as typeof fetch,
    });
    await expect(createApiClient(config).get("/x")).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many requests",
      details: { retryAfter: 10 },
    });
  });

  it("maps the nested { error: { code, message, details } } shape", async () => {
    const { config } = makeConfig({
      fetch: vi.fn(async () =>
        jsonResponse({ error: { code: "MARKET_SUSPENDED", message: "Market closed", details: { selectionId: "s1" } } }, 409)
      ) as unknown as typeof fetch,
    });
    const err = await createApiClient(config)
      .get("/x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    const apiErr = err as ApiClientError;
    expect(apiErr.code).toBe("MARKET_SUSPENDED");
    expect(apiErr.details).toEqual({ selectionId: "s1" });
  });

  it("falls back to UNKNOWN_ERROR on a non-JSON body", async () => {
    const { config } = makeConfig({
      fetch: vi.fn(async () => new Response("gateway boom", { status: 502 })) as unknown as typeof fetch,
    });
    await expect(createApiClient(config).get("/x")).rejects.toMatchObject({
      status: 502,
      code: "UNKNOWN_ERROR",
    });
  });
});

describe("createApiClient — 401 refresh/retry", () => {
  it("refreshes once then retries the original request", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? jsonResponse({ error: "nope" }, 401) : jsonResponse({ success: true, data: { ok: 1 } });
    });
    const refreshSession = vi.fn(async () => true);
    const { config } = makeConfig({ fetch: fetchMock as unknown as typeof fetch, refreshSession });
    const out = await createApiClient(config).get<{ data: { ok: number } }>("/wallets/balance");
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(out).toEqual({ success: true, data: { ok: 1 } });
  });

  it("calls onUnauthorized (with silent flag) when refresh fails", async () => {
    const onUnauthorized = vi.fn();
    const { config } = makeConfig({
      fetch: vi.fn(async () => jsonResponse({ error: "nope" }, 401)) as unknown as typeof fetch,
      refreshSession: async () => false,
      onUnauthorized,
    });
    await expect(
      createApiClient(config).get("/wallets/balance", undefined, { silentAuth: true })
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(onUnauthorized).toHaveBeenCalledWith({ silent: true });
  });

  it("de-dupes concurrent 401s into a single refresh round-trip", async () => {
    // First response for each of two concurrent calls is a 401, then ok on retry.
    let i = 0;
    const seqFetch = vi.fn(async () =>
      i++ < 2 ? jsonResponse({ error: "nope" }, 401) : jsonResponse({ success: true, data: null })
    );
    const refreshSession = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return true;
    });
    const { config } = makeConfig({ fetch: seqFetch as unknown as typeof fetch, refreshSession });
    const client = createApiClient(config);
    await Promise.all([client.get("/a"), client.get("/b")]);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  // A step-up 401 (withdrawal OTP) means "prove it's you", NOT "your session died".
  // The session is valid, so a refresh would SUCCEED and the transport would replay
  // the request — making the server send a SECOND OTP SMS for a single submit.
  it("does NOT refresh/retry a 401 that is a step-up challenge (OTP_REQUIRED)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ success: false, error: "Verification code required", code: "OTP_REQUIRED", expiresIn: 300 }, 401)
    );
    const refreshSession = vi.fn(async () => true);
    const onUnauthorized = vi.fn();
    const { config } = makeConfig({
      fetch: fetchMock as unknown as typeof fetch,
      refreshSession,
      onUnauthorized,
    });

    await expect(
      createApiClient(config).post("/payments/withdrawal", { amount: 20000, phone: "254712345678" })
    ).rejects.toMatchObject({ status: 401, code: "OTP_REQUIRED" });

    expect(fetchMock).toHaveBeenCalledTimes(1); // one request ⇒ one SMS
    expect(refreshSession).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled(); // and the user is NOT signed out
  });

  it("lifts the step-up `expiresIn` (a TOP-level field) into error details", async () => {
    const { config } = makeConfig({
      fetch: vi.fn(async () =>
        jsonResponse({ success: false, error: "nope", code: "OTP_REQUIRED", expiresIn: 300 }, 401)
      ) as unknown as typeof fetch,
    });
    await expect(createApiClient(config).post("/payments/withdrawal", {})).rejects.toMatchObject({
      details: { expiresIn: 300 },
    });
  });
});

describe("unreachable API — fetch REJECTS (no response at all)", () => {
  // The mobile preview build shipped with no EXPO_PUBLIC_API_URL and fell back to
  // localhost, so on a handset every request rejected here. A raw TypeError is
  // indistinguishable from a bug, so callers showed their unmapped-error copy for
  // what was really "offline". The transport now types it.
  it("wraps a fetch rejection in ApiNetworkError, preserving message + cause", async () => {
    const cause = new TypeError("Network request failed");
    const { config } = makeConfig({
      fetch: vi.fn(async () => {
        throw cause;
      }) as unknown as typeof fetch,
    });

    const err = await createApiClient(config)
      .get("/wallets/balance")
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiNetworkError);
    expect(isNetworkError(err)).toBe(true);
    // Message is carried over verbatim, so a handler that only reads `.message`
    // behaves exactly as it did when the raw TypeError propagated.
    expect((err as ApiNetworkError).message).toBe("Network request failed");
    expect((err as ApiNetworkError).cause).toBe(cause);
  });

  it("is NOT an ApiClientError — no status/code branch may start matching it", async () => {
    const { config } = makeConfig({
      fetch: vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
    });

    const err = await createApiClient(config)
      .get("/odds/soccer")
      .catch((e: unknown) => e);

    expect(err).not.toBeInstanceOf(ApiClientError);
    expect(isNetworkError(err)).toBe(true);
  });

  it("does not trigger refresh or sign-out (an offline user has not lost their session)", async () => {
    const refreshSession = vi.fn(async () => true);
    const onUnauthorized = vi.fn();
    const { config } = makeConfig({
      fetch: vi.fn(async () => {
        throw new TypeError("Network request failed");
      }) as unknown as typeof fetch,
      refreshSession,
      onUnauthorized,
    });

    await expect(createApiClient(config).get("/auth/me")).rejects.toBeInstanceOf(ApiNetworkError);

    expect(refreshSession).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("lets an AbortError through UNTOUCHED (cancellation is not a network fault)", async () => {
    // TanStack Query detects a cancelled query by the AbortError. Wrapping it would
    // make every cancelled request look like the user went offline.
    const abort = new DOMException("The operation was aborted.", "AbortError");
    const { config } = makeConfig({
      fetch: vi.fn(async () => {
        throw abort;
      }) as unknown as typeof fetch,
    });

    const err = await createApiClient(config)
      .get("/odds/soccer")
      .catch((e: unknown) => e);

    expect(err).toBe(abort);
    expect(isNetworkError(err)).toBe(false);
  });
});
