import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { requirePlayerAuth } from "../middleware/auth-guard.js";
import type { BonusGrantSummary } from "@repo/shared";
import { z } from "zod";

export const walletRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const walletService = new WalletService();
  const bonusService = new BonusService();

  // Helper to handle service-layer or database errors
  const handleError = (error: any, reply: any) => {
    fastify.log.error(error);
    if (error.statusCode) {
      return reply.status(error.statusCode).send({
        success: false,
        error: error.message,
        code: error.code,
        details: error.details,
      });
    }
    return reply.status(500).send({
      success: false,
      error: error.message || "Internal Server Error",
    });
  };

  /**
   * GET /wallets/balance
   * Retrieve available and reserved balance for current player
   */
  fastify.get("/balance", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    try {
      const userId = request.user!.userId;
      const balance = await walletService.getBalance(userId);
      return reply.status(200).send({
        success: true,
        data: balance,
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * GET /wallets/bonus
   * The player's live bonus funding grant (ACTIVE/WAGERING), or null when there
   * is none (cash-only). Read-only projection of BonusService.getFundingGrant —
   * route + serializer only, no engine logic. Empty read follows the codebase
   * `{ success, data }` convention: 200 with `data: null` (not 204), so the
   * client gets a uniform envelope. Decimal fields serialized as strings.
   */
  fastify.get("/bonus", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    try {
      const userId = request.user!.userId;
      const grant = await bonusService.getFundingGrant(userId);
      const data: BonusGrantSummary | null = grant
        ? {
            status: grant.status,
            amount: Number(grant.amount).toFixed(2),
            wageringProgress: Number(grant.wageringProgress).toFixed(2),
            wageringRequired: Number(grant.wageringRequired).toFixed(2),
            minOdds: Number(grant.minOdds).toFixed(2),
            expiresAt: grant.expiresAt ? grant.expiresAt.toISOString() : null,
          }
        : null;
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });

  /**
   * GET /wallets/transactions
   * Retrieve paginated ledger entry transaction history
   */
  fastify.get("/transactions", { preHandler: [requirePlayerAuth] }, async (request, reply) => {
    const querySchema = z.object({
      limit: z.string().optional().transform((val) => (val ? parseInt(val, 10) : 20)),
      offset: z.string().optional().transform((val) => (val ? parseInt(val, 10) : 0)),
    });

    const parseResult = querySchema.safeParse(request.query);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        details: parseResult.error.format(),
      });
    }

    try {
      const userId = request.user!.userId;
      const { limit, offset } = parseResult.data;
      const transactions = await walletService.getTransactionHistory(userId, limit, offset);
      
      return reply.status(200).send({
        success: true,
        data: transactions,
        pagination: {
          limit,
          offset,
        },
      });
    } catch (error: any) {
      return handleError(error, reply);
    }
  });
};
