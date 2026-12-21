/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — API client (Bearer mode)

   Wires the MOBILE platform config into the shared
   @repo/api-client transport (ADR-0008 §4, §6): auth
   is a Bearer token from expo-secure-store (never a
   cookie, never AsyncStorage), so `credentials:"omit"`.
   This is the ONLY place the mobile app touches raw HTTP.

     • getAuthHeaders → Authorization: Bearer <access>
     • refreshSession → POST /auth/refresh {refreshToken},
       rotate the stored tokens (transport de-dupes + retries)
     • onUnauthorized → clear the keystore; a foreground
       failure also bounces the UI to the auth stack
   ───────────────────────────────────────────── */

import Constants from "expo-constants";
import { createApiClient, type HttpMethod } from "@repo/api-client";
import { APP_VERSION_HEADER, type AuthTokens } from "@repo/shared";
import { getAccessToken, getRefreshToken, saveTokens, clearTokens } from "./session-store";
import { emitForcedSignOut } from "./session-events";

// The API's versioned prefix, resolved in app.config.ts (see the note there) and
// carried in the manifest `extra`, so the APK and any OTA bundle that lands on it
// always agree. `EXPO_PUBLIC_API_URL` is read as a direct fallback for contexts
// that evaluate this module without a manifest (jest). NEVER default to localhost
// here: on a handset that address is the phone itself, so every request would
// network-fail into a generic error — the original preview-build login failure.
const manifestApiUrl = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;

export const API_BASE_URL =
  manifestApiUrl?.trim() ||
  process.env.EXPO_PUBLIC_API_URL?.trim() ||
  "https://lionfish-app-ovbr4.ondigitalocean.app/api/v1";

// The app's own semver — sent on every request so the server can enforce the
// money-endpoint version floor (ADR-0008 M2). Web sends no such header. Exported
// so the Account screen can DISPLAY the exact value support conversations need
// (one source of truth — the value shown is the value the server is told).
export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

/**
 * Rotate the session using the stored refresh token. Uses a raw fetch (NOT the
 * client) to avoid recursing back through the 401 handler. On success the new
 * access + refresh tokens are persisted before the transport retries the
 * original request.
 */
async function refreshSession(): Promise<boolean> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { tokens?: AuthTokens };
    if (!json.tokens?.accessToken || !json.tokens?.refreshToken) return false;
    await saveTokens({
      accessToken: json.tokens.accessToken,
      refreshToken: json.tokens.refreshToken,
    });
    return true;
  } catch {
    return false;
  }
}

export const apiClient = createApiClient({
  resolveBaseUrl: () => API_BASE_URL,
  // Mobile carries auth in the Authorization header, not cookies.
  credentials: "omit",
  getAuthHeaders: async (_method: HttpMethod): Promise<Record<string, string>> => {
    const token = await getAccessToken();
    return { [APP_VERSION_HEADER]: APP_VERSION, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  },
  refreshSession,
  onUnauthorized: ({ silent }) => {
    // The session is unrecoverable (no/failed refresh). Purge the keystore; a
    // foreground request additionally bounces the UI to the auth stack. Silent
    // probes (cold-start restore) let the caller decide navigation.
    void clearTokens();
    if (!silent) emitForcedSignOut();
  },
});
