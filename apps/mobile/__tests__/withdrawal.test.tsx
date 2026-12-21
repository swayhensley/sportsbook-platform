import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { focusManager, type QueryClient } from "@tanstack/react-query";
import { authUserSchema } from "@repo/shared";
import WithdrawScreen from "../app/withdraw";
import { POLL_INTERVAL_MS } from "../hooks/useWithdrawal";
import { renderWithProviders, resetSecureStore, seedTokens } from "./helpers";

const JSON_HEADERS = { "content-type": "application/json" };
const PHONE = "+254712345678";

interface Res {
  status?: number;
  body: unknown;
}

// Fixture PARSED through the shared schema (never hand-shaped) — drift between the
// fixture and the AuthUser contract fails here, not in production.
function authUser(verificationStatus = "VERIFIED") {
  return authUserSchema.parse({
    id: "u-1",
    publicId: "PUB-1",
    phone: PHONE,
    email: null,
    role: "PLAYER",
    status: "ACTIVE",
    verificationStatus,
    profile: { firstName: "Amina", lastName: "Otieno", country: "KE", currency: "KES" },
    lastLoginAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
}

/**
 * Fetch mock for the B2C flow: /auth/me (profile → the KYC gate + payout number),
 * a per-call POST response (so a test can 401-then-202 across the step-up) and a
 * per-call status response (so server truth can change across polls).
 */
function mockWithdrawFetch(opts: {
  verificationStatus?: string;
  request?: () => Res;
  status?: () => Res;
}): { fetch: jest.Mock; calls: { me: number; request: number; status: number } } {
  const calls = { me: 0, request: 0, status: 0 };
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const path = new URL(url).pathname.replace(/^\/api\/v1/, "");

    if (method === "GET" && path === "/auth/me") {
      calls.me += 1;
      const body = { success: true, data: authUser(opts.verificationStatus ?? "VERIFIED") };
      return new Response(JSON.stringify(body), { status: 200, headers: JSON_HEADERS });
    }
    if (method === "POST" && path === "/payments/withdrawal") {
      calls.request += 1;
      const r = opts.request?.() ?? { status: 202, body: { success: true, withdrawalId: "wd_1", message: "sent" } };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 202, headers: JSON_HEADERS });
    }
    if (method === "GET" && path.startsWith("/payments/withdrawal/")) {
      calls.status += 1;
      const r = opts.status?.() ?? { body: { success: true, status: "PENDING", amount: 0 } };
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: JSON_HEADERS });
    }
    // A refresh here would mean the transport mistook a step-up for a dead session.
    throw new Error(`Unmocked fetch: ${method} ${path}`);
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return { fetch: fn, calls };
}

async function renderWithdraw(): Promise<{ queryClient: QueryClient }> {
  const { queryClient } = renderWithProviders(<WithdrawScreen />);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
  return { queryClient };
}

async function submit(amount = "500"): Promise<void> {
  fireEvent.changeText(screen.getByTestId("withdraw-amount"), amount);
  await act(async () => {
    fireEvent.press(screen.getByTestId("withdraw-submit"));
    await jest.advanceTimersByTimeAsync(0);
  });
}

beforeEach(() => {
  resetSecureStore();
  seedTokens(); // signed in — the screen reads /auth/me for the gate + payout number
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  focusManager.setFocused(undefined);
});

// ── (a) the KYC gate ──────────────────────────────────────────────────────────

describe("withdrawal — the KYC gate is a designed state, not a toast", () => {
  it.each(["NOT_STARTED", "PENDING", "REJECTED"])(
    "%s renders A7's verification card and NO request form",
    async (status) => {
      mockWithdrawFetch({ verificationStatus: status });
      await renderWithdraw();

      await waitFor(() => expect(screen.getByTestId("withdraw-kyc-gate")).toBeTruthy());
      expect(screen.getByTestId(`kyc-card-${status}`)).toBeTruthy();
      // Every gate states its next action — no dead ends.
      expect(screen.getByTestId("kyc-next-action")).toBeTruthy();
      // The form that could not succeed is never rendered.
      expect(screen.queryByTestId("withdraw-submit")).toBeNull();
      expect(screen.queryByTestId("withdraw-amount")).toBeNull();
    }
  );

  it("VERIFIED renders the request form pinned to the registered M-Pesa number", async () => {
    mockWithdrawFetch({});
    await renderWithdraw();

    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());
    expect(screen.queryByTestId("withdraw-kyc-gate")).toBeNull();
    // Destination is READ-ONLY — the account's own number, not a free-entry field.
    expect(screen.getByTestId("withdraw-destination")).toHaveTextContent(PHONE);
  });
});

