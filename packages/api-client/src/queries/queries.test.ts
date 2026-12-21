import { describe, it, expect, vi } from "vitest";
import { createApiClient } from "../transport/client.js";
import type { ApiClient } from "../transport/config.js";
import { fetchWalletBalance, fetchWalletTransactions } from "./wallet.js";
import { fetchBonusGrant } from "./bonus.js";
import { fetchSportsCatalog } from "./catalog.js";
import { placeBet, PlacementError, mapPlacementRejection, GENERIC_REJECTION } from "./bets.js";
import { initiateDeposit, fetchDepositStatus } from "./deposit.js";
import { requestWithdrawal, fetchWithdrawalStatus } from "./withdrawal.js";
import { fetchSportOdds } from "./odds.js";
import { fetchPlayerBets, fetchBetDetail } from "./bet-history.js";
import { fetchProfile } from "./profile.js";
import { ApiClientError } from "../transport/errors.js";

function clientReturning(body: unknown, status = 200): ApiClient {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  );
  return createApiClient({
    resolveBaseUrl: () => "http://localhost/api/v1",
    fetch: fetchMock as unknown as typeof fetch,
  });
}

describe("Zod boundary parsing", () => {
  it("parses a valid wallet balance", async () => {
    const client = clientReturning({
      success: true,
      data: { availableAmount: "100.00", reservedAmount: "0.00", bonusAmount: "50.00", currency: "KES" },
    });
    await expect(fetchWalletBalance(client)).resolves.toMatchObject({ bonusAmount: "50.00" });
  });

  it("REJECTS a wallet balance missing bonusAmount (shape drift fails loud)", async () => {
    const client = clientReturning({
      success: true,
      data: { availableAmount: "100.00", reservedAmount: "0.00", currency: "KES" },
    });
    await expect(fetchWalletBalance(client)).rejects.toThrow();
  });

  it("returns null bonus grant when data is null, parses when present", async () => {
    await expect(fetchBonusGrant(clientReturning({ success: true, data: null }))).resolves.toBeNull();
    const grant = {
      status: "ACTIVE",
      amount: "100.00",
      wageringProgress: "0.00",
      wageringRequired: "500.00",
      minOdds: "1.50",
      expiresAt: null,
    };
    await expect(fetchBonusGrant(clientReturning({ success: true, data: grant }))).resolves.toMatchObject({
      status: "ACTIVE",
    });
  });

  it("REJECTS a bonus grant with an unknown status", async () => {
    const client = clientReturning({
      success: true,
      data: {
        status: "NONSENSE",
        amount: "1",
        wageringProgress: "0",
        wageringRequired: "1",
        minOdds: "1",
        expiresAt: null,
      },
    });
    await expect(fetchBonusGrant(client)).rejects.toThrow();
  });

  it("reads the sports catalog from the { sports } envelope", async () => {
    const client = clientReturning({
      success: true,
      sports: [{ id: "1", name: "Football", slug: "football", displayOrder: 1, isActive: true }],
    });
    await expect(fetchSportsCatalog(client)).resolves.toHaveLength(1);
  });
});

