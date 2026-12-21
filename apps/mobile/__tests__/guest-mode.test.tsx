/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — guest mode

   The auth wall moved from app ENTRY to the MONEY ACTIONS. These tests pin the
   consequences of that move:
     • a guest can browse and build a slip (client state);
     • the money action prompts instead of firing a doomed 401;
     • the slip SURVIVES the auth round-trip (the headline promise — a guest who
       logs in mid-placement must not lose their selections);
     • My Bets / Account are designed signed-out screens, never a spinner, an
       error, or a redirect bounce.

   None of this is a security control — every money route stays authed on the
   server (ADR-0008 §3). These tests assert what the CLIENT renders.
   ───────────────────────────────────────────── */

import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider, useSession } from "../lib/session";
import { BetSlipProvider, useBetSlip, type SlipSelection } from "../lib/betslip";
import { BetSlipSheet } from "../components/betting/BetSlipSheet";
import MyBetsScreen from "../app/(tabs)/my-bets";
import AccountScreen from "../app/(tabs)/account";
import { resetSecureStore, seedTokens, fakeUser, mockFetchRoutes } from "./helpers";

const SEL: Omit<SlipSelection, "addedAt"> = {
  selectionId: "s-h", eventId: "e1", odds: 2.1, homeTeam: "Brazil", awayTeam: "Argentina",
  league: "FIFA World Cup", market: "home", marketName: "Match Winner", isLive: false,
};

// A shared push spy. NOT `...jest.requireActual("expo-router")` — that loads the
// real (ESM) package, which Jest cannot parse here. This factory stands in for the
// repo's manual __mocks__/expo-router, adding a stable spy we can assert on.
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useSegments: () => [],
  useLocalSearchParams: () => ({}),
  // No-op: these suites assert signed-out rendering and the auth round-trip, not
  // refetch-on-focus (which is covered by my-bets.test against the manual mock).
  useFocusEffect: () => undefined,
}));

/**
 * Drives the slip + sheet, and exposes the session status and a `signIn` trigger
 * so a test can perform the auth round-trip in-process: the real screens navigate
 * to the auth stack and back, but what actually restores the slip is the SESSION
 * flipping to signedIn — which is exactly what this simulates.
 */
function Harness() {
  const slip = useBetSlip();
  const { status, signIn } = useSession();
  return (
    <>
      <Text testID="session-status">{status}</Text>
      <Text testID="slip-count">{String(slip.count)}</Text>
      <Pressable testID="seed" onPress={() => { slip.addSelection(SEL); slip.open(); }} />
      <Pressable
        testID="do-signin"
        onPress={() => {
          void signIn(
            { accessToken: "a", refreshToken: "r", expiresIn: 900 },
            fakeUser() as never
          );
        }}
      />
      <BetSlipSheet />
    </>
  );
}

function renderWith(ui: ReactNode) {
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
  return render(<>{ui}</>, { wrapper: Wrapper });
}

/** Wait for the cold-start restore to settle so we aren't asserting on "loading". */
async function guestReady(): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("session-status")).toHaveTextContent("signedOut"));
}

beforeEach(() => {
  resetSecureStore(); // no tokens → guest
  mockPush.mockClear();
  // A guest must not call ANY authed endpoint. mockFetchRoutes rejects unmocked
  // routes, so declaring NOTHING here makes a stray balance/bets/profile fetch a
  // test failure rather than a silent 401.
  mockFetchRoutes({});
});

