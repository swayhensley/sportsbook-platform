/**
 * Semver util (ADR-0008 M2 app-version floor) — pure, no I/O.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { parseSemver, isValidSemver, compareSemver, isBelowFloor } from "@repo/shared";

test("parseSemver", () => {
  assert.deepEqual(parseSemver("1.2.3"), { major: 1, minor: 2, patch: 3 });
  assert.deepEqual(parseSemver("  10.0.5  "), { major: 10, minor: 0, patch: 5 }, "trims");
  assert.deepEqual(parseSemver("2.1.0-beta.1"), { major: 2, minor: 1, patch: 0 }, "ignores prerelease");
  assert.deepEqual(parseSemver("2.1.0+build9"), { major: 2, minor: 1, patch: 0 }, "ignores build");
  assert.equal(parseSemver("1.2"), null, "needs three parts");
  assert.equal(parseSemver("banana"), null);
  assert.equal(parseSemver("1.2.x"), null);
  assert.equal(parseSemver(""), null);
});

test("isValidSemver", () => {
  assert.equal(isValidSemver("1.0.0"), true);
  assert.equal(isValidSemver("1.0"), false);
});

test("compareSemver — major/minor/patch precedence and equality", () => {
  assert.equal(compareSemver({ major: 1, minor: 0, patch: 0 }, { major: 2, minor: 0, patch: 0 }), -1);
  assert.equal(compareSemver({ major: 2, minor: 0, patch: 0 }, { major: 1, minor: 9, patch: 9 }), 1);
  assert.equal(compareSemver({ major: 1, minor: 2, patch: 0 }, { major: 1, minor: 3, patch: 0 }), -1);
  assert.equal(compareSemver({ major: 1, minor: 3, patch: 0 }, { major: 1, minor: 2, patch: 9 }), 1);
  assert.equal(compareSemver({ major: 1, minor: 2, patch: 3 }, { major: 1, minor: 2, patch: 4 }), -1);
  assert.equal(compareSemver({ major: 1, minor: 2, patch: 5 }, { major: 1, minor: 2, patch: 4 }), 1);
  assert.equal(compareSemver({ major: 1, minor: 2, patch: 3 }, { major: 1, minor: 2, patch: 3 }), 0);
});

test("isBelowFloor", () => {
  assert.equal(isBelowFloor("1.9.9", "2.0.0"), true);
  assert.equal(isBelowFloor("2.0.0", "2.0.0"), false, "at floor is not below");
  assert.equal(isBelowFloor("2.0.1", "2.0.0"), false);
  assert.equal(isBelowFloor("banana", "2.0.0"), false, "malformed version → false (fail-open)");
  assert.equal(isBelowFloor("1.0.0", "rotten"), false, "malformed floor → false (fail-open)");
});