describe("M-Pesa deposit", () => {
  it("validates against the shared schema then parses the initiate response", async () => {
    const client = clientReturning({ success: true, checkoutRequestId: "ws_CO_1", message: "sent" }, 202);
    await expect(initiateDeposit(client, { amount: 500, phone: "0712345678" })).resolves.toEqual({
      checkoutRequestId: "ws_CO_1",
      message: "sent",
    });
  });

  it("REJECTS a below-floor amount before any network call (shared money rule)", async () => {
    const fetchMock = vi.fn();
    const client = createApiClient({
      resolveBaseUrl: () => "http://localhost/api/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(initiateDeposit(client, { amount: 50, phone: "0712345678" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces DEPOSITS_PAUSED (503) as a typed ApiClientError", async () => {
    const client = clientReturning({ success: false, error: "paused", code: "DEPOSITS_PAUSED" }, 503);
    const err = await initiateDeposit(client, { amount: 500, phone: "0712345678" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect((err as ApiClientError).code).toBe("DEPOSITS_PAUSED");
  });

  it("surfaces APP_UPGRADE_REQUIRED (426) with details", async () => {
    const client = clientReturning(
      { success: false, error: "update", code: "APP_UPGRADE_REQUIRED", details: { minVersion: "2.0.0", downloadUrl: "https://x/app" } },
      426
    );
    const err = await initiateDeposit(client, { amount: 500, phone: "0712345678" }).catch((e: unknown) => e);
    expect((err as ApiClientError).status).toBe(426);
    expect((err as ApiClientError).details).toMatchObject({ minVersion: "2.0.0" });
  });

  it("parses a status poll, and REJECTS an unknown status (shape drift fails loud)", async () => {
    await expect(fetchDepositStatus(clientReturning({ success: true, status: "PENDING", amount: 0 }), "ws_CO_1")).resolves.toEqual({
      status: "PENDING",
      amount: 0,
    });
    await expect(
      fetchDepositStatus(clientReturning({ success: true, status: "MYSTERY", amount: 0 }), "ws_CO_1")
    ).rejects.toThrow();
  });

  it("parses the transactions list and defaults empty data to []", async () => {
    const rows = [
      { id: "t1", type: "DEPOSIT", status: "POSTED", amount: "500.00", currency: "KES", balanceBefore: "0.00", balanceAfter: "500.00", reference: "ref", createdAt: "2026-07-10T00:00:00.000Z" },
    ];
    await expect(fetchWalletTransactions(clientReturning({ success: true, data: rows }))).resolves.toHaveLength(1);
    await expect(fetchWalletTransactions(clientReturning({ success: true }))).resolves.toEqual([]);
  });
});

describe("odds feed", () => {
  const match = {
    id: "m1", sportKey: "soccer_epl", sportTitle: "EPL", homeTeam: "Arsenal", awayTeam: "Chelsea",
    commenceTime: "2026-07-12T00:00:00.000Z", isLive: false,
    odds: { home: "2.10", homeSelectionId: "s-h", draw: "3.25", drawSelectionId: "s-d", away: "3.40", awaySelectionId: "s-a" },
    bookmakerCount: 5, homeScore: null, awayScore: null,
  };

  it("parses matches from the { matches } envelope", async () => {
    await expect(fetchSportOdds(clientReturning({ matches: [match] }), "soccer_epl")).resolves.toMatchObject([
      { id: "m1", odds: { home: "2.10", draw: "3.25" } },
    ]);
  });

  it("tolerates a null draw (2-way market) and empty feed", async () => {
    const twoWay = { ...match, odds: { ...match.odds, draw: null, drawSelectionId: undefined } };
    await expect(fetchSportOdds(clientReturning({ matches: [twoWay] }), "tennis_atp")).resolves.toHaveLength(1);
    await expect(fetchSportOdds(clientReturning({ matches: [] }), "x")).resolves.toEqual([]);
  });

  it("REJECTS a match with a non-string odds figure (shape drift fails loud)", async () => {
    const bad = { ...match, odds: { ...match.odds, home: 2.1 } };
    await expect(fetchSportOdds(clientReturning({ matches: [bad] }), "x")).rejects.toThrow();
  });
});

describe("bet placement", () => {
  it("parses the FLAT success envelope (no data wrapper) into the server's numbers", async () => {
    const client = clientReturning({
      success: true,
      betSlipId: "bs-1",
      status: "ACCEPTED",
      stakeAmount: "100.00",
      totalOdds: "2.1000",
      potentialPayout: "210.00",
      acceptedAt: "2026-07-11T00:00:00.000Z",
    });
    await expect(
      placeBet(client, { type: "SINGLE", stakeAmount: "100.00", selections: [], idempotencyKey: "k" })
    ).resolves.toMatchObject({ betSlipId: "bs-1", potentialPayout: "210.00" });
  });

  it("REJECTS a placement body missing potentialPayout (shape drift fails loud)", async () => {
    const client = clientReturning({ success: true, betSlipId: "bs-1", status: "ACCEPTED", stakeAmount: "100.00", totalOdds: "2.10", acceptedAt: "x" });
    await expect(
      placeBet(client, { type: "SINGLE", stakeAmount: "100.00", selections: [], idempotencyKey: "k" })
    ).rejects.toThrow();
  });

  it("maps a transport error to a PlacementError carrying code + details", async () => {
    const client = clientReturning(
      { error: { code: "BONUS_STAKE_EXCEEDS", message: "no", details: { stake: "400.00", bonusBalance: "300.00" } } },
      422
    );
    const err = await placeBet(client, {
      type: "SINGLE",
      stakeAmount: "400.00",
      selections: [],
      idempotencyKey: "k",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PlacementError);
    const placementErr = err as PlacementError;
    expect(placementErr.code).toBe("BONUS_STAKE_EXCEEDS");
    expect(placementErr.details).toEqual({ stake: "400.00", bonusBalance: "300.00" });
  });
});

describe("bet history (My Bets)", () => {
  const leg = {
    id: "l1", status: "WON", odds: "2.10", selectionName: "Brazil",
    marketName: "Match Winner", eventName: "Brazil v Argentina", result: "2-1",
  };
  const slip = {
    id: "bs-1", type: "SINGLE", status: "WON", stakeAmount: "100.00", totalOdds: "2.1000",
    potentialPayout: "210.00", settledPayout: "210.00", currency: "KES", legs: [leg],
    acceptedAt: "2026-07-11T00:00:00.000Z", settledAt: "2026-07-11T01:00:00.000Z",
    createdAt: "2026-07-11T00:00:00.000Z", metadata: null,
  };

  it("parses the { bets } list envelope", async () => {
    await expect(fetchPlayerBets(clientReturning({ success: true, bets: [slip] }), { page: 1, limit: 20 })).resolves.toMatchObject([
      { id: "bs-1", status: "WON", settledPayout: "210.00" },
    ]);
  });

  it("tolerates a null/absent metadata and an empty list", async () => {
    const noMeta = { ...slip };
    delete (noMeta as { metadata?: unknown }).metadata;
    await expect(fetchPlayerBets(clientReturning({ success: true, bets: [noMeta] }), { page: 1, limit: 20 })).resolves.toHaveLength(1);
    await expect(fetchPlayerBets(clientReturning({ success: true, bets: [] }), { page: 1, limit: 20 })).resolves.toEqual([]);
  });

  it("REJECTS a slip with an unknown status (shape drift fails loud)", async () => {
    const bad = { ...slip, status: "MYSTERY" };
    await expect(fetchPlayerBets(clientReturning({ success: true, bets: [bad] }), { page: 1, limit: 20 })).rejects.toThrow();
  });

  it("REJECTS a leg with an unknown outcome status", async () => {
    const bad = { ...slip, legs: [{ ...leg, status: "MAYBE" }] };
    await expect(fetchPlayerBets(clientReturning({ success: true, bets: [bad] }), { page: 1, limit: 20 })).rejects.toThrow();
  });

  it("parses the { bet } detail envelope with its legs", async () => {
    await expect(fetchBetDetail(clientReturning({ success: true, bet: slip }), "bs-1")).resolves.toMatchObject({
      id: "bs-1",
      legs: [{ id: "l1", result: "2-1" }],
    });
  });
});

describe("account profile (GET /auth/me)", () => {
  const user = {
    id: "u-1", publicId: "PUB-1", phone: "+254712345678", email: null,
    role: "PLAYER", status: "ACTIVE", verificationStatus: "PENDING",
    profile: { firstName: "Amina", lastName: "Otieno", country: "KE", currency: "KES" },
    lastLoginAt: null, createdAt: "2026-01-15T00:00:00.000Z",
  };

  it("parses the { data } envelope into the user (profile + KYC status)", async () => {
    await expect(fetchProfile(clientReturning({ success: true, data: user }))).resolves.toMatchObject({
      phone: "+254712345678",
      verificationStatus: "PENDING",
      profile: { firstName: "Amina" },
    });
  });

  it("tolerates a null profile", async () => {
    await expect(fetchProfile(clientReturning({ success: true, data: { ...user, profile: null } }))).resolves.toMatchObject({
      profile: null,
    });
  });

  it("REJECTS an unknown verificationStatus (shape drift fails loud)", async () => {
    await expect(fetchProfile(clientReturning({ success: true, data: { ...user, verificationStatus: "MAYBE" } }))).rejects.toThrow();
  });
});

describe("mapPlacementRejection", () => {
  it("interpolates authoritative details", () => {
    expect(mapPlacementRejection("BONUS_STAKE_EXCEEDS", { stake: "400.00", bonusBalance: "300.00" })).toBe(
      "Your stake of KES 400.00 exceeds your bonus balance of KES 300.00. Stake within your bonus — it's used before cash."
    );
  });

  it("uses the client-state fallback only when details are absent", () => {
    const copy = mapPlacementRejection("BONUS_STAKE_EXCEEDS", undefined, { bonusBalance: "300.00" });
    expect(copy).toContain("bonus balance of KES 300.00");
    expect(copy).toContain("Your stake of KES —");
  });

  it("prefers details over the fallback", () => {
    const copy = mapPlacementRejection("BONUS_STAKE_EXCEEDS", { stake: "400.00", bonusBalance: "300.00" }, { bonusBalance: "999.99" });
    expect(copy).not.toContain("999.99");
  });

  it("falls back to the safe generic for unmapped codes", () => {
    expect(mapPlacementRejection("WHATEVER", {})).toBe(GENERIC_REJECTION);
  });
});

describe("withdrawal (B2C) — Zod boundary", () => {
  it("parses a 202 request acknowledgement", async () => {
    const client = clientReturning({ success: true, withdrawalId: "wd_1", message: "Withdrawal requested" }, 202);
    await expect(
      requestWithdrawal(client, { amount: 500, phone: "+254712345678" })
    ).resolves.toEqual({ withdrawalId: "wd_1", message: "Withdrawal requested" });
  });

  it("enforces the SHARED money rule before any network call (KES 100 floor)", async () => {
    const client = clientReturning({ success: true, withdrawalId: "wd_1", message: "ok" }, 202);
    await expect(requestWithdrawal(client, { amount: 50, phone: "+254712345678" })).rejects.toThrow();
  });

  it("normalises the payout number the way the server does (07… → 2547…)", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, withdrawalId: "wd_1", message: "ok" }), {
        status: 202,
        headers: { "content-type": "application/json" },
      })
    );
    const client = createApiClient({
      resolveBaseUrl: () => "http://localhost/api/v1",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await requestWithdrawal(client, { amount: 500, phone: "0712345678" });
    const [, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0] ?? ["", {}];
    expect(JSON.parse(String(init.body))).toMatchObject({ phone: "254712345678", amount: 500 });
  });

  it("parses each status the API actually serves", async () => {
    for (const status of ["PENDING", "COMPLETED", "FAILED"] as const) {
      const client = clientReturning({ success: true, status, amount: 500 });
      await expect(fetchWithdrawalStatus(client, "wd_1")).resolves.toEqual({ status, amount: 500 });
    }
  });

  it("REJECTS a status the API does not model (drift fails loud, never renders)", async () => {
    const client = clientReturning({ success: true, status: "REVERSED", amount: 500 });
    await expect(fetchWithdrawalStatus(client, "wd_1")).rejects.toThrow();
  });
});
