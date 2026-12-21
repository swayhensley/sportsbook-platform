/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — auth screen polish

   Pins the two things the on-device screenshot caught:
     1. the footer link ("Create an account") rendering in an off-brand font, and
     2. login errors rendering as bare red text rather than a designed state.

   The font regression is pinned STRUCTURALLY: the link must be a core RN
   Pressable/Text pair carrying a brand font class. NativeWind only styles className
   on components registered with its interop — expo-router's <Link> is registered by
   neither package — so a className there is an inert unknown prop and the text falls
   back to the system typeface. See BRAND_FONT_CLASSES below for why this is asserted
   on the class rather than on a resolved fontFamily.
   ───────────────────────────────────────────── */

import type { ReactNode } from "react";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "../lib/session";
import LoginScreen from "../app/(auth)/login";
import { resetSecureStore, mockFetchRoutes } from "./helpers";

// A shared push spy. NOT `...jest.requireActual("expo-router")` — that loads the
// real (ESM) package, which Jest cannot parse here. This factory stands in for the
// repo's manual __mocks__/expo-router, adding a stable spy we can assert on.
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useSegments: () => [],
  useLocalSearchParams: () => ({}),
  // No-op: these suites assert signed-out rendering and the auth round-trip, not
  // refetch-on-focus (which is covered by my-bets.test against the manual mock).
  useFocusEffect: () => undefined,
}));

function renderScreen(ui: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </QueryClientProvider>
    );
  }
  return render(<>{ui}</>, { wrapper: Wrapper });
}

/**
 * The brand type utilities. We assert on the CLASS, not a resolved `fontFamily`,
 * because NativeWind's babel/CSS-interop does not run under jest-expo: className
 * stays a raw string and `style` is undefined for EVERY component here, core ones
 * included (verified). So a resolved-font assertion is unobservable in this
 * environment rather than merely failing — it would pass and fail for the wrong
 * reasons.
 *
 * What IS observable, and is exactly what broke, is the component contract: the
 * label must be a CORE RN <Text> (which NativeWind does style on device) carrying a
 * brand font class. expo-router's <Link> is not interop-registered, so a class on it
 * is inert — the bug. Pinning "core Text + brand class, reachable as a Pressable"
 * fails the moment someone puts the class back on a <Link>.
 */
const BRAND_FONT_CLASSES = ["font-heading", "font-body", "font-mono"];

beforeEach(() => {
  resetSecureStore();
  mockPush.mockClear();
  mockFetchRoutes({});
});

describe("login — the identifier label", () => {
  it('says "Phone or email", because the API accepts BOTH', async () => {
    // Not cosmetic: auth.service → userRepository.findUserByIdentifier branches on
    // "@" and looks the user up by email. Email login is supported server-side, so
    // the label is truthful and must NOT be narrowed to "Phone number".
    renderScreen(<LoginScreen />);
    await waitFor(() => expect(screen.getByTestId("login-identifier")).toBeTruthy());
    expect(screen.getByText("Phone or email")).toBeTruthy();
    expect(screen.queryByText("Phone number")).toBeNull();
  });
});

describe("auth footer link — the off-brand font regression", () => {
  it("renders 'Create an account' as a core Text carrying a BRAND font class", async () => {
    renderScreen(<LoginScreen />);
    await waitFor(() => expect(screen.getByTestId("login-to-register")).toBeTruthy());

    const label = screen.getByText("Create an account");

    // A core RN Text — NOT an expo-router Link, whose className NativeWind ignores.
    expect(label.type).toBe("Text");
    const classes = String(label.props.className ?? "").split(/\s+/);
    expect(classes.some((c) => BRAND_FONT_CLASSES.includes(c))).toBe(true);
  });

  it("is a real pressable target that routes to register", async () => {
    renderScreen(<LoginScreen />);
    await waitFor(() => expect(screen.getByTestId("login-to-register")).toBeTruthy());

    fireEvent.press(screen.getByTestId("login-to-register"));

    expect(mockPush).toHaveBeenCalledWith("/(auth)/register");
  });
});

describe("login — errors are a designed component", () => {
  it("renders a bad-credentials rejection as an alert, with the mapped copy", async () => {
    mockFetchRoutes({
      "POST /auth/login": {
        status: 400,
        body: { success: false, error: "Incorrect password", code: "VALIDATION_ERROR" },
      },
    });
    renderScreen(<LoginScreen />);
    await waitFor(() => expect(screen.getByTestId("login-submit")).toBeTruthy());

    fireEvent.changeText(screen.getByTestId("login-identifier"), "player@sportsbook.example");
    fireEvent.changeText(screen.getByTestId("login-password"), "wrong-password");
    await act(async () => {
      fireEvent.press(screen.getByTestId("login-submit"));
    });

    const error = await screen.findByTestId("login-error");
    expect(error.props.accessibilityRole).toBe("alert"); // designed state, not bare text
    // Regex: the banner concatenates its "⚠" glyph with the copy.
    expect(error).toHaveTextContent(/Wrong phone\/email or password\. Please check and try again\./);
    // The server's enumerating message is NOT surfaced.
    expect(error).not.toHaveTextContent(/Incorrect password/);
  });

  it("submit stays disabled on an empty form (an empty field 400s as VALIDATION_ERROR too)", async () => {
    renderScreen(<LoginScreen />);
    const submit = await screen.findByTestId("login-submit");

    expect(submit.props.accessibilityState?.disabled).toBe(true);

    fireEvent.changeText(screen.getByTestId("login-identifier"), "+254712345678");
    fireEvent.changeText(screen.getByTestId("login-password"), "hunter2");

    await waitFor(() =>
      expect(screen.getByTestId("login-submit").props.accessibilityState?.disabled).toBe(false)
    );
  });
});
