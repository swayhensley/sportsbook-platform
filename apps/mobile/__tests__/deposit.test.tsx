import { act, fireEvent, screen } from "@testing-library/react-native";
import { focusManager, type QueryClient } from "@tanstack/react-query";
import DepositScreen from "../app/deposit";
import { POLL_INTERVAL_MS } from "../hooks/useMpesaDeposit";
import { renderWithProviders, resetSecureStore, seedTokens, fakeUser } from "./helpers";

const JSON_HEADERS = { "content-type": "application/json" };
const VALID_PHONE = "+254712345678";

interface StatusBody {
  status?: number;
  body: unknown;
}

/**
 * A fetch mock for the STK flow: a fixed initiate response + a per-call status
 * response (so a test can make the status change across polls), with call counts.
 */
function mockDepositFetch(opts: {
  initiate?: StatusBody;
  status: () => StatusBody;
}): { fetch: jest.Mock; calls: { initiate: number; status: number } } {
  const calls = { initiate: 0, status: 0 };
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = new URL(url).pathname.replace(/^\/api\/v1/, "");
    // Depositing is a signed-in flow: a guest now gets the auth prompt instead of
    // the form, so the cold-start restore has to land before the screen exists.
    if (method === "GET" && path === "/auth/me") {
      return new Response(JSON.stringify({ success: true, data: fakeUser() }), {
        status: 200,
        headers: JSON_HEADERS,
      });
    }
    if (method === "POST" && path === "/payments/mpesa/initiate") {
      calls.initiate += 1;
      const r = opts.initiate ?? { body: { success: true, checkoutRequestId: "ws_CO_1", message: "sent" }, status: 202 };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 202, headers: JSON_HEADERS });
    }
    if (method === "GET" && path.startsWith("/payments/mpesa/")) {
      calls.status += 1;
      const r = opts.status();
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: JSON_HEADERS });
    }
    throw new Error(`Unmocked fetch: ${method} ${path}`);
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return { fetch: fn, calls };
}

/** Render, then flush the SessionProvider cold-start restore (seeded token → signedIn). */
async function renderDeposit(): Promise<{ queryClient: QueryClient }> {
  const { queryClient } = renderWithProviders(<DepositScreen />);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
  return { queryClient };
}

async function submitDeposit(amount = "500", phone = VALID_PHONE): Promise<void> {
  fireEvent.changeText(screen.getByTestId("deposit-amount"), amount);
  fireEvent.changeText(screen.getByTestId("deposit-phone"), phone);
  await act(async () => {
    fireEvent.press(screen.getByTestId("deposit-submit"));
    await jest.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  resetSecureStore();
  seedTokens(); // depositing is a signed-in flow (a guest gets the auth prompt)
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  focusManager.setFocused(undefined);
});

describe("deposit — amount validation vs the shared schema", () => {
  it("rejects a below-floor amount with copy and makes NO network call", async () => {
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit("50");

    expect(screen.getByTestId("deposit-error")).toHaveTextContent(/KES 100 and KES 150,000/);
    expect(calls.initiate).toBe(0);
  });

  it("rejects an invalid phone with phone-specific copy", async () => {
    mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit("500", "12345");

    expect(screen.getByTestId("deposit-error")).toHaveTextContent(/valid Kenyan M-Pesa number/);
  });
});

describe("deposit — STK lifecycle", () => {
  it("initiates and shows the 'check your phone' pending state with a countdown", async () => {
    mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit();

    expect(screen.getByTestId("deposit-pending")).toBeTruthy();
    expect(screen.getByText(/Check your phone/)).toBeTruthy();
    expect(screen.getByTestId("deposit-countdown")).toHaveTextContent(/\d+s/);
  });

  it("renders the COMPLETED state when the poll reports success", async () => {
    mockDepositFetch({ status: () => ({ body: { success: true, status: "COMPLETED", amount: 500 } }) });
    await renderDeposit();

    await submitDeposit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByTestId("deposit-completed")).toBeTruthy();
    expect(screen.getByText(/500\.00/)).toBeTruthy();
  });

  it("renders the FAILED state (covers failed/cancelled) with retry", async () => {
    mockDepositFetch({ status: () => ({ body: { success: true, status: "FAILED", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByTestId("deposit-failed")).toBeTruthy();
    expect(screen.getByTestId("deposit-reset")).toBeTruthy();
  });

  it("renders a distinct TIMEOUT state at the horizon while still pending", async () => {
    mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit();
    expect(screen.getByTestId("deposit-pending")).toBeTruthy();

    // Advance past the 90s horizon — the client hard-stops with its own state.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(91_000);
    });

    expect(screen.getByTestId("deposit-timeout")).toBeTruthy();
  });

  it("STOPS polling once a terminal state is reached (no zombie interval)", async () => {
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, status: "COMPLETED", amount: 500 } }) });
    await renderDeposit();

    await submitDeposit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId("deposit-completed")).toBeTruthy();
    const afterTerminal = calls.status;

    // Let several poll intervals elapse — no further status calls should fire.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4);
    });
    expect(calls.status).toBe(afterTerminal);
  });

  it("PAUSES polling in background and RESUMES on foreground focus", async () => {
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    await submitDeposit();
    const afterInitial = calls.status;

    // Background: focus lost → the interval must not fire.
    act(() => focusManager.setFocused(false));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    });
    expect(calls.status).toBe(afterInitial);

    // Foreground: focus regained → an immediate refetch resumes the poll.
    await act(async () => {
      focusManager.setFocused(true);
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(calls.status).toBeGreaterThan(afterInitial);
  });
});

