import { prisma, Prisma } from "@repo/db";
import { PLATFORM_CONFIG_MIN_APP_VERSION } from "@repo/shared";

export interface PlatformConfigServiceDeps {
  db?: typeof prisma;
}

export interface ConfigSetParams {
  key: string;
  value: string;
  actorUserId: string;
  actorRole: string;
  ipAddress?: string;
  userAgent?: string;
}

export type ConfigClearParams = Omit<ConfigSetParams, "value">;

/**
 * String-valued runtime config (sibling of PlatformFlagService, which is
 * boolean-only). Backs the mobile app-version floor (ADR-0008 M2): the live
 * MIN_APP_VERSION is a PlatformConfig row; its ABSENCE means no floor (default
 * open, same philosophy as the kill switches defaulting enabled). Reads are a
 * single-row PK lookup — cheap enough to run per money-intake request, correct
 * without a cache (a change takes effect on the very next request, no deploy).
 * Every set/clear is upserted/deleted AND audit-logged in ONE transaction
 * (CLAUDE.md §6). This service NEVER touches the ledger or any wallet.
 */
export class PlatformConfigService {
  private db: typeof prisma;

  constructor(deps?: PlatformConfigServiceDeps) {
    this.db = deps?.db ?? prisma;
  }

  /** Live string value for a config key, or null when unset (row absent). */
  async getValue(key: string): Promise<string | null> {
    const row = await this.db.platformConfig.findUnique({ where: { key } });
    return row ? row.value : null;
  }

  /** The mobile money-endpoint version floor, or null when no floor is set. */
  async getMinAppVersion(): Promise<string | null> {
    return this.getValue(PLATFORM_CONFIG_MIN_APP_VERSION);
  }

  /** Set a config value live and audit-log the change (who/when/which/old→new). */
  async setValue(params: ConfigSetParams): Promise<{ key: string; value: string }> {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.platformConfig.findUnique({ where: { key: params.key } });
      const oldValue = existing ? existing.value : null;

      const updated = await tx.platformConfig.upsert({
        where: { key: params.key },
        create: { key: params.key, value: params.value, updatedBy: params.actorUserId },
        update: { value: params.value, updatedBy: params.actorUserId },
      });

      await this.writeAudit(tx, params, oldValue, params.value);
      return { key: params.key, value: updated.value };
    });
  }

  /** Clear a config value (remove the floor) and audit-log old→null. Idempotent. */
  async clearValue(params: ConfigClearParams): Promise<{ key: string; value: null }> {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.platformConfig.findUnique({ where: { key: params.key } });
      const oldValue = existing ? existing.value : null;

      await tx.platformConfig.deleteMany({ where: { key: params.key } });

      await this.writeAudit(tx, params, oldValue, null);
      return { key: params.key, value: null };
    });
  }

  /**
   * Append the money-path audit row (CLAUDE.md §6). Acting admins are Users with
   * role=ADMIN, recorded in metadata.actorUserId (AuditLog.adminUserId FK targets
   * the separate AdminUser table and is left null) — mirrors platform-flag.service.
   */
  private async writeAudit(
    tx: Prisma.TransactionClient,
    params: ConfigClearParams,
    before: string | null,
    after: string | null
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        action: "PLATFORM_CONFIG_SET",
        entityType: "PlatformConfig",
        entityId: params.key,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        before: { value: before },
        after: { value: after },
        metadata: {
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          config: params.key,
        },
      },
    });
  }
}
