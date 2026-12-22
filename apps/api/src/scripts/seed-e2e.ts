import { prisma, EventStatus, MarketStatus, MarketType, SelectionStatus } from "@repo/db";

async function main() {
  console.log("Seeding E2E test sports data...");

  // 1. Create Sports
  const sportLib = await prisma.sport.upsert({
    where: { slug: "soccer_conmebol_copa_libertadores" },
    update: { name: "Copa Libertadores", isActive: true },
    create: { name: "Copa Libertadores", slug: "soccer_conmebol_copa_libertadores", isActive: true },
  });

  const sportWc = await prisma.sport.upsert({
    where: { slug: "soccer_fifa_world_cup" },
    update: { name: "FIFA World Cup", isActive: true },
    create: { name: "FIFA World Cup", slug: "soccer_fifa_world_cup", isActive: true },
  });

  // 2. Create Events
  const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  
  const eventLib = await prisma.sportEvent.upsert({
    where: { id: "e2e-event-libertadores" },
    update: {
      sportId: sportLib.id,
      name: "Arsenal vs Chelsea",
      homeName: "Arsenal",
      awayName: "Chelsea",
      startsAt,
      status: EventStatus.SCHEDULED,
    },
    create: {
      id: "e2e-event-libertadores",
      sportId: sportLib.id,
      name: "Arsenal vs Chelsea",
      homeName: "Arsenal",
      awayName: "Chelsea",
      startsAt,
      status: EventStatus.SCHEDULED,
    },
  });

  const eventWc = await prisma.sportEvent.upsert({
    where: { id: "e2e-event-worldcup" },
    update: {
      sportId: sportWc.id,
      name: "Brazil vs Germany",
      homeName: "Brazil",
      awayName: "Germany",
      startsAt,
      status: EventStatus.SCHEDULED,
    },
    create: {
      id: "e2e-event-worldcup",
      sportId: sportWc.id,
      name: "Brazil vs Germany",
      homeName: "Brazil",
      awayName: "Germany",
      startsAt,
      status: EventStatus.SCHEDULED,
    },
  });

  // 3. Create Markets
  const marketLib = await prisma.market.upsert({
    where: { eventId_providerMarketId: { eventId: eventLib.id, providerMarketId: "h2h" } },
    update: { name: "Match Winner", marketType: MarketType.ONE_X_TWO, status: MarketStatus.OPEN },
    create: {
      eventId: eventLib.id,
      providerMarketId: "h2h",
      name: "Match Winner",
      marketType: MarketType.ONE_X_TWO,
      status: MarketStatus.OPEN,
    },
  });

  const marketWc = await prisma.market.upsert({
    where: { eventId_providerMarketId: { eventId: eventWc.id, providerMarketId: "h2h" } },
    update: { name: "Match Winner", marketType: MarketType.ONE_X_TWO, status: MarketStatus.OPEN },
    create: {
      eventId: eventWc.id,
      providerMarketId: "h2h",
      name: "Match Winner",
      marketType: MarketType.ONE_X_TWO,
      status: MarketStatus.OPEN,
    },
  });

  // 4. Create Selections
  const selectionsLib = [
    { providerSelectionId: "home", name: "Home Win", currentOdds: 2.0 },
    { providerSelectionId: "draw", name: "Draw", currentOdds: 3.5 },
    { providerSelectionId: "away", name: "Away Win", currentOdds: 4.0 },
  ];

  for (const sel of selectionsLib) {
    const record = await prisma.selection.upsert({
      where: { marketId_providerSelectionId: { marketId: marketLib.id, providerSelectionId: sel.providerSelectionId } },
      update: { name: sel.name, currentOdds: sel.currentOdds, status: SelectionStatus.ACTIVE },
      create: {
        marketId: marketLib.id,
        providerSelectionId: sel.providerSelectionId,
        name: sel.name,
        currentOdds: sel.currentOdds,
        status: SelectionStatus.ACTIVE,
      },
    });

    // Also populate a fallback snap for test suite / E2E drift validation
    await prisma.oddsSnapshot.create({
      data: {
        selectionId: record.id,
        odds: sel.currentOdds,
        source: "pinnacle",
      }
    });
  }

  const selectionsWc = [
    { providerSelectionId: "home", name: "Home Win", currentOdds: 1.8 },
    { providerSelectionId: "draw", name: "Draw", currentOdds: 3.2 },
    { providerSelectionId: "away", name: "Away Win", currentOdds: 4.5 },
  ];

  for (const sel of selectionsWc) {
    const record = await prisma.selection.upsert({
      where: { marketId_providerSelectionId: { marketId: marketWc.id, providerSelectionId: sel.providerSelectionId } },
      update: { name: sel.name, currentOdds: sel.currentOdds, status: SelectionStatus.ACTIVE },
      create: {
        marketId: marketWc.id,
        providerSelectionId: sel.providerSelectionId,
        name: sel.name,
        currentOdds: sel.currentOdds,
        status: SelectionStatus.ACTIVE,
      },
    });

    await prisma.oddsSnapshot.create({
      data: {
        selectionId: record.id,
        odds: sel.currentOdds,
        source: "pinnacle",
      }
    });
  }

  console.log("E2E test sports data seeded successfully!");
}

main()
  .catch((e) => {
    console.error("Fatal seed-e2e error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
