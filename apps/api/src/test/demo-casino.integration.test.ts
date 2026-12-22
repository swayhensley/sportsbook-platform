/**
 * Demo casino — the server decides outcomes and moves play money (real Postgres).
 *
 *   DC-1  a winning spin debits the stake and credits the payout, both in the ledger
 *   DC-2  a losing spin only debits
 *   DC-3  a stake above the balance is refused and leaves no round behind
 *   DC-4  crash: the crash point is not revealed while flying; cash-out pays the server's multiplier
 *   DC-5  crash: cashing out too late loses
 *   DC-6  crash: status settles a crashed flight, and it cannot be cashed out afterwards
 *   DC-7  simultaneous cash-outs pay once
 *   DC-8  starting a new flight closes an abandoned one
 *   DC-9  sessions: other player, unknown, ended, Palace, wrong game type, real-money mode
 *   DC-10 rounds: another player's round and a slot round are "not found"
 *   DC-11 the default random source and clock return less than is staked
 *   DC-12 routes: login required, a win amount in the body changes nothing, bad stakes rejected
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { prisma, CasinoGameType } from "@repo/db";
import { InsufficientFundsError, NotFoundError, ValidationError } from "@repo/shared";
import { signAccessToken } from "../lib/jwt.js";
import { demoGamesRoutes } from "../routes/demo-games.js";
import { AuthService } from "../services/auth.service.js";
import { DemoCasinoService } from "../services/demo-casino.service.js";
import { WalletService } from "../services/wallet.service.js";

test("Demo casino (real Postgres)", async (t) => {
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const auth = new AuthService();
  const wallet = new WalletService();
  const userIds: string[] = [];

  const createPlayer = async (prefix: string) => {
    const { user } = await auth.register({
      dateOfBirth: "1990-01-01",
      phone: `${prefix}${rand}`,
      password: "Casino123!",
      email: `dc_${prefix}_${rand}@sportsbook.example`,
      firstName: "Demo",
      lastName: "Player",
    });
    userIds.push(user.id);
    await wallet.credit({ userId: user.id, amount: 1000, type: "DEPOSIT", idempotencyKey: `dc_${prefix}_${rand}` });
    return user.id;
  };
  const player = await createPlayer("0734");
  const other = await createPlayer("0735");

  const demoProvider = await prisma.provider.create({ data: { name: `Demo ${rand}`, slug: `demo-${rand}`, type: "CASINO" } });
  const palaceProvider = await prisma.provider.create({ data: { name: `Palace ${rand}`, slug: `palace-${rand}`, type: "CASINO" } });
  const createGame = (name: string, type: CasinoGameType, providerId = demoProvider.id) =>
    prisma.casinoGame.create({ data: { name, slug: `dc-${name}-${rand}`, externalId: `dc-${name}-${rand}`, type, providerId } });
  const slot = await createGame("slot", CasinoGameType.SLOT);
  const crash = await createGame("crash", CasinoGameType.CRASH);
  const palace = await createGame("palace", CasinoGameType.SLOT, palaceProvider.id);

  t.after(async () => {
    const mine = { userId: { in: userIds } };
    await prisma.ledgerEntry.deleteMany({ where: { gameRound: mine } });
    await prisma.ledgerEntry.deleteMany({ where: mine });
    await prisma.gameTransaction.deleteMany({ where: { gameRound: mine } });
    await prisma.gameRound.deleteMany({ where: mine });
    await prisma.gameSession.deleteMany({ where: mine });
    await prisma.casinoGame.deleteMany({ where: { id: { in: [slot.id, crash.id, palace.id] } } });
    await prisma.provider.deleteMany({ where: { id: { in: [demoProvider.id, palaceProvider.id] } } });
    await prisma.userSession.deleteMany({ where: mine });
    await prisma.userProfile.deleteMany({ where: mine });
    await prisma.wallet.deleteMany({ where: mine });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  });

  const openSession = async (gameId: string, userId = player) =>
    (await prisma.gameSession.create({ data: { userId, gameId } })).id;
  const balance = async (userId = player) =>
    Number((await prisma.wallet.findUniqueOrThrow({ where: { userId } })).availableAmount);
  /** Random numbers come from the list in order; the clock is moved by hand. */
  let clock = Date.now();
  const service = (...randoms: number[]) =>
    new DemoCasinoService({ playMoney: true, now: () => clock, random: () => randoms.shift() ?? 0 });

  const slotSession = await openSession(slot.id);
  const crashSession = await openSession(crash.id);

  await t.test("DC-1: a winning spin pays from the server's table", async () => {
    const before = await balance();
    const result = await service(0.1, 0).spin(player, slotSession, 10); // win, 🍒 = 2×
    assert.deepEqual(result.symbols, ["🍒", "🍒", "🍒"]);
    assert.equal(result.payout, "20.00");
    assert.equal(await balance(), before + 10);
    assert.equal(Number(result.balance), before + 10);

    const round = await prisma.gameRound.findFirstOrThrow({
      where: { gameSessionId: slotSession },
      include: { ledgerEntries: { where: { userId: player, walletId: { not: null } } }, transactions: true },
    });
    assert.equal(round.status, "WON");
    assert.deepEqual(round.ledgerEntries.map((e) => Number(e.amount)).sort((a, b) => a - b), [-10, 20]);
    assert.equal(round.transactions.length, 2);
  });

  await t.test("DC-2: a losing spin only takes the stake", async () => {
    const before = await balance();
    const result = await service(0.9, 0, 0.99, 0).spin(player, slotSession, 10);
    assert.notEqual(result.symbols[0], result.symbols[1]);
    assert.equal(result.payout, "0.00");
    assert.equal(await balance(), before - 10);
  });

  await t.test("DC-3: a stake above the balance leaves nothing behind", async () => {
    const [before, rounds] = [await balance(), await prisma.gameRound.count({ where: { userId: player } })];
    await assert.rejects(() => service(0.1, 0).spin(player, slotSession, 5000), InsufficientFundsError);
    assert.equal(await balance(), before);
    assert.equal(await prisma.gameRound.count({ where: { userId: player } }), rounds);
  });

  await t.test("DC-4: cash-out pays the multiplier on the server clock", async () => {
    const before = await balance();
    const game = service(0.9); // crash point 0.96 / 0.1 ≈ 9.6×
    const { roundId } = await game.startCrash(player, crashSession, 100);
    assert.equal(await balance(), before - 100);

    clock += 5_000; // 1.09^5 = 1.53×
    const flying = await game.crashStatus(player, roundId);
    assert.equal(flying.status, "FLYING");
    assert.equal(flying.multiplier, null, "the crash point must stay secret");

    const result = await game.cashOut(player, roundId);
    assert.deepEqual([result.status, result.multiplier, result.payout], ["CASHED_OUT", "1.53", "153.00"]);
    assert.equal(await balance(), before + 53);
  });

  await t.test("DC-5: cashing out after the crash loses", async () => {
    const before = await balance();
    const game = service(0.52); // 0.96 / 0.48 = 2.00×
    const { roundId } = await game.startCrash(player, crashSession, 100);
    clock += 60_000;
    const result = await game.cashOut(player, roundId);
    assert.deepEqual([result.status, result.payout], ["CRASHED", "0.00"]);
    assert.equal(await balance(), before - 100);
  });

  await t.test("DC-6: a flight seen to crash cannot be cashed out", async () => {
    const before = await balance();
    const game = service(0); // instant crash at 1.00×
    const { roundId } = await game.startCrash(player, crashSession, 100);
    assert.equal((await game.crashStatus(player, roundId)).status, "CRASHED");
    clock -= 1_000; // even with a clock that says otherwise
    assert.equal((await game.cashOut(player, roundId)).status, "CRASHED");
    assert.equal(await balance(), before - 100);
  });

  await t.test("DC-7: simultaneous cash-outs pay once", async () => {
    const before = await balance();
    const game = service(0.9);
    const { roundId } = await game.startCrash(player, crashSession, 100);
    clock += 5_000;
    const results = await Promise.all([1, 2, 3, 4].map(() => game.cashOut(player, roundId)));
    assert.ok(results.every((r) => r.status === "CASHED_OUT" && r.payout === "153.00"));
    assert.equal(await balance(), before + 53);
  });

  await t.test("DC-8: a new flight closes an abandoned one", async () => {
    const game = service(0.9, 0.9);
    const first = await game.startCrash(player, crashSession, 10);
    await game.startCrash(player, crashSession, 10);
    assert.equal((await prisma.gameRound.findUniqueOrThrow({ where: { id: first.roundId } })).status, "LOST");
    assert.equal((await game.cashOut(player, first.roundId)).status, "CRASHED");
  });

  await t.test("DC-9: only the player's own open demo session can be played", async () => {
    const game = service();
    await assert.rejects(() => game.spin(other, slotSession, 10), NotFoundError);
    await assert.rejects(() => game.spin(player, "no-such-session", 10), NotFoundError);
    await assert.rejects(() => game.spin(player, crashSession, 10), /does not support/);
    await assert.rejects(() => game.startCrash(player, slotSession, 10), /does not support/);
    const palaceSession = await openSession(palace.id);
    await assert.rejects(() => game.spin(player, palaceSession, 10), /run by its provider/);
    const ended = await openSession(slot.id);
    await prisma.gameSession.update({ where: { id: ended }, data: { status: "CLOSED" } });
    await assert.rejects(() => game.spin(player, ended, 10), /session has ended/);
    await assert.rejects(
      () => new DemoCasinoService({ playMoney: false }).spin(player, slotSession, 10),
      ValidationError
    );
  });

  await t.test("DC-10: only the player's own crash rounds can be resolved", async () => {
    const game = service(0.9);
    const { roundId } = await game.startCrash(player, crashSession, 10);
    await assert.rejects(() => game.cashOut(other, roundId), NotFoundError);
    const slotRound = await prisma.gameRound.findFirstOrThrow({ where: { gameId: slot.id, userId: player } });
    await assert.rejects(() => game.cashOut(player, slotRound.id), NotFoundError);
  });

  await t.test("DC-11: the default random source and clock keep the house edge", async () => {
    // Draw outcomes only: the odds are what matters here, not 40,000 database writes.
    const game = new DemoCasinoService({ walletService: wallet }) as unknown as {
      now(): number;
      drawSlot(): { hundredths: number };
      drawCrashPoint(): number;
    };
    assert.ok(Math.abs(game.now() - Date.now()) < 1_000);
    const n = 200_000;
    let slotReturn = 0;
    let crashReturn = 0;
    for (let i = 0; i < n; i++) {
      slotReturn += game.drawSlot().hundredths / 100;
      if (game.drawCrashPoint() > 200) crashReturn += 2; // always cash out at 2×
    }
    assert.ok(slotReturn / n > 0.9 && slotReturn / n < 0.99, `slot return ${slotReturn / n}`);
    assert.ok(crashReturn / n > 0.92 && crashReturn / n < 0.99, `crash return ${crashReturn / n}`);
  });

  await t.test("DC-12: routes need a login and ignore a client-sent win", async () => {
    const app = Fastify();
    await app.register(demoGamesRoutes, { prefix: "/api/v1/games", service: service(0.9, 0, 0, 0, 0.9) });
    const post = (url: string, payload: object, token?: string) =>
      app.inject({
        method: "POST",
        url: `/api/v1/games/${url}`,
        payload,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
    try {
      const token = signAccessToken({ userId: player, role: "PLAYER" } as never);
      for (const url of [`sessions/${slotSession}/spin`, `sessions/${crashSession}/crash`, "rounds/x/cashout", "rounds/x/status"]) {
        assert.equal((await post(url, { stake: 10 })).statusCode, 401, url);
      }
      for (const stake of [9, 10_001, -10, 10.005, "10", undefined]) {
        assert.equal((await post(`sessions/${slotSession}/spin`, { stake }, token)).statusCode, 400, String(stake));
      }
      const before = await balance();
      const spin = await post(`sessions/${slotSession}/spin`, { stake: 10, payout: 9999, amount: 9999, userId: other }, token);
      assert.equal(spin.statusCode, 200);
      assert.equal(await balance(), before - 10);

      const start = await post(`sessions/${crashSession}/crash`, { stake: 10 }, token);
      assert.deepEqual(Object.keys(start.json().data).sort(), ["balance", "roundId"]);
      const { roundId } = start.json().data;
      assert.equal((await post(`rounds/${roundId}/status`, {}, token)).json().data.status, "FLYING");
      assert.equal((await post(`rounds/${roundId}/cashout`, {}, token)).json().data.status, "CASHED_OUT");
      assert.equal((await post("rounds/nope/cashout", {}, token)).statusCode, 404);
    } finally {
      await app.close();
    }
  });
});
