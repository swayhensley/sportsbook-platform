import crypto from "node:crypto";

/**
 * Constant-time comparison of two shared-secret tokens.
 *
 * When lengths differ the function still runs a dummy comparison so the
 * call site cannot infer the expected length from response timing.
 */
export function verifyToken(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    crypto.timingSafeEqual(Buffer.alloc(b.length, 0), Buffer.alloc(b.length, 0));
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
