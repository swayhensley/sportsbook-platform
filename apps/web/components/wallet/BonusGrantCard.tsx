"use client";

import { Gift } from "lucide-react";
import type { BonusGrantSummaryParsed } from "@/lib/schemas/bonus";

function fmtKes(value: string): string {
  return Number(value).toLocaleString("en-KE", { minimumFractionDigits: 2 });
}

/** Clamp progress to 0–100% of the requirement. required 0 → 0% (avoids /0). */
export function wageringPercent(progress: string, required: string): number {
  const p = Number(progress);
  const r = Number(required);
  if (!(r > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((p / r) * 100)));
}

/**
 * Live-grant wagering card (ACTIVE/WAGERING only — the caller passes null for a
 * terminal/absent grant and renders nothing). Shows wagered X of Y with a
 * progress bar, the snapshotted min-odds term, and the expiry date.
 */
export default function BonusGrantCard({ grant }: { grant: BonusGrantSummaryParsed }) {
  const pct = wageringPercent(grant.wageringProgress, grant.wageringRequired);
  const expiry = grant.expiresAt
    ? new Date(grant.expiresAt).toLocaleDateString("en-KE", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  return (
    <div
      data-testid="bonus-grant-card"
      className="rounded-2xl border border-orange/20 bg-orange/5 p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-heading font-bold text-white">
          <Gift size={15} className="text-orange" />
          Bonus wagering
        </span>
        <span className="rounded-full bg-orange/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-orange">
          {grant.status}
        </span>
      </div>

      {/* Progress */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between text-[11px]">
          <span className="text-slate-400 font-medium">Wagered</span>
          <span className="font-mono tabular-nums text-white">
            KES {fmtKes(grant.wageringProgress)}
            <span className="text-slate-400"> of </span>
            KES {fmtKes(grant.wageringRequired)}
          </span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            data-testid="bonus-progress-bar"
            className="h-full rounded-full bg-orange transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="text-right text-[10px] font-mono tabular-nums text-orange">{pct}%</div>
      </div>

      {/* Terms */}
      <div className="space-y-1 border-t border-white/5 pt-2 text-[10px] text-slate-400">
        <p>
          Bets at odds ≥{" "}
          <span className="font-mono tabular-nums text-slate-200">{Number(grant.minOdds).toFixed(2)}</span>{" "}
          count toward your bonus.
        </p>
        {expiry && (
          <p>
            Expires <span className="text-slate-200">{expiry}</span>
          </p>
        )}
      </div>
    </div>
  );
}
