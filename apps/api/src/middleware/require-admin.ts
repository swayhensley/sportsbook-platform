import { FastifyRequest, FastifyReply } from "fastify";
import { requirePlayerAuth } from "./auth-guard.js";

/**
 * Fastify preHandler: enforces admin-only access.
 * Composes requirePlayerAuth (valid JWT) + role === ADMIN check.
 * A single entry in preHandler is enough — no need to chain requirePlayerAuth separately.
 *
 * 401 → no / invalid token (from requirePlayerAuth)
 * 403 → valid token but role !== ADMIN
 */
export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  await requirePlayerAuth(request, reply);
  if (reply.sent) return; // requirePlayerAuth already replied 401

  if (request.user?.role !== "ADMIN") {
    return reply.status(403).send({
      success: false,
      error: "You do not have permission to access this resource.",
      code: "FORBIDDEN",
    });
  }
}
