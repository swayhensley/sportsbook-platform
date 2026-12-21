/**
 * PlatformConfigService (ADR-0008 M2) — real-Postgres unit tests.
 * Exercises every branch (c8 100%): getValue present/absent, setValue
 * create/update, clearValue existing/absent, each audit-logged in one tx.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@repo/db";
import { PlatformConfigService } from "../services/platform-config.service.js";

const KEY = "TEST_CFG_KEY";

async function latestAudit() {
  return prisma.auditLog.findFirst({
    where: { action: "PLATFORM_CONFIG_SET", entityId: KEY },
    orderBy: { createdAt: "desc" },
  });
}

test("PlatformConfigService (real Postgres)", async (t) => {
  const svc = new PlatformConfigService();
  const actor = { actorUserId: "admin-1", actorRole: "ADMIN", ipAddress: "127.0.0.1", userAgent: "test" };

  t.after(async () => {
    await prisma.auditLog.deleteMany({ where: { entityId: KEY } });
    await prisma.platformConfig.deleteMany({ where: { key: KEY } });
  });

  await prisma.platformConfig.deleteMany({ where: { key: KEY } });

  await t.test("getValue → null when absent", async () => {
    assert.equal(await svc.getValue(KEY), null);
  });

  await t.test("setValue (create) persists + audits old=null→new", async () => {
    const out = await svc.setValue({ key: KEY, value: "1.0.0", ...actor });
    assert.deepEqual(out, { key: KEY, value: "1.0.0" });
    assert.equal(await svc.getValue(KEY), "1.0.0");
    const audit = await latestAudit();
    assert.deepEqual(audit!.before, { value: null });
    assert.deepEqual(audit!.after, { value: "1.0.0" });
  });

  await t.test("setValue (update) audits old→new from the existing row", async () => {
    const out = await svc.setValue({ key: KEY, value: "2.0.0", ...actor });
    assert.equal(out.value, "2.0.0");
    const audit = await latestAudit();
    assert.deepEqual(audit!.before, { value: "1.0.0" }, "old value from existing row");
    assert.deepEqual(audit!.after, { value: "2.0.0" });
  });

  await t.test("clearValue (existing) removes the row + audits old→null", async () => {
    const out = await svc.clearValue({ key: KEY, ...actor });
    assert.deepEqual(out, { key: KEY, value: null });
    assert.equal(await svc.getValue(KEY), null);
    const audit = await latestAudit();
    assert.deepEqual(audit!.before, { value: "2.0.0" });
    assert.deepEqual(audit!.after, { value: null });
  });

  await t.test("clearValue (absent) is idempotent + audits null→null", async () => {
    const out = await svc.clearValue({ key: KEY, ...actor });
    assert.deepEqual(out, { key: KEY, value: null });
    const audit = await latestAudit();
    assert.deepEqual(audit!.before, { value: null });
    assert.deepEqual(audit!.after, { value: null });
  });

  await t.test("getMinAppVersion delegates to the MIN_APP_VERSION key", async () => {
    assert.equal(await svc.getMinAppVersion(), null);
  });

  await t.test("honours an injected db client", async () => {
    // Covers the `deps?.db ?? prisma` injected branch (mirrors platform-flag.service).
    const injected = new PlatformConfigService({ db: prisma });
    assert.equal(await injected.getValue(KEY), null);
  });
});
