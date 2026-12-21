/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — session token store

   Session tokens live in the OS keystore via
   expo-secure-store — NEVER AsyncStorage (ADR-0008
   §6). Access + refresh JWTs are stored as separate
   keyed items (each well under the SecureStore value
   size limit); the access token is read on every
   request, the refresh token only on 401 rotation.
   ───────────────────────────────────────────── */

import * as SecureStore from "expo-secure-store";

const ACCESS_TOKEN_KEY = "sportsbook_platform.accessToken";
const REFRESH_TOKEN_KEY = "sportsbook_platform.refreshToken";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export async function saveTokens(tokens: StoredTokens): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}
