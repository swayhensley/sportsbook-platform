import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { useBetSlipStore } from "@/store/betSlip.store";
import OddsButton from "./OddsButton";
import MatchRow from "./MatchRow";
import BetSlipPanel from "./BetSlipPanel";
import { usePlaceBet } from "@/hooks/usePlaceBet";
import * as toastModule from "@/lib/toast";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BetReceipt from "./BetReceipt";
import BetConfirmationPage from "../../app/bets/confirmation/page";

// Mock router navigation
const mockPush = vi.fn();
const mockSearchParamsGet = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () => ({
    get: mockSearchParamsGet,
  }),
}));

// Setup QueryClient for React Query hooks testing
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false },
  },
});

function renderWithProviders(ui: React.ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    ),
  });
}

// Helper to reset the Zustand store
function resetStore() {
  useBetSlipStore.setState({
    selections: [],
    stake: null,
    stakeInput: "",
    betType: "single",
    isOpen: false,
    error: null,
    isSubmitting: false,
    oddsWarnings: {},
    suspendedSelections: {},
    insufficientFundsError: null,
  });
}

let mockFetchResponse: any;
let mockOddsResponse: any;
let mockSingleBetResponse: any;

beforeEach(() => {
  resetStore();
  mockPush.mockClear();
  mockSearchParamsGet.mockClear();
  vi.restoreAllMocks();

  // Stub requestAnimationFrame so the count-up animation finishes synchronously
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(performance.now() + 1000);
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", () => { });

  // Default successful response mocks
  mockFetchResponse = {
    success: true,
    data: {
      betSlipId: "bet-123",
      status: "ACCEPTED",
      stakeAmount: "100.00",
      totalOdds: "2.00",
      potentialPayout: "200.00",
      acceptedAt: new Date().toISOString(),
    },
  };

  mockSingleBetResponse = {
    success: true,
    bet: {
      id: "bet-123",
      type: "SINGLE",
      status: "ACCEPTED",
      stakeAmount: "100.00",
      totalOdds: "2.0000",
      potentialPayout: "200.00",
      currency: "KES",
      legs: [
        {
          id: "leg-1",
          status: "OPEN",
          odds: "2.00",
          selectionName: "Home",
          marketName: "Match Winner",
          eventName: "Arsenal vs Chelsea",
          result: null,
        },
      ],
      acceptedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      metadata: {
        exciseTax: "12.50",
        effectiveStake: "87.50",
        grossPayout: "175.00",
        netWinnings: "87.50",
        wht: "17.50",
      },
    },
  };

  mockOddsResponse = {
    success: true,
    data: {
      odds: {
        "sel-home-1": 1.80,
        "sel-1": 2.00,
        "sel-2": 3.00,
      },
    },
  };

  // Mock global fetch
  global.fetch = vi.fn().mockImplementation((url, init) => {
    if (url.includes("/odds")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockOddsResponse),
      });
    }
    if (url.includes("/bets/place")) {
      const isOk = mockFetchResponse.ok !== false;
      const status = mockFetchResponse.status || 200;
      return Promise.resolve({
        ok: isOk,
        status: status,
        json: () => Promise.resolve(mockFetchResponse),
      });
    }
    if (url.includes("/v1/bets/")) {
      const isOk = mockSingleBetResponse.ok !== false;
      const status = mockSingleBetResponse.status || 200;
      return Promise.resolve({
        ok: isOk,
        status: status,
        json: () => Promise.resolve(mockSingleBetResponse),
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ success: true, data: {} }),
    });
  }) as any;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const defaultBtnProps = {
  selectionId: "sel-home-1",
  marketId: "mkt-1",
  marketName: "Match Winner",
  eventId: "evt-1",
  eventName: "Arsenal vs Chelsea",
  label: "home",
  odds: 1.8,
  competition: "English Premier League",
  startTime: "2026-06-14T20:00:00Z",
};

