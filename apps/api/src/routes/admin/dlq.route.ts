import { FastifyPluginAsync } from "fastify";
import { prisma } from "@repo/db";
import { AppError } from "@repo/shared";
import { ReconciliationService } from "../../services/reconciliation.service.js";
import { SettlementDlqService } from "../../services/settlement-dlq.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * Ops inspection endpoints — not user-facing.
 * Mounted at /api/v1/admin/dlq
 * All routes require a valid ADMIN JWT.
 */
export const dlqRoute: FastifyPluginAsync = async (fastify) => {
  const reconciliation = new ReconciliationService();
  const settlementDlq = new SettlementDlqService();

  // ── GET /api/v1/admin/dlq ─────────────────────────────────────────────────
  // Returns both webhook and settlement DLQ entries so the admin screen can
  // surface every exhausted job in one place.
  fastify.get("/", { preHandler: requireAdmin }, async (_req, reply) => {
    const [entries, settlementEntries] = await Promise.all([
      prisma.webhookDlqEntry.findMany({
        where: { resolvedAt: null },
        orderBy: { exhaustedAt: "desc" },
        take: 100,
      }),
      settlementDlq.listUnresolved(100),
    ]);
    return reply.send({
      count: entries.length,
      entries,
      settlementCount: settlementEntries.length,
      settlementEntries,
    });
  });

  // ── POST /api/v1/admin/dlq/settlement/:id/retry ───────────────────────────
  // Re-processes a DLQ'd settlement; clears the entry when the bet settles.
  fastify.post("/settlement/:id/retry", { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const result = await settlementDlq.retry(id);
      return reply.send({ result });
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({
          success: false,
          error: err.message,
          code: err.code,
        });
      }
      throw err;
    }
  });

  // ── GET /api/v1/admin/dlq/reconciliation ─────────────────────────────────
  fastify.get("/reconciliation", { preHandler: requireAdmin }, async (_req, reply) => {
    const runs = await reconciliation.getRuns(20);
    return reply.send({ runs });
  });

  // ── GET /api/v1/admin/dlq/reconciliation/:runId ───────────────────────────
  fastify.get("/reconciliation/:runId", { preHandler: requireAdmin }, async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const discrepancies = await reconciliation.getDiscrepancies(runId);
    return reply.send({ runId, count: discrepancies.length, discrepancies });
  });

  // ── PATCH /api/v1/admin/dlq/:id/resolve ──────────────────────────────────
  fastify.patch("/:id/resolve", { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const entry = await prisma.webhookDlqEntry.update({
      where: { id },
      data: { resolvedAt: new Date() },
    });
    return reply.send({ entry });
  });
};
