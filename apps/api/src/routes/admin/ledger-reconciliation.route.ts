import { FastifyPluginAsync } from "fastify";
import { AppError } from "@repo/shared";
import { LedgerReconciliationService } from "../../services/ledger-reconciliation.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";

/**
 * Ledger-reconciliation ops surface — the runbook's MANUAL trigger + history.
 * Mounted at /api/v1/admin/reconciliation/ledger. All routes require an ADMIN JWT.
 *
 * We expose an authenticated admin route (not a shell script) for the manual path
 * because ops already drives every other maintenance action — DLQ retries, provider
 * reconciliation inspection — through admin routes, and an HTTP trigger needs no
 * shell/deploy access and is reachable from the admin console. The scheduled worker
 * remains the primary path; this is the on-demand "run it now and show me the books".
 */
export const ledgerReconciliationRoute: FastifyPluginAsync = async (fastify) => {
  const reconciliation = new LedgerReconciliationService();

  // ── POST /run — trigger a reconciliation now (idempotent-safe; read-only) ────
  fastify.post("/run", { preHandler: requireAdmin }, async (_req, reply) => {
    try {
      const result = await reconciliation.runReconciliation(new Date());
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

  // ── GET /runs — recent run history (evidence it reconciled every night) ──────
  fastify.get("/runs", { preHandler: requireAdmin }, async (_req, reply) => {
    const runs = await reconciliation.getRuns(30);
    return reply.send({ runs });
  });

  // ── GET /runs/:runId — the discrepancy records for one run ───────────────────
  fastify.get("/runs/:runId", { preHandler: requireAdmin }, async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const discrepancies = await reconciliation.getDiscrepancies(runId);
    return reply.send({ runId, count: discrepancies.length, discrepancies });
  });
};