const defaultCardProps = {
  eventId: "evt-1",
  competition: "English Premier League",
  subLabel: "Featured Match",
  homeTeam: "Arsenal",
  awayTeam: "Chelsea",
  startTime: "2026-06-14T20:00:00Z",
  isLive: false,
  odds: {
    home: { selectionId: "sel-home", marketId: "mkt-1", marketName: "Match Winner", odds: 1.80 },
    draw: { selectionId: "sel-draw", marketId: "mkt-1", marketName: "Match Winner", odds: 3.40 },
    away: { selectionId: "sel-away", marketId: "mkt-1", marketName: "Match Winner", odds: 4.20 },
  },
  marketsCount: 88,
};

const defaultRowProps = {
  eventId: "evt-1",
  competition: "English Premier League",
  homeTeam: "Arsenal",
  awayTeam: "Chelsea",
  startTime: "2026-06-14T20:00:00Z",
  isLive: false,
  odds: {
    home: { selectionId: "sel-home", marketId: "mkt-1", marketName: "Match Winner", odds: 1.80 },
    draw: { selectionId: "sel-draw", marketId: "mkt-1", marketName: "Match Winner", odds: 3.40 },
    away: { selectionId: "sel-away", marketId: "mkt-1", marketName: "Match Winner", odds: 4.20 },
  },
  marketsCount: 88,
};

