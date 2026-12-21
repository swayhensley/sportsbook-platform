/* ─────────────────────────────────────────────
   Sportsbook Platform — Frontend Utility Functions
   ───────────────────────────────────────────── */

/**
 * Format a number as KES currency.
 * Uses Intl.NumberFormat per CLAUDE.md §7.
 */
export function formatCurrency(
  amount: string | number,
  currency: string = "KES"
): string {
  const num = typeof amount === "string" ? parseFloat(amount) : amount;

  if (isNaN(num)) return `${currency} 0.00`;

  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Format odds to 2 decimal places max.
 * Per CLAUDE.md §7: never show more than 2 decimal places.
 */
export function formatOdds(odds: string | number): string {
  const num = typeof odds === "string" ? parseFloat(odds) : odds;

  if (isNaN(num)) return "—";

  return num.toFixed(2);
}

/**
 * Format a date for display.
 * Shows "Today", "Tomorrow", or the date.
 */
export function formatMatchDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (dateOnly.getTime() === today.getTime()) {
    return `Today, ${formatTime(date)}`;
  }

  if (dateOnly.getTime() === tomorrow.getTime()) {
    return `Tomorrow, ${formatTime(date)}`;
  }

  return new Intl.DateTimeFormat("en-KE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/**
 * Format time only (HH:MM).
 */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/**
 * Format a relative time (e.g., "2 min ago", "3h ago").
 */
export function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHour < 24) return `${diffHour}h ago`;
  if (diffDay < 7) return `${diffDay}d ago`;

  return formatMatchDate(dateStr);
}

/**
 * Truncate a string to maxLen and add ellipsis.
 */
export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

/**
 * Generate a unique idempotency key for payment/bet operations.
 */
export function generateIdempotencyKey(): string {
  return `${Date.now()}-${crypto.randomUUID()}`;
}

/**
 * Normalize a Kenyan phone number to +254XXXXXXXXX format.
 * Per CLAUDE.md §5: phone numbers must be normalised.
 */
export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");

  if (cleaned.startsWith("+254")) return cleaned;
  if (cleaned.startsWith("254")) return `+${cleaned}`;
  if (cleaned.startsWith("0")) return `+254${cleaned.slice(1)}`;
  if (cleaned.startsWith("7") || cleaned.startsWith("1")) return `+254${cleaned}`;

  return cleaned;
}

/**
 * Classname combiner (lightweight clsx alternative).
 */
export function cn(...classes: Array<string | boolean | undefined | null>): string {
  return classes.filter(Boolean).join(" ");
}
