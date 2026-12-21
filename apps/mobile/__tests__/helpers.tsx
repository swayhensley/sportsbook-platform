import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { SessionProvider } from "../lib/session";

const ACCESS_KEY = "sportsbook_platform.accessToken";
const REFRESH_KEY = "sportsbook_platform.refreshToken";

/** The in-memory Map behind the expo-secure-store mock (see jest.setup.ts). */
function secureStore(): Map<string, string> {
  return (SecureStore as unknown as { __store: Map<string, string> }).__store;
}

export function resetSecureStore(): void {
  secureStore().clear();
  (SecureStore.setItemAsync as jest.Mock).mockClear();
  (SecureStore.getItemAsync as jest.Mock).mockClear();
  (SecureStore.deleteItemAsync as jest.Mock).mockClear();
}

export function seedTokens(access = "access-tok", refresh = "refresh-tok"): void {
  secureStore().set(ACCESS_KEY, access);
  secureStore().set(REFRESH_KEY, refresh);
}

export function storedAccessToken(): string | undefined {
  return secureStore().get(ACCESS_KEY);
}

/** Minimal AuthUser fixture. */
export function fakeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "u-1",
    publicId: "PUB-1",
    phone: "+254712345678",
    email: null,
    role: "PLAYER",
    status: "ACTIVE",
    verificationStatus: "NOT_STARTED",
    profile: null,
    lastLoginAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * Route a mocked fetch by "METHOD /path" so a test declares only the responses
 * it cares about. Unmatched routes reject (surfacing accidental calls).
 *
 * `GET /auth/me` is provided by DEFAULT (overridable): it is what SessionProvider's
 * cold-start restore calls to turn seeded tokens into a live session. Every screen
 * that renders signed-in content now depends on that restore landing — guest mode
 * means a screen with no session renders its signed-out state instead — but the
 * restore is incidental to what those suites actually assert, so it should not have
 * to be re-declared in each of their route maps. Tests that seed NO tokens never
 * reach it (the provider short-circuits to signedOut), so guests are unaffected.
 */
export function mockFetchRoutes(routes: Record<string, { status?: number; body: unknown }>): jest.Mock {
  const withDefaults: Record<string, { status?: number; body: unknown }> = {
    "GET /auth/me": { body: { success: true, data: fakeUser() } },
    ...routes,
  };
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = new URL(url).pathname.replace(/^\/api\/v1/, "");
    const match = withDefaults[`${method} ${path}`];
    if (!match) throw new Error(`Unmocked fetch: ${method} ${path}`);
    return new Response(JSON.stringify(match.body), {
      status: match.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

export function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
  }
  return { queryClient, ...render(ui, { wrapper: Wrapper }) };
}