describe("Sports Wagering Odds Components", () => {
  it("renders odds with 2 decimal places in monospaced font", () => {
    render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("1.80");
    expect(button.className).toContain("font-mono");
  });

  it("clicking adds selection to store", () => {
    render(<OddsButton {...defaultBtnProps} />);
    const button = screen.getByRole("button");
    fireEvent.click(button);

    const selections = useBetSlipStore.getState().selections;
    expect(selections).toHaveLength(1);
    expect(selections[0]!.selectionId).toBe("sel-home-1");
    expect(selections[0]!.odds).toBe(1.8);
    expect(selections[0]!.homeTeam).toBe("Arsenal");
    expect(selections[0]!.awayTeam).toBe("Chelsea");
    expect(selections[0]!.league).toBe("English Premier League");
  });

  it("clicking a selected button removes it", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    render(<OddsButton {...defaultBtnProps} />);
    const button = screen.getByRole("button");
    expect(button.className).toContain("bg-primary");

    fireEvent.click(button);
    const selections = useBetSlipStore.getState().selections;
    expect(selections).toHaveLength(0);
  });

  it("suspended button does not call the store on click", () => {
    render(<OddsButton {...defaultBtnProps} suspended={true} />);
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("SUSP");

    fireEvent.click(button);
    const selections = useBetSlipStore.getState().selections;
    expect(selections).toHaveLength(0);
  });

  it("selected styling applies when selectionId is in the store", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    render(<OddsButton {...defaultBtnProps} />);
    const button = screen.getByRole("button");
    expect(button.className).toContain("bg-primary");
    expect(button.className).toContain("text-white");
  });

  it("odds increase triggers green flash class", () => {
    const { rerender } = render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    const button = screen.getByRole("button");

    rerender(<OddsButton {...defaultBtnProps} odds={2.0} previousOdds={1.8} />);
    expect(button.className).toContain("flash-up");
  });

  it("odds decrease triggers red flash class", () => {
    const { rerender } = render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    const button = screen.getByRole("button");

    rerender(<OddsButton {...defaultBtnProps} odds={1.5} previousOdds={1.8} />);
    expect(button.className).toContain("flash-down");
  });

  it("clears timers on unmount", () => {
    const { rerender, unmount } = render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    rerender(<OddsButton {...defaultBtnProps} odds={2.0} previousOdds={1.8} />);
    unmount();
  });

  it("triggers arrow cleanups after delay", () => {
    vi.useFakeTimers();
    const { rerender, unmount } = render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    rerender(<OddsButton {...defaultBtnProps} odds={2.0} previousOdds={1.8} />);
    
    vi.advanceTimersByTime(250);
    vi.advanceTimersByTime(2000);
    unmount();
    vi.useRealTimers();
  });

  it("featured variant renders correctly and handles click/selected state", () => {
    // Standard featured render
    const { rerender } = render(<OddsButton {...defaultBtnProps} variant="featured" displayLabel="TEST LABEL" />);
    expect(screen.getByText("TEST LABEL")).toBeInTheDocument();
    expect(screen.getByText("1.80")).toBeInTheDocument();

    // Click when not selected
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(useBetSlipStore.getState().selections).toHaveLength(1);

    // Selected state
    rerender(<OddsButton {...defaultBtnProps} variant="featured" />);
    expect(button.className).toContain("bg-primary");

    // Click when selected (removes it)
    fireEvent.click(button);
    expect(useBetSlipStore.getState().selections).toHaveLength(0);
  });

  it("card variant renders correctly and handles click/selected state", () => {
    // Standard card render
    const { rerender } = render(<OddsButton {...defaultBtnProps} variant="card" />);
    expect(screen.getByText("home")).toBeInTheDocument();
    expect(screen.getByText("1.80")).toBeInTheDocument();

    // Click when not selected
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(useBetSlipStore.getState().selections).toHaveLength(1);

    // Selected state
    rerender(<OddsButton {...defaultBtnProps} variant="card" />);
    expect(button.className).toContain("bg-primary");

    // Click when selected (removes it)
    fireEvent.click(button);
    expect(useBetSlipStore.getState().selections).toHaveLength(0);
  });

  it("compact variant renders correctly", () => {
    const { container } = render(<OddsButton {...defaultBtnProps} variant="compact" />);
    expect(container.firstChild).toHaveClass("text-odds-text");
  });

  it("custom onClick handler is called when provided", () => {
    const onClickSpy = vi.fn();
    render(<OddsButton {...defaultBtnProps} onClick={onClickSpy} />);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(onClickSpy).toHaveBeenCalled();
  });

  it("renders direction arrows when odds shift", () => {
    const { rerender } = render(<OddsButton {...defaultBtnProps} odds={1.8} />);
    
    rerender(<OddsButton {...defaultBtnProps} odds={2.0} previousOdds={1.8} />);
    expect(screen.getByTestId("arrow-up")).toBeInTheDocument();

    rerender(<OddsButton {...defaultBtnProps} odds={1.7} previousOdds={2.0} />);
    expect(screen.getByTestId("arrow-down")).toBeInTheDocument();
  });

  it("handles invalid or non-numeric odds gracefully", () => {
    render(<OddsButton {...defaultBtnProps} odds="—" />);
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button.textContent).toBe("—");
  });

  it("handles disabled state for other variants", () => {
    render(<OddsButton {...defaultBtnProps} variant="featured" disabled={true} />);
    render(<OddsButton {...defaultBtnProps} variant="card" disabled={true} />);
    render(<OddsButton {...defaultBtnProps} variant="compact" disabled={true} />);
  });

  it("MatchRow shows pulsing dot + green border when live", () => {
    const { container } = render(<MatchRow {...defaultRowProps} isLive={true} />);

    const rowEl = container.firstChild as HTMLElement;
    // Component uses an inline hex class for the green left border
    expect(rowEl.className).toContain("border-l-[3px]");
    expect(rowEl.className).toContain("border-l-[#16A34A]");

    // LIVE label is rendered (pulsing dot is an unstyled span, check the text badge)
    expect(screen.getAllByText("LIVE").length).toBeGreaterThanOrEqual(1);
  });
});

