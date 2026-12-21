import { randomBytes } from "node:crypto";
import { config } from "../config.js";

/**
 * Auth cookie helpers (dependency-free).
 *
 * The access + refresh JWTs live in **HttpOnly** cookies so JavaScript (and
 * therefore an XSS payload) can never read them — they are no longer kept in
 * localStorage. The CSRF token lives in a separate, JS-readable cookie so the
 * SPA can echo it back in the `X-CSRF-Token` header (double-submit pattern);
 * the auth guard rejects cookie-authenticated mutations whose header does not
 * match the cookie.
 */

export const ACCESS_COOKIE = "sportsbook_platform_access_token";
export const REFRESH_COOKIE = "sportsbook_platform_refresh_token";
export const CSRF_COOKIE = "sportsbook_platform_csrf";

// Match the JWT lifetimes in lib/jwt.ts (access 15m, refresh 7d). When the
// access cookie expires the browser simply stops sending it → the guard 401s →
// the client transparently refreshes using the still-valid refresh cookie.
const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isMutatingMethod(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

/** Parse a raw `Cookie` header into a name→value map. */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    out[name] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function sameSiteValue(): string {
  switch (config.cookieSameSite) {
    case "strict":
      return "Strict";
    case "none":
      return "None";
    default:
      return "Lax";
  }
}

function attributes(maxAge: number, httpOnly: boolean): string {
  const parts = [`Path=/`, `Max-Age=${maxAge}`, `SameSite=${sameSiteValue()}`];
  if (httpOnly) parts.push("HttpOnly");
  if (config.cookieSecure) parts.push("Secure");
  if (config.cookieDomain) parts.push(`Domain=${config.cookieDomain}`);
  return parts.join("; ");
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString("hex");
}

/** Set-Cookie values that establish a session (login / refresh). */
export function buildSessionCookies(tokens: {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}): string[] {
  return [
    `${ACCESS_COOKIE}=${encodeURIComponent(tokens.accessToken)}; ${attributes(ACCESS_MAX_AGE, true)}`,
    `${REFRESH_COOKIE}=${encodeURIComponent(tokens.refreshToken)}; ${attributes(REFRESH_MAX_AGE, true)}`,
    // NOT HttpOnly — the SPA must read this to echo it in the X-CSRF-Token header.
    `${CSRF_COOKIE}=${encodeURIComponent(tokens.csrfToken)}; ${attributes(REFRESH_MAX_AGE, false)}`,
  ];
}

/** Set-Cookie values that clear the session (logout). */
export function buildClearCookies(): string[] {
  const expire = (name: string, httpOnly: boolean) => `${name}=; ${attributes(0, httpOnly)}`;
  return [expire(ACCESS_COOKIE, true), expire(REFRESH_COOKIE, true), expire(CSRF_COOKIE, false)];
}
