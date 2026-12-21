import { describe, it, expect, beforeEach, vi } from "vitest";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CompiledEvent, CompiledMarket, CompiledOdds, OddsMatch } from "@repo/shared";
import { useBetSlipStore } from "@/store/betSlip.store";
import { isGradedMarket } from "@/lib/markets";

// ── Mocks ──────────────────────────────────────────────────────────────────

// Mutable, hoisted test state so each test can drive the URL search params and
// the odds feed the sports lobby reads. Reset in beforeEach.
const h = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  odds: {
    matches: [] as import("@repo/shared").OddsMatch[],
    isLoading: false,
    error: null as string | null,
  },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ eventId: "evt-1" }),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => h.searchParams,
}));

// The lobby fetches odds via these hooks — mock them so tests control the feed
// without real fetch(). Home components (FeaturedMatches/TopMatchesTable) use
// `api.get`, not these hooks, so they are unaffected.
vi.mock("@/hooks/use-odds", () => ({
  useSports: () => ({ sports: [], isLoading: false, error: null, refetch: () => {} }),
  useOdds: () => ({
    matches: h.odds.matches,
    isLoading: h.odds.isLoading,
    error: h.odds.error,
    requestsRemaining: 0,
    refetch: () => {},
  }),
  useMultiSportOdds: () => ({
    matches: [],
    isLoading: false,
    error: null,
    requestsRemaining: 0,
    refetch: () => {},
  }),
}));

// PageShell pulls in the whole layout chrome (TopBar/Sidebar/Footer) — stub it
// to a passthrough so these tests stay focused on the funnel + market logic.
vi.mock("@/components/layout/PageShell", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const apiGet = vi.fn();
vi.mock("@/lib/api", () => ({ api: { get: (path: string) => apiGet(path) } }));

import FeaturedMatches from "@/components/home/FeaturedMatches";
import TopMatchesTable from "@/components/home/TopMatchesTable";
import EventDetailsPage from "@/app/sports/event/[eventId]/page";
import SportsPage from "@/app/sports/page";
import Sidebar from "@/components/layout/Sidebar";

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeMatch(): OddsMatch {
  return {
    id: "evt-1",
    sportKey: "soccer_fifa_world_cup",
    sportTitle: "FIFA World Cup",
    homeTeam: "Spain",
    awayTeam: "Brazil",
    commenceTime: new Date(Date.now() + 3_600_000).toISOString(),
    isLive: false,
    odds: {
      home: "1.90", homeSelectionId: "sel-home",
      draw: "3.40", drawSelectionId: "sel-draw",
      away: "4.10", awaySelectionId: "sel-away",
    },
    bookmakerCount: 4,
    homeScore: null,
    awayScore: null,
  };
}

function makeSelection(id: string, name: string, odds: string): CompiledOdds {
  return {
    selectionId: id,
    selectionName: name,
    compiledOdds: odds,
    trueProbability: "0.50000000",
    impliedProbability: "0.55000000",
    marginApplied: 1.08,
    sharpSource: "pinnacle",
    sources: [],
    bestSourceOdds: odds,
    compiledAt: new Date().toISOString(),
  };
}

function makeMarket(marketName: string, selections: CompiledOdds[]): CompiledMarket {
  return {
    marketId: `mkt-${marketName}`,
    marketName,
    eventId: "evt-1",
    overround: "1.08",
    isLive: false,
    tier: "TIER_3",
    selections,
  };
}

const gradedMarket = makeMarket("Match Winner (1X2)", [
  makeSelection("sel-home", "Spain", "1.90"),
  makeSelection("sel-draw", "Draw", "3.40"),
  makeSelection("sel-away", "Brazil", "4.10"),
]);
const suspendedMarket = makeMarket("Asian Handicap", [
  makeSelection("sel-locked", "Spain -0.5", "1.80"),
  makeSelection("sel-locked-2", "Brazil +0.5", "2.00"),
]);

function eventPayload(markets: CompiledMarket[]): { success: boolean; odds: CompiledEvent } {
  return {
    success: true,
    odds: {
      eventId: "evt-1",
      eventName: "Spain vs Brazil",
      homeTeam: "Spain",
      awayTeam: "Brazil",
      sportKey: "soccer_fifa_world_cup",
      competitionName: "FIFA World Cup",
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      status: "SCHEDULED",
      markets,
      compiledAt: new Date().toISOString(),
    },
  };
}

function withClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  );
}

/** A /sports href resolves to a real Next route iff it is the browse page
 *  (/sports, optionally with a query string) or the event page /sports/event/:id.
 *  The dead pattern /sports/{slug} and /sports/{slug}/event/{id} must never appear. */
function resolvesToRealRoute(href: string): boolean {
  if (!href.startsWith("/sports")) return true; // non-sports links out of scope
  if (href === "/sports" || href.startsWith("/sports?")) return true;
  return /^\/sports\/event\/[^/]+$/.test(href);
}

beforeEach(() => {
  apiGet.mockReset();
  useBetSlipStore.getState().reset();
  h.searchParams = new URLSearchParams();
  h.odds.matches = [];
  h.odds.isLoading = false;
  h.odds.error = null;
});