describe("deposit — timeout reconciliation (server truth, one refetch per trigger)", () => {
  /** Drive pending → past the 90s horizon → timeout. Returns the status-call count. */
  async function reachTimeout(calls: { status: number }): Promise<number> {
    await submitDeposit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(91_000);
    });
    expect(screen.getByTestId("deposit-timeout")).toBeTruthy();
    return calls.status;
  }

  it("(a) foreground promotes a late-COMPLETED timeout → completed, exactly ONE refetch + balance refetch", async () => {
    let result: { status: string; amount: number } = { status: "PENDING", amount: 0 };
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, ...result } }) });
    const { queryClient } = await renderDeposit();
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");

    const atTimeout = await reachTimeout(calls);

    // M-Pesa confirmed just after the horizon — server truth is now COMPLETED.
    result = { status: "COMPLETED", amount: 500 };
    act(() => focusManager.setFocused(false));
    await act(async () => {
      focusManager.setFocused(true);
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(calls.status).toBe(atTimeout + 1); // exactly one reconciliation
    expect(screen.getByTestId("deposit-completed")).toBeTruthy();
    expect(screen.getByText(/500\.00/)).toBeTruthy();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["wallet", "balance"] });
  });

  it("(b) a still-PENDING reconcile stays in timeout and does NOT restart the 2.5s poll", async () => {
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderDeposit();

    const atTimeout = await reachTimeout(calls);

    act(() => focusManager.setFocused(false));
    await act(async () => {
      focusManager.setFocused(true);
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(calls.status).toBe(atTimeout + 1); // one reconcile only
    expect(screen.getByTestId("deposit-timeout")).toBeTruthy(); // still timeout

    // The poll did NOT resume — further time elapses with no new status calls.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4);
    });
    expect(calls.status).toBe(atTimeout + 1);
  });

  it("(c) manual 'check status' reconciles identically — one refetch, same promotion", async () => {
    let result: { status: string; amount: number } = { status: "PENDING", amount: 0 };
    const { calls } = mockDepositFetch({ status: () => ({ body: { success: true, ...result } }) });
    await renderDeposit();

    const atTimeout = await reachTimeout(calls);

    result = { status: "COMPLETED", amount: 500 };
    await act(async () => {
      fireEvent.press(screen.getByTestId("deposit-check-status"));
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(calls.status).toBe(atTimeout + 1);
    expect(screen.getByTestId("deposit-completed")).toBeTruthy();
  });
});

describe("deposit — kill switch & forced upgrade (designed states, not toasts)", () => {
  it("shows the DEPOSITS_PAUSED banner and disables submit", async () => {
    mockDepositFetch({
      initiate: { status: 503, body: { success: false, error: "paused", code: "DEPOSITS_PAUSED" } },
      status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }),
    });
    await renderDeposit();

    await submitDeposit();

    expect(screen.getByTestId("deposits-paused-banner")).toBeTruthy();
    expect(screen.getByTestId("deposit-submit").props.accessibilityState.disabled).toBe(true);
  });

  it("shows the forced-upgrade screen with the server's downloadUrl on a 426", async () => {
    mockDepositFetch({
      initiate: {
        status: 426,
        body: {
          success: false,
          error: "update",
          code: "APP_UPGRADE_REQUIRED",
          details: { minVersion: "2.0.0", downloadUrl: "https://sportsbook.example/app" },
        },
      },
      status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }),
    });
    await renderDeposit();

    await submitDeposit();

    expect(screen.getByTestId("app-upgrade-required")).toBeTruthy();
    expect(screen.getByTestId("upgrade-min-version")).toHaveTextContent(/2\.0\.0/);
    expect(screen.getByTestId("upgrade-cta")).toBeTruthy();
  });
});
