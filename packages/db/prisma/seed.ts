import { PrismaClient, CasinoGameType, ProviderType, ProviderStatus } from "@prisma/client";

const prisma = new PrismaClient();

const PROVIDERS = [
  { name: "Spribe", slug: "spribe", type: ProviderType.CRASH },
  { name: "Pragmatic Play", slug: "pragmatic-play", type: ProviderType.CASINO },
  { name: "Evolution", slug: "evolution", type: ProviderType.CASINO },
  { name: "Smartsoft", slug: "smartsoft", type: ProviderType.CASINO },
  { name: "Kiron", slug: "kiron", type: ProviderType.CASINO },
  { name: "Golden Race", slug: "golden-race", type: ProviderType.CASINO },
];

const GAMES = [
  // Crash Games
  { name: "Aviator", slug: "aviator", providerSlug: "spribe", type: CasinoGameType.CRASH, externalId: "aviator", thumbnailUrl: "/assets/games/aviator.png" },
  { name: "JetX", slug: "jetx", providerSlug: "smartsoft", type: CasinoGameType.CRASH, externalId: "jetx", thumbnailUrl: "/assets/games/jetx.png" },
  { name: "Spaceman", slug: "spaceman", providerSlug: "pragmatic-play", type: CasinoGameType.CRASH, externalId: "spaceman", thumbnailUrl: "/assets/games/spaceman.png" },
  { name: "Comet Crash", slug: "comet-crash", providerSlug: "kiron", type: CasinoGameType.CRASH, externalId: "comet-crash", thumbnailUrl: "/assets/games/comet-crash.png" },
  
  // Slots
  { name: "Sweet Bonanza", slug: "sweet-bonanza", providerSlug: "pragmatic-play", type: CasinoGameType.SLOT, externalId: "sweet-bonanza", thumbnailUrl: null },
  { name: "Gates of Olympus", slug: "gates-of-olympus", providerSlug: "pragmatic-play", type: CasinoGameType.SLOT, externalId: "gates-of-olympus", thumbnailUrl: null },
  { name: "Big Bass Bonanza", slug: "big-bass-bonanza", providerSlug: "pragmatic-play", type: CasinoGameType.SLOT, externalId: "big-bass-bonanza", thumbnailUrl: null },
  
  // Live Casino
  { name: "Lightning Roulette", slug: "lightning-roulette", providerSlug: "evolution", type: CasinoGameType.LIVE, externalId: "lightning-roulette", thumbnailUrl: null },
  { name: "Crazy Time", slug: "crazy-time", providerSlug: "evolution", type: CasinoGameType.LIVE, externalId: "crazy-time", thumbnailUrl: null },
  
  // Table Games
  { name: "Blackjack VIP", slug: "blackjack-vip", providerSlug: "evolution", type: CasinoGameType.TABLE, externalId: "blackjack-vip", thumbnailUrl: null },
  { name: "Baccarat Pro", slug: "baccarat-pro", providerSlug: "evolution", type: CasinoGameType.TABLE, externalId: "baccarat-pro", thumbnailUrl: null },
  { name: "European Roulette", slug: "european-roulette", providerSlug: "pragmatic-play", type: CasinoGameType.TABLE, externalId: "european-roulette", thumbnailUrl: null },
  
  // Virtuals
  { name: "Virtual Football", slug: "virtual-football", providerSlug: "golden-race", type: CasinoGameType.VIRTUAL, externalId: "virtual-football", thumbnailUrl: null },
  { name: "Virtual Horse Racing", slug: "virtual-horses", providerSlug: "kiron", type: CasinoGameType.VIRTUAL, externalId: "virtual-horses", thumbnailUrl: null },
  { name: "Virtual Greyhounds", slug: "virtual-greyhounds", providerSlug: "kiron", type: CasinoGameType.VIRTUAL, externalId: "virtual-greyhounds", thumbnailUrl: null },
  { name: "Football X", slug: "football-x", providerSlug: "smartsoft", type: CasinoGameType.VIRTUAL, externalId: "football-x", thumbnailUrl: null },
];

async function runSeed() {
  console.log("Starting database seed...");

  // 1. Create Providers
  const providerMap: Record<string, string> = {};
  for (const prov of PROVIDERS) {
    const record = await prisma.provider.upsert({
      where: { slug: prov.slug },
      update: { name: prov.name, type: prov.type, status: ProviderStatus.ACTIVE },
      create: { name: prov.name, slug: prov.slug, type: prov.type, status: ProviderStatus.ACTIVE },
    });
    providerMap[prov.slug] = record.id;
    console.log(`Upserted provider: ${prov.name} (ID: ${record.id})`);
  }

  // 2. Create Games
  for (const game of GAMES) {
    const providerId = providerMap[game.providerSlug];
    if (!providerId) {
      console.warn(`Skipping game ${game.name} - Provider not found: ${game.providerSlug}`);
      continue;
    }

    const record = await prisma.casinoGame.upsert({
      where: { slug: game.slug },
      update: {
        name: game.name,
        type: game.type,
        isActive: true,
        providerId,
        externalId: game.externalId,
        thumbnailUrl: game.thumbnailUrl,
      },
      create: {
        name: game.name,
        slug: game.slug,
        type: game.type,
        isActive: true,
        providerId,
        externalId: game.externalId,
        thumbnailUrl: game.thumbnailUrl,
      },
    });
    console.log(`Upserted game: ${game.name} (ID: ${record.id})`);
  }

  console.log("Database seed finished successfully!");
}

async function main() {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await runSeed();
      break;
    } catch (e: any) {
      console.error(`Attempt ${attempt} failed:`, e.message || e);
      if (attempt === maxAttempts) {
        throw e;
      }
      console.log("Waiting 3 seconds before retrying...");
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

main()
  .catch((e) => {
    console.error("Fatal seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