// ── (b) + (c) the two server switches ─────────────────────────────────────────

describe("withdrawal — kill switch + version floor", () => {
  it("(b) WITHDRAWALS_PAUSED renders the amber 'funds are safe' banner and disables submit", async () => {
    mockWithdrawFetch({
      request: () => ({
        status: 503,
        body: { success: false, error: "Withdrawals are temporarily unavailable. Your funds are safe — please try again shortly.", code: "WITHDRAWALS_PAUSED" },
      }),
    });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit();

    const banner = await screen.findByTestId("withdrawals-paused-banner");
    expect(banner).toBeTruthy();
    // Reassurance, not breakage — this is the first money-state the cohort meets.
    expect(screen.getByText(/funds are safe/i)).toBeTruthy();
    expect(screen.getByTestId("withdraw-submit").props.accessibilityState.disabled).toBe(true);
  });

  it("(c) APP_UPGRADE_REQUIRED renders A4's forced-upgrade screen, not an error", async () => {
    mockWithdrawFetch({
      request: () => ({
        status: 426,
        body: {
          success: false,
          error: "Update required",
          code: "APP_UPGRADE_REQUIRED",
          details: { minVersion: "1.2.0", downloadUrl: "https://sportsbook.example/app" },
        },
      }),
    });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit();

    expect(await screen.findByTestId("app-upgrade-required")).toBeTruthy();
    expect(screen.getByTestId("upgrade-min-version")).toHaveTextContent(/1\.2\.0/);
    expect(screen.queryByTestId("withdraw-submit")).toBeNull();
  });
});

// ── amount validation (the shared schema's rule, not ours) ────────────────────

describe("withdrawal — amount validation vs the shared schema", () => {
  it("rejects a below-floor amount with copy and makes NO network call", async () => {
    const { calls } = mockWithdrawFetch({});
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit("50"); // floor is KES 100

    expect(screen.getByTestId("withdraw-error")).toHaveTextContent(/between KES 100 and KES 150,000/i);
    expect(calls.request).toBe(0);
  });

  it("rejects an above-ceiling amount without calling the server", async () => {
    const { calls } = mockWithdrawFetch({});
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit("150001"); // ceiling is KES 150,000

    expect(screen.getByTestId("withdraw-error")).toBeTruthy();
    expect(calls.request).toBe(0);
  });
});

// ── the step-up challenge (the SERVER decides, never us) ──────────────────────

describe("withdrawal — OTP step-up (401 OTP_REQUIRED)", () => {
  it("challenges, then re-submits the SAME intent with the code — and sends exactly ONE SMS per attempt", async () => {
    let challenged = false;
    const { calls } = mockWithdrawFetch({
      request: () => {
        if (!challenged) {
          challenged = true;
          // The route SENDS a code and 401s. `expiresIn` is TOP-level, not in details.
          return {
            status: 401,
            body: { success: false, error: "Verification code required", code: "OTP_REQUIRED", expiresIn: 300 },
          };
        }
        return { status: 202, body: { success: true, withdrawalId: "wd_1", message: "sent" } };
      },
      status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }),
    });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit("20000");

    // The step-up is a designed screen; the server's expiry is rendered verbatim.
    expect(await screen.findByTestId("withdraw-otp")).toBeTruthy();
    expect(screen.getByTestId("withdraw-otp-expiry")).toHaveTextContent(/300/);

    // REGRESSION GUARD: the transport must NOT treat this 401 as a dead session.
    // A refresh-and-retry would make the server send a SECOND code for one submit
    // (and /auth/refresh is unmocked here, so it would also throw).
    expect(calls.request).toBe(1);

    // Enter the code the server already sent.
    await act(async () => {
      // OtpInput distributes a multi-digit entry across the boxes (paste support).
      fireEvent.changeText(screen.getByTestId("otp-input-0"), "123456");
      await jest.advanceTimersByTimeAsync(0);
    });

    await waitFor(() => expect(screen.getByTestId("withdraw-pending")).toBeTruthy());
    expect(calls.request).toBe(2);
    // The re-submit carried the code AND the ORIGINAL amount — never a re-typed one.
    const posts = (globalThis.fetch as jest.Mock).mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === "POST"
    );
    const lastPost = posts.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(lastPost[1].body))).toMatchObject({ amount: 20000, otpCode: "123456" });
  });
});

