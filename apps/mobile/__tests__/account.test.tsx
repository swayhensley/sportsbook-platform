import type { ReactNode } from "react";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { authUserSchema, type VerificationStatus } from "@repo/shared";
import { SessionProvider } from "../lib/session";
import AccountScreen from "../app/(tabs)/account";
import { KycStatusCard } from "../components/account/KycStatusCard";
import { accountCopy } from "../lib/account-copy";
import { resetSecureStore, seedTokens, mockFetchRoutes, storedAccessToken } from "./helpers";

// Fixture PARSED through the shared schema (never hand-shaped) — a drift between
// the fixture and the AuthUser contract fails here, not in production.
function authUser(overrides: Record<string, unknown> = {}) {
  return authUserSchema.parse({
    id: "u-1",
    publicId: "PUB-ABC123",
    phone: "+254712345678",
    email: null,
    role: "PLAYER",
    status: "ACTIVE",
    verificationStatus: "VERIFIED",
    profile: { firstName: "Amina", lastName: "Otieno", country: "KE", currency: "KES" },
    lastLoginAt: null,
    createdAt: "2026-01-15T00:00:00.000Z",
    ...overrides,
  });
}

const copy = accountCopy();

describe("KycStatusCard — every state renders its copy + next-action", () => {
  const cases: { status: VerificationStatus; next: RegExp }[] = [
    { status: "VERIFIED", next: /available/i },
    { status: "PENDING", next: /unlock/i },
    { status: "NOT_STARTED", next: /unlock after verification/i },
    { status: "REJECTED", next: /contact support/i },
  ];

  it.each(cases)("$status shows label, meaning, and a non-dead-end next action", ({ status, next }) => {
    render(<KycStatusCard status={status} copy={copy} />);
    expect(screen.getByTestId(`kyc-card-${status}`)).toBeTruthy();
    expect(screen.getByTestId("kyc-status-label")).toHaveTextContent(copy.kyc[status].label);
    expect(screen.getByTestId("kyc-meaning")).toHaveTextContent(copy.kyc[status].meaning);
    expect(screen.getByTestId("kyc-next-action")).toHaveTextContent(next);
  });

  it("verified says withdrawals available; unverified says they unlock after verification", () => {
    const { rerender } = render(<KycStatusCard status="VERIFIED" copy={copy} />);
    expect(screen.getByTestId("kyc-next-action")).toHaveTextContent(/withdrawals are available/i);
    rerender(<KycStatusCard status="NOT_STARTED" copy={copy} />);
    expect(screen.getByTestId("kyc-next-action")).toHaveTextContent(/withdrawals unlock after verification/i);
  });
});

function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
  }
  return render(<AccountScreen />, { wrapper: Wrapper });
}

describe("Account screen", () => {
  beforeEach(() => {
    resetSecureStore();
    seedTokens(); // signed-in: SessionProvider + useProfile both read GET /auth/me
  });

  it("renders the profile (phone + name) and the app version support can read off-screen", async () => {
    mockFetchRoutes({ "GET /auth/me": { body: { success: true, data: authUser() } } });
    renderScreen();

    await waitFor(() => expect(screen.getByTestId("account-profile")).toBeTruthy());
    expect(screen.getByTestId("account-phone")).toHaveTextContent("+254712345678");
    expect(screen.getByTestId("account-name")).toHaveTextContent("Amina Otieno");
    // App version = the exact value the M2 header sends (from expo-constants).
    expect(screen.getByTestId("account-app-version")).toHaveTextContent(/^v\d/);
  });

  it("renders the KYC card from the server's verificationStatus (render-only)", async () => {
    mockFetchRoutes({ "GET /auth/me": { body: { success: true, data: authUser({ verificationStatus: "PENDING" }) } } });
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("kyc-card-PENDING")).toBeTruthy());
    expect(screen.getByTestId("kyc-next-action")).toHaveTextContent(/unlock/i);
  });

  it("falls back to 'Not provided' when the profile has no name", async () => {
    mockFetchRoutes({
      "GET /auth/me": { body: { success: true, data: authUser({ profile: null }) } },
    });
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("account-name")).toHaveTextContent(copy.nameFallback));
  });

  it("logout revokes server-side and clears the keystore (reuses A3 signOut)", async () => {
    const fetchMock = mockFetchRoutes({
      "GET /auth/me": { body: { success: true, data: authUser() } },
      "POST /auth/logout": { body: { success: true } },
    });
    renderScreen();
    await waitFor(() => expect(screen.getByTestId("account-profile")).toBeTruthy());
    expect(storedAccessToken()).toBeDefined();

    await act(async () => {
      fireEvent.press(screen.getByTestId("logout-button"));
    });

    await waitFor(() => expect(storedAccessToken()).toBeUndefined());
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/auth/logout"),
      expect.objectContaining({ method: "POST" })
    );
  });
});
