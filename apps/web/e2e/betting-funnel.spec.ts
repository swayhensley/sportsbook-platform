import { test, expect, type Page, type Locator } from "@playwright/test";

// ── Shared helpers ────────────────────────────────────────────────────────────

/** Generate a unique 6-digit random suffix for phone/email uniqueness. */
function rand6(): string {
  return Math.floor(Math.random() * 1_000_000)
    .toString()
    .padStart(6, "0");
}

/**
 * Register a fresh user and log them in via the UI.
 * Returns the phone digits (without +254 prefix) and suffix.
 */
async function registerAndLogin(
  page: Page,
  opts: { phonePrefix?: string; firstName?: string } = {}
) {
  const suffix = rand6();
  const phoneDigits = `${opts.phonePrefix ?? "722"}${suffix}`;
  const password = "Password123!";

  // 1. Register — drive the real registration-OTP gate (otpCode is required).
  await page.goto("/auth/register");
  await page.fill("#reg-phone", phoneDigits);
  await page.fill("#reg-first-name", opts.firstName ?? "E2EUser");
  await page.fill("#reg-last-name", "Test");
  await page.fill("#reg-dob", "1995-01-01");
  await page.fill("#reg-pw", password);

  // Send the OTP, waiting for the API to record it (via the FakeSmsProvider).
  const otpSent = page.waitForResponse(
    (res) => res.url().includes("/auth/otp/send") && res.request().method() === "POST"
  );
  await page.click('button:has-text("Send Code")');
  await otpSent;

  // Read the code back through the TEST-ONLY peek route (mounted only in
  // test/e2e; provably absent in production — see otp-test-route.guard.test.ts).
  const peek = await page.request.get(
    `http://localhost:4000/__test__/last-otp/${phoneDigits}`
  );
  if (!peek.ok()) {
    throw new Error(`OTP peek failed: ${peek.status()} ${await peek.text()}`);
  }
  const { code } = (await peek.json()) as { code: string };
  await page.fill("#reg-otp", code);

  await page.check("#reg-age");
  await page.click('button[type="submit"]');

  // Wait for redirect to /auth/register/confirmed
  await expect(page).toHaveURL(/\/auth\/register\/confirmed/);

  // 2. Log in. The confirmation screen is an OTP phone-verification gate, but
  //    login does not require a verified phone (auth.service.login checks account
  //    status + password only), and that screen's own "Log In Now" link simply
  //    points to the login page with the identifier pre-filled. Go there directly.
  await page.goto(`/auth/login?identifier=${encodeURIComponent(`0${phoneDigits}`)}`);
  await expect(page).toHaveURL(/\/auth\/login/);

  // 3. Fill password (identifier is pre-filled from query string) and submit
  await page.fill("#login-pw", password);
  await page.click('button[type="submit"]');

  // 4. Expect redirect to home page
  await expect(page).toHaveURL("/");

  return { phoneDigits, suffix, password };
}

/**
 * The desktop layout renders TWO <BetSlip> instances (desktop sidebar +
 * mobile drawer). All betslip locators are scoped to the visible desktop
 * sidebar (hidden lg:block) to avoid strict-mode "2 elements" violations.
 */
function betslip(page: Page): {
  stakeInput: Locator;
  placeBetBtn: Locator;
  insufficientFunds: Locator;
  oddsWarning: (id?: string) => Locator;
  acceptOdds: (id?: string) => Locator;
  suspendedWarning: (id?: string) => Locator;
} {
  // The desktop betslip is the first visible one (inside div.hidden.lg\:block)
  const panel = page.locator('[data-testid="stake-amount-input"]').first().locator("..");
  return {
    stakeInput: page.locator('[data-testid="stake-amount-input"]').first(),
    placeBetBtn: page.locator('[data-testid="place-bet-button"]').first(),
    insufficientFunds: page.locator('[data-testid="insufficient-funds-warning"]').first(),
    oddsWarning: (id?: string) =>
      id
        ? page.locator(`[data-testid="odds-warning-${id}"]`).first()
        : page.locator('[data-testid^="odds-warning-"]').first(),
    acceptOdds: (id?: string) =>
      id
        ? page.locator(`[data-testid="accept-odds-${id}"]`).first()
        : page.locator('[data-testid^="accept-odds-"]').first(),
    suspendedWarning: (id?: string) =>
      id
        ? page.locator(`[data-testid="suspended-warning-${id}"]`).first()
        : page.locator('[data-testid^="suspended-warning-"]').first(),
  };
}

