/* ─────────────────────────────────────────────
   @repo/api-client — the transport

   `createApiClient(config)` is the ONLY place FE code
   (web + mobile) touches raw HTTP. It owns: base-URL
   + query building, auth-header injection, the JSON
   body convention, 401 refresh-retry (de-duped), and
   error-envelope → ApiClientError parsing. Platform
   specifics arrive via `config` — see config.ts.
   ───────────────────────────────────────────── */

import type { ApiClient, ApiClientConfig, HttpMethod, RequestOptions } from "./config.js";
import {
  ApiClientError,
  ApiNetworkError,
  isAbortError,
  parseErrorEnvelope,
  STEP_UP_CODES,
} from "./errors.js";

type InternalRequestOptions = RequestOptions & { _isRetry?: boolean };

/** Join the resolved base URL, request path, and query params into a full URL. */
function buildUrl(
  base: string,
  path: string,
  params?: Record<string, string | number | boolean | undefined>
): string {
  const url = new URL(base);
  const requestPath = path.startsWith("/") ? path.slice(1) : path;
  const basePath = url.pathname.replace(/\/+$/, "");
  url.pathname = `${basePath}/${requestPath}`.replace(/\/{2,}/g, "/");

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  const credentials = config.credentials;
  // Resolve fetch per-request (not captured at creation): the client is built at
  // module load, but tests/environments may install a fetch afterwards.
  const resolveFetch = (): typeof fetch => config.fetch ?? globalThis.fetch;

  // Singleton promise so concurrent 401s only trigger one refresh round-trip.
  let refreshPromise: Promise<boolean> | null = null;

  function tryRefreshSession(): Promise<boolean> {
    if (!config.refreshSession) return Promise.resolve(false);
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        return await config.refreshSession!();
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function request<T>(path: string, options: InternalRequestOptions = {}): Promise<T> {
    const { method = "GET", body, headers = {}, params, signal, silentAuth = false, _isRetry = false } = options;

    const injected = config.getAuthHeaders ? await config.getAuthHeaders(method) : undefined;
    const finalHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      ...(injected ?? {}),
      ...headers,
    };

    const url = buildUrl(config.resolveBaseUrl(), path, params);

    // For non-GET requests always send a JSON body — Fastify rejects a request
    // with Content-Type: application/json and no body bytes. Absent body → `{}`.
    const serializedBody =
      method === "GET" ? undefined : body !== undefined ? JSON.stringify(body) : "{}";

    // `fetch` REJECTS (rather than resolving non-2xx) when the request never
    // reached the server — DNS failure, no connectivity, TLS error, connection
    // refused, abort. That rejection is a raw TypeError/DOMException, which no
    // caller can tell apart from a genuine bug, so every client was forced to
    // show its unmapped-error copy for what is really "you're offline". Re-throw
    // it as a typed ApiNetworkError, preserving the original message + cause, so
    // callers can render reachability copy. Purely additive: it still extends
    // Error, and it is NOT an ApiClientError, so no existing `instanceof
    // ApiClientError` / status-code branch changes behaviour.
    let response: Response;
    try {
      response = await resolveFetch()(url, {
        method,
        headers: finalHeaders,
        body: serializedBody,
        signal,
        cache: "no-store",
        ...(credentials ? { credentials } : {}),
      });
    } catch (cause) {
      // An aborted request rejects here too, but it is NOT a reachability
      // failure — TanStack Query detects cancellation by the AbortError, so it
      // must propagate untouched or cancelled queries would surface as offline.
      if (isAbortError(cause)) throw cause;
      throw new ApiNetworkError(cause);
    }

    if (!response.ok) {
      let json: unknown;
      try {
        json = await response.json();
      } catch {
        json = undefined;
      }
      const { code, message, details } = parseErrorEnvelope(response.status, json);

      // On first 401, try refreshing and retry once; otherwise hand off to the
      // platform's onUnauthorized (clear state / redirect unless silent).
      //
      // EXCEPT a step-up challenge: OTP_REQUIRED is a 401 that means "prove it's
      // you", not "your session died". The session is perfectly valid, so a
      // refresh SUCCEEDS and the transport replays the request — making the
      // server issue a SECOND OTP SMS for one submit. Surface it to the caller
      // untouched: no refresh, no onUnauthorized, no sign-out.
      if (response.status === 401 && !_isRetry && !STEP_UP_CODES.has(code)) {
        const refreshed = await tryRefreshSession();
        if (refreshed) {
          return request<T>(path, { ...options, _isRetry: true });
        }
        config.onUnauthorized?.({ silent: silentAuth });
      }

      throw new ApiClientError(response.status, code, message, details);
    }

    return (await response.json()) as T;
  }

  return {
    request,
    get<T>(
      path: string,
      params?: Record<string, string | number | boolean | undefined>,
      opts?: { signal?: AbortSignal; silentAuth?: boolean }
    ) {
      return request<T>(path, {
        method: "GET",
        params,
        signal: opts?.signal,
        silentAuth: opts?.silentAuth,
      });
    },
    post<T>(path: string, body?: unknown) {
      return request<T>(path, { method: "POST", body });
    },
    put<T>(path: string, body?: unknown) {
      return request<T>(path, { method: "PUT", body });
    },
    patch<T>(path: string, body?: unknown) {
      return request<T>(path, { method: "PATCH", body });
    },
    del<T>(path: string) {
      return request<T>(path, { method: "DELETE" });
    },
  };
}

export type { HttpMethod };
