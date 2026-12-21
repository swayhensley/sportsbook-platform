/* ─────────────────────────────────────────────
   @repo/api-client — transport configuration

   The single injection seam that lets one transport
   serve two platforms (ADR-0008 §4):
     • web    → cookie/session mode (credentials:"include",
                CSRF header on mutations, /auth/refresh)
     • mobile → Bearer-from-secure-store mode
   The package holds ZERO platform imports — no next/*,
   no react-native/*. Everything platform-specific is
   supplied here by the app that creates the client.
   ───────────────────────────────────────────── */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiClientConfig {
  /**
   * Resolve the API base URL (already ending in the versioned prefix, e.g.
   * `https://host/api/v1`). Called per request so SSR vs client origin
   * differences resolve correctly.
   */
  resolveBaseUrl: () => string;

  /**
   * Fetch implementation. Defaults to `globalThis.fetch`. Injectable so tests
   * can stub it and non-browser runtimes can supply their own.
   */
  fetch?: typeof fetch;

  /**
   * Credentials mode for every request. Web passes `"include"` (HttpOnly cookie
   * session); mobile passes `"omit"` (auth travels in the Authorization header).
   */
  credentials?: RequestCredentials;

  /**
   * Per-request headers the platform injects. Web echoes the readable CSRF
   * cookie in `X-CSRF-Token` on mutating requests; mobile attaches
   * `Authorization: Bearer <token>` read from secure storage. Receives the
   * method so web can skip CSRF on GETs. Returned as a plain record so header
   * casing is preserved verbatim.
   */
  getAuthHeaders?: (method: HttpMethod) => Record<string, string> | Promise<Record<string, string>>;

  /**
   * Refresh the session after a 401 and report whether it succeeded, so the
   * original request retries once. Concurrent 401s are de-duplicated by the
   * client (a single refresh round-trip). Web: POST /auth/refresh via the
   * refresh cookie. Mobile: refresh-token exchange (optional).
   */
  refreshSession?: () => Promise<boolean>;

  /**
   * Called when a 401 could not be recovered (no refresh, or refresh failed).
   * Web clears cached display state and redirects to login unless `silent`;
   * mobile clears the secure-store token. `silent` is set for background
   * probes (e.g. session hydration on a public page) that must not redirect.
   */
  onUnauthorized?: (context: { silent: boolean }) => void;
}

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /** Background/probe requests set this so a 401 clears state WITHOUT redirecting. */
  silentAuth?: boolean;
}

export interface ApiClient {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  get<T>(
    path: string,
    params?: Record<string, string | number | boolean | undefined>,
    opts?: { signal?: AbortSignal; silentAuth?: boolean }
  ): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  del<T>(path: string): Promise<T>;
}
