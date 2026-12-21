import { prisma } from "@repo/db";
import { PLATFORM_FLAG_KEYS, type PlatformFlagKey } from "@repo/shared";
import { config } from "../config.js";

export interface PlatformFlagServiceDeps {
  db?: typeof prisma;
  /** Boot defaults used when no PlatformFlag row exists (env-driven). */
  defaults?: Record<PlatformFlagKey, boolean>;
}

export interface FlagFlipParams {
  key: PlatformFlagKey;
  enabled: boolean;
  actorUserId: string;
  actorRole: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Runtime payment kill switches (deposit/withdrawal intake pause).
 *
 * Resolution: a PlatformFlag row is the live override; its absence falls back to
 * the env boot default. Reads hit a single-row PK lookup — cheap enough to run per
 * payment-intake request, and correct without a cache (a flip takes effect on the
 * very next request, no deploy). Every flip is upserted AND audit-logged in one
 * transaction (CLAUDE.md §6 — audit every money-path control). This service NEVER
 * touches the ledger or any wallet; enforcement lives at the route layer.
 */
export class PlatformFlagService {
  private db: typeof prisma;
  private defaults: Record<PlatformFlagKey, boolean>;

  constructor(deps?: PlatformFlagServiceDeps) {
    this.db = deps?.db ?? prisma;
    this.defaults = deps?.defaults ?? {
      DEPOSITS_ENABLED: config.depositsEnabledDefault,
      WITHDRAWALS_ENABLED: config.withdrawalsEnabledDefault,
    };
  }

  /** Live value for one flag: the row if present, else the env boot default. */
  async isEnabled(key: PlatformFlagKey): Promise<boolean> {
    const row = await this.db.platformFlag.findUnique({ where: { key } });
    if (row) return row.enabled;
    return this.defaults[key];
  }

  /** Current state of every known flag (row override, else default). */
  async getAll(): Promise<Record<PlatformFlagKey, boolean>> {
    const rows = await this.db.platformFlag.findMany({
      where: { key: { in: [...PLATFORM_FLAG_KEYS] } },
    });
    const byKey = new Map(rows.map((r) => [r.key, r.enabled]));
    const out = {} as Record<PlatformFlagKey, boolean>;
    for (const key of PLATFORM_FLAG_KEYS) {
      const override = byKey.get(key);
      out[key] = override === undefined ? this.defaults[key] : override;
    }
    return out;
  }

  /**
   * Flip a flag live and audit-log the change (who/when/which/old→new) in the SAME
   * transaction. Idempotent by nature — setting the same value re-logs the flip.
   */
  async setFlag(params: FlagFlipParams): Promise<{ key: PlatformFlagKey; enabled: boolean }> {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.platformFlag.findUnique({ where: { key: params.key } });
      const oldValue = existing ? existing.enabled : this.defaults[params.key];

      const updated = await tx.platformFlag.upsert({
        where: { key: params.key },
        create: { key: params.key, enabled: params.enabled, updatedBy: params.actorUserId },
        update: { enabled: params.enabled, updatedBy: params.actorUserId },
      });

      // Acting admins are Users with role=ADMIN, not legacy AdminUser rows, so the
      // actor is recorded in metadata.actorUserId (AuditLog.adminUserId FK targets
      // the separate AdminUser table and is left null) — mirrors admin.service.
      await tx.auditLog.create({
        data: {
          action: "PLATFORM_FLAG_SET",
          entityType: "PlatformFlag",
          entityId: params.key,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
          before: { enabled: oldValue },
          after: { enabled: params.enabled },
          metadata: {
            actorUserId: params.actorUserId,
            actorRole: params.actorRole,
            flag: params.key,
          },
        },
      });

      return { key: params.key, enabled: updated.enabled };
    });
  }
}
