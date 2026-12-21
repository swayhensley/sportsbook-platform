# Stake.com Scraper & Machine Learning Ingestion — Integration Plan

This document outlines the analysis of the `stake-scraper-main` bot and provides an architectural plan to integrate it into the **Sportsbook Platform** backend as a background service, store the collected metrics in PostgreSQL, and use them to optimize Sportsbook Platform's odds pricing and risk assessment models.

---

## 1. Bot Code Analysis

The scraper in `scraper.py` is lightweight and bypasses browser engines (Selenium/Playwright) by querying Stake's public GraphQL endpoint directly (`https://stake.com/_api/graphql`).

It operates in three modes:
1. **`highrollers`**: Queries `highrollerSportBets` to get large active bets placed by players (amount, multiplier, currency, odds, selected outcomes, tournament, and sport).
2. **`trending`**: Queries `sportHomepageTrendingMatches` to get match popularity statistics (active user counts, total bets, and financial volumes) along with winner market odds.
3. **`monitor`**: Polls the highrollers endpoint every 15 seconds to monitor large bet events in real-time.

---

## 2. Background Integration Architecture

To integrate this python script cleanly, we can rewrite the queries in TypeScript and execute them inside Sportsbook Platform's native background worker framework (located in `apps/api/src/jobs/` using **BullMQ** with a local `setInterval` fallback).

### Database Schema Updates (`prisma.schema`)

We will store the external data in Postgres to create a historical timeline. Add these models to `packages/db/prisma/schema.prisma`:

```prisma
model ExternalMatchTrend {
  id             String   @id @default(cuid())
  externalMatchId String  @unique // Match ID on Stake
  matchName      String
  sportName      String
  userCount      Int      @default(0)
  betCount       Int      @default(0)
  usdVolume      Decimal  @db.Decimal(18, 2)
  scrapedAt      DateTime @default(now())

  @@index([sportName, usdVolume])
}

model ExternalHighrollerBet {
  id             String   @id @default(cuid())
  externalBetId  String   @unique
  player         String
  usdAmount      Decimal  @db.Decimal(18, 2)
  odds           Decimal  @db.Decimal(10, 2)
  multiplier     Decimal  @db.Decimal(10, 2)
  fixtureName    String
  outcomeName    String
  sportName      String
  isActive       Boolean
  scrapedAt      DateTime @default(now())

  @@index([fixtureName, usdAmount])
}
```

### Ingestion Service (`apps/api/src/services/odds/external-market.service.ts`)

A new service fetches the GraphQL API and writes records to the database:

```typescript
import { prisma } from "@repo/db";
import fetch from "node-fetch";

export class ExternalMarketService {
  private endpoint = "https://stake.com/_api/graphql";
  private headers = {
    "content-type": "application/json",
    "x-language": "en",
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  };

  async ingestTrendingMatches(): Promise<number> {
    const query = `
      query {
        sportHomepageTrendingMatches(sortBy: totalBetValue) {
          fixtureStatistics { totalUserCount totalBetCount totalBetValue }
          fixture {
            id name
            tournament { category { sport { name } } }
          }
        }
      }
    `;

    try {
      const res = await fetch(this.endpoint, {
        method: "POST",
        headers: this.headers,
        body: JSON.stringify({ query }),
      });
      const json: any = await res.json();
      const matches = json.data?.sportHomepageTrendingMatches || [];

      for (const item of matches) {
        const stats = item.fixtureStatistics || {};
        const fixture = item.fixture || {};
        const sport = fixture.tournament?.category?.sport?.name || "Unknown";

        await prisma.externalMatchTrend.upsert({
          where: { externalMatchId: fixture.id },
          update: {
            userCount: stats.totalUserCount || 0,
            betCount: stats.totalBetCount || 0,
            usdVolume: stats.totalBetValue || 0,
            scrapedAt: new Date(),
          },
          create: {
            externalMatchId: fixture.id,
            matchName: fixture.name || "Unknown",
            sportName: sport,
            userCount: stats.totalUserCount || 0,
            betCount: stats.totalBetCount || 0,
            usdVolume: stats.totalBetValue || 0,
          },
        });
      }
      return matches.length;
    } catch (err) {
      console.error("External market trending ingestion failed:", err);
      return 0;
    }
  }
}
```

