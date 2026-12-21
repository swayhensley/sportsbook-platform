/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Gold Palace Casino catalog sync service
   Fetches active providers and their games from the Palace API
   and upserts them into the local PostgreSQL database.
   ───────────────────────────────────────────────────────────────────────────── */

import { prisma, ProviderType, ProviderStatus, CasinoGameType } from "@repo/db";
import { PalaceClient, PalaceProvider, PalaceGame } from "../lib/palace-client.js";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "") // remove special chars
    .replace(/[\s_]+/g, "-") // replace spaces/underscores with dashes
    .replace(/^-+|-+$/g, ""); // trim leading/trailing dashes
}

export class PalaceSyncService {
  private readonly client: PalaceClient;

  constructor() {
    this.client = new PalaceClient();
  }

  /**
   * Sync all active providers from Palace
   */
  async syncProviders(): Promise<Record<number, string>> {
    console.log("[PalaceSync] Fetching providers from Palace Casino...");
    const providers = await this.client.getProviders();
    console.log(`[PalaceSync] Retrieved ${providers.length} providers from Palace.`);

    const providerMap: Record<number, string> = {};

    for (const prov of providers) {
      const slug = `palace-${prov.provider_id}`;
      // In Palace, status 1 means enabled/active
      const status = prov.status === 1 ? ProviderStatus.ACTIVE : ProviderStatus.DISABLED;

      const record = await prisma.provider.upsert({
        where: { slug },
        update: {
          name: prov.provider_name,
          type: ProviderType.CASINO,
          status,
        },
        create: {
          slug,
          name: prov.provider_name,
          type: ProviderType.CASINO,
          status,
        },
      });

      providerMap[prov.provider_id] = record.id;
      console.log(`[PalaceSync] Upserted provider: ${prov.provider_name} (Slug: ${slug}, ID: ${record.id})`);
    }

    return providerMap;
  }

  /**
   * Map Palace categories to CasinoGameType
   */
  private mapCategoryToGameType(category: string): CasinoGameType {
    const clean = category.toLowerCase().trim();
    if (clean === "slots" || clean === "slot") return CasinoGameType.SLOT;
    if (clean === "live" || clean === "live casino") return CasinoGameType.LIVE;
    if (clean === "crash" || clean === "crash games") return CasinoGameType.CRASH;
    if (clean === "table" || clean === "table games") return CasinoGameType.TABLE;
    if (clean === "virtual" || clean === "virtuals") return CasinoGameType.VIRTUAL;
    
    // Default safe fallback
    return CasinoGameType.SLOT;
  }

  /**
   * Sync games for all active providers
   */
  async syncGames(providerMap: Record<number, string>): Promise<void> {
    console.log("[PalaceSync] Starting games synchronization...");

    for (const [providerIdStr, dbProviderId] of Object.entries(providerMap)) {
      const providerId = Number(providerIdStr);
      console.log(`[PalaceSync] Fetching games for provider ID ${providerId}...`);

      try {
        const games = await this.client.getGamesByProvider(providerId);
        console.log(`[PalaceSync] Retrieved ${games.length} games for provider ID ${providerId}.`);

        for (const game of games) {
          // Use game_code as slug base — it is guaranteed unique within a provider.
          // Prefixing with provider ID makes it globally unique across all providers.
          // e.g. "p1-vs20fruitsw" — never collides even if two games share the same name.
          const slug = `p${providerId}-${game.game_code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;

          const gameType = this.mapCategoryToGameType(game.category);

          await prisma.casinoGame.upsert({
            where: {
              providerId_externalId: {
                providerId: dbProviderId,
                externalId: game.game_code,
              },
            },
            update: {
              name: game.game_name,
              slug,
              type: gameType,
              isActive: game.launch_enable,
              thumbnailUrl: game.game_image || null,
            },
            create: {
              providerId: dbProviderId,
              externalId: game.game_code,
              name: game.game_name,
              slug,
              type: gameType,
              isActive: game.launch_enable,
              thumbnailUrl: game.game_image || null,
            },
          });
        }
        console.log(`[PalaceSync] Finished sync for provider ID ${providerId}.`);
      } catch (err) {
        console.error(`[PalaceSync] Error syncing games for provider ID ${providerId}:`, err);
      }
    }

    console.log("[PalaceSync] Catalog sync finished successfully.");
  }

  /**
   * Master sync function
   */
  async syncAll(): Promise<void> {
    try {
      const providerMap = await this.syncProviders();
      await this.syncGames(providerMap);
    } catch (err) {
      console.error("[PalaceSync] Fatal error during casino sync:", err);
      throw err;
    }
  }
}
