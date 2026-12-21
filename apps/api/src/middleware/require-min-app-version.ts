import { FastifyRequest, FastifyReply } from "fastify";
import {
  APP_VERSION_HEADER,
  APP_UPGRADE_REQUIRED_CODE,
  APP_UPGRADE_REQUIRED_MESSAGE,
  parseSemver,
  compareSemver,
} from "@repo/shared";
import { PlatformConfigService } from "../services/platform-config.service.js";
import { config } from "../config.js";

/**
 * Route-layer app-version floor (ADR-0008 M2). A preHandler that 426s a mobile
 * client which SELF-IDENTIFIES (via X-App-Version) as below the live minimum,
 * BEFORE the handler runs — so no PaymentTransaction, no ledger write, and no bet
 * ever happen for a below-floor client. Mount on money-INTAKE routes only; never
 * on callbacks/webhooks (Daraja sends no app version, and an in-flight payment
 * must never be stranded — same guarantee as the kill switches).
 *
 * Fail-OPEN by design (documented in ADR-0008 M2):
 *  - floor unset (no MIN_APP_VERSION row) → pass (default open).
 *  - header ABSENT → pass. Web sends none and old clients predate the header; the
 *    floor only bites versions that self-identify below it.
 *  - header MALFORMED semver → pass + log warn (never 500).
 *
 * Runs AFTER requirePlayerAuth and BEFORE any kill-switch guard, so a below-floor
 * client gets APP_UPGRADE_REQUIRED even while rails are paused (upgrade beats pause).
 */
export function requireMinAppVersion(configService: PlatformConfigService) {
  return async function appVersionFloorGuard(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const floorRaw = await configService.getMinAppVersion();
    if (!floorRaw) return; // no floor set → open

    const headerRaw = request.headers[APP_VERSION_HEADER];
    const header = Array.isArray(headerRaw) ? headerRaw[0] : headerRaw;
    if (!header) return; // no self-identified version → pass (web / old clients)

    const clientVersion = parseSemver(header);
    if (!clientVersion) {
      request.log.warn(
        { appVersion: header },
        "[app-version-floor] malformed X-App-Version — passing (fail-open)"
      );
      return;
    }

    const floor = parseSemver(floorRaw);
    if (!floor) {
      // Stored floor is somehow malformed (admin schema validates, so this is a
      // safety net) — never block money paths on our own bad data.
      request.log.warn(
        { floor: floorRaw },
        "[app-version-floor] malformed stored MIN_APP_VERSION — passing (fail-open)"
      );
      return;
    }

    if (compareSemver(clientVersion, floor) < 0) {
      await reply.status(426).send({
        success: false,
        error: APP_UPGRADE_REQUIRED_MESSAGE,
        code: APP_UPGRADE_REQUIRED_CODE,
        details: { minVersion: floorRaw, downloadUrl: config.appDownloadUrl },
      });
    }
  };
}
