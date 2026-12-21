/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — session lifecycle

   Owns { loading | signedIn | signedOut } for the app.
   Cold start restores from the keystore: with a token,
   verify it via GET /auth/me (the transport refreshes
   transparently on 401); success → signedIn, any
   failure → signedOut. signIn persists tokens; signOut
   revokes server-side (best-effort) then clears the
   keystore + query cache. A foreground 401 whose refresh
   failed arrives via the forced-sign-out bridge.
   ───────────────────────────────────────────── */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchSession } from "@repo/api-client";
import type { AuthTokens, AuthUser } from "@repo/shared";
import { apiClient } from "./api-client";
import { getAccessToken, getRefreshToken, saveTokens, clearTokens } from "./session-store";
import { onForcedSignOut } from "./session-events";

export type SessionStatus = "loading" | "signedIn" | "signedOut";

interface SessionValue {
  status: SessionStatus;
  user: AuthUser | null;
  signIn: (tokens: AuthTokens, user: AuthUser) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within <SessionProvider>");
  return ctx;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);

  // Cold-start restore.
  useEffect(() => {
    let active = true;
    void (async () => {
      // No token → definitely signed out; skip the network round-trip.
      const token = await getAccessToken();
      if (!token) {
        if (active) setStatus("signedOut");
        return;
      }
      try {
        const restored = await fetchSession(apiClient);
        if (!active) return;
        if (restored) {
          setUser(restored);
          setStatus("signedIn");
        } else {
          setStatus("signedOut");
        }
      } catch {
        if (active) setStatus("signedOut");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Foreground 401 whose refresh failed: the transport already cleared the
  // keystore — just drop the UI back to the auth stack and flush cached data.
  useEffect(() => {
    return onForcedSignOut(() => {
      setUser(null);
      setStatus("signedOut");
      queryClient.clear();
    });
  }, [queryClient]);

  const signIn = useCallback(async (tokens: AuthTokens, nextUser: AuthUser) => {
    await saveTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    setUser(nextUser);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    const refreshToken = await getRefreshToken();
    try {
      // Best-effort server-side revocation; local sign-out proceeds regardless.
      await apiClient.post("/auth/logout", refreshToken ? { refreshToken } : {});
    } catch {
      /* ignore — always clear locally */
    }
    await clearTokens();
    queryClient.clear();
    setUser(null);
    setStatus("signedOut");
  }, [queryClient]);

  const value = useMemo<SessionValue>(
    () => ({ status, user, signIn, signOut }),
    [status, user, signIn, signOut]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