/** A soccer match fixture with overridable teams/id for the lobby feed. */
function makeSoccerMatch(id: string, homeTeam: string, awayTeam: string): OddsMatch {
  return {
    ...makeMatch(),
    id,
    homeTeam,
    awayTeam,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("sports funnel navigation — zero 404s", () => {
  it("every home → browse → match link resolves to an existing route", async () => {
    apiGet.mockResolvedValue({
      matches: [makeMatch()],
      sport: { key: "soccer_fifa_world_cup", title: "FIFA World Cup" },
      requestsRemaining: 0,
      lastUpdated: new Date().toISOString(),
    });

    const { container } = withClient(
      <>
        <FeaturedMatches />
        <TopMatchesTable activeTab="football" />
      </>
    );

    // Wait for the match data (and therefore the match links) to render.
    await waitFor(() => {
      expect(container.querySelectorAll('a[href^="/sports/event/"]').length).toBeGreaterThan(0);
    });

    const sportsLinks = Array.from(container.querySelectorAll("a[href]"))
      .map((a) => a.getAttribute("href") ?? "")
      .filter((href) => href.startsWith("/sports"));

    expect(sportsLinks.length).toBeGreaterThan(0);
    for (const href of sportsLinks) {
      expect(resolvesToRealRoute(href), `dead link: ${href}`).toBe(true);
    }
    // The pre-fix dead pattern must be gone entirely.
    expect(sportsLinks.some((h) => /^\/sports\/[^/?]+(\/|$)/.test(h) && !h.startsWith("/sports/event/"))).toBe(false);
  });
});

describe("match-detail — only graded/settleable markets are placeable", () => {
  it("graded selection adds to the slip; suspended selection is locked and cannot be added", async () => {
    apiGet.mockResolvedValue(eventPayload([gradedMarket, suspendedMarket]));

    withClient(<EventDetailsPage />);

    // Graded (1X2) selection renders clickable and adds to the slip.
    const gradedBtn = await screen.findByTestId("graded-selection-sel-home");
    expect(gradedBtn).toBeEnabled();
    fireEvent.click(gradedBtn);
    expect(useBetSlipStore.getState().selections).toHaveLength(1);
    expect(useBetSlipStore.getState().selections[0]?.selectionId).toBe("sel-home");

    // Suspended (Asian Handicap) selection renders LOCKED — disabled, and a click is a no-op.
    const lockedBtn = screen.getByTestId("locked-selection-sel-locked");
    expect(lockedBtn).toBeDisabled();
    expect(lockedBtn).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(lockedBtn);
    // Still exactly one selection — the locked market never reached the slip.
    expect(useBetSlipStore.getState().selections).toHaveLength(1);
    expect(
      useBetSlipStore.getState().selections.some((s) => s.selectionId === "sel-locked")
    ).toBe(false);
  });

  it("isGradedMarket mirrors the SETTLEABLE_MARKET_TYPES allowlist", () => {
    expect(isGradedMarket({ marketName: "Match Winner (1X2)" })).toBe(true);
    expect(isGradedMarket({ marketName: "Over/Under 2.5" })).toBe(true);
    expect(isGradedMarket({ marketName: "Asian Handicap" })).toBe(false);
    expect(isGradedMarket({ marketName: "Both Teams To Score" })).toBe(true);
  });
});

describe("orphaned route removal", () => {
  it("the dead /sports/[slug] route file is deleted", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const slugRoute = join(here, "../../app/sports/[slug]/page.tsx");
    expect(existsSync(slugRoute)).toBe(false);
  });
});

describe("sports lobby — uncovered ?sport= is an explicit dead-end (never a silent default)", () => {
  it("an uncovered slug shows 'not available yet' and does NOT render soccer", async () => {
    h.searchParams = new URLSearchParams("sport=darts");
    // Even with a live feed, the uncovered branch must short-circuit it.
    h.odds.matches = [makeSoccerMatch("evt-1", "Spain", "Brazil")];

    withClient(<SportsPage />);

    expect(await screen.findByText(/isn.t available yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to all sports/i })).toBeInTheDocument();
    // The default soccer match must not leak through the dead-end.
    expect(screen.queryByText(/Spain/)).toBeNull();
  });
});

describe("sports lobby — ?q= search filter", () => {
  it("filters the fetched matches to those matching the query by team/competition", async () => {
    h.searchParams = new URLSearchParams("q=spain");
    h.odds.matches = [
      makeSoccerMatch("evt-1", "Spain", "Brazil"),
      makeSoccerMatch("evt-2", "Argentina", "France"),
    ];

    withClient(<SportsPage />);

    expect((await screen.findAllByText(/Spain/)).length).toBeGreaterThan(0);
    // The non-matching match is filtered out entirely.
    expect(screen.queryByText(/Argentina/)).toBeNull();
  });

  it("shows a 'no results' empty state with a clear-search action when nothing matches", async () => {
    h.searchParams = new URLSearchParams("q=zzzznomatch");
    h.odds.matches = [makeSoccerMatch("evt-1", "Spain", "Brazil")];

    withClient(<SportsPage />);

    expect(await screen.findByText(/no results for/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /clear search/i })).toBeInTheDocument();
    expect(screen.queryByText(/Spain/)).toBeNull();
  });
});

describe("sidebar sport nav — only sports with odds coverage are listed", () => {
  it("lists covered sports (incl. derived Aussie Rules) and hides uncovered ones", () => {
    withClient(<Sidebar />);

    // Covered — present. Aussie Rules is only there because it is derived from
    // ODDS_API_SPORTS (it was absent from the old hardcoded list), proving the
    // single-source-of-truth derivation.
    expect(screen.getByText("Soccer")).toBeInTheDocument();
    expect(screen.getByText("Aussie Rules")).toBeInTheDocument();

    // Uncovered — must be gone (were silently routing to soccer before).
    for (const gone of [
      "Darts",
      "Futsal",
      "Handball",
      "Esports",
      "Volleyball",
      "Table Tennis",
      "Horse Racing",
    ]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
  });
});
