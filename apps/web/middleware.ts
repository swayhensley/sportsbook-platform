import { NextRequest, NextResponse } from "next/server";

const ADMIN_LOGIN = "/admin/login";
const PLAYER_LOGIN = "/auth/login";

// Player areas that must not render for an unauthenticated visitor.
// Covers deposit + withdrawal (/account/wallet, /account/deposit), my-bets
// (/account/bets), the account hub, and the bet-slip pages (/bets).
const PLAYER_PROTECTED_PREFIXES = ["/account", "/bets"];

function isPlayerProtected(pathname: string): boolean {
  return PLAYER_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Server-side route guard (Edge middleware).
 *
 * Auth tokens live in HttpOnly cookies set by the API. Those cookies are
 * readable here (server-side) — unlike localStorage — so we can reject
 * unauthenticated access to protected pages BEFORE they render, rather than
 * relying on the client to redirect after a failed API call.
 *
 * The backend `requirePlayerAuth`/`requireAdmin` guards remain the real
 * enforcement on every data request; this is the page-level gate.
 *
 * We key off the durable 7-day refresh cookie (`sportsbook_platform_refresh_token`): the
 * 15-minute access cookie expires mid-session, but the refresh cookie marks a
 * still-valid session the client can transparently refresh.
 *
 * NOTE (deployment): the API sets these cookies, so they must be visible to the
 * web origin. In dev that is automatic (same host `localhost`; cookies ignore
 * ports). In prod, run the web + API on the same registrable domain and set
 * COOKIE_DOMAIN to the shared parent (e.g. `.sportsbook.example`), or this guard will
 * not see the session.
 */
function decodeJwt(token: string): any {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64Url = parts[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Admin gate ──────────────────────────────────────────────────────────
  if (pathname.startsWith("/admin") && !pathname.startsWith(ADMIN_LOGIN)) {
    const accessToken = request.cookies.get("sportsbook_platform_access_token")?.value;
    const adminSession = request.cookies.get("sportsbook_platform_admin_session")?.value;
    const refreshToken = request.cookies.get("sportsbook_platform_refresh_token")?.value;

    let isBlocked = false;

    if (accessToken) {
      const decoded = decodeJwt(accessToken);
      if (!decoded || decoded.role !== "ADMIN") {
        isBlocked = true;
      }
    } else {
      if (adminSession !== "ADMIN" || !refreshToken) {
        isBlocked = true;
      }
    }

    if (isBlocked) {
      const loginUrl = new URL(ADMIN_LOGIN, request.url);
      loginUrl.searchParams.set("from", pathname);
      const res = NextResponse.redirect(loginUrl);
      res.cookies.delete("sportsbook_platform_admin_session");
      return res;
    }
    return NextResponse.next();
  }

  // ── Player gate ─────────────────────────────────────────────────────────
  if (isPlayerProtected(pathname)) {
    const session = request.cookies.get("sportsbook_platform_refresh_token");
    if (!session) {
      const loginUrl = new URL(PLAYER_LOGIN, request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/account", "/account/:path*", "/bets", "/bets/:path*"],
};
