/* ─────────────────────────────────────────────
   Sportsbook Platform — Web API client (cookie/session mode)

   The transport now lives in @repo/api-client (one
   surface for web + mobile). This module wires the
   WEB platform config into it — cookie session
   (credentials:"include"), CSRF double-submit on
   mutations, and cookie-based /auth/refresh — and
   re-exports `api`/`ApiClientError` so every existing
   consumer keeps importing from "@/lib/api" unchanged.
   Behaviour is identical to the pre-extraction client
   (guarded by lib/api.cookie.test.ts).
   ───────────────────────────────────────────── */

import { createApiClient, ApiClientError } from "@repo/api-client";
import type { HttpMethod, RequestOptions } from "@repo/api-client";

function resolveApiBaseUrl(): URL {
  const configuredBaseUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  const fallbackBaseUrl = "/api/v1";
  const baseUrl = configuredBaseUrl && configuredBaseUrl.length > 0 ? configuredBaseUrl : fallbackBaseUrl;

  const url =
    /^https?:\/\//i.test(baseUrl)
      ? new URL(baseUrl)
      : new URL(baseUrl, typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");

  const normalizedPath = url.pathname.replace(/\/+$/, "");
  if (normalizedPath === "") {
    url.pathname = "/api/v1";
  } else if (!normalizedPath.endsWith("/api/v1")) {
    if (normalizedPath.endsWith("/api")) {
      url.pathname = `${normalizedPath}/v1`;
    } else {
      url.pathname = `${normalizedPath}/api/v1`;
    }
  }

  return url;
}

/**
 * Read the CSRF token from the (JS-readable) `sportsbook_platform_csrf` cookie so it can be
 * echoed in the X-CSRF-Token header. The access/refresh JWTs live in HttpOnly
 * cookies and are deliberately NOT readable here.
 */
function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)sportsbook_platform_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]!) : null;
}

/**
 * Refresh the session using the HttpOnly refresh cookie (sent automatically via
 * credentials: "include"). The server rotates the cookies; we only need to know
 * whether it succeeded. Concurrent-401 de-duplication is handled by the client.
 */
async function refreshSession(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const csrf = getCsrfToken();
    const url = resolveApiBaseUrl();
    url.pathname = `${url.pathname.replace(/\/+$/, "")}/auth/refresh`;
    const res = await fetch(url.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
      credentials: "include",
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Clear cached (non-token) session state. Tokens live in HttpOnly cookies the
 * server clears on logout / lets expire, so there are none to remove here.
 * Redirects to login only for foreground requests — background syncs pass
 * silentAuth so a public page never bounces to /auth/login.
 */
function onUnauthorized({ silent }: { silent: boolean }): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem("sportsbook_platform_user");
  localStorage.removeItem("sportsbook_platform_balance");
  if (!silent && !window.location.pathname.startsWith("/auth")) {
    window.location.href = "/auth/login";
  }
}

export const api = createApiClient({
  resolveBaseUrl: () => resolveApiBaseUrl().toString(),
  credentials: "include",
  // Auth travels in the HttpOnly cookie (credentials:"include"). For state-
  // changing requests, echo the CSRF cookie in the header (double-submit).
  getAuthHeaders: (method: HttpMethod): Record<string, string> => {
    if (method === "GET") return {};
    const csrf = getCsrfToken();
    return csrf ? { "X-CSRF-Token": csrf } : {};
  },
  refreshSession,
  onUnauthorized,
});

export { ApiClientError };
export type { RequestOptions };