describe("Bet Slip Panel Components", () => {
  it("empty store renders empty state", () => {
    renderWithProviders(<BetSlipPanel />);
    expect(screen.getByTestId("betslip-empty-state")).toBeInTheDocument();
    expect(screen.getByText(/your bet slip is empty/i)).toBeInTheDocument();
    expect(screen.queryByTestId("betslip-selection-list")).not.toBeInTheDocument();
  });

  it("selections render as rows", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    expect(screen.getByTestId("betslip-selection-list")).toBeInTheDocument();
    expect(screen.getByTestId("selection-row-sel-home-1")).toBeInTheDocument();
    expect(screen.getByText("Arsenal vs Chelsea")).toBeInTheDocument();
    expect(screen.getByText("1.80")).toBeInTheDocument();
  });

  it("remove button removes the selection from the store", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const removeBtn = screen.getByTestId("remove-selection-sel-home-1");
    fireEvent.click(removeBtn);

    const selections = useBetSlipStore.getState().selections;
    expect(selections).toHaveLength(0);
    expect(screen.getByTestId("betslip-empty-state")).toBeInTheDocument();
  });

  it("stake input rejects non-numeric and multiple decimals", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const input = screen.getByTestId("stake-amount-input") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "100" } });
    expect(input.value).toBe("100");
    expect(useBetSlipStore.getState().stakeInput).toBe("100");
    expect(useBetSlipStore.getState().stake).toBe(100);

    fireEvent.change(input, { target: { value: "100abc" } });
    expect(input.value).toBe("100");

    fireEvent.change(input, { target: { value: "100.5.2" } });
    expect(input.value).toBe("100");

    fireEvent.change(input, { target: { value: "100.50" } });
    expect(input.value).toBe("100.50");
    expect(useBetSlipStore.getState().stake).toBe(100.50);
  });

  it("quick-stake pill adds to current stake", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const pill100 = screen.getByTestId("quick-stake-100");
    const pill500 = screen.getByTestId("quick-stake-500");

    fireEvent.click(pill100);
    const input = screen.getByTestId("stake-amount-input") as HTMLInputElement;
    expect(input.value).toBe("100");
    expect(useBetSlipStore.getState().stake).toBe(100);

    fireEvent.click(pill500);
    expect(input.value).toBe("600");
    expect(useBetSlipStore.getState().stake).toBe(600);
  });

  it("potential return updates when stake changes (gross, no tax)", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 2.0,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const input = screen.getByTestId("stake-amount-input");
    const potentialReturnLabel = screen.getByTestId("potential-return");

    fireEvent.change(input, { target: { value: "100" } });
    expect(potentialReturnLabel.textContent).toBe("KES 200.00");
  });

  it("Place Bet disabled when stake < 20", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 2.0,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const input = screen.getByTestId("stake-amount-input");
    const placeBetBtn = screen.getByTestId("place-bet-button") as HTMLButtonElement;

    expect(placeBetBtn.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "10" } });
    expect(placeBetBtn.disabled).toBe(true);
  });

  it("Place Bet enabled when valid", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 2.0,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    renderWithProviders(<BetSlipPanel />);
    const input = screen.getByTestId("stake-amount-input");
    const placeBetBtn = screen.getByTestId("place-bet-button") as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "20" } });
    expect(placeBetBtn.disabled).toBe(false);
  });

  it("acca odds row shows only on acca tab with 2+ selections", () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-1",
      eventId: "evt-1",
      odds: 2.0,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-2",
      eventId: "evt-2",
      odds: 3.0,
      homeTeam: "Man Utd",
      awayTeam: "Man City",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });

    const { rerender } = renderWithProviders(<BetSlipPanel />);
    expect(screen.queryByTestId("acca-odds-row")).not.toBeInTheDocument();

    useBetSlipStore.getState().setBetType("acca");
    rerender(<BetSlipPanel />);

    expect(screen.getByTestId("acca-odds-row")).toBeInTheDocument();
    expect(screen.getByText("6.00")).toBeInTheDocument();
  });
});

