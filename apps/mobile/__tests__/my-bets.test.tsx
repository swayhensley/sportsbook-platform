import type { ReactElement, ReactNode } from "react";
import { RefreshControl } from "react-native";
import { render, screen, waitFor, fireEvent } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { betSlipItemSchema } from "@repo/shared";
import { SessionProvider } from "../lib/session";
import MyBetsScreen from "../app/(tabs)/my-bets";
import { BetDetail } from "../components/betting/BetDetail";
import { resetSecureStore, seedTokens, mockFetchRoutes } from "./helpers";

// Fixtures are PARSED from the shared schema (never hand-shaped) so a drift
// between the fixture and the contract fails here, not in production — the
// placeBet `.data` masking lesson.
function slip(overrides: Record<string, unknown> = {}) {
  return betSlipItemSchema.parse({
    id: "bs-1",
    type: "SINGLE",
    status: "WON",
    stakeAmount: "100.00",
    totalOdds: "2.1000",
    potentialPayout: "210.00",
    settledPayout: "210.00",
    currency: "KES",
    legs: [
      {
        id: "l1",
        status: "WON",
        odds: "2.10",
        selectionName: "Brazil",
        marketName: "Match Winner",
        eventName: "Brazil v Argentina",
        result: "2-1",
      },
    ],
    acceptedAt: "2026-07-11T00:00:00.000Z",
    settledAt: "2026-07-11T01:00:00.000Z",
    createdAt: "2026-07-11T00:00:00.000Z",
    metadata: null,
    ...overrides,
  });
}

function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

beforeEach(() => {
  resetSecureStore();
  seedTokens(); // My Bets is per-player; a guest sees the signed-out state
});

describe("My Bets — list", () => {
  it("renders slips with the server's stated status badge; Settled tab drops still-open slips", async () => {
    mockFetchRoutes({
      "GET /bets": {
        body: {
          success: true,
          bets: [
            slip({ id: "won-1", status: "WON" }),
            slip({ id: "lost-1", status: "LOST", settledPayout: "0.00" }),
            slip({ id: "open-1", status: "ACCEPTED", settledPayout: null, settledAt: null }),
          ],
        },
      },
    });
    renderWithProviders(<MyBetsScreen />);

    // Open tab (default): the ACCEPTED slip is present.
    await waitFor(() => expect(screen.getByTestId("bet-row-open-1")).toBeTruthy());

    // Settled tab: still-open slips are filtered out; settled ones keep their badge.
    fireEvent.press(screen.getByTestId("mybets-tab-settled"));
    await waitFor(() => expect(screen.getByTestId("bet-status-won-1")).toHaveTextContent(/Won/i));
    expect(screen.queryByTestId("bet-row-open-1")).toBeNull();
    expect(screen.getByTestId("bet-status-lost-1")).toHaveTextContent(/Lost/i);
    // WON slip renders the server's settledPayout verbatim.
    expect(screen.getByTestId("bet-return-won-1")).toHaveTextContent(/KES\s?210\.00/);
  });

  it("pull-to-refresh triggers a refetch", async () => {
    const fetchMock = mockFetchRoutes({
      "GET /bets": { body: { success: true, bets: [slip({ id: "won-1" })] } },
    });
    renderWithProviders(<MyBetsScreen />);
    await waitFor(() => expect(screen.getByTestId("bet-row-won-1")).toBeTruthy());

    // Count only /bets: the signed-in session also costs one /auth/me restore call,
    // which is not what this test is about.
    const betsCalls = (): number =>
      fetchMock.mock.calls.filter(([url]) => String(url).includes("/bets")).length;

    expect(betsCalls()).toBe(1); // mount fetch (focus guard skips the first focus)
    fireEvent(screen.UNSAFE_getByType(RefreshControl), "refresh");
    await waitFor(() => expect(betsCalls()).toBe(2));
  });

  it("renders the empty state with a link to the lobby", async () => {
    mockFetchRoutes({ "GET /bets": { body: { success: true, bets: [] } } });
    renderWithProviders(<MyBetsScreen />);
    await waitFor(() => expect(screen.getByTestId("mybets-empty")).toBeTruthy());
    expect(screen.getByTestId("mybets-empty-cta")).toBeTruthy();
  });
});

describe("My Bets — slip detail", () => {
  it("renders each leg's outcome exactly as the server states it", async () => {
    mockFetchRoutes({
      "GET /bets/bs-1": {
        body: {
          success: true,
          bet: slip({
            legs: [
              { id: "l1", status: "WON", odds: "2.10", selectionName: "Brazil", marketName: "Match Winner", eventName: "Brazil v Argentina", result: "2-1" },
              { id: "l2", status: "LOST", odds: "1.80", selectionName: "Over 2.5", marketName: "Total Goals", eventName: "Kenya v Nigeria", result: "0-3" },
            ],
          }),
        },
      },
    });
    renderWithProviders(<BetDetail betId="bs-1" />);

    await waitFor(() => expect(screen.getByTestId("bet-detail")).toBeTruthy());
    expect(screen.getByTestId("bet-leg-status-l1")).toHaveTextContent(/Won/i);
    expect(screen.getByTestId("bet-leg-result-l1")).toHaveTextContent(/2-1/);
    expect(screen.getByTestId("bet-leg-status-l2")).toHaveTextContent(/Lost/i);
    expect(screen.getByTestId("bet-leg-result-l2")).toHaveTextContent(/0-3/);
    // Server payout rendered verbatim (WON slip → settledPayout).
    expect(screen.getByTestId("bet-detail-return")).toHaveTextContent(/KES\s?210\.00/);
  });

  it("shows a not-found state when the slip fails to load", async () => {
    mockFetchRoutes({ "GET /bets/missing": { status: 404, body: { success: false, error: "Bet slip not found" } } });
    renderWithProviders(<BetDetail betId="missing" />);
    await waitFor(() => expect(screen.getByTestId("bet-detail-error")).toBeTruthy());
  });
});