// ── lifecycle: terminal states + the A4 reconcile idiom ──────────────────────

describe("withdrawal — lifecycle (server truth, rendered verbatim)", () => {
  it("COMPLETED renders the sent state with the SERVER's amount and refetches the balance", async () => {
    let result = { status: "PENDING", amount: 0 };
    mockWithdrawFetch({ status: () => ({ body: { success: true, ...result } }) });
    const { queryClient } = await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");

    await submit();
    expect(screen.getByTestId("withdraw-pending")).toBeTruthy();

    result = { status: "COMPLETED", amount: 500 };
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    });

    expect(screen.getByTestId("withdraw-completed")).toBeTruthy();
    expect(screen.getByText(/500\.00/)).toBeTruthy();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["wallet", "balance"] });
  });

  it("FAILED renders distinctly and says the money is back (the server reversed the hold)", async () => {
    let result = { status: "PENDING", amount: 0 };
    mockWithdrawFetch({ status: () => ({ body: { success: true, ...result } }) });
    const { queryClient } = await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");

    await submit();
    result = { status: "FAILED", amount: 0 };
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    });

    expect(screen.getByTestId("withdraw-failed")).toBeTruthy();
    expect(screen.getByText(/returned to your wallet/i)).toBeTruthy();
    // A reversal moves money too — the balance must be re-read, never computed.
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["wallet", "balance"] });
  });

  it("stops polling on a terminal state (no zombie interval)", async () => {
    const { calls } = mockWithdrawFetch({ status: () => ({ body: { success: true, status: "COMPLETED", amount: 500 } }) });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId("withdraw-completed")).toBeTruthy();
    const afterTerminal = calls.status;

    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 4);
    });
    expect(calls.status).toBe(afterTerminal);
  });

  it("timeout is RECONCILABLE: foreground promotes a late COMPLETED with exactly ONE refetch", async () => {
    let result = { status: "PENDING", amount: 0 };
    const { calls } = mockWithdrawFetch({ status: () => ({ body: { success: true, ...result } }) });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit();
    // Past the 120s horizon → timeout. Indeterminate copy: no claim either way.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(121_000);
    });
    expect(screen.getByTestId("withdraw-timeout")).toBeTruthy();
    const atTimeout = calls.status;

    // M-Pesa confirmed just after the horizon — server truth is now COMPLETED.
    result = { status: "COMPLETED", amount: 500 };
    act(() => focusManager.setFocused(false));
    await act(async () => {
      focusManager.setFocused(true);
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(calls.status).toBe(atTimeout + 1); // exactly one reconciliation, not a resumed poll
    expect(screen.getByTestId("withdraw-completed")).toBeTruthy();
  });

  it("timeout: the manual 'check status' tap is also exactly one refetch", async () => {
    const { calls } = mockWithdrawFetch({ status: () => ({ body: { success: true, status: "PENDING", amount: 0 } }) });
    await renderWithdraw();
    await waitFor(() => expect(screen.getByTestId("withdraw-submit")).toBeTruthy());

    await submit();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(121_000);
    });
    const atTimeout = calls.status;

    await act(async () => {
      fireEvent.press(screen.getByTestId("withdraw-check-status"));
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(calls.status).toBe(atTimeout + 1);
    // Still PENDING → stays in timeout, makes no determinate claim, no poll restart.
    expect(screen.getByTestId("withdraw-timeout")).toBeTruthy();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    });
    expect(calls.status).toBe(atTimeout + 1);
  });
});
