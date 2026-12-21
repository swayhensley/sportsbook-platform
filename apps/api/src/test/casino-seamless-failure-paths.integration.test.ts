/**
 * Casino seamless-wallet failure paths — the branches casino.test.ts never walks
 * (real Postgres; every money assertion reads the wallet and the ledger).
 *
 * casino.service.ts is on a LIVE money path: `palaceWebhooksRoutes` is mounted at
 * index.ts:166 (the generic `casinoWebhooksRoutes` is still commented out), and the
 * seamless webhook calls walletService.debit/credit directly. It is now under the
 * c8 100%-branch money gate.
 *
 * Catalog / detail
 *   CS-1  getGameDetail returns a game
 *   CS-2  getGameDetail on an unknown slug → NotFoundError
 *   CS-3  getGameDetail seeds the "100-super-hot" magic slug (evolution provider present)
 *   CS-4  ... and falls back to any provider when "evolution" is absent
 *   CS-5  ... and 404s when NO provider exists at all
 *   CS-6  category icons for every CasinoGameType + the label fallback
 *
 * launchGame
 *   CS-7  unknown slug → NotFoundError
 *   CS-8  inactive game → ValidationError
 *   CS-9  a non-Palace game is upgraded to its Palace equivalent
 *   CS-10 Palace launch with no wallet → ValidationError
 *   CS-11 Palace launch below PALACE_MIN_SESSION_DEPOSIT → ValidationError (env + default: CB-5)
 *   CS-12 Palace user provisioning fails → ValidationError, no session left ACTIVE
 *   CS-13 Palace launchGame fails → session is CLOSED, ValidationError
 *   CS-14 non-numeric palace-* slug → provider_id falls back to 1; CORS_ORIGIN both sides (CB-5)
 *   CS-15 mock launcher: NODE_ENV=production and the CORS_ALLOWED_ORIGINS default (CB-5)
 *
 * endPalaceSession
 *   CS-16 unknown / other user's session → NotFoundError; already-CLOSED → 0; ACTIVE → closed
 *
 * Seamless webhook
 *   CS-17 negative amount → ValidationError
 *   CS-18 unknown session → ValidationError
 *   CS-19 session owned by another user → UnauthorizedError
 *   CS-20 OVERDRAFT: debit above balance → InsufficientFundsError, the WHOLE webhook rolls back
 *   CS-21 credit on a round that never had a debit creates the round (stake 0, WON)
 *   CS-22 losing spin (credit amount 0) → round LOST, no ledger entry
 *   CS-23 rollback of a WIN → the win is debited back
 *   CS-24 replayed webhook whose payer has no wallet → balance reported as 0.00
 *   CS-25 the in-transaction idempotency re-check (the read-your-write race)
 *   CS-26 IDEMPOTENCY FENCE: a replay posts exactly one ledger entry — the fence is the
 *         DB unique key, and this path touches Redis nowhere (see the DoD findings)
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@repo/db";
import {
  ValidationError,
  NotFoundError,
  UnauthorizedError,
  InsufficientFundsError,
  GAME_CATEGORY_MAP,
} from "@repo/shared";
import { CasinoService } from "../services/casino.service.js";
import { WalletService } from "../services/wallet.service.js";
import { AuthService } from "../services/auth.service.js";
import type { CasinoRepository } from "../repositories/casino.repository.js";

// ── Palace transport stub ─────────────────────────────────────────────────────

type PalaceMode = "ok" | "create-user-fails" | "launch-fails";

interface PalaceCall {
  path: string;
  body: Record<string, unknown>;
}

const palace = {
  mode: "ok" as PalaceMode,
  calls: [] as PalaceCall[],
  reset(mode: PalaceMode = "ok") {
    this.mode = mode;
    this.calls = [];
  },
  lastBody(pathFragment: string): Record<string, unknown> {
    const call = [...this.calls].reverse().find((c) => c.path.includes(pathFragment));
    assert.ok(call, `expected a Palace call to ${pathFragment}`);
    return call.body;
  },
};

const jsonResponse = (code: number, data: unknown) =>
  new Response(JSON.stringify({ code, message: code === 0 ? "OK" : "ERROR", data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

test("Casino seamless-wallet failure paths (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const casinoService = new CasinoService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");

  let nextUserCode = Number(`9${rand}`) * 10;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (!u.includes("/v4/")) {
      // Not a Palace call — let anything else through untouched.
      return originalFetch(url as never, init as never);
    }
    palace.calls.push({ path: u, body: JSON.parse(String(init?.body ?? "{}")) });

    if (u.includes("v4/user/create")) {
      if (palace.mode === "create-user-fails") return jsonResponse(1, null);
      // palaceUserCode is @unique — every provisioned player needs a distinct code.
      nextUserCode += 1;
      return jsonResponse(0, { user_code: nextUserCode });
    }
    if (u.includes("v4/game/game-url")) {
      if (palace.mode === "launch-fails") return jsonResponse(1, null);
      return jsonResponse(0, { game_url: `https://palace.example/play/${rand}` });
    }
    return jsonResponse(0, {});
  }) as typeof fetch;

  // ── Fixtures ────────────────────────────────────────────────────────────────

  const userIds: string[] = [];
  const register = async (tag: string) => {
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone: `074${userIds.length}${rand}`,
      password: "Casino123!",
      email: `cs_${tag}_${rand}@sportsbook.example`,
      firstName: "Casino",
      lastName: "Cover",
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  };

  const providerIds: string[] = [];
  const gameIds: string[] = [];

  /** Seeds a provider. A provider that already existed is NOT tracked for deletion —
   *  this suite must never remove catalogue rows it did not create. */
  const seedProvider = async (slug: string, name: string) => {
    const existing = await prisma.provider.findFirst({ where: { slug } });
    if (existing) return existing;
    const p = await prisma.provider.create({
      data: { name, slug, type: "CASINO", status: "ACTIVE" },
    });
    providerIds.push(p.id);
    return p;
  };

  const seedGame = async (opts: {
    slug: string;
    providerId: string;
    type: "SLOT" | "CRASH" | "LIVE" | "TABLE" | "VIRTUAL";
    isActive?: boolean;
    externalId?: string;
  }) => {
    const g = await prisma.casinoGame.upsert({
      where: { slug: opts.slug },
      update: {
        type: opts.type,
        isActive: opts.isActive ?? true,
        providerId: opts.providerId,
        externalId: opts.externalId ?? opts.slug,
      },
      create: {
        name: opts.slug,
        slug: opts.slug,
        type: opts.type,
        isActive: opts.isActive ?? true,
        providerId: opts.providerId,
        externalId: opts.externalId ?? opts.slug,
      },
    });
    gameIds.push(g.id);
    return g;
  };

  const magicSlugs = ["100-super-hot", "3-carts-of-gold"];
  const dropMagicGames = async () => {
    await prisma.gameSession.deleteMany({ where: { game: { slug: { in: magicSlugs } } } });
    await prisma.casinoGame.deleteMany({ where: { slug: { in: magicSlugs } } });
  };

  t.after(async () => {
    globalThis.fetch = originalFetch;
    try {
      await dropMagicGames();
      for (const userId of userIds) {
        await prisma.gameTransaction.deleteMany({ where: { wallet: { userId } } });
        await prisma.gameRound.deleteMany({ where: { userId } });
        await prisma.gameSession.deleteMany({ where: { userId } });
        await prisma.ledgerEntry.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      }
      await prisma.gameSession.deleteMany({ where: { gameId: { in: gameIds } } });
      await prisma.casinoGame.deleteMany({ where: { id: { in: gameIds } } });
      await prisma.provider.deleteMany({ where: { id: { in: providerIds } } });
    } catch (err) {
      console.error("[cs cleanup]", err);
    }
  });

  // Shared fixtures
  const player = await register("player");
  await walletService.credit({
    userId: player,
    amount: 1000,
    type: "DEPOSIT",
    idempotencyKey: `cs_seed_${rand}`,
    reference: "CS_FUNDING",
  });

  const plainProvider = await seedProvider(`cs-prov-${rand}`, "Coverage Provider");
  const slotGame = await seedGame({ slug: `cs-slot-${rand}`, providerId: plainProvider.id, type: "SLOT" });

  const balanceOf = async (id: string) =>
    Number((await walletService.getBalance(id)).availableAmount);

  const openSession = async (userId: string, gameId: string) =>
    prisma.gameSession.create({
      data: { userId, gameId, status: "ACTIVE", ipAddress: "127.0.0.1", userAgent: "node-test" },
    });

  // ── CS-1 / CS-2 ─────────────────────────────────────────────────────────────
  await t.test("CS-1: getGameDetail returns the game", async () => {
    const detail = await casinoService.getGameDetail(slotGame.slug);
    assert.equal(detail.slug, slotGame.slug);
    assert.equal(detail.providerSlug, plainProvider.slug);
  });

  await t.test("CS-2: getGameDetail on an unknown slug → NotFoundError", async () => {
    await assert.rejects(
      () => casinoService.getGameDetail(`no-such-game-${rand}`),
      (err: unknown) => err instanceof NotFoundError
    );
  });

  // ── CS-3 / CS-4 / CS-5 — the magic-slug self-seeding read path ───────────────
  // NOTE: getGameDetail WRITES on a read path for two hardcoded slugs. That is a
  // pre-existing anti-pattern (tracked separately); these tests pin the behaviour
  // as it stands — they do not endorse it.
  await t.test("CS-3: getGameDetail self-seeds \"100-super-hot\" under the evolution provider", async () => {
    await dropMagicGames();
    const evolution = await seedProvider("evolution", "Evolution");

    const detail = await casinoService.getGameDetail("100-super-hot");
    assert.equal(detail.name, "100 Super Hot");
    assert.equal(detail.providerSlug, "evolution");

    const row = await prisma.casinoGame.findUniqueOrThrow({ where: { slug: "100-super-hot" } });
    assert.equal(row.providerId, evolution.id, "seeded under the evolution provider");
  });

  await t.test("CS-4: without an evolution provider it falls back to any provider", async () => {
    await dropMagicGames();
    const evolution = await prisma.provider.findFirst({ where: { slug: "evolution" } });
    assert.ok(evolution, "CS-3 seeded it");
    // Rename it out of the way — findFirst({slug:"evolution"}) now misses and the
    // code falls back to prisma.provider.findFirst() (any provider).
    await prisma.provider.update({ where: { id: evolution.id }, data: { slug: `evolution-parked-${rand}` } });

    try {
      const detail = await casinoService.getGameDetail("3-carts-of-gold");
      assert.equal(detail.name, "3 Carts of Gold");
      const row = await prisma.casinoGame.findUniqueOrThrow({ where: { slug: "3-carts-of-gold" } });
      assert.ok(row.providerId, "seeded under whichever provider came first");
    } finally {
      await prisma.provider.update({ where: { id: evolution.id }, data: { slug: "evolution" } });
    }
  });

  await t.test("CS-5: with NO provider in the catalogue the magic slug still 404s", async () => {
    await dropMagicGames();
    // An empty provider table cannot be produced non-destructively, so the lookup
    // itself is stubbed for the length of this assertion.
    const providerDelegate = prisma.provider as unknown as { findFirst: () => Promise<unknown> };
    const realFindFirst = providerDelegate.findFirst;
    providerDelegate.findFirst = async () => null;

    try {
      await assert.rejects(
        () => casinoService.getGameDetail("100-super-hot"),
        (err: unknown) => err instanceof NotFoundError
      );
      const row = await prisma.casinoGame.findUnique({ where: { slug: "100-super-hot" } });
      assert.equal(row, null, "nothing is seeded when there is no provider to hang it on");
    } finally {
      providerDelegate.findFirst = realFindFirst;
    }
  });

  // ── CS-6 ────────────────────────────────────────────────────────────────────
  await t.test("CS-6: every CasinoGameType gets its icon, and the label falls back", async () => {
    await seedGame({ slug: `cs-crash-${rand}`, providerId: plainProvider.id, type: "CRASH" });
    await seedGame({ slug: `cs-live-${rand}`, providerId: plainProvider.id, type: "LIVE" });
    await seedGame({ slug: `cs-table-${rand}`, providerId: plainProvider.id, type: "TABLE" });
    await seedGame({ slug: `cs-virtual-${rand}`, providerId: plainProvider.id, type: "VIRTUAL" });

    const categories = await casinoService.getCategoriesList();
    const iconOf = (type: string) => categories.find((c) => c.type === type)?.icon;
    assert.equal(iconOf("CRASH"), "💥");
    assert.equal(iconOf("LIVE"), "🎲");
    assert.equal(iconOf("TABLE"), "🃏");
    assert.equal(iconOf("VIRTUAL"), "🏇");
    assert.equal(iconOf("SLOT"), "🎰", "SLOT keeps the default icon");

    // The `GAME_CATEGORY_MAP[type] || type` fallback is unreachable through the DB —
    // the map covers every value of the Prisma enum. It only fires if the shared map
    // drifts out of sync with the schema, which is precisely what it guards, so it is
    // exercised by desynchronising the map here. (Reported as a finding.)
    const map = GAME_CATEGORY_MAP as unknown as Record<string, string>;
    const realLabel = map.SLOT as string;
    map.SLOT = "";
    try {
      const desynced = await casinoService.getCategoriesList();
      const slot = desynced.find((c) => c.type === "SLOT");
      assert.equal(slot?.label, "SLOT", "an unmapped type falls back to the raw enum value");
    } finally {
      map.SLOT = realLabel;
    }
  });

  // ── CS-7 / CS-8 ─────────────────────────────────────────────────────────────
  await t.test("CS-7: launchGame on an unknown slug → NotFoundError", async () => {
    await assert.rejects(
      () => casinoService.launchGame(player, `no-such-game-${rand}`),
      (err: unknown) => err instanceof NotFoundError
    );
  });

  await t.test("CS-8: launchGame on a disabled game → ValidationError", async () => {
    const off = await seedGame({
      slug: `cs-off-${rand}`,
      providerId: plainProvider.id,
      type: "SLOT",
      isActive: false,
    });
    await assert.rejects(
      () => casinoService.launchGame(player, off.slug),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /currently disabled/);
        return true;
      }
    );
  });

  // ── CS-27 — launchGame carries its OWN copy of the magic-slug seeding block ──
  await t.test("CS-27: launchGame self-seeds the magic slug (evolution, fallback, and no-provider)", async () => {
    palace.reset("ok");
    await seedProvider("evolution", "Evolution");

    // (a) evolution present → the game is created and launched.
    await dropMagicGames();
    const launch = await casinoService.launchGame(player, "100-super-hot");
    assert.ok(launch.sessionId, "the self-seeded game launches");
    const seeded = await prisma.casinoGame.findUniqueOrThrow({
      where: { slug: "100-super-hot" },
      include: { provider: true },
    });
    assert.equal(seeded.provider.slug, "evolution");

    // (b) evolution absent → falls back to whichever provider comes first.
    await dropMagicGames();
    const evolution = await prisma.provider.findFirstOrThrow({ where: { slug: "evolution" } });
    await prisma.provider.update({ where: { id: evolution.id }, data: { slug: `evo-parked-${rand}` } });
    try {
      const fallback = await casinoService.launchGame(player, "3-carts-of-gold");
      assert.ok(fallback.sessionId, "still launches under a fallback provider");
    } finally {
      await prisma.provider.update({ where: { id: evolution.id }, data: { slug: "evolution" } });
    }

    // (c) no provider at all → nothing is seeded and the launch 404s.
    await dropMagicGames();
    const providerDelegate = prisma.provider as unknown as { findFirst: () => Promise<unknown> };
    const realFindFirst = providerDelegate.findFirst;
    providerDelegate.findFirst = async () => null;
    try {
      await assert.rejects(
        () => casinoService.launchGame(player, "100-super-hot"),
        (err: unknown) => err instanceof NotFoundError
      );
    } finally {
      providerDelegate.findFirst = realFindFirst;
    }
  });

  // ── CS-9 ────────────────────────────────────────────────────────────────────
  await t.test("CS-9: a non-Palace game is upgraded to its Palace equivalent", async () => {
    palace.reset("ok");
    const shared = `shared-ext-${rand}`;
    const legacy = await seedGame({
      slug: `cs-legacy-${rand}`,
      providerId: plainProvider.id,
      type: "SLOT",
      externalId: shared,
    });
    // `palace-<digits>` — the numeric form the provider_id is parsed out of.
    const palaceProvider = await seedProvider(`palace-${rand}`, "Palace Numeric");
    await seedGame({
      slug: `cs-palace-twin-${rand}`,
      providerId: palaceProvider.id,
      type: "SLOT",
      externalId: shared,
    });

    const launch = await casinoService.launchGame(player, legacy.slug);

    // The Palace transport was used → the upgrade happened.
    assert.ok(launch.launchUrl.startsWith("https://palace.example/"), "launched via Palace, not the mock launcher");
    assert.equal(palace.lastBody("game-url").game_symbol, shared);
  });

  // ── CS-10 ───────────────────────────────────────────────────────────────────
  await t.test("CS-10: Palace launch for a user with no wallet → ValidationError", async () => {
    palace.reset("ok");
    const palaceProvider = await seedProvider(`palace-${rand}`, "Palace Numeric");
    const palaceGame = await seedGame({
      slug: `cs-palace-${rand}`,
      providerId: palaceProvider.id,
      type: "SLOT",
    });

    const walletless = await register("nowallet");
    await prisma.wallet.delete({ where: { userId: walletless } });

    await assert.rejects(
      () => casinoService.launchGame(walletless, palaceGame.slug),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Player wallet not found/);
        return true;
      }
    );
  });

  // ── CS-11 ───────────────────────────────────────────────────────────────────
  await t.test("CS-11: Palace launch below the minimum session balance → ValidationError (both sides of the env default)", async () => {
    palace.reset("ok");
    const palaceGame = await prisma.casinoGame.findFirstOrThrow({ where: { slug: `cs-palace-${rand}` } });
    const pauper = await register("pauper");
    await walletService.credit({
      userId: pauper,
      amount: 25,
      type: "DEPOSIT",
      idempotencyKey: `cs_pauper_${rand}`,
    });

    const realMin = process.env.PALACE_MIN_SESSION_DEPOSIT;

    // Side A — env SET: floor of 500 rejects a 25 KES wallet.
    process.env.PALACE_MIN_SESSION_DEPOSIT = "500";
    try {
      await assert.rejects(
        () => casinoService.launchGame(pauper, palaceGame.slug),
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match((err as ValidationError).message, /Minimum balance of KES 500/);
          return true;
        }
      );

      // Side B — env UNSET: the built-in default of 20 lets the same wallet through.
      delete process.env.PALACE_MIN_SESSION_DEPOSIT;
      const launch = await casinoService.launchGame(pauper, palaceGame.slug);
      assert.ok(launch.sessionId, "25 KES clears the default floor of 20");
    } finally {
      if (realMin === undefined) delete process.env.PALACE_MIN_SESSION_DEPOSIT;
      else process.env.PALACE_MIN_SESSION_DEPOSIT = realMin;
    }
  });

  // ── CS-12 ───────────────────────────────────────────────────────────────────
  await t.test("CS-12: Palace user provisioning failure → ValidationError", async () => {
    palace.reset("create-user-fails");
    const palaceGame = await prisma.casinoGame.findFirstOrThrow({ where: { slug: `cs-palace-${rand}` } });
    const fresh = await register("provfail");
    await walletService.credit({
      userId: fresh,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `cs_provfail_${rand}`,
    });

    await assert.rejects(
      () => casinoService.launchGame(fresh, palaceGame.slug),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Failed to register with casino provider/);
        return true;
      }
    );

    const user = await prisma.user.findUniqueOrThrow({ where: { id: fresh } });
    assert.equal(user.palaceUserCode, null, "no palaceUserCode is persisted when provisioning fails");
    const sessions = await prisma.gameSession.count({ where: { userId: fresh } });
    assert.equal(sessions, 0, "no session is opened when provisioning fails");
  });

  // ── CS-13 ───────────────────────────────────────────────────────────────────
  await t.test("CS-13: Palace launch failure closes the session it opened", async () => {
    palace.reset("launch-fails");
    const palaceGame = await prisma.casinoGame.findFirstOrThrow({ where: { slug: `cs-palace-${rand}` } });
    const unlucky = await register("launchfail");
    await walletService.credit({
      userId: unlucky,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `cs_launchfail_${rand}`,
    });

    await assert.rejects(
      () => casinoService.launchGame(unlucky, palaceGame.slug),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Failed to launch game/);
        return true;
      }
    );

    const session = await prisma.gameSession.findFirstOrThrow({ where: { userId: unlucky } });
    assert.equal(session.status, "CLOSED", "a failed launch must not leave an ACTIVE session behind");
    assert.ok(session.endedAt, "the closed session is stamped");
    assert.equal(await balanceOf(unlucky), 500, "a failed launch debits nothing (seamless)");
  });

  // ── CS-28 / CS-29 — failures that are NOT AppErrors ─────────────────────────
  // Both Palace catch blocks log `code`/`statusCode` with a `?? null` fallback. A
  // PalaceClient failure always carries both (it throws AppError), so the null side
  // only appears when the failure comes from something else in the same try block —
  // e.g. the database. These pin that shape.
  await t.test("CS-28: a non-AppError failure while persisting the Palace user code still 400s cleanly", async () => {
    palace.reset("ok");
    const palaceGame = await prisma.casinoGame.findFirstOrThrow({ where: { slug: `cs-palace-${rand}` } });
    const victimOfDb = await register("dbfail");
    await walletService.credit({
      userId: victimOfDb,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `cs_dbfail_${rand}`,
    });

    const userDelegate = prisma.user as unknown as { update: (args: unknown) => Promise<unknown> };
    const realUpdate = userDelegate.update;
    userDelegate.update = async () => { throw new Error("connection reset by peer"); };

    try {
      await assert.rejects(
        () => casinoService.launchGame(victimOfDb, palaceGame.slug),
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match((err as ValidationError).message, /Failed to register with casino provider/);
          return true;
        }
      );
    } finally {
      userDelegate.update = realUpdate;
    }

    const user = await prisma.user.findUniqueOrThrow({ where: { id: victimOfDb } });
    assert.equal(user.palaceUserCode, null, "the code is not persisted when the write fails");
  });

  await t.test("CS-29: a non-AppError failure after a successful Palace launch still closes the session", async () => {
    palace.reset("ok");
    const palaceGame = await prisma.casinoGame.findFirstOrThrow({ where: { slug: `cs-palace-${rand}` } });
    const unlucky = await register("postlaunch");
    await walletService.credit({
      userId: unlucky,
      amount: 500,
      type: "DEPOSIT",
      idempotencyKey: `cs_postlaunch_${rand}`,
    });

    // Palace answers fine; the follow-up write of providerSessionId is what fails.
    // The catch block must still run, and its OWN session update must succeed.
    const sessionDelegate = prisma.gameSession as unknown as { update: (args: unknown) => Promise<unknown> };
    const realUpdate = sessionDelegate.update.bind(prisma.gameSession);
    let alreadyThrown = false;
    sessionDelegate.update = async (args: unknown) => {
      if (!alreadyThrown) {
        alreadyThrown = true;
        throw new Error("write conflict");
      }
      return realUpdate(args);
    };

    try {
      await assert.rejects(
        () => casinoService.launchGame(unlucky, palaceGame.slug),
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match((err as ValidationError).message, /Failed to launch game/);
          return true;
        }
      );
    } finally {
      sessionDelegate.update = realUpdate;
    }

    const session = await prisma.gameSession.findFirstOrThrow({ where: { userId: unlucky } });
    assert.equal(session.status, "CLOSED", "the session is closed even when the failure was not a Palace error");
  });

  // ── CS-14 ───────────────────────────────────────────────────────────────────
  await t.test("CS-14: a non-numeric palace-* slug falls back to provider_id 1; CORS_ORIGIN both sides", async () => {
    palace.reset("ok");
    const oddProvider = await seedProvider(`palace-live-${rand}`, "Palace Live");
    const oddGame = await seedGame({
      slug: `cs-palace-odd-${rand}`,
      providerId: oddProvider.id,
      type: "LIVE",
    });

    const realCors = process.env.CORS_ORIGIN;

    // Side A — CORS_ORIGIN set: it is used as the return_url verbatim.
    process.env.CORS_ORIGIN = "https://staging.sportsbook.example/casino";
    try {
      await casinoService.launchGame(player, oddGame.slug);
      let body = palace.lastBody("game-url");
      assert.equal(body.provider_id, 1, "a slug that is not palace-<digits> falls back to provider 1");
      assert.equal(body.return_url, "https://staging.sportsbook.example/casino");

      // Side B — CORS_ORIGIN unset: the hardcoded production default is used.
      delete process.env.CORS_ORIGIN;
      await casinoService.launchGame(player, oddGame.slug);
      body = palace.lastBody("game-url");
      assert.equal(body.return_url, "https://sportsbook.example/casino", "the built-in return_url default");
    } finally {
      if (realCors === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = realCors;
    }
  });

  // ── CS-15 ───────────────────────────────────────────────────────────────────
  await t.test("CS-15: the mock launcher — production host and the CORS_ALLOWED_ORIGINS default", async () => {
    const realNodeEnv = process.env.NODE_ENV;
    const realOrigins = process.env.CORS_ALLOWED_ORIGINS;

    try {
      // Side A — production: the launch URL is host-relative.
      process.env.NODE_ENV = "production";
      const prodLaunch = await casinoService.launchGame(player, slotGame.slug);
      assert.ok(prodLaunch.launchUrl.startsWith("/mock-game/"), "production emits a host-relative URL");

      // Side B — non-production with CORS_ALLOWED_ORIGINS unset: the localhost default.
      process.env.NODE_ENV = "test";
      delete process.env.CORS_ALLOWED_ORIGINS;
      const defaultLaunch = await casinoService.launchGame(player, slotGame.slug);
      assert.ok(
        defaultLaunch.launchUrl.startsWith("http://localhost:3000/mock-game/"),
        "the built-in localhost default is used when CORS_ALLOWED_ORIGINS is unset"
      );

      // Side C — non-production with it set: that origin is used.
      process.env.CORS_ALLOWED_ORIGINS = "https://web.sportsbook.example";
      const setLaunch = await casinoService.launchGame(player, slotGame.slug);
      assert.ok(setLaunch.launchUrl.startsWith("https://web.sportsbook.example/mock-game/"));
    } finally {
      process.env.NODE_ENV = realNodeEnv;
      if (realOrigins === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
      else process.env.CORS_ALLOWED_ORIGINS = realOrigins;
    }
  });

  // ── CS-16 ───────────────────────────────────────────────────────────────────
  await t.test("CS-16: endPalaceSession — unknown, foreign, already-closed, and active", async () => {
    await assert.rejects(
      () => casinoService.endPalaceSession(`no-such-session-${rand}`, player),
      (err: unknown) => err instanceof NotFoundError,
      "an unknown session is a 404"
    );

    const stranger = await register("stranger");
    const mine = await openSession(player, slotGame.id);
    await assert.rejects(
      () => casinoService.endPalaceSession(mine.id, stranger),
      (err: unknown) => err instanceof NotFoundError,
      "another user's session is a 404, not a leak"
    );

    assert.equal(await casinoService.endPalaceSession(mine.id, player), 0);
    const closed = await prisma.gameSession.findUniqueOrThrow({ where: { id: mine.id } });
    assert.equal(closed.status, "CLOSED");
    assert.ok(closed.endedAt);

    assert.equal(
      await casinoService.endPalaceSession(mine.id, player),
      0,
      "closing an already-closed session is a no-op"
    );
  });

  // ── CS-17 / CS-18 / CS-19 ───────────────────────────────────────────────────
  await t.test("CS-17: a negative amount is rejected", async () => {
    const session = await openSession(player, slotGame.id);
    await assert.rejects(
      () => casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player,
        sessionId: session.id,
        roundId: `neg_${rand}`,
        amount: -100,
        reference: "BET",
        idempotencyKey: `neg_${rand}`,
      }),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /non-negative/);
        return true;
      }
    );
  });

  await t.test("CS-18: an unknown session is rejected", async () => {
    await assert.rejects(
      () => casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player,
        sessionId: `no-such-session-${rand}`,
        roundId: `unk_${rand}`,
        amount: 100,
        reference: "BET",
        idempotencyKey: `unk_${rand}`,
      }),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as ValidationError).message, /Active session not found/);
        return true;
      }
    );
  });

  await t.test("CS-19: a webhook against another user's session → UnauthorizedError", async () => {
    const victim = await register("victim");
    const victimSession = await openSession(victim, slotGame.id);

    await assert.rejects(
      () => casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player, // attacker names their own userId against the victim's session
        sessionId: victimSession.id,
        roundId: `steal_${rand}`,
        amount: 100,
        reference: "BET",
        idempotencyKey: `steal_${rand}`,
      }),
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError, "session ownership conflict");
        return true;
      }
    );

    assert.equal(await balanceOf(player), 1000, "no wallet is touched by a mismatched session");
  });

  // ── CS-20 — the overdraft branch ────────────────────────────────────────────
  await t.test("CS-20: a debit above the balance is refused and the WHOLE webhook rolls back", async () => {
    const before = await balanceOf(player);
    const session = await openSession(player, slotGame.id);
    const roundId = `over_${rand}`;
    const key = `over_${rand}`;

    await assert.rejects(
      () => casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player,
        sessionId: session.id,
        roundId,
        amount: before + 1, // one shilling more than they have
        reference: "BET",
        idempotencyKey: key,
      }),
      (err: unknown) => {
        assert.ok(err instanceof InsufficientFundsError, "the seamless wallet must not overdraft");
        return true;
      }
    );

    assert.equal(await balanceOf(player), before, "balance unchanged");
    assert.equal(
      await prisma.gameRound.count({ where: { providerRoundId: roundId } }),
      0,
      "the GameRound created earlier in the same $transaction is rolled back"
    );
    assert.equal(
      await prisma.gameTransaction.count({ where: { idempotencyKey: key } }),
      0,
      "no GameTransaction is left behind"
    );
    assert.equal(
      await prisma.ledgerEntry.count({ where: { idempotencyKey: `debit_ledger_${key}` } }),
      0,
      "no ledger entry is left behind"
    );
  });

  // ── CS-21 / CS-22 ───────────────────────────────────────────────────────────
  await t.test("CS-21: a credit with no preceding debit creates the round itself", async () => {
    const session = await openSession(player, slotGame.id);
    const roundId = `orphan_win_${rand}`;
    const before = await balanceOf(player);

    const res = await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: player,
      sessionId: session.id,
      roundId,
      amount: 300,
      reference: `WIN:${roundId}`,
      idempotencyKey: `orphan_win_${rand}`,
    });

    assert.equal(Number(res.availableBalance), before + 300);
    const round = await prisma.gameRound.findFirstOrThrow({ where: { providerRoundId: roundId } });
    assert.equal(Number(round.stakeAmount), 0, "no stake — the round was born from the win");
    assert.equal(Number(round.winAmount), 300);
    assert.equal(round.status, "WON");
  });

  await t.test("CS-22: a losing spin (credit of 0) settles the round LOST and posts no ledger entry", async () => {
    const session = await openSession(player, slotGame.id);
    const roundId = `loss_${rand}`;
    const key = `loss_${rand}`;
    const before = await balanceOf(player);

    const res = await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: player,
      sessionId: session.id,
      roundId,
      amount: 0,
      reference: `WIN:${roundId}`,
      idempotencyKey: key,
    });

    assert.equal(Number(res.availableBalance), before, "a zero win credits nothing");
    const round = await prisma.gameRound.findFirstOrThrow({ where: { providerRoundId: roundId } });
    assert.equal(round.status, "LOST");
    assert.ok(round.settledAt, "a losing round is still settled");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { idempotencyKey: `credit_ledger_${key}` } }),
      0,
      "a zero-value win writes no LedgerEntry"
    );
    const gameTx = await prisma.gameTransaction.findUniqueOrThrow({ where: { idempotencyKey: key } });
    assert.equal(Number(gameTx.amount), 0, "the GameTransaction still records the round");
  });

  // ── CS-23 — rollback of a WIN ───────────────────────────────────────────────
  await t.test("CS-23: rolling back a WIN debits the win amount back", async () => {
    const session = await openSession(player, slotGame.id);
    const roundId = `wincancel_${rand}`;

    await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: player,
      sessionId: session.id,
      roundId,
      amount: 200,
      reference: `WIN:${roundId}`,
      idempotencyKey: `wincancel_win_${rand}`,
    });
    const afterWin = await balanceOf(player);

    const res = await casinoService.handleSeamlessWebhook(plainProvider.slug, "rollback", {
      userId: player,
      sessionId: session.id,
      roundId,
      amount: 200,
      reference: `WIN_CANCEL:${roundId}`,
      idempotencyKey: `wincancel_rb_${rand}`,
      cancelType: "WIN",
    });

    assert.equal(Number(res.availableBalance), afterWin - 200, "the credited win is taken back");
    const round = await prisma.gameRound.findFirstOrThrow({ where: { providerRoundId: roundId } });
    assert.equal(round.status, "VOID");
    const reversal = await prisma.ledgerEntry.findUniqueOrThrow({
      where: { idempotencyKey: `rollback_ledger_wincancel_rb_${rand}` },
    });
    assert.equal(reversal.type, "GAME_WIN_REVERSAL");
    assert.equal(Number(reversal.amount), -200, "a win reversal is a debit");
  });

  // ── CS-24 — replay whose payer has no wallet ────────────────────────────────
  await t.test("CS-24: a replayed webhook for a wallet-less user reports a 0.00 balance", async () => {
    // A GameTransaction with this key already exists (it belongs to `player`), but the
    // replay names a user whose wallet row is gone. The service reports 0.00 rather
    // than throwing — the `wallet?.availableAmount ?? 0` fallback.
    const ghost = await register("ghost");
    const ghostSession = await openSession(ghost, slotGame.id);
    await prisma.wallet.delete({ where: { userId: ghost } });

    const key = `ghost_replay_${rand}`;
    const session = await openSession(player, slotGame.id);
    await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: player,
      sessionId: session.id,
      roundId: `ghost_round_${rand}`,
      amount: 10,
      reference: "WIN",
      idempotencyKey: key,
    });

    const res = await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: ghost,
      sessionId: ghostSession.id,
      roundId: `ghost_round_${rand}`,
      amount: 10,
      reference: "WIN",
      idempotencyKey: key,
    });

    assert.equal(res.availableBalance, "0.00", "no wallet → balance reported as 0.00");
  });

  // ── CS-25 — the in-transaction idempotency re-check ─────────────────────────
  await t.test("CS-25: the in-transaction re-check catches a replay the outer check missed", async () => {
    const session = await openSession(player, slotGame.id);
    const roundId = `race_${rand}`;
    const key = `race_${rand}`;
    const before = await balanceOf(player);

    const first = await casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
      userId: player,
      sessionId: session.id,
      roundId,
      amount: 50,
      reference: "BET",
      idempotencyKey: key,
    });
    const afterFirst = await balanceOf(player);

    // Simulate the read-your-write race: blind the OUTER idempotency check so the
    // replay walks into the $transaction, where the inner re-check must still catch it.
    const repo = (casinoService as unknown as { casinoRepository: CasinoRepository }).casinoRepository;
    const realLookup = repo.getGameTransactionByIdempotencyKey;
    repo.getGameTransactionByIdempotencyKey = (async () => null) as typeof realLookup;

    try {
      const replay = await casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player,
        sessionId: session.id,
        roundId,
        amount: 50,
        reference: "BET",
        idempotencyKey: key,
      });
      assert.equal(replay.transactionId, first.transactionId, "the same GameTransaction is returned");
    } finally {
      repo.getGameTransactionByIdempotencyKey = realLookup;
    }

    assert.equal(await balanceOf(player), afterFirst, "the replay does not debit a second time");
    assert.equal(afterFirst, before - 50, "exactly one debit landed");
  });

  // ── CS-30 — the inner re-check for a wallet-less payer ──────────────────────
  await t.test("CS-30: the in-transaction re-check also reports 0.00 for a wallet-less user", async () => {
    const spectre = await register("spectre");
    const spectreSession = await openSession(spectre, slotGame.id);
    await prisma.wallet.delete({ where: { userId: spectre } });

    const key = `spectre_${rand}`;
    const session = await openSession(player, slotGame.id);
    await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
      userId: player,
      sessionId: session.id,
      roundId: `spectre_round_${rand}`,
      amount: 10,
      reference: "WIN",
      idempotencyKey: key,
    });

    // Blind the outer check so the replay reaches the in-transaction re-check, and
    // name a payer with no wallet row — both fallbacks fire at once.
    const repo = (casinoService as unknown as { casinoRepository: CasinoRepository }).casinoRepository;
    const realLookup = repo.getGameTransactionByIdempotencyKey;
    repo.getGameTransactionByIdempotencyKey = (async () => null) as typeof realLookup;

    try {
      const res = await casinoService.handleSeamlessWebhook(plainProvider.slug, "credit", {
        userId: spectre,
        sessionId: spectreSession.id,
        roundId: `spectre_round_${rand}`,
        amount: 10,
        reference: "WIN",
        idempotencyKey: key,
      });
      assert.equal(res.availableBalance, "0.00", "no wallet → 0.00 from inside the transaction too");
    } finally {
      repo.getGameTransactionByIdempotencyKey = realLookup;
    }
  });

  // ── CS-26 — the fence itself ────────────────────────────────────────────────
  await t.test("CS-26: a replayed debit posts exactly ONE ledger entry (the DB unique key is the fence)", async () => {
    const session = await openSession(player, slotGame.id);
    const roundId = `fence_${rand}`;
    const key = `fence_${rand}`;
    const before = await balanceOf(player);

    for (let i = 0; i < 3; i++) {
      await casinoService.handleSeamlessWebhook(plainProvider.slug, "debit", {
        userId: player,
        sessionId: session.id,
        roundId,
        amount: 75,
        reference: "BET",
        idempotencyKey: key,
      });
    }

    assert.equal(await balanceOf(player), before - 75, "three identical callbacks, one debit");
    assert.equal(
      await prisma.ledgerEntry.count({ where: { idempotencyKey: `debit_ledger_${key}` } }),
      1,
      "exactly one LedgerEntry"
    );
    assert.equal(
      await prisma.gameTransaction.count({ where: { idempotencyKey: key } }),
      1,
      "exactly one GameTransaction"
    );
  });
});
