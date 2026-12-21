import { FastifyRequest, FastifyReply } from "fastify";
import { verifyAccessToken } from "../lib/jwt.js";
import { parseCookies, ACCESS_COOKIE, CSRF_COOKIE, isMutatingMethod } from "../lib/cookies.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: {
      userId: string;
      role: string;
    };
  }
}

/**
 * Fastify preHandler hook to enforce a valid player JWT access token.
 *
 * Token source (in order): the HttpOnly `sportsbook_platform_access_token` cookie (browser
 * flow), then an `Authorization: Bearer` header (server-to-server / non-browser
 * clients). When the token came from the cookie, a CSRF double-submit check is
 * enforced on mutating requests — the `X-CSRF-Token` header must match the
 * `sportsbook_platform_csrf` cookie. Bearer-authenticated and webhook (no-cookie) requests
 * are exempt, so the CSRF gate only applies to the cookie/browser surface.
 */
export async function requirePlayerAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const cookies = parseCookies(request.headers.cookie);
  const cookieToken = cookies[ACCESS_COOKIE];
  const authHeader = request.headers.authorization;

  let token: string | undefined;
  let viaCookie = false;
  if (cookieToken) {
    token = cookieToken;
    viaCookie = true;
  } else if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7); // "Bearer " is 7 characters
  }

  if (!token) {
    return reply.status(401).send({
      success: false,
      error: "Authentication required",
    });
  }

  try {
    const decoded = verifyAccessToken(token);
    request.user = {
      userId: decoded.userId,
      role: decoded.role ?? "PLAYER",
    };
  } catch (error: any) {
    return reply.status(401).send({
      success: false,
      error: "Invalid or expired access token",
      code: "TOKEN_EXPIRED",
    });
  }

  // CSRF double-submit — only for cookie-authenticated, state-changing requests.
  if (viaCookie && isMutatingMethod(request.method)) {
    const headerRaw = request.headers["x-csrf-token"];
    const headerToken = Array.isArray(headerRaw) ? headerRaw[0] : headerRaw;
    const cookieCsrf = cookies[CSRF_COOKIE];
    if (!cookieCsrf || !headerToken || headerToken !== cookieCsrf) {
      return reply.status(403).send({
        success: false,
        error: "CSRF token missing or invalid",
        code: "CSRF_FAILED",
      });
    }
  }
}
