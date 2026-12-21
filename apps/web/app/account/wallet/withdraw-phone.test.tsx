/**
 * Withdrawal payout destination — display, never input.
 *
 * The server pins withdrawals to the account's registered M-Pesa number and rejects
 * any other with a 422 (PR #125). An editable field could therefore only ever produce
 * an error — and, before the pin, a free-entry destination let a stolen session both
 * redirect the money AND receive the step-up code sent to the number it typed.
 *
 * WP-1 the destination is rendered read-only (no input to type into)
 * WP-2 it shows the session user's registered number
 * WP-3 the request body carries NO `phone` key at all
 * WP-4 the step-up OTP is requested for the registered number, not a typed one
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import WalletPage from "./page";

const REGISTERED = "254712345678";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/account/wallet",
  useSearchParams: () => ({ get: (k: string) => (k === "tab" ? "withdraw" : null) }),
}));

vi.mock("@/store/auth.store", () => ({
  useAuthStore: () => ({
    user: { id: "u1", phone: REGISTERED, firstName: "Test" },
    balance: "10000.00",
    isAuthenticated: true,
    isLoading: false,
    syncBalance: vi.fn(),
  }),
}));

vi.mock("@/hooks/useBonusGrant", () => ({
  useBonusGrant: () => ({ data: null }),
}));

const mockPost = vi.fn();
vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn().mockResolvedValue({ success: true, data: [] }),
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

/** The body of the last POST to a given path. */
function lastBody(path: string): Record<string, unknown> {
  const call = [...mockPost.mock.calls].reverse().find((c) => c[0] === path);
  if (!call) throw new Error(`no POST to ${path}`);
  return call[1] as Record<string, unknown>;
}

/** The page's shell renders TopBar, which is a TanStack Query consumer. */
function renderWallet() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WalletPage />
    </QueryClientProvider>
  );
}

describe("withdrawal payout destination is display-only", () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockPost.mockResolvedValue({ success: true, withdrawalId: "wd-1" });
  });

  it("WP-1/WP-2: renders the registered number read-only — there is nothing to type into", () => {
    const { container } = renderWallet();

    const destination = screen.getByTestId("withdraw-phone");
    expect(destination).toHaveTextContent(REGISTERED);

    // The affordance to redirect the money is gone: no input, nothing editable.
    expect(destination.tagName).not.toBe("INPUT");
    expect(destination).not.toHaveAttribute("contenteditable");
    expect(container.querySelector("input#withdraw-phone")).toBeNull();

    expect(
      screen.getByText(/Withdrawals are paid to your registered M-Pesa number\./i)
    ).toBeInTheDocument();
  });

  it("WP-3: the withdrawal request body carries NO phone key", async () => {
    const { container } = renderWallet();

    fireEvent.change(container.querySelector("#custom-withdraw")!, { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: /Request Payout/i }));

    await waitFor(() => expect(mockPost).toHaveBeenCalled());

    const body = lastBody("/payments/withdrawal");
    expect(body).toEqual({ amount: 500 });
    // The forward path to dropping `phone` from the contract: stop sending it.
    expect(body).not.toHaveProperty("phone");
  });

  it("WP-4: the step-up code is requested for the registered number", async () => {
    const { container } = renderWallet();

    // Above the re-auth threshold → the OTP gate appears.
    fireEvent.change(container.querySelector("#custom-withdraw")!, { target: { value: "6000" } });
    fireEvent.click(screen.getByRole("button", { name: /Send Code/i }));

    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(lastBody("/auth/otp/send")).toEqual({ phone: `+${REGISTERED}` });
  });
});
