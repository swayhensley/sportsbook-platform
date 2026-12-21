import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SettlementPage from "./page";

// ── Mock next/navigation ───────────────────────────────────────────────────
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/admin/settlement",
  useSearchParams: () => ({ get: vi.fn() }),
}));

// ── Mock api client ────────────────────────────────────────────────────────
const mockPost = vi.fn();

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: (...args: unknown[]) => mockPost(...args),
    patch: vi.fn(),
  },
  ApiClientError: class ApiClientError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const SETTLEMENT_RESULT = {
  success: true as const,
  eventId: "evt_123",
  resultHash: "abc123",
  settledAt: new Date().toISOString(),
  betsProcessed: 2,
  results: [
    { betSlipId: "bs_001", userId: "u_1", outcome: "WON", payout: 150.5 },
    { betSlipId: "bs_002", userId: "u_2", outcome: "LOST", payout: undefined },
  ],
};

// ── Tests ──────────────────────────────────────────────────────────────────

describe("SettlementPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the settlement form initially", () => {
    render(<SettlementPage />, { wrapper });

    expect(screen.getByTestId("event-id-input")).toBeInTheDocument();
    expect(screen.getByTestId("home-score-input")).toBeInTheDocument();
    expect(screen.getByTestId("away-score-input")).toBeInTheDocument();
    expect(screen.getByTestId("review-btn")).toBeInTheDocument();
  });

  it("shows validation error when event ID is empty", async () => {
    render(<SettlementPage />, { wrapper });

    fireEvent.click(screen.getByTestId("review-btn"));

    await waitFor(() =>
      expect(screen.getByText("Event ID is required.")).toBeInTheDocument()
    );
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("shows validation error when home score is invalid", async () => {
    render(<SettlementPage />, { wrapper });

    fireEvent.change(screen.getByTestId("event-id-input"), { target: { value: "evt_123" } });
    // Use a negative score to trigger the validation error (empty string = 0 which passes)
    fireEvent.change(screen.getByTestId("home-score-input"), { target: { value: "-1" } });
    fireEvent.click(screen.getByTestId("review-btn"));

    await waitFor(() =>
      expect(
        screen.getByText("Home score must be a non-negative integer.")
      ).toBeInTheDocument()
    );
  });

  it("advances to confirmation step with event and score details", async () => {
    render(<SettlementPage />, { wrapper });

    fireEvent.change(screen.getByTestId("event-id-input"), { target: { value: "evt_123" } });
    fireEvent.change(screen.getByTestId("home-score-input"), { target: { value: "2" } });
    fireEvent.change(screen.getByTestId("away-score-input"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("review-btn"));

    await waitFor(() => expect(screen.getByTestId("confirm-settle-btn")).toBeInTheDocument());

    expect(screen.getByText(/Confirm settlement — this cannot be undone/i)).toBeInTheDocument();
    // evt_123 appears in both <code> and the detail <span>, so allow multiple matches
    expect(screen.getAllByText("evt_123").length).toBeGreaterThanOrEqual(1);
    // Scores shown in confirm panel as standalone spans
    expect(screen.getByText("Home Score")).toBeInTheDocument();
    expect(screen.getByText("Away Score")).toBeInTheDocument();
  });

  it("submits to /admin/results with homeScore and awayScore on confirm and shows result", async () => {
    mockPost.mockResolvedValueOnce(SETTLEMENT_RESULT);

    render(<SettlementPage />, { wrapper });

    // Fill form
    fireEvent.change(screen.getByTestId("event-id-input"), { target: { value: "evt_123" } });
    fireEvent.change(screen.getByTestId("home-score-input"), { target: { value: "2" } });
    fireEvent.change(screen.getByTestId("away-score-input"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("review-btn"));

    // Confirm step
    await waitFor(() => expect(screen.getByTestId("confirm-settle-btn")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("confirm-settle-btn"));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith("/admin/results", {
        eventId: "evt_123",
        homeScore: 2,
        awayScore: 1,
      })
    );

    // Result screen
    await waitFor(() => expect(screen.getByText("Settlement complete")).toBeInTheDocument());
    expect(screen.getByText(/2 bets processed/i)).toBeInTheDocument();
    expect(screen.getByText("bs_001")).toBeInTheDocument();
    expect(screen.getByText("WON")).toBeInTheDocument();
    expect(screen.getByText("150.50")).toBeInTheDocument();
  });

  it("shows API error on confirm screen when settlement fails", async () => {
    const { ApiClientError } = await import("@/lib/api");
    mockPost.mockRejectedValueOnce(
      new ApiClientError(400, "VALIDATION_ERROR", "eventId not found")
    );

    render(<SettlementPage />, { wrapper });

    fireEvent.change(screen.getByTestId("event-id-input"), { target: { value: "evt_bad" } });
    fireEvent.change(screen.getByTestId("home-score-input"), { target: { value: "0" } });
    fireEvent.change(screen.getByTestId("away-score-input"), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("review-btn"));

    await waitFor(() => expect(screen.getByTestId("confirm-settle-btn")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("confirm-settle-btn"));

    await waitFor(() =>
      expect(screen.getByText(/eventId not found/i)).toBeInTheDocument()
    );
  });

  it("resets to form after clicking 'Settle another event'", async () => {
    mockPost.mockResolvedValueOnce(SETTLEMENT_RESULT);

    render(<SettlementPage />, { wrapper });

    fireEvent.change(screen.getByTestId("event-id-input"), { target: { value: "evt_123" } });
    fireEvent.change(screen.getByTestId("home-score-input"), { target: { value: "2" } });
    fireEvent.change(screen.getByTestId("away-score-input"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("review-btn"));

    await waitFor(() => expect(screen.getByTestId("confirm-settle-btn")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("confirm-settle-btn"));

    await waitFor(() => expect(screen.getByText("Settle another event")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Settle another event"));

    await waitFor(() => expect(screen.getByTestId("event-id-input")).toBeInTheDocument());
    expect((screen.getByTestId("event-id-input") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("home-score-input") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("away-score-input") as HTMLInputElement).value).toBe("");
  });
});
