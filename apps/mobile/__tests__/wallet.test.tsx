import { screen, waitFor } from "@testing-library/react-native";
import WalletScreen from "../app/wallet";
import { renderWithProviders, resetSecureStore, seedTokens, mockFetchRoutes } from "./helpers";

const BALANCE = {
  "GET /wallets/balance": {
    body: { success: true, data: { availableAmount: "1250.00", reservedAmount: "0.00", bonusAmount: "300.00", currency: "KES" } },
  },
};

beforeEach(() => {
  resetSecureStore();
  seedTokens(); // the wallet is a signed-in screen (a guest gets the auth prompt)
});

describe("wallet screen", () => {
  it("renders available + bonus balance in the KES mono format", async () => {
    mockFetchRoutes({
      ...BALANCE,
      "GET /wallets/transactions": { body: { success: true, data: [] } },
    });

    renderWithProviders(<WalletScreen />);

    await waitFor(() => expect(screen.getByTestId("wallet-available")).toHaveTextContent(/KES\s?1,250\.00/));
    expect(screen.getByTestId("wallet-bonus")).toHaveTextContent(/KES\s?300\.00/);
  });

  it("renders the empty state when there are no transactions", async () => {
    mockFetchRoutes({
      ...BALANCE,
      "GET /wallets/transactions": { body: { success: true, data: [] } },
    });

    renderWithProviders(<WalletScreen />);

    await waitFor(() => expect(screen.getByTestId("transactions-empty")).toBeTruthy());
  });

  it("renders recent transactions with signed amounts", async () => {
    mockFetchRoutes({
      ...BALANCE,
      "GET /wallets/transactions": {
        body: {
          success: true,
          data: [
            { id: "t1", type: "DEPOSIT", status: "POSTED", amount: "500.00", currency: "KES", balanceBefore: "0.00", balanceAfter: "500.00", reference: "r1", createdAt: "2026-07-10T00:00:00.000Z" },
            { id: "t2", type: "BET_DEBIT", status: "POSTED", amount: "100.00", currency: "KES", balanceBefore: "500.00", balanceAfter: "400.00", reference: "r2", createdAt: "2026-07-10T01:00:00.000Z" },
          ],
        },
      },
    });

    renderWithProviders(<WalletScreen />);

    await waitFor(() => expect(screen.getAllByTestId("transaction-row")).toHaveLength(2));
    expect(screen.getByText(/\+KES\s?500\.00/)).toBeTruthy();
    expect(screen.getByText(/−KES\s?100\.00/)).toBeTruthy();
  });
});
