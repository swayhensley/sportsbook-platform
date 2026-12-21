# Sportsbook Platform Project Context

This file serves as a map and guideline for developers and agentic coding assistants working on the **Sportsbook Platform** platform monorepo. It details the project's architecture, directory structure, tech stack, state management, and best practices to avoid token-wasting lookups.

---

## 1. Monorepo Architecture Overview

Sportsbook Platform is organized as a monorepo managed via `pnpm` workspaces and `Turborepo`. It is divided into two primary frontend/backend applications and two shared packages:

```
sportsbook-platform/
├── apps/
│   ├── web/            Next.js 15 App Router Frontend
│   └── api/            Fastify 5 Backend API Server
└── packages/
    ├── shared/         Shared types, Zod schemas, constants, and errors
    └── db/             Prisma DB client configuration & migration seeds
```

---

## 2. Directory Structure & Key Files

### 2.1 Web Frontend (`apps/web`)
* **`app/`**: Next.js App Router folders. Key routes include:
  * `/refer`: The custom client-side **Refer & Earn** panel.
  * `/promotions`: Page listing current platform deals.
  * `/account/bets`: User's active and settled betting history page.
  * `/auth/login` and `/auth/register`: Authentication portals.
* **`components/`**: Divided into layout, betting, sports, home, and shared widgets.
  * **`components/layout/`**: Houses layout containers (`PageShell.tsx`, `TopBar.tsx`, `Sidebar.tsx`, `BottomTabBar.tsx`, `Footer.tsx`).
  * **`components/layout/BetSlip.tsx`**: The active drawer sheet for mobile and sidebar for desktop. This is the **correct** betslip file used in production.
* **`lib/`**:
  * **`lib/store.ts`**: The active Zustand store containing client-side state for **Authentication** (`useAuthStore`) and the **Betslip** (`useBetSlipStore`).
  * **`lib/constants.ts`**: Frontend routes, navigation links, and settings.

### 2.2 API Backend (`apps/api`)
* **`src/routes/`**: Handles request mapping. Routes are validation-thin (using Zod schemas from `@repo/shared`).
* **`src/services/`**: Holds core business logic (e.g. risk evaluation, tax calculation, odds compiling, wallet operations).
* **`src/repositories/`**: Handles data retrieval and query projections using the Prisma DB client.
* **`src/workers/` / `src/jobs/`**: Processes asynchronous queue messages (e.g. bet settlements, transactions, scrapers) via **BullMQ** & **Redis**.

### 2.3 Shared Package (`packages/shared`)
* **`src/types/`**: Shared interfaces (e.g. auth, wallet, payments, and betting metrics).
* **`src/schemas/`**: Shared validation schemas (e.g. `PlaceBetRequestSchema` or `InitiateDepositSchema`).
* **`src/errors/`**: Unified application errors (e.g. `InsufficientFundsError`, `SelfExclusionActiveError`).

### 2.4 DB Package (`packages/db`)
* **`prisma/schema.prisma`**: The single source of truth for the database schema (PostgreSQL).
* **`prisma/seed.ts`**: Seeds matches, leagues, odds, and catalog data for local dev.

---

## 3. Tech Stack Reference

| Concerns | Technology | Notes |
|---|---|---|
| API Framework | **Fastify 5** | High-performance, schema-driven server |
| ORM | **Prisma** | Database queries and schema definitions |
| Frontend | **Next.js 15 + React 19** | App Router, SSR-ready client |
| State Store | **Zustand 5** | Lightweight client state management |
| Server Query | **TanStack React Query 5** | Server-side data caching and fetching |
| Styling | **Tailwind CSS 3 + Vanilla CSS** | Theme variables defined in `globals.css` |
| Job Queue | **BullMQ + Redis** | Processes async jobs, mailers, and payouts |
| Testing | **Vitest** | Fast, ESM-native unit testing runner |

---

## 4. Crucial Guidelines & Token-Saving Tips

To avoid wasting context tokens and making design mistakes, remember the following critical pointers:

### ⚠️ AVOID DUPLICATE STORES
* **DO NOT** import from `apps/web/store/betSlip.store.ts` or look inside `components/betting/` components (like `MatchCard`, `MatchRow`, `OddsButton`, `BetSlipPanel`). These are **legacy/testing templates** and are **not** rendered in the active app.
* **ALWAYS** import `useBetSlipStore` from `@/lib/store` (defined in `apps/web/lib/store.ts`). This is the store connected to the main Next.js layout.

### 🔒 MOBILE & PHONE VIEW RULES
* **Floating Betslip Badge**: Mobile view uses a floating circular green action button (`#16A34A` background) styled like SportyBet. It shows the **selection count** on top and **total odds** on the bottom, wiggling with a pop bounce animation (`betslip-pop` in `globals.css`) when selections change.
* **Bottom Tab Bar**: The bottom navigation panel replaces "Virtuals" with "My Bets" (`ROUTES.BET_HISTORY`).
* **Auto-sheet Disable**: Clicking on odds does **not** slide open the betslip drawer on mobile automatically. Users click the floating badge to expand it.

### 🔌 HYDRATION MISMATCH FIXES
Next.js pre-renders HTML on the server. Because stores like `useBetSlipStore` hydrate state from `localStorage` on the client, rendering client-specific elements immediately can trigger a hydration error.
* **Rule**: Gate any UI element depending on local storage or dynamic client state with a `mounted` check:
  ```typescript
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  // Then render:
  {mounted && hasSelections && <FloatingBadge />}
  ```

### 🎨 DESIGN SYSTEM & STYLING
* **Colors**: Space Slate background (`#080F1D`), Card Slate (`#0D1622`), Primary Brand Electric Blue (`#0255F8`), Accent Orange (`#F26522`), Success Green (`#16A34A`).
* **Icons**: Standardize on Lucide icons. If certain icons (like `Facebook` or `Twitter`) trigger typescript compiler resolution errors due to package version issues, **fallback to custom inline SVG paths** (e.g. copy paths from `Footer.tsx`).

### ⚙️ COMMON COMMANDS
* **Start Web + API Dev Servers**: `npx pnpm dev` from root.
* **Run Web Dev Only**: `npx pnpm --filter @repo/web dev`
* **Typecheck Web Package**: `npx pnpm --filter @repo/web typecheck`
* **Format & Lint**: `npx pnpm lint`
