import { act, fireEvent, screen } from "@testing-library/react-native";
import VerifyScreen from "../app/(auth)/verify";
import { setRegistrationDraft, clearRegistrationDraft } from "../lib/pending-registration";
import { renderWithProviders, resetSecureStore, mockFetchRoutes } from "./helpers";

beforeEach(() => {
  resetSecureStore();
  jest.useFakeTimers();
  setRegistrationDraft({
    phone: "+254712345678",
    password: "sup3rsecret",
    dateOfBirth: "2000-01-01",
  });
});

afterEach(() => {
  jest.useRealTimers();
  clearRegistrationDraft();
});

describe("OTP verify — resend cooldown", () => {
  it("holds resend during the cooldown, then re-enables it", () => {
    mockFetchRoutes({ "POST /auth/otp/send": { body: { success: true, expiresIn: 300 } } });
    renderWithProviders(<VerifyScreen />);

    // A code was sent from the register step → resend is cooling down.
    expect(screen.getByTestId("resend-cooldown")).toHaveTextContent(/30s/);
    expect(screen.queryByTestId("resend-button")).toBeNull();

    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    expect(screen.queryByTestId("resend-cooldown")).toBeNull();
    expect(screen.getByTestId("resend-button")).toBeTruthy();
  });

  it("surfaces the API's retry-after as the countdown + throttle copy on a 429", async () => {
    const fetchMock = mockFetchRoutes({
      "POST /auth/otp/send": {
        status: 429,
        body: { success: false, error: "Too many requests", code: "RATE_LIMITED", retryAfter: 45 },
      },
    });
    renderWithProviders(<VerifyScreen />);

    // Clear the initial courtesy cooldown so resend is tappable.
    act(() => {
      jest.advanceTimersByTime(30_000);
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId("resend-button"));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("verify-error")).toHaveTextContent(/Try again in 45s/);
    expect(screen.getByTestId("resend-cooldown")).toHaveTextContent(/45s/);
  });
});
