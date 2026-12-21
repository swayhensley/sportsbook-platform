/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — display formatters (NO money math)

   Pure presentation. Formats a server-provided value for display; it never
   computes or mutates a monetary total (ADR-0008 §3 — balances are read, not
   derived). Decimal amounts arrive from the API as strings.
   ───────────────────────────────────────────── */

/**
 * `KES 1,250.00`. Number-only Intl + explicit "KES " prefix — Hermes has
 * incomplete Intl currency support and CLDR may render "Ksh"; this pins the
 * documented code prefix (CLAUDE.md §7). Same approach as BalancePill.
 */
export function formatKes(value: number | string): string {
  const num = typeof value === "string" ? Number(value) : value;
  const safe = Number.isFinite(num) ? num : 0;
  const formatted = new Intl.NumberFormat("en-KE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `KES ${formatted}`;
}

/** Short local date for a transaction row, e.g. `10 Jul 2026`. */
export function formatTxDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-KE", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}
