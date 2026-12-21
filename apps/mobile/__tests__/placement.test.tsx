import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider, useSession } from "../lib/session";
import { BetSlipProvider, useBetSlip, type SlipSelection } from "../lib/betslip";
import { BetSlipSheet } from "../components/betting/BetSlipSheet";
import { resetSecureStore, seedTokens, fakeUser, mockFetchRoutes } from "./helpers";

const SEL: Omit<SlipSelection, "addedAt"> = {
  selectionId: "s-h", eventId: "e1", odds: 2.1, homeTeam: "Brazil", awayTeam: "Argentina",
  league: "FIFA World Cup", market: "home", marketName: "Match Winner", isLive: false,
};

// Placing a bet requires a SIGNED-IN user: a guest gets the auth prompt instead
// (guest mode — see guest-mode.test.tsx). /auth/me is what the SessionProvider's
// cold-start restore calls to turn the seeded tokens into a live session.
const WALLET_ROUTES = {
  "GET /auth/me": { body: { success: true, data: fakeUser() } },
  "GET /wallets/balance": { body: { success: true, data: { availableAmount: "500.00", reservedAmount: "0.00", bonusAmount: "0.00", currency: "KES" } } },
  "GET /wallets/bonus": { body: { success: true, data: null } },
};

function Harness() {
  const slip = useBetSlip();
  const { status } = useSession();
  return (
    <>
      {/* Session restore is async; placement is gated on it, so the tests below
          must wait for it to land rather than race the guest auth prompt. */}
      <Text testID="session-status">{status}</Text>
      <Pressable testID="seed" onPress={() => { slip.addSelection(SEL); slip.open(); }} />
      <BetSlipSheet />
    </>
  );
}

function renderSheet() {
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
  return render(<Harness />, { wrapper: Wrapper });
}

async function openAndStake(): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("session-status")).toHaveTextContent("signedIn"));
  fireEvent.press(screen.getByTestId("seed"));
  await waitFor(() => expect(screen.getByTestId("betslip-sheet")).toBeTruthy());
  fireEvent.changeText(screen.getByTestId("stake-input"), "100");
}

async function place(): Promise<void> {
  await act(async () => {
    fireEvent.press(screen.getByTestId("slip-place-bet"));
  });
}

beforeEach(() => {
  resetSecureStore();
  seedTokens(); // placement is a signed-in flow
});

describe("bet placement — response states", () => {
  it("SUCCESS: renders the confirmation with the server's canonical numbers", async () => {
    mockFetchRoutes({
      ...WALLET_ROUTES,
      "POST /bets/place": {
        status: 201,
        body: { success: true, betSlipId: "bs-1", status: "ACCEPTED", stakeAmount: "100.00", totalOdds: "2.1000", potentialPayout: "210.00", acceptedAt: "2026-07-11T00:00:00.000Z" },
      },
    });
    renderSheet();
    await openAndStake();
    await place();

    await waitFor(() => expect(screen.getByTestId("slip-placed")).toBeTruthy());
    expect(screen.getByTestId("placed-payout")).toHaveTextContent(/KES\s?210\.00/);
    expect(screen.getByTestId("slip-view-bets")).toBeTruthy(); // My Bets hint
  });

  it("INSUFFICIENT_FUNDS: shows the rejection copy + a deposit CTA", async () => {
    mockFetchRoutes({
      ...WALLET_ROUTES,
      "POST /bets/place": { status: 422, body: { success: false, error: "Insufficient funds", code: "INSUFFICIENT_FUNDS", details: { available: "50.00" } } },
    });
    renderSheet();
    await openAndStake();
    await place();

    await waitFor(() => expect(screen.getByTestId("slip-rejection-insufficient")).toBeTruthy());
    expect(screen.getByTestId("slip-deposit-cta")).toBeTruthy();
  });

  it("ODDS_CHANGED: shows the indeterminate refresh copy (no re-offer exists)", async () => {
    mockFetchRoutes({
      ...WALLET_ROUTES,
      "POST /bets/place": { status: 422, body: { success: false, error: "Odds changed", code: "ODDS_CHANGED" } },
    });
    renderSheet();
    await openAndStake();
    await place();

    await waitFor(() => expect(screen.getByTestId("slip-rejection-odds")).toBeTruthy());
    expect(screen.getByText(/Refresh the odds/)).toBeTruthy();
  });

  it("BONUS_MIN_ODDS: shows the mapped bonus rejection copy", async () => {
    mockFetchRoutes({
      ...WALLET_ROUTES,
      "POST /bets/place": { status: 422, body: { success: false, error: "min odds", code: "BONUS_MIN_ODDS", details: { totalOdds: "2.10", minOdds: "3.00" } } },
    });
    renderSheet();
    await openAndStake();
    await place();

    await waitFor(() => expect(screen.getByTestId("slip-rejection-bonus")).toBeTruthy());
    expect(screen.getByText(/at least 3\.00/)).toBeTruthy();
  });

  it("APP_UPGRADE_REQUIRED: replaces the slip with the forced-upgrade screen", async () => {
    mockFetchRoutes({
      ...WALLET_ROUTES,
      "POST /bets/place": { status: 426, body: { success: false, error: "update", code: "APP_UPGRADE_REQUIRED", details: { minVersion: "2.0.0", downloadUrl: "https://sportsbook.example/app" } } },
    });
    renderSheet();
    await openAndStake();
    await place();

    await waitFor(() => expect(screen.getByTestId("app-upgrade-required")).toBeTruthy());
  });
});