// ── Test Suite ────────────────────────────────────────────────────────────────

test.describe("Sports First Betting Funnel", () => {
  test("Happy Path: Register -> Deposit -> Place Bet -> Confirm", async ({
    page,
  }) => {
    const { phoneDigits, suffix } = await registerAndLogin(page);

    // ── 3. Deposit via M-Pesa (fully mocked at browser level) ────────────────
    const mockCheckoutId = `ws_CO_${suffix}`;

    // Mock: POST /api/v1/payments/mpesa → returns a fake checkout ID
    await page.route("**/api/v1/payments/mpesa", async (route, req) => {
      if (req.method() === "POST") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            checkoutRequestId: mockCheckoutId,
            message: "Check your phone to complete the payment",
          }),
        });
      } else {
        await route.continue();
      }
    });

    // Mock: GET /api/v1/payments/mpesa/:checkoutId → COMPLETED immediately
    await page.route(
      `**/api/v1/payments/mpesa/${mockCheckoutId}`,
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            status: "COMPLETED",
            amount: 500,
          }),
        });
      }
    );

    // Mock: GET /api/v1/wallets/balance → reflect the deposit
    await page.route("**/api/v1/wallets/balance", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            availableAmount: "500.00",
            reservedAmount: "0.00",
          },
        }),
      });
    });

    // Navigate to wallet & submit deposit
    await page.goto("/account/wallet");
    await page.fill("#custom-deposit", "500");
    await page.fill("#deposit-phone", `0${phoneDigits}`);
    await page.click('button:has-text("Deposit via M-Pesa")');

    // The wallet UI should show the deposit confirmation state
    await expect(
      page.locator("h3:has-text('Deposit Confirmed')")
    ).toBeVisible({ timeout: 15_000 });

    // ── 4. Select match & add to betslip ─────────────────────────────────────
    await page.goto("/");
    await page.unrouteAll({ behavior: "wait" });

    const oddsButton = page
      .locator('button[data-testid^="odds-button-"]:visible')
      .first();
    await expect(oddsButton).toBeVisible();
    const oddsText = (await oddsButton.innerText()).trim();
    await oddsButton.click();

    // 5. Enter stake in the betslip sidebar (use .first() — 2 BetSlips in DOM)
    const slip = betslip(page);
    await expect(slip.stakeInput).toBeVisible();
    await slip.stakeInput.fill("100");

    // Mock: POST /api/v1/bets/place → return a mock bet receipt
    const mockBetId = `bet_${suffix}`;
    await page.route("**/api/v1/bets/place", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            betSlipId: mockBetId,
            potentialPayout: "200.00",
          },
        }),
      });
    });

    // Mock the pre-submit odds freshness check (no drift)
    await page.route("**/api/v1/odds/selection/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { compiledOdds: oddsText },
        }),
      });
    });

    await expect(slip.placeBetBtn).toBeEnabled();
    await slip.placeBetBtn.click();

    // 6. BetSlip shows inline receipt (not a page redirect)
    await expect(
      page.locator("text=Bet Placed Successfully!")
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.locator(`text=Receipt ID: ${mockBetId}`)
    ).toBeVisible();
  });

  test("Validation Error: Insufficient funds warning", async ({ page }) => {
    await registerAndLogin(page, {
      phonePrefix: "711",
      firstName: "Empty",
    });

    // Add match to betslip
    const oddsBtn = page
      .locator('button[data-testid^="odds-button-"]:visible')
      .first();
    await expect(oddsBtn).toBeVisible();
    const oddsText = (await oddsBtn.innerText()).trim();
    await oddsBtn.click();

    // Fill stake (scoped to desktop betslip)
    const slip = betslip(page);
    await expect(slip.stakeInput).toBeVisible();
    await slip.stakeInput.fill("100");

    // Mock the pre-submit odds freshness check (no drift)
    await page.route("**/api/v1/odds/selection/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { compiledOdds: oddsText },
        }),
      });
    });

    // Mock: POST /api/v1/bets/place → return INSUFFICIENT_FUNDS error
    await page.route("**/api/v1/bets/place", async (route) => {
      await route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: {
            code: "INSUFFICIENT_FUNDS",
            message: "Insufficient balance to place bet",
            details: { balance: 0 },
          },
        }),
      });
    });

    await expect(slip.placeBetBtn).toBeEnabled();
    await slip.placeBetBtn.click();

    // Assert insufficient funds warning
    await expect(slip.insufficientFunds).toBeVisible({ timeout: 15_000 });
  });

  test("Odds Change Warning: odds drift triggers warning prompt", async ({
    page,
  }) => {
    await registerAndLogin(page, {
      phonePrefix: "733",
      firstName: "OddsTest",
    });

    const oddsBtn = page
      .locator('button[data-testid^="odds-button-"]:visible')
      .first();
    await expect(oddsBtn).toBeVisible();
    await oddsBtn.click();

    const slip = betslip(page);
    await expect(slip.stakeInput).toBeVisible();
    await slip.stakeInput.fill("50");

    // Intercept odds freshness check to return drifted price (drift > 0.01)
    await page.route("**/api/v1/odds/selection/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { compiledOdds: "99.99" },
        }),
      });
    });

    // Click Place Bet — should trigger odds drift detection in usePlaceBet
    await expect(slip.placeBetBtn).toBeEnabled();
    await slip.placeBetBtn.click();

    // Odds warning should appear in betslip
    const oddsWarning = slip.oddsWarning();
    await expect(oddsWarning).toBeVisible({ timeout: 15_000 });
    await expect(oddsWarning).toContainText("Odds changed");

    // Accept button should dismiss the warning
    const acceptBtn = slip.acceptOdds();
    await expect(acceptBtn).toBeVisible();
    await acceptBtn.click();

    await expect(oddsWarning).not.toBeVisible({ timeout: 10_000 });
  });

  test("Suspended Market: suspended selection shows warning", async ({
    page,
  }) => {
    await registerAndLogin(page, {
      phonePrefix: "744",
      firstName: "SuspTest",
    });

    const oddsBtn = page
      .locator('button[data-testid^="odds-button-"]:visible')
      .first();
    await expect(oddsBtn).toBeVisible();
    const oddsText = (await oddsBtn.innerText()).trim();
    await oddsBtn.click();

    const slip = betslip(page);
    await expect(slip.stakeInput).toBeVisible();
    await slip.stakeInput.fill("50");

    // Let odds freshness check pass normally (no drift)
    await page.route("**/api/v1/odds/selection/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { compiledOdds: oddsText },
        }),
      });
    });

    // Intercept /bets/place to return MARKET_SUSPENDED with the actual selection ID
    await page.route("**/api/v1/bets/place", async (route, request) => {
      const payload = JSON.parse(request.postData() || "{}");
      const selectionId = payload.selections?.[0]?.selectionId || "unknown";
      await route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: {
            code: "MARKET_SUSPENDED",
            message: "This market is currently suspended",
            details: { selectionId },
          },
        }),
      });
    });

    await expect(slip.placeBetBtn).toBeEnabled();
    await slip.placeBetBtn.click();

    // Suspended warning should appear
    const suspWarning = slip.suspendedWarning();
    await expect(suspWarning).toBeVisible({ timeout: 15_000 });
    await expect(suspWarning).toContainText("suspended");
  });
});
