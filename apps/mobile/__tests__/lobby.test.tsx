import type { ReactElement, ReactNode } from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "../lib/session";
import { BetSlipProvider } from "../lib/betslip";
import SportsScreen from "../app/(tabs)/sports";
import { BetSlipPill } from "../components/betting/BetSlipPill";
import { resetSecureStore, mockFetchRoutes } from "./helpers";

function match(id: string, home: string, away: string) {
  return {
    id, sportKey: "soccer_fifa_world_cup", sportTitle: "FIFA World Cup", homeTeam: home, awayTeam: away,
    commenceTime: "2026-07-12T15:00:00.000Z", isLive: false,
    odds: { home: "2.10", homeSelectionId: `${id}-h`, draw: "3.25", drawSelectionId: `${id}-d`, away: "3.40", awaySelectionId: `${id}-a` },
    bookmakerCount: 5, homeScore: null, awayScore: null,
  };
}

function renderWithSlip(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <BetSlipProvider>{children}</BetSlipProvider>
        </SessionProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

beforeEach(() => resetSecureStore());

describe("sports lobby", () => {
  it("renders matches (league grouped, 1X2 odds) from the odds feed", async () => {
    mockFetchRoutes({
      "GET /odds/soccer_fifa_world_cup": { body: { matches: [match("m1", "Brazil", "Argentina"), match("m2", "Kenya", "Nigeria")] } },
    });
    renderWithSlip(<SportsScreen />);

    await waitFor(() => expect(screen.getByTestId("match-m1")).toBeTruthy());
    expect(screen.getByTestId("match-m2")).toBeTruthy();
    expect(screen.getAllByTestId("league-header").length).toBeGreaterThan(0);
    expect(screen.getByText("Brazil")).toBeTruthy();
    // 1X2 odds rendered (JetBrains Mono odds button).
    expect(screen.getByTestId("odds-m1-home")).toHaveTextContent(/2\.10/);
  });

  it("adds a selection to the slip and surfaces the pill with the count; toggling removes it", async () => {
    mockFetchRoutes({
      "GET /odds/soccer_fifa_world_cup": { body: { matches: [match("m1", "Brazil", "Argentina")] } },
    });
    renderWithSlip(
      <>
        <SportsScreen />
        <BetSlipPill />
      </>
    );

    await waitFor(() => expect(screen.getByTestId("odds-m1-home")).toBeTruthy());
    // No pill until a selection exists.
    expect(screen.queryByTestId("betslip-pill")).toBeNull();

    fireEvent.press(screen.getByTestId("odds-m1-home"));
    expect(screen.getByTestId("betslip-pill-count")).toHaveTextContent("1");

    // Tapping the same outcome toggles it off → pill disappears.
    fireEvent.press(screen.getByTestId("odds-m1-home"));
    expect(screen.queryByTestId("betslip-pill")).toBeNull();
  });

  it("renders the empty state when the feed returns no matches", async () => {
    mockFetchRoutes({ "GET /odds/soccer_fifa_world_cup": { body: { matches: [] } } });
    renderWithSlip(<SportsScreen />);
    await waitFor(() => expect(screen.getByTestId("lobby-empty")).toBeTruthy());
  });
});
