/**
 * Registration PENDING-grant hook — ADR-0006 Phase B-impl-2 (real Postgres).
 *
 * On registration a PENDING BonusGrant is created via a USER_REGISTERED event +
 * bonus worker, DECOUPLED from register() (emitted out-of-band after the auth
 * transaction commits). No money moves — PENDING = no ledger credit. Idempotent
 * per (userId, campaignKey).
 *
 *   BR-1 worker logic → createRegistrationGrant makes exactly ONE PENDING grant
 *        with the config amount + SNAPSHOTTED policy (multiplier/minOdds/expiry)
 *        and wageringRequired = amount × multiplier; NO ledger entry, NO wallet
 *        or bonus-balance change, and NO expiresAt (clock starts at ACTIVATION).
 *   BR-2 idempotency → a redelivered USER_REGISTERED yields ONE grant, not two
 *        (second call is a no-op that returns the existing grant untouched).
 *   BR-3 emit is decoupled → POST /register succeeds and emits exactly one
 *        USER_REGISTERED job {userId}; register() itself creates NO grant.
 *   BR-4 failure isolation → if the queue enqueue REJECTS, registration still
 *        returns 201 (a bonus/queue failure can never break registration).
 *
 * The queue is null under NODE_ENV=test, so BR-1/BR-2 exercise the worker's
 * grant-creation logic directly against Postgres (the T-03 precedent); BR-3/BR-4
 * drive the real route with a fake queue to prove the out-of-band emit.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { Queue } from "bullmq";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { BonusService } from "../services/bonus.service.js";
import { authRoutes } from "../routes/auth.js";
import { config } from "../config.js";
import { prisma, Prisma, BonusStatus } from "@repo/db";
import { BONUS_CAMPAIGN_REGISTRATION, USER_REGISTERED_JOB } from "@repo/shared";

/**
 * A PrismaClient view whose `bonusGrant` delegate has one or two methods swapped
 * out — every other query still hits the REAL database. This lets BR-5..BR-7 drive
 * the P2002 race-backstop in createRegistrationGrant deterministically (simulate
 * the concurrent-insert window where findUnique sees null though a row exists, and
 * force create failures) without relying on a flaky real timing race.
 */
