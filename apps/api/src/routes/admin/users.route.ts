import { FastifyPluginAsync } from "fastify";
import { Queue } from "bullmq";
import { z } from "zod";
import { Role, UserStatus, VerificationStatus } from "@repo/db";
import { KYC_VERIFIED_JOB, type KycVerifiedJob } from "@repo/shared";
import { AdminService } from "../../services/admin.service.js";
import { requireAdmin } from "../../middleware/require-admin.js";
import { platformQueue } from "../../queues.js";

export interface AdminUsersRouteOptions {
  // Domain-event queue for the KYC_VERIFIED signal (ADR-0006 — consumed by bonus
  // activation in B-impl-3, not wired here). Pass null to disable emission
  // (tests); undefined uses the platform queue.
  queue?: Queue | null;
}

const listQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  role: z.nativeEnum(Role).optional(),
  status: z.nativeEnum(UserStatus).optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
  filter: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const createUserSchema = z.object({
  phone: z.string().min(7),
  email: z.string().email().optional(),
  password: z.string().min(6),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  role: z.nativeEnum(Role).default(Role.PLAYER),
  verificationStatus: z.nativeEnum(VerificationStatus).default(VerificationStatus.NOT_STARTED),
});

const updateUserSchema = z.object({
  role: z.nativeEnum(Role).optional(),
  status: z.nativeEnum(UserStatus).optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
});

const kycActionSchema = z.object({
  action: z.enum(["VERIFY", "REJECT"]),
  note: z.string().trim().max(500).optional(),
});

export const adminUsersRoute: FastifyPluginAsync<AdminUsersRouteOptions> = async (fastify, opts) => {
  const adminService = new AdminService();
  const kycQueue = opts.queue !== undefined ? opts.queue : platformQueue;

  fastify.get("/", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) return reply.status(400).send({ success: false, error: "Validation error", details: parsed.error.format() });
    return reply.send({ success: true, ...(await adminService.listUsers(parsed.data)) });
  });

  fastify.post("/", { preHandler: requireAdmin }, async (req, reply) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ success: false, error: "Validation error", details: parsed.error.format() });
    const user = await adminService.createUser(parsed.data);
    return reply.status(201).send({ success: true, user });
  });

  fastify.patch("/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const params = z.object({ id: z.string().min(1) }).parse(req.params);
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ success: false, error: "Validation error", details: parsed.error.format() });
    const user = await adminService.updateUser(params.id, parsed.data);
    return reply.send({ success: true, user });
  });

  /**
   * POST /:id/kyc — manual KYC review (VERIFY | REJECT), audited.
   * Sets verificationStatus only; the withdrawal VERIFIED gate and the B-12 OTP
   * step-up are untouched. requireAdmin enforces ADMIN (401 unauth / 403 player).
   */
  fastify.post("/:id/kyc", { preHandler: requireAdmin }, async (req, reply) => {
    const params = z.object({ id: z.string().min(1) }).parse(req.params);
    const parsed = kycActionSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ success: false, error: "Validation error", details: parsed.error.format() });
    const user = await adminService.setKycVerification({
      targetUserId: params.id,
      action: parsed.data.action,
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      note: parsed.data.note,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });

    // Emit KYC_VERIFIED OUT-OF-BAND once the genuine → VERIFIED transition has
    // committed (audited above). Fire-and-forget so a queue failure can never fail
    // an admin action that already succeeded. The bonus activation consumer is
    // B-impl-3 — NOT wired here; this only publishes the signal.
    if (kycQueue && user.verificationStatus === VerificationStatus.VERIFIED) {
      const payload: KycVerifiedJob = { userId: user.id };
      kycQueue
        .add(KYC_VERIFIED_JOB, payload, {
          jobId: `kyc-verified-${user.id}`,
          attempts: 5,
          backoff: { type: "exponential", delay: 2000 },
        })
        .catch((queueErr: Error) => {
          fastify.log.error(
            { err: queueErr },
            `[admin] failed to enqueue ${KYC_VERIFIED_JOB} for ${user.id}`
          );
        });
    }

    return reply.send({ success: true, user });
  });
};
