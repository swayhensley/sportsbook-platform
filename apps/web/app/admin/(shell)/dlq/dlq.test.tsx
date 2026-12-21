import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DlqPage from "./page";

// ── Mock next/navigation ───────────────────────────────────────────────────
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/admin/dlq",
  useSearchParams: () => ({ get: vi.fn() }),
}));

// ── Mock api client ────────────────────────────────────────────────────────
const mockGet = vi.fn();
const mockPatch = vi.fn();
const mockPost = vi.fn();

vi.mock("@/lib/api", () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    post: (...args: unknown[]) => mockPost(...args),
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

const ENTRY_A = {
  id: "dlq_001",
  jobId: "job_abc",
  jobName: "settle-event",
  failureReason: "Connection timeout",
  attemptsMade: 5,
  exhaustedAt: new Date().toISOString(),
  resolvedAt: null,
};

const ENTRY_B = {
  id: "dlq_002",
  jobId: null,
  jobName: "mpesa-callback",
  failureReason: "Invalid signature",
  attemptsMade: 3,
  exhaustedAt: new Date().toISOString(),
  resolvedAt: null,
};

const SETTLEMENT_ENTRY = {
  id: "sdlq_001",
  betSlipId: "betslip_xyz",
  jobId: "settle-bet-betslip_xyz-event_1",
  failureReason: "settle failed after all attempts",
  attemptsMade: 3,
  exhaustedAt: new Date().toISOString(),
  resolvedAt: null,
};

// ── Tests ──────────────────────────────────────────────────────────────────

describe("DlqPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders DLQ entries returned by the API", async () => {
    mockGet.mockResolvedValueOnce({ count: 2, entries: [ENTRY_A, ENTRY_B] });

    render(<DlqPage />, { wrapper });

    await waitFor(() => expect(screen.queryByText("settle-event")).toBeInTheDocument());

    expect(screen.getByText("settle-event")).toBeInTheDocument();
    expect(screen.getByText("mpesa-callback")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument(); // count badge
    expect(screen.getAllByTestId("dlq-row")).toHaveLength(2);
  });

  it("shows empty state when no unresolved entries", async () => {
    mockGet.mockResolvedValueOnce({ count: 0, entries: [] });

    render(<DlqPage />, { wrapper });

    await waitFor(() =>
      expect(screen.getByText("No unresolved webhook failures")).toBeInTheDocument()
    );
    expect(screen.queryByTestId("dlq-table")).not.toBeInTheDocument();
  });

  it("shows error state when API call fails", async () => {
    mockGet.mockRejectedValueOnce(new Error("Network error"));

    render(<DlqPage />, { wrapper });

    await waitFor(() =>
      expect(screen.getByText(/Failed to load DLQ/i)).toBeInTheDocument()
    );
  });

  it("calls PATCH resolve and removes the row optimistically", async () => {
    mockGet.mockResolvedValueOnce({ count: 2, entries: [ENTRY_A, ENTRY_B] });
    mockPatch.mockResolvedValueOnce({ entry: { ...ENTRY_A, resolvedAt: new Date().toISOString() } });
    mockGet.mockResolvedValueOnce({ count: 1, entries: [ENTRY_B] });

    render(<DlqPage />, { wrapper });

    await waitFor(() => expect(screen.getByTestId(`resolve-btn-${ENTRY_A.id}`)).toBeInTheDocument());

    fireEvent.click(screen.getByTestId(`resolve-btn-${ENTRY_A.id}`));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith(`/admin/dlq/${ENTRY_A.id}/resolve`)
    );
    await waitFor(() => expect(screen.queryByText("settle-event")).not.toBeInTheDocument());
    expect(screen.getByText("mpesa-callback")).toBeInTheDocument();
  });

  it("shows resolve error and rolls back on failure", async () => {
    mockGet.mockResolvedValueOnce({ count: 1, entries: [ENTRY_A] });
    mockPatch.mockRejectedValueOnce(new Error("Resolve failed"));
    // Re-fetch on settle brings back the entry
    mockGet.mockResolvedValueOnce({ count: 1, entries: [ENTRY_A] });

    render(<DlqPage />, { wrapper });

    await waitFor(() => expect(screen.getByTestId(`resolve-btn-${ENTRY_A.id}`)).toBeInTheDocument());
    fireEvent.click(screen.getByTestId(`resolve-btn-${ENTRY_A.id}`));

    await waitFor(() => expect(mockPatch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("settle-event")).toBeInTheDocument());
  });

  it("renders settlement DLQ entries with a retry action", async () => {
    mockGet.mockResolvedValueOnce({
      count: 0,
      entries: [],
      settlementCount: 1,
      settlementEntries: [SETTLEMENT_ENTRY],
    });

    render(<DlqPage />, { wrapper });

    await waitFor(() =>
      expect(screen.getByTestId("settlement-dlq-table")).toBeInTheDocument()
    );
    expect(screen.getByText(SETTLEMENT_ENTRY.betSlipId)).toBeInTheDocument();
    expect(screen.getByTestId("settlement-dlq-row")).toBeInTheDocument();
    expect(screen.getByTestId(`retry-btn-${SETTLEMENT_ENTRY.id}`)).toBeInTheDocument();
  });

  it("calls POST retry for a settlement entry", async () => {
    mockGet.mockResolvedValueOnce({
      count: 0,
      entries: [],
      settlementCount: 1,
      settlementEntries: [SETTLEMENT_ENTRY],
    });
    mockPost.mockResolvedValueOnce({
      result: { entryId: SETTLEMENT_ENTRY.id, resolved: true, outcome: "WON" },
    });
    mockGet.mockResolvedValueOnce({ count: 0, entries: [], settlementCount: 0, settlementEntries: [] });

    render(<DlqPage />, { wrapper });

    await waitFor(() =>
      expect(screen.getByTestId(`retry-btn-${SETTLEMENT_ENTRY.id}`)).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTestId(`retry-btn-${SETTLEMENT_ENTRY.id}`));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        `/admin/dlq/settlement/${SETTLEMENT_ENTRY.id}/retry`
      )
    );
  });
});