### BullMQ Background Job (`apps/api/src/jobs/external-ingest.job.ts`)

Schedule this task to run in the background (e.g., every 5 minutes) via `initExternalJobs()` called in `apps/api/src/index.ts`:

```typescript
import { Worker } from "bullmq";
import { platformQueue, redisConnection } from "../queues.js";
import { ExternalMarketService } from "../services/odds/external-market.service.js";

const JOB_NAME = "EXTERNAL_TREND_INGEST";
const INTERVAL_MS = 300000; // 5 minutes

export async function initExternalJobs() {
  const service = new ExternalMarketService();

  if (redisConnection) {
    new Worker("platform", async (job) => {
      if (job.name === JOB_NAME) {
        console.log("[jobs] Ingesting external trend data...");
        await service.ingestTrendingMatches();
      }
    }, { connection: redisConnection });
  }

  if (platformQueue) {
    const repeatableJobs = await platformQueue.getJobSchedulers();
    for (const job of repeatableJobs) {
      if (job.name === JOB_NAME) await platformQueue.removeJobScheduler(job.key);
    }
    await platformQueue.add(JOB_NAME, {}, { repeat: { every: INTERVAL_MS } });
  } else {
    // Interval fallback
    setInterval(async () => {
      console.log("[jobs] Fallback external trend ingestion running...");
      await service.ingestTrendingMatches();
    }, INTERVAL_MS);
  }
}
```

---

## 3. Training and Model Tuning (Our "Advantage")

Once the data is historical, we can train models or write rule-engines to protect Sportsbook Platform and generate better odds.

### A. Dynamic Margin & Overround Adjustment
In `OddsCompilerService`, when we calculate odds for a soccer or basketball event, we can cross-reference the `ExternalMatchTrend` values.
*   **The Mathematics**: High-volume, highly public fixtures attract high "informed" (sharp) money or biased retail money (fan favorites).
*   **Adjustment Logic**: If an event's `usdVolume` on the external book exceeds a high threshold (e.g., top 10% of matches in that sport), we automatically increase Sportsbook Platform's compilation overround (house margin) by 1.5% to 3.0%. This decreases payouts slightly, safeguarding Sportsbook Platform against sudden line movements or expert money.

```typescript
// Conceptual integration in OddsCompilerService.ts
async function calculateHouseOdds(rawOdds: number[], matchName: string): Promise<number[]> {
  let margin = 1.05; // 5% default house overround

  // Query database for volume insights
  const externalTrend = await prisma.externalMatchTrend.findFirst({
    where: { matchName: { contains: matchName, mode: "insensitive" } }
  });

  if (externalTrend && Number(externalTrend.usdVolume) > 100000) {
    // Heavily bet event: widen the spread to reduce liability
    margin = 1.08; // 8% overround
  }

  return rawOdds.map(odd => 1 / ((1 / odd) * margin));
}
```

### B. Highroller Probability Calibration
By looking at `ExternalHighrollerBet` entries, we can identify which options are being chosen by the largest spenders.
*   **Market Sentiment Model**: You can train a binary classification model (e.g. Logistic Regression or LightGBM) using:
    *   Features: `odds`, `usdAmount`, `sportName`, `outcomeName`, `activeStatus`.
    *   Target: `outcomeResult` (whether the outcome won or lost, resolved by joining with resolved sports matches).
*   **Advantage**: The model learns to classify if highroller money on specific sports is "sharp" (statistically predictive of outcomes) or "soft" (pure gambling). If highrollers on sport $S$ placing bets over $\$X$ are classified as "sharp", Sportsbook Platform's compiler can automatically shorten the odds (decrease payout value) for those selections when similar high-amount bets start appearing locally.

### C. Bettor Risk Scoring
Integrate with the Sportsbook Platform **Risk Engine** (`apps/api/src/services/risk/`):
*   By training a clustering algorithm (e.g., K-Means) on highroller amounts, selections, and outcomes, you create baseline profiles for "VIP Whales" vs. "Professional Arbitrageurs".
*   When a local player at Sportsbook Platform places a bet matching the clustering properties of high-risk external bets, the Risk Engine flags the player's account or limits their maximum allowable stake automatically.
