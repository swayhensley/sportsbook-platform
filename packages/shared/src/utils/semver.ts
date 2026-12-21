/* ─────────────────────────────────────────────
   @repo/shared — minimal semver compare

   Just enough to enforce the mobile app-version
   floor (ADR-0008 M2): parse MAJOR.MINOR.PATCH and
   order two versions. A `-prerelease` / `+build`
   suffix is tolerated but ignored (the floor is a
   release gate, not a prerelease-precedence engine).
   Malformed input parses to null — callers fail OPEN.
   ───────────────────────────────────────────── */

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

/** Parse "MAJOR.MINOR.PATCH" (suffix ignored). Returns null on malformed input. */
export function parseSemver(input: string): SemVer | null {
  const core = input.trim().split(/[-+]/, 1)[0] ?? "";
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(core);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** True when `input` is a well-formed MAJOR.MINOR.PATCH string. */
export function isValidSemver(input: string): boolean {
  return parseSemver(input) !== null;
}

/** -1 if a < b, 0 if equal, 1 if a > b. */
export function compareSemver(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

/**
 * True when `version` is a valid semver strictly below `floor`. Any malformed
 * input on either side → false, so a caller that only asks "should I block?"
 * fails open. Callers needing to distinguish malformed-vs-below (e.g. to log a
 * warning) should use parseSemver + compareSemver directly.
 */
export function isBelowFloor(version: string, floor: string): boolean {
  const v = parseSemver(version);
  const f = parseSemver(floor);
  if (!v || !f) return false;
  return compareSemver(v, f) < 0;
}
