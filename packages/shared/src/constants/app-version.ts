/* ─────────────────────────────────────────────
   App-version floor constants (ADR-0008 M2)

   Single source of truth shared by the API (config
   store, enforcement guard, admin route) and the
   mobile client. A server-enforced minimum client
   version on money endpoints — the only force-upgrade
   lever for a sideloaded app. Web sends no version
   header and is never floor-checked.
   ───────────────────────────────────────────── */

/** Header the mobile client self-identifies its version in (Fastify lowercases). */
export const APP_VERSION_HEADER = "x-app-version";

/** PlatformConfig key holding the live minimum version (absent = no floor). */
export const PLATFORM_CONFIG_MIN_APP_VERSION = "MIN_APP_VERSION";

/** Typed rejection code returned (426 Upgrade Required) below the floor. */
export const APP_UPGRADE_REQUIRED_CODE = "APP_UPGRADE_REQUIRED";

/** User-facing copy for the forced-upgrade rejection. */
export const APP_UPGRADE_REQUIRED_MESSAGE =
  "Please update the Sportsbook Platform app to keep depositing, withdrawing, and betting. This version is out of date.";