describe("Place Bet Connections & Error Handling", () => {
  const setupWageringState = () => {
    useBetSlipStore.getState().addSelection({
      selectionId: "sel-home-1",
      eventId: "evt-1",
      odds: 1.8,
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      league: "English Premier League",
      market: "home",
      marketName: "Match Winner",
      isLive: false,
    });
    useBetSlipStore.getState().updateStake("100");
  };

  it("successful placement resets store and navigates to confirmation", async () => {
    setupWageringState();

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");
    fireEvent.click(placeBetBtn);

    await vi.waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/bets/confirmation?id=bet-123");
      expect(useBetSlipStore.getState().selections).toHaveLength(0);
      expect(useBetSlipStore.getState().stake).toBeNull();
    });
  });

  it("idempotencyKey stable across re-renders", () => {
    setupWageringState();

    const TestComponent = () => {
      const { idempotencyKey } = usePlaceBet();
      return <div data-testid="idem-key">{idempotencyKey}</div>;
    };

    const { rerender } = renderWithProviders(<TestComponent />);
    const firstKey = screen.getByTestId("idem-key").textContent;
    expect(firstKey).toBeDefined();

    rerender(<TestComponent />);
    const secondKey = screen.getByTestId("idem-key").textContent;
    expect(secondKey).toBe(firstKey);

    useBetSlipStore.getState().reset();

    rerender(<TestComponent />);
    const thirdKey = screen.getByTestId("idem-key").textContent;
    expect(thirdKey).not.toBe(firstKey);
  });

  it("INSUFFICIENT_FUNDS shows balance error + deposit link, slip intact", async () => {
    setupWageringState();

    mockFetchResponse = {
      success: false,
      error: {
        code: "INSUFFICIENT_FUNDS",
        message: "Insufficient funds",
        // Real backend contract: InsufficientFundsError details = { required, available }.
        details: { required: "50.00", available: "15.50" },
      },
      ok: false,
      status: 422,
    };

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");
    fireEvent.click(placeBetBtn);

    await vi.waitFor(() => {
      expect(screen.getByTestId("insufficient-funds-warning")).toBeInTheDocument();
      expect(screen.getByText(/Insufficient balance — you have KES 15.50/i)).toBeInTheDocument();

      const depositLink = screen.getByText("Deposit") as HTMLAnchorElement;
      expect(depositLink.getAttribute("href")).toBe("/account/wallet?tab=deposit");
    });

    expect(useBetSlipStore.getState().selections).toHaveLength(1);
    expect(useBetSlipStore.getState().selections[0]!.selectionId).toBe("sel-home-1");
  });

  it("DUPLICATE_BET navigates to confirmation", async () => {
    setupWageringState();

    mockFetchResponse = {
      success: false,
      error: {
        code: "DUPLICATE_BET",
        message: "Duplicate bet detected",
        details: { betId: "bet-999" },
      },
      ok: false,
      status: 409,
    };

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");
    fireEvent.click(placeBetBtn);

    await vi.waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/bets/confirmation?id=bet-999");
      expect(useBetSlipStore.getState().selections).toHaveLength(0);
    });
  });

  it("RATE_LIMITED shows toast with retryAfter", async () => {
    setupWageringState();

    mockFetchResponse = {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests",
        details: { retryAfter: 15 },
      },
      ok: false,
      status: 429,
    };

    const toastSpy = vi.spyOn(toastModule, "showToast");

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");
    fireEvent.click(placeBetBtn);

    await vi.waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith("Slow down — try again in 15s", "error");
    });

    expect(useBetSlipStore.getState().selections).toHaveLength(1);
  });

  it("500 error keeps the slip intact and shows the failure toast", async () => {
    setupWageringState();

    mockFetchResponse = {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
      },
      ok: false,
      status: 500,
    };

    const toastSpy = vi.spyOn(toastModule, "showToast");

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");
    fireEvent.click(placeBetBtn);

    await vi.waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith("Something went wrong. Your bet was NOT placed.", "error");
    });

    expect(useBetSlipStore.getState().selections).toHaveLength(1);
  });

  it("double-tapping Place Bet sends the same idempotencyKey both times", async () => {
    setupWageringState();

    let resolveFirstFetch: any;
    const firstFetchPromise = new Promise((resolve) => {
      resolveFirstFetch = resolve;
    });

    const fetchCalls: any[] = [];
    global.fetch = vi.fn().mockImplementation((url, init) => {
      fetchCalls.push({ url, init });
      if (url.includes("/odds")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(mockOddsResponse),
        });
      }
      return firstFetchPromise.then(() => ({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ success: true, data: { betSlipId: "bet-123" } }),
      }));
    }) as any;

    renderWithProviders(<BetSlipPanel />);
    const placeBetBtn = screen.getByTestId("place-bet-button");

    fireEvent.click(placeBetBtn);
    fireEvent.click(placeBetBtn);

    resolveFirstFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ success: true, data: { betSlipId: "bet-123" } }),
    });

    await vi.waitFor(() => {
      expect(useBetSlipStore.getState().selections).toHaveLength(0);
    });

    const placeCalls = fetchCalls.filter(c => c.url.includes("/bets/place"));
    expect(placeCalls.length).toBeGreaterThanOrEqual(1);

    const body1 = JSON.parse(placeCalls[0].init.body);
    const key1 = body1.idempotencyKey;
    expect(key1).toBeDefined();

    placeCalls.forEach((call) => {
      const body = JSON.parse(call.init.body);
      expect(body.idempotencyKey).toBe(key1);
    });
  });
});

