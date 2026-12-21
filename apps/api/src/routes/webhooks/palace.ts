/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Palace Casino Webhook Routes
   Handles inbound callbacks from Gold Palace Casino (Slots/Crash/Table/Live/Virtual).
   ───────────────────────────────────────────────────────────────────────────── */

import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { CasinoService } from "../../services/casino.service.js";
import { prisma } from "@repo/db";

export const palaceWebhooksRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const casinoService = new CasinoService();

  // Helper to standardise Palace error responses
  const sendPalaceError = (reply: any, result: number, status: string, message?: string) => {
    fastify.log.warn(`[PalaceWebhook] Error callback: result=${result}, status=${status}, msg=${message}`);
    return reply.status(200).send({
      result,
      status,
      message
    });
  };

  /**
   * POST /palace
   * Single Callback URL configured in Gold Palace agent panel.
   * Internally routes based on the request body command.
   */
  fastify.post("/palace", async (request, reply) => {
    // 1. Verify Callback-Token
    const providedToken = request.headers["callback-token"];
    const expectedToken = process.env.PALACE_CALLBACK_TOKEN;

    if (!expectedToken || providedToken !== expectedToken) {
      return sendPalaceError(reply, 1009, "TOKEN_INVALID", "Invalid callback token");
    }

    // 2. Validate payload envelope structure
    const body = request.body as any;
    if (!body || typeof body !== "object" || !body.command || !body.data) {
      return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Invalid request body structure");
    }

    const command = body.command;
    const data = body.data;

    try {
      // 3. Command Routing
      switch (command) {
        case "authenticate": {
          const account = data.account;
          if (!account || typeof account !== "string") {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Account is required");
          }

          const publicId = account.startsWith("unda_") ? account.replace("unda_", "") : account;
          const user = await prisma.user.findUnique({
            where: { publicId },
            include: { wallet: true },
          });

          if (!user || !user.wallet) {
            return sendPalaceError(reply, 2002, "USER_NOT_FOUND", "Player profile or wallet not found");
          }

          // Check 22: user must be active (not suspended or closed)
          if (user.status !== "ACTIVE") {
            return sendPalaceError(reply, 22, "USER_NOT_ACTIVE", "Player account is not active");
          }

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              account,
              balance: Number(user.wallet.availableAmount)
            }
          });
        }

        case "balance": {
          const account = data.account;
          if (!account || typeof account !== "string") {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Account is required");
          }

          const publicId = account.startsWith("unda_") ? account.replace("unda_", "") : account;
          const user = await prisma.user.findUnique({
            where: { publicId },
            include: { wallet: true },
          });

          if (!user || !user.wallet) {
            return sendPalaceError(reply, 2002, "USER_NOT_FOUND", "Player profile or wallet not found");
          }

          // Check 22: user must be active
          if (user.status !== "ACTIVE") {
            return sendPalaceError(reply, 22, "USER_NOT_ACTIVE", "Player account is not active");
          }

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              balance: Number(user.wallet.availableAmount)
            }
          });
        }

        case "bet": {
          const { account, amount, round_id, trans_guid, game_code, provider_id } = data;
          if (!account || !round_id || !trans_guid || !game_code || typeof amount !== "number") {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Missing required transaction fields");
          }

          const publicId = account.startsWith("unda_") ? account.replace("unda_", "") : account;
          const user = await prisma.user.findUnique({
            where: { publicId },
            include: { wallet: true },
          });

          if (!user || !user.wallet) {
            return sendPalaceError(reply, 2002, "USER_NOT_FOUND", "Player profile or wallet not found");
          }

          // Check 22: user must be active
          if (user.status !== "ACTIVE") {
            return sendPalaceError(reply, 22, "USER_NOT_ACTIVE", "Player account is not active");
          }

          // Locate active GameSession for the user and game
          let session = await prisma.gameSession.findFirst({
            where: {
              userId: user.id,
              status: "ACTIVE",
              game: {
                externalId: game_code
              }
            },
            orderBy: { startedAt: "desc" }
          });

          // Fallback: look for ANY active session for this user and a palace provider
          if (!session) {
            session = await prisma.gameSession.findFirst({
              where: {
                userId: user.id,
                status: "ACTIVE",
                game: {
                  provider: {
                    slug: { startsWith: "palace-" }
                  }
                }
              },
              orderBy: { startedAt: "desc" }
            });
          }

          // Fallback 2: find most recent session for this game
          if (!session) {
            session = await prisma.gameSession.findFirst({
              where: {
                userId: user.id,
                game: {
                  externalId: game_code
                }
              },
              orderBy: { startedAt: "desc" }
            });
          }

          if (!session) {
            return sendPalaceError(reply, 1011, "PROVIDER_ERROR", "No active game session found for player");
          }

          const providerIdVal = provider_id !== undefined ? provider_id : 1;
          const providerSlug = `palace-${providerIdVal}`;

          const { availableBalance } = await casinoService.handleSeamlessWebhook(
            providerSlug,
            "debit",
            {
              userId: user.id,
              sessionId: session.id,
              roundId: round_id,
              amount,
              reference: trans_guid,
              idempotencyKey: trans_guid,
              metadata: body
            }
          );

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              balance: Number(availableBalance)
            }
          });
        }

        case "win": {
          const { account, amount, round_id, trans_guid, game_code, provider_id } = data;
          if (!account || !round_id || !trans_guid || !game_code || typeof amount !== "number") {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Missing required transaction fields");
          }

          const publicId = account.startsWith("unda_") ? account.replace("unda_", "") : account;
          const user = await prisma.user.findUnique({
            where: { publicId },
            include: { wallet: true },
          });

          if (!user || !user.wallet) {
            return sendPalaceError(reply, 2002, "USER_NOT_FOUND", "Player profile or wallet not found");
          }

          // Check 22: user must be active
          if (user.status !== "ACTIVE") {
            return sendPalaceError(reply, 22, "USER_NOT_ACTIVE", "Player account is not active");
          }

          // Locate active GameSession for the user and game
          let session = await prisma.gameSession.findFirst({
            where: {
              userId: user.id,
              status: "ACTIVE",
              game: {
                externalId: game_code
              }
            },
            orderBy: { startedAt: "desc" }
          });

          // Fallback: look for ANY active session for this user and a palace provider
          if (!session) {
            session = await prisma.gameSession.findFirst({
              where: {
                userId: user.id,
                status: "ACTIVE",
                game: {
                  provider: {
                    slug: { startsWith: "palace-" }
                  }
                }
              },
              orderBy: { startedAt: "desc" }
            });
          }

          // Fallback 2: find most recent session for this game
          if (!session) {
            session = await prisma.gameSession.findFirst({
              where: {
                userId: user.id,
                game: {
                  externalId: game_code
                }
              },
              orderBy: { startedAt: "desc" }
            });
          }

          if (!session) {
            return sendPalaceError(reply, 1011, "PROVIDER_ERROR", "No game session found for player");
          }

          const providerIdVal = provider_id !== undefined ? provider_id : 1;
          const providerSlug = `palace-${providerIdVal}`;

          const { availableBalance } = await casinoService.handleSeamlessWebhook(
            providerSlug,
            "credit",
            {
              userId: user.id,
              sessionId: session.id,
              roundId: round_id,
              amount,
              reference: trans_guid,
              idempotencyKey: trans_guid,
              metadata: body
            }
          );

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              balance: Number(availableBalance)
            }
          });
        }

        case "cancel": {
          // trans_guid       = unique ID of this cancel operation (our idempotency key)
          // cancel_trans_guid = ID of the original BET or WIN being reversed
          const { account, amount, round_id, trans_guid, cancel_trans_guid, game_code, provider_id } = data;

          if (!account || !trans_guid) {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Missing required transaction fields");
          }

          const publicId = account.startsWith("unda_") ? account.replace("unda_", "") : account;
          const user = await prisma.user.findUnique({
            where: { publicId },
            include: { wallet: true },
          });

          if (!user || !user.wallet) {
            return sendPalaceError(reply, 2002, "USER_NOT_FOUND", "Player profile or wallet not found");
          }

          // Check 22: user must be active
          if (user.status !== "ACTIVE") {
            return sendPalaceError(reply, 22, "USER_NOT_ACTIVE", "Player account is not active");
          }

          // Idempotency: if this cancel has already been processed, return current balance
          const existingCancelTx = await prisma.gameTransaction.findUnique({
            where: { idempotencyKey: trans_guid }
          });
          if (existingCancelTx) {
            fastify.log.info(`[PalaceWebhook] cancel idempotent: trans_guid=${trans_guid}`);
            return reply.status(200).send({
              result: 0,
              status: "OK",
              data: { balance: Number(user.wallet.availableAmount) }
            });
          }

          // No cancel_trans_guid means Palace had a timeout before bet was recorded — nothing to reverse.
          if (!cancel_trans_guid) {
            fastify.log.warn(`[PalaceWebhook] cancel: no cancel_trans_guid — no-op (trans_guid=${trans_guid})`);
            return reply.status(200).send({
              result: 0,
              status: "OK",
              data: { balance: Number(user.wallet.availableAmount) }
            });
          }

          // Look up the original transaction (BET or WIN) by its idempotency key
          const originalTx = await prisma.gameTransaction.findUnique({
            where: { idempotencyKey: cancel_trans_guid },
            include: { gameRound: true }
          });

          // If the original transaction was never recorded, it's a no-op (bet timed out before us).
          if (!originalTx || !originalTx.gameRound) {
            fastify.log.warn(`[PalaceWebhook] cancel: original tx ${cancel_trans_guid} not found — no-op`);
            return reply.status(200).send({
              result: 0,
              status: "OK",
              data: { balance: Number(user.wallet.availableAmount) }
            });
          }

          // Derive session and round from the original transaction
          const sessionId   = originalTx.gameRound.gameSessionId;
          const roundId     = originalTx.gameRound.providerRoundId;

          if (!sessionId) {
            fastify.log.error(`[PalaceWebhook] cancel: gameRound ${originalTx.gameRound.id} has no gameSessionId`);
            return sendPalaceError(reply, 1011, "PROVIDER_ERROR", "Cannot locate session for original transaction");
          }

          const providerIdVal = provider_id !== undefined ? provider_id : 1;
          const providerSlug  = `palace-${providerIdVal}`;

          // Determine cancel direction: BET cancel → refund; WIN cancel → debit reversal
          const cancelType = originalTx.type === "WIN" ? "WIN" : "BET";
          const refundAmount = typeof amount === "number" ? amount : Math.abs(Number(originalTx.amount));

          fastify.log.info(`[PalaceWebhook] cancel: reversing ${cancelType} of ${refundAmount} for user=${publicId}`);

          const { availableBalance } = await casinoService.handleSeamlessWebhook(
            providerSlug,
            "rollback",
            {
              userId: user.id,
              sessionId,
              roundId,
              amount: refundAmount,
              reference: trans_guid,
              idempotencyKey: trans_guid,
              cancelType,
              metadata: body
            }
          );

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              balance: Number(availableBalance)
            }
          });
        }

        case "status": {
          const { account, trans_guid } = data;
          if (!account || !trans_guid) {
            return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", "Missing required fields");
          }

          // Check if a game transaction exists with trans_guid as idempotencyKey
          const tx = await prisma.gameTransaction.findUnique({
            where: { idempotencyKey: trans_guid }
          });

          // Return CANCELED for rolled-back transactions, OK for processed, FAILED for unknown
          let transStatus: string;
          if (!tx) {
            transStatus = "FAILED";
          } else if (tx.type === "ROLLBACK") {
            transStatus = "CANCELED";
          } else {
            transStatus = "OK";
          }

          return reply.status(200).send({
            result: 0,
            status: "OK",
            data: {
              account,
              trans_guid,
              trans_status: transStatus
            }
          });
        }

        default: {
          return sendPalaceError(reply, 1012, "PARAMETERS_INVALID", `Unknown callback command: ${command}`);
        }
      }
    } catch (err: any) {
      fastify.log.error(err, `[PalaceWebhook] Error processing command=${command}`);

      // Handle specific database or validation errors
      if (err.message && err.message.includes("balance")) {
        return sendPalaceError(reply, 2006, "BALANCE_NOT_ENOUGH", "Insufficient player wallet balance");
      }

      return sendPalaceError(reply, 1001, "INTERNAL_SERVER_ERROR", err.message || "Internal server error occurred");
    }
  });

  // Provide mapping for separate paths as well (for extra resilience if they set path-specific routes)
  fastify.post("/palace/balance", async (request, reply) => {
    // Map directly to balance logic by setting command manually
    request.body = {
      command: "balance",
      data: request.body
    };
    return (fastify as any).inject({ method: "POST", url: "/palace", body: request.body, headers: request.headers });
  });

  fastify.post("/palace/bet", async (request, reply) => {
    request.body = {
      command: "bet",
      data: request.body
    };
    return (fastify as any).inject({ method: "POST", url: "/palace", body: request.body, headers: request.headers });
  });

  fastify.post("/palace/win", async (request, reply) => {
    request.body = {
      command: "win",
      data: request.body
    };
    return (fastify as any).inject({ method: "POST", url: "/palace", body: request.body, headers: request.headers });
  });

  fastify.post("/palace/rollback", async (request, reply) => {
    request.body = {
      command: "cancel",
      data: request.body
    };
    return (fastify as any).inject({ method: "POST", url: "/palace", body: request.body, headers: request.headers });
  });
};