function withBonusGrantOverride(
  realDb: typeof prisma,
  overrides: Partial<{
    findUnique: (...args: unknown[]) => unknown;
    create: (...args: unknown[]) => unknown;
  }>
): typeof prisma {
  const bonusGrant = new Proxy(realDb.bonusGrant, {
    get(target, prop, receiver) {
      if (prop === "findUnique" && overrides.findUnique) return overrides.findUnique;
      if (prop === "create" && overrides.create) return overrides.create;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(realDb, {
    get(target, prop, receiver) {
      if (prop === "bonusGrant") return bonusGrant;
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

test("Registration PENDING-grant hook — decoupled + idempotent (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const bonusService = new BonusService();

  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];

  async function makeUser(seq: string): Promise<string> {
    const reg = await authService.register({ dateOfBirth: "1990-01-01",
      phone: `07${seq}${rand}`.slice(0, 13),
      password: "Bonus123!",
      email: `regbonus_${seq}_${rand}@sportsbook.example`,
      firstName: "R",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    return reg.user.id;
  }

  t.after(async () => {
    try {
      for (const uid of userIds) {
        await prisma.bonusGrant.deleteMany({ where: { userId: uid } });
        await prisma.ledgerEntry.deleteMany({ where: { userId: uid } });
        await prisma.userSession.deleteMany({ where: { userId: uid } });
        await prisma.userProfile.deleteMany({ where: { userId: uid } });
        await prisma.wallet.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
    } catch (err) {
      console.error("[bonus-register cleanup]", err);
    }
  });

  await t.test("BR-1: worker creates ONE PENDING grant with snapshotted policy and NO money", async () => {
    const userId = await makeUser("51");

    const { grant, created } = await bonusService.createRegistrationGrant({ userId });
    assert.equal(created, true, "first delivery creates the grant");

    // Lifecycle + policy snapshot.
    assert.equal(grant.status, BonusStatus.PENDING, "grant is PENDING");
    assert.equal(grant.campaignKey, BONUS_CAMPAIGN_REGISTRATION, "campaign key is the shared constant");
    assert.equal(Number(grant.amount), config.registrationBonusAmount, "amount from config (no magic number)");
    assert.equal(Number(grant.wageringMultiplier), config.bonusWageringMultiplier, "multiplier snapshotted from config");
    assert.equal(Number(grant.minOdds), config.bonusMinOdds, "minOdds snapshotted from config");
    assert.equal(grant.expiryDays, config.bonusExpiryDays, "expiryDays snapshotted from config");
    assert.equal(
      Number(grant.wageringRequired),
      config.registrationBonusAmount * config.bonusWageringMultiplier,
      "wageringRequired = amount × multiplier"
    );

    // No money moved, no expiry clock yet.
    assert.equal(Number(grant.wageringProgress), 0, "no progress yet");
    assert.equal(grant.activatedAt, null, "not activated");
    assert.equal(grant.expiresAt, null, "NO expiresAt — clock starts at ACTIVATION (D5)");
    assert.equal(await prisma.ledgerEntry.count({ where: { userId } }), 0, "PENDING grant posts NO ledger entry");
    const balance = await walletService.getBalance(userId);
    assert.equal(balance.availableAmount, "0.00", "cash balance unchanged");
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(wallet.bonusAmount.toString(), "0", "bonus sub-balance unchanged (no credit)");

    assert.equal(
      await prisma.bonusGrant.count({ where: { userId } }),
      1,
      "exactly one grant exists"
    );
  });

  await t.test("BR-2: a redelivered USER_REGISTERED yields ONE grant, not two", async () => {
    const userId = await makeUser("52");

    const first = await bonusService.createRegistrationGrant({ userId });
    assert.equal(first.created, true, "first delivery creates");

    const second = await bonusService.createRegistrationGrant({ userId });
    assert.equal(second.created, false, "redelivery is a no-op");
    assert.equal(second.grant.id, first.grant.id, "redelivery returns the same grant");

    assert.equal(
      await prisma.bonusGrant.count({ where: { userId } }),
      1,
      "still exactly one grant after redelivery"
    );
  });

  await t.test("BR-3: POST /register emits ONE USER_REGISTERED job and creates no grant inline", async () => {
    const enqueued: Array<{ name: string; data: unknown; opts: unknown }> = [];
    const fakeQueue = {
      add: async (name: string, data: unknown, opts: unknown) => {
        enqueued.push({ name, data, opts });
        return { id: "fake" };
      },
    } as unknown as Queue;

    const app = Fastify();
    await app.register(authRoutes, {
      redis: null,
      otpService: { sendOtp: async () => ({ expiresIn: 0 }), verifyOtp: async () => undefined },
      queue: fakeQueue,
    });

    const phone = `0755${rand}`.slice(0, 13);
    const res = await app.inject({
      method: "POST",
      url: "/register",
      payload: { phone, password: "Bonus123!", dateOfBirth: "1990-01-01", otpCode: "123456", firstName: "R", lastName: "53" },
    });

    assert.equal(res.statusCode, 201, "registration succeeds");
    const body = res.json() as { success: boolean; user: { id: string } };
    userIds.push(body.user.id);

    // register() did NOT create a grant inline — creation is fully decoupled.
    assert.equal(
      await prisma.bonusGrant.count({ where: { userId: body.user.id } }),
      0,
      "register() creates no grant inline (decoupled to the worker)"
    );

    // Exactly one USER_REGISTERED job was emitted, carrying the new user's id.
    assert.equal(enqueued.length, 1, "exactly one job emitted");
    const job = enqueued[0]!;
    assert.equal(job.name, USER_REGISTERED_JOB, "job name is USER_REGISTERED");
    assert.deepEqual(job.data, { userId: body.user.id }, "payload carries the userId");

    await app.close();
  });

  await t.test("BR-4: a rejecting queue does NOT break registration (201 still returned)", async () => {
    const failingQueue = {
      add: async () => {
        throw new Error("queue down");
      },
    } as unknown as Queue;

    const app = Fastify();
    await app.register(authRoutes, {
      redis: null,
      otpService: { sendOtp: async () => ({ expiresIn: 0 }), verifyOtp: async () => undefined },
      queue: failingQueue,
    });

    const phone = `0766${rand}`.slice(0, 13);
    const res = await app.inject({
      method: "POST",
      url: "/register",
      payload: { phone, password: "Bonus123!", dateOfBirth: "1990-01-01", otpCode: "123456", firstName: "R", lastName: "54" },
    });

    assert.equal(res.statusCode, 201, "registration still succeeds despite the queue failure");
    const body = res.json() as { success: boolean; user: { id: string } };
    userIds.push(body.user.id);

    await app.close();
  });

  await t.test("BR-5: a concurrent-insert P2002 refetches the winning grant (no duplicate, no throw)", async () => {
    // seq "57" avoids the 0755/0766 phones BR-3/BR-4 register above.
    const userId = await makeUser("57");

    // The grant the "concurrent" delivery already committed to the real DB.
    const winner = await bonusService.createRegistrationGrant({ userId });
    assert.equal(winner.created, true, "first delivery creates the winning grant");

    // Simulate the race window: findUnique sees null (as it would mid-insert), so
    // the code takes the create path — which hits the REAL @@unique constraint and
    // throws a genuine P2002. The catch must refetch, not duplicate or throw.
    const racingDb = withBonusGrantOverride(prisma, { findUnique: async () => null });
    const racingService = new BonusService({ db: racingDb });

    const result = await racingService.createRegistrationGrant({ userId });
    assert.equal(result.created, false, "P2002 backstop returns created:false (idempotent)");
    assert.equal(result.grant.id, winner.grant.id, "refetched the already-committed winning grant");
    assert.equal(
      await prisma.bonusGrant.count({ where: { userId } }),
      1,
      "still exactly one grant — the race created no duplicate"
    );
  });

  await t.test("BR-6: a non-P2002 Prisma error propagates (not swallowed as a no-op)", async () => {
    // No real user needed — findUnique is null and create throws before any write.
    const userId = `race-${rand}-6`;
    const otherPrismaError = new Prisma.PrismaClientKnownRequestError("connection reset", {
      code: "P1001",
      clientVersion: "test",
    });
    const brokenService = new BonusService({
      db: withBonusGrantOverride(prisma, {
        findUnique: async () => null,
        create: async () => {
          throw otherPrismaError;
        },
      }),
    });

    await assert.rejects(
      () => brokenService.createRegistrationGrant({ userId }),
      (err) => err === otherPrismaError,
      "a non-P2002 Prisma error is rethrown, never treated as an idempotent no-op"
    );
    assert.equal(
      await prisma.bonusGrant.count({ where: { userId } }),
      0,
      "nothing was written for this user"
    );
  });

  await t.test("BR-7: a non-Prisma create failure propagates unchanged", async () => {
    const userId = `race-${rand}-7`;
    const boom = new Error("db exploded");
    const brokenService = new BonusService({
      db: withBonusGrantOverride(prisma, {
        findUnique: async () => null,
        create: async () => {
          throw boom;
        },
      }),
    });

    await assert.rejects(
      () => brokenService.createRegistrationGrant({ userId }),
      (err) => err === boom,
      "a plain Error is rethrown untouched by the P2002 backstop"
    );
    assert.equal(
      await prisma.bonusGrant.count({ where: { userId } }),
      0,
      "nothing was written for this user"
    );
  });
});
