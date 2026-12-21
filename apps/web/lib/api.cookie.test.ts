import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { api } from "./api";
import { useAuthStore } from "@/store/auth.store";

/**
 * Web client auth hardening — proves the browser no longer holds JS-readable
 * tokens and authenticates via cookies + CSRF header.
 */
describe("api client — cookie auth, CSRF, no JS-readable tokens", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    // Simulate the readable CSRF cookie the API sets alongside the HttpOnly ones.
    document.cookie = "sportsbook_platform_csrf=tok-123; path=/";
    fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "sportsbook_platform_csrf=; path=/; max-age=0";
  });

  function lastInit(): RequestInit & { headers: Record<string, string> } {
    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error("fetch was not called");
    return call[1] as RequestInit & { headers: Record<string, string> };
  }

  it("sends credentials:include and never an Authorization header", async () => {
    await api.get("/wallets/balance");
    const init = lastInit();
    expect(init.credentials).toBe("include");
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.headers.authorization).toBeUndefined();
  });

  it("echoes the CSRF cookie in X-CSRF-Token on mutating requests", async () => {
    await api.post("/bets/place", { stake: 1 });
    const init = lastInit();
    expect(init.method).toBe("POST");
    expect(init.headers["X-CSRF-Token"]).toBe("tok-123");
    expect(init.credentials).toBe("include");
  });

  it("does not attach a CSRF header on GET requests", async () => {
    await api.get("/wallets/balance");
    expect(lastInit().headers["X-CSRF-Token"]).toBeUndefined();
  });

  it("never persists JWT tokens to localStorage after a login call", async () => {
    await api.post("/auth/login", { identifier: "x", password: "y" });
    expect(localStorage.getItem("sportsbook_platform_access_token")).toBeNull();
    expect(localStorage.getItem("sportsbook_platform_refresh_token")).toBeNull();
  });

  it("auth store login() caches the user but stores no tokens", () => {
    useAuthStore.getState().login({ id: "u-1", phone: "+254712345678" } as never);
    expect(localStorage.getItem("sportsbook_platform_access_token")).toBeNull();
    expect(localStorage.getItem("sportsbook_platform_refresh_token")).toBeNull();
    expect(localStorage.getItem("sportsbook_platform_user")).not.toBeNull();
  });
});