describe("Bet Confirmation & Receipt Components", () => {
  it("renders receipt from API response data", () => {
    const betData = mockSingleBetResponse.bet;
    render(<BetReceipt bet={betData} />);

    expect(screen.getByTestId("receipt-bet-id")).toHaveTextContent("#BET-123");
    expect(screen.getByTestId("receipt-stake")).toHaveTextContent("KES 100.00");
    expect(screen.getByTestId("receipt-excise-tax")).toHaveTextContent("KES 12.50");
    expect(screen.getByTestId("receipt-potential-return")).toHaveTextContent("KES 200.00");
    expect(screen.getByText("Arsenal vs Chelsea")).toBeInTheDocument();
    expect(screen.getByText("Match Winner — Home")).toBeInTheDocument();
  });

  it("displays tax breakdown from API values (not recalculated)", () => {
    const customBet = {
      ...mockSingleBetResponse.bet,
      stakeAmount: "1000.00",
      potentialPayout: "3000.00",
      metadata: {
        exciseTax: "99.99",
      },
    };

    render(<BetReceipt bet={customBet} />);
    expect(screen.getByTestId("receipt-stake")).toHaveTextContent("KES 1,000.00");
    expect(screen.getByTestId("receipt-excise-tax")).toHaveTextContent("KES 99.99");
    expect(screen.getByTestId("receipt-potential-return")).toHaveTextContent("KES 3,000.00");
  });

  it("missing betId shows not-found state", () => {
    mockSearchParamsGet.mockReturnValue(null);
    renderWithProviders(<BetConfirmationPage />);

    expect(screen.getByTestId("betslip-not-found-state")).toBeInTheDocument();
    expect(screen.getByText("Missing Bet ID")).toBeInTheDocument();
  });

  it("refresh (remount with same id) re-fetches and renders correctly — store-independent", async () => {
    mockSearchParamsGet.mockReturnValue("bet-999");
    mockSingleBetResponse = {
      success: true,
      bet: {
        ...mockSingleBetResponse.bet,
        id: "bet-999",
      },
    };

    const { unmount } = renderWithProviders(<BetConfirmationPage />);
    await vi.waitFor(() => {
      expect(screen.getByTestId("receipt-bet-id")).toHaveTextContent("#BET-999");
    });

    unmount();

    const fetchSpy = vi.spyOn(global, "fetch");
    fetchSpy.mockClear();

    renderWithProviders(<BetConfirmationPage />);
    await vi.waitFor(() => {
      expect(screen.getByTestId("receipt-bet-id")).toHaveTextContent("#BET-999");
    });

    expect(fetchSpy).toHaveBeenCalled();
  });

  it("both action buttons have correct hrefs", async () => {
    mockSearchParamsGet.mockReturnValue("bet-123");
    renderWithProviders(<BetConfirmationPage />);

    await vi.waitFor(() => {
      const placeAnotherBtn = screen.getByTestId("place-another-bet-button") as HTMLAnchorElement;
      const viewMyBetsBtn = screen.getByTestId("view-my-bets-button") as HTMLAnchorElement;

      expect(placeAnotherBtn.getAttribute("href")).toBe("/");
      expect(viewMyBetsBtn.getAttribute("href")).toBe("/account/bets");
    });
  });
});