describe("guest — bet slip", () => {
  it("lets a guest build a slip and open the sheet (slip is client state)", async () => {
    renderWith(<Harness />);
    await guestReady();

    fireEvent.press(screen.getByTestId("seed"));

    await waitFor(() => expect(screen.getByTestId("betslip-sheet")).toBeTruthy());
    expect(screen.getByTestId("slip-row-s-h")).toBeTruthy();
    expect(screen.getByTestId("slip-count")).toHaveTextContent("1");
  });

  it("prompts for auth instead of placing — and posts nothing", async () => {
    const fetchMock = mockFetchRoutes({});
    renderWith(<Harness />);
    await guestReady();

    fireEvent.press(screen.getByTestId("seed"));
    await waitFor(() => expect(screen.getByTestId("betslip-sheet")).toBeTruthy());

    // No stake entered: a guest only needs a selection to be invited to log in.
    await act(async () => {
      fireEvent.press(screen.getByTestId("slip-place-bet"));
    });

    await waitFor(() => expect(screen.getByTestId("slip-auth-prompt")).toBeTruthy());
    expect(screen.queryByTestId("slip-rejection-generic")).toBeNull(); // not an error
    // The decisive assertion: /bets/place was never called.
    const posted = fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "POST");
    expect(posted).toBe(false);
  });

  it("SLIP SURVIVES THE AUTH ROUND-TRIP: selections intact, sheet re-opens", async () => {
    mockFetchRoutes({
      "GET /wallets/balance": { body: { success: true, data: { availableAmount: "500.00", reservedAmount: "0.00", bonusAmount: "0.00", currency: "KES" } } },
      "GET /wallets/bonus": { body: { success: true, data: null } },
    });
    renderWith(<Harness />);
    await guestReady();

    // 1. Guest builds a slip, enters a stake, and tries to place.
    fireEvent.press(screen.getByTestId("seed"));
    await waitFor(() => expect(screen.getByTestId("betslip-sheet")).toBeTruthy());
    fireEvent.changeText(screen.getByTestId("stake-input"), "100");
    await act(async () => {
      fireEvent.press(screen.getByTestId("slip-place-bet"));
    });
    await waitFor(() => expect(screen.getByTestId("slip-auth-prompt")).toBeTruthy());

    // 2. They tap "Log in" → the slip is HELD and the sheet closes, so the modal
    //    does not float over the auth screen. Selections are NOT cleared.
    await act(async () => {
      fireEvent.press(screen.getByTestId("slip-auth-prompt-login"));
    });
    expect(mockPush).toHaveBeenCalledWith("/(auth)/login");
    await waitFor(() => expect(screen.queryByTestId("betslip-sheet")).toBeNull());
    expect(screen.getByTestId("slip-count")).toHaveTextContent("1"); // held, not dropped

    // 3. Auth succeeds → the held slip re-opens by itself, intact.
    await act(async () => {
      fireEvent.press(screen.getByTestId("do-signin"));
    });

    await waitFor(() => expect(screen.getByTestId("betslip-sheet")).toBeTruthy());
    expect(screen.getByTestId("slip-row-s-h")).toBeTruthy();      // same selection
    expect(screen.getByTestId("stake-input").props.value).toBe("100"); // same stake
    expect(screen.queryByTestId("slip-auth-prompt")).toBeNull();  // prompt cleared
    // And it is now a real, placeable slip.
    expect(screen.getByTestId("slip-place-bet")).toBeTruthy();
  });
});

describe("guest — signed-out tab states", () => {
  it("My Bets shows a designed signed-out state (no spinner, no error)", async () => {
    renderWith(<MyBetsScreen />);

    await waitFor(() => expect(screen.getByTestId("mybets-signed-out")).toBeTruthy());
    expect(screen.getByTestId("mybets-signed-out-login")).toBeTruthy();
    expect(screen.queryByTestId("mybets-skeleton")).toBeNull();
    expect(screen.queryByTestId("mybets-error")).toBeNull();
    // The Open/Settled tabs filter a list a guest cannot have — hidden.
    expect(screen.queryByTestId("mybets-tab-open")).toBeNull();
  });

  it("Account shows a designed signed-out state (no empty profile card)", async () => {
    renderWith(<AccountScreen />);

    await waitFor(() => expect(screen.getByTestId("account-signed-out")).toBeTruthy());
    expect(screen.getByTestId("account-signed-out-register")).toBeTruthy();
    expect(screen.queryByTestId("account-profile")).toBeNull();
    expect(screen.queryByTestId("account-skeleton")).toBeNull();
    expect(screen.queryByTestId("account-error")).toBeNull();
  });

  it("a signed-out CTA routes to the auth stack (no redirect loop)", async () => {
    renderWith(<MyBetsScreen />);
    await waitFor(() => expect(screen.getByTestId("mybets-signed-out")).toBeTruthy());

    fireEvent.press(screen.getByTestId("mybets-signed-out-login"));

    expect(mockPush).toHaveBeenCalledWith("/(auth)/login");
  });
});

describe("signed-in regression — the tabs still work", () => {
  it("My Bets renders the player's slips once signed in", async () => {
    seedTokens();
    mockFetchRoutes({
      "GET /auth/me": { body: { success: true, data: fakeUser() } },
      "GET /bets": { body: { success: true, data: [] } },
    });

    renderWith(<MyBetsScreen />);

    // The signed-out state must NOT be what a real session sees.
    await waitFor(() => expect(screen.getByTestId("mybets-tab-open")).toBeTruthy());
    expect(screen.queryByTestId("mybets-signed-out")).toBeNull();
  });
});
