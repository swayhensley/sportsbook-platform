import { Text } from "react-native";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { useSession } from "../lib/session";
import LoginScreen from "../app/(auth)/login";
import AccountScreen from "../app/(tabs)/account";
import {
  renderWithProviders,
  resetSecureStore,
  seedTokens,
  storedAccessToken,
  fakeUser,
  mockFetchRoutes,
} from "./helpers";

function SessionProbe() {
  const { status } = useSession();
  return <Text testID="status">{status}</Text>;
}

beforeEach(() => {
  resetSecureStore();
});

describe("session restore (cold start)", () => {
  it("restores a signed-in session when a stored token verifies", async () => {
    seedTokens();
    mockFetchRoutes({ "GET /auth/me": { body: { success: true, data: fakeUser() } } });

    renderWithProviders(<SessionProbe />);

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));
  });

  it("is signed out with no token — and makes no network call", async () => {
    const fetchMock = mockFetchRoutes({});
    renderWithProviders(<SessionProbe />);

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedOut"));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("login (happy path)", () => {
  it("persists the tokens to secure store and signs in", async () => {
    mockFetchRoutes({
      "POST /auth/login": {
        body: {
          success: true,
          tokens: { accessToken: "acc-1", refreshToken: "ref-1", expiresIn: 900 },
          user: fakeUser(),
        },
      },
    });

    renderWithProviders(<LoginScreen />);
    await waitFor(() => expect(SecureStore.getItemAsync).toHaveBeenCalled()); // restore settled

    fireEvent.changeText(screen.getByTestId("login-identifier"), "+254712345678");
    fireEvent.changeText(screen.getByTestId("login-password"), "sup3rsecret");
    fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith("sportsbook_platform.accessToken", "acc-1");
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith("sportsbook_platform.refreshToken", "ref-1");
    });
    expect(storedAccessToken()).toBe("acc-1");
  });

  it("renders mapped error copy on bad credentials", async () => {
    mockFetchRoutes({
      "POST /auth/login": {
        status: 400,
        body: { success: false, error: "Incorrect password", code: "VALIDATION_ERROR" },
      },
    });

    renderWithProviders(<LoginScreen />);
    fireEvent.changeText(screen.getByTestId("login-identifier"), "+254712345678");
    fireEvent.changeText(screen.getByTestId("login-password"), "wrong");
    fireEvent.press(screen.getByTestId("login-submit"));

    // The server's message ("Incorrect password") is deliberately NOT surfaced: it
    // and "…is not registered" are the two arms of the same 400 VALIDATION_ERROR,
    // and showing them apart tells an attacker which accounts exist. Both collapse
    // to one ambiguous copy (see auth-errors.test).
    // Regex: the AuthError banner renders a "⚠" glyph alongside the copy, and
    // toHaveTextContent compares the node's full concatenated text.
    await waitFor(() =>
      expect(screen.getByTestId("login-error")).toHaveTextContent(
        /Wrong phone\/email or password/
      )
    );
    // A failed login never writes tokens.
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  it("clears the secure store + user when signing out", async () => {
    seedTokens();
    mockFetchRoutes({
      "GET /auth/me": { body: { success: true, data: fakeUser({ phone: "+254700111222" }) } },
      "POST /auth/logout": { body: { success: true } },
    });

    renderWithProviders(<AccountScreen />);
    // Restore resolves → the account shows the signed-in phone.
    await waitFor(() =>
      expect(screen.getByTestId("account-phone")).toHaveTextContent("+254700111222")
    );

    fireEvent.press(screen.getByTestId("logout-button"));

    await waitFor(() => {
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("sportsbook_platform.accessToken");
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("sportsbook_platform.refreshToken");
      // Signing out lands on the designed signed-out state — guest mode's Account
      // screen. (Previously this left an empty profile card rendering em-dashes.)
      expect(screen.getByTestId("account-signed-out")).toBeTruthy();
      expect(screen.queryByTestId("account-phone")).toBeNull();
    });
    expect(storedAccessToken()).toBeUndefined();
  });
});
