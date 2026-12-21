"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api";
import { AlertTriangle, CheckCircle } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────

type SettlementBetResult = {
  betSlipId: string;
  userId: string;
  outcome: string;
  payout?: number;
};

type SettlementResponse = {
  success: true;
  eventId: string;
  resultHash: string;
  settledAt: string;
  betsProcessed: number;
  results: SettlementBetResult[];
};

// ── Page ───────────────────────────────────────────────────────────────────

type Step = "form" | "confirm" | "result";

export default function SettlementPage() {
  const [eventId, setEventId] = useState("");
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");
  const [step, setStep] = useState<Step>("form");
  const [validationError, setValidationError] = useState<string | null>(null);

  const settle = useMutation({
    mutationFn: (body: { eventId: string; homeScore: number; awayScore: number }) =>
      api.post<SettlementResponse>("/admin/results", body),
  });

  const handleReview = () => {
    setValidationError(null);
    if (!eventId.trim()) {
      setValidationError("Event ID is required.");
      return;
    }
    const home = Number(homeScore);
    const away = Number(awayScore);
    if (!Number.isFinite(home) || home < 0 || !Number.isInteger(home)) {
      setValidationError("Home score must be a non-negative integer.");
      return;
    }
    if (!Number.isFinite(away) || away < 0 || !Number.isInteger(away)) {
      setValidationError("Away score must be a non-negative integer.");
      return;
    }
    setStep("confirm");
  };

  const handleConfirm = () => {
    settle.mutate(
      {
        eventId: eventId.trim(),
        homeScore: Number(homeScore),
        awayScore: Number(awayScore),
      },
      { onSuccess: () => setStep("result") }
    );
  };

  const reset = () => {
    setEventId("");
    setHomeScore("");
    setAwayScore("");
    setStep("form");
    setValidationError(null);
    settle.reset();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Manual Settlement</h1>
        <p className="mt-1 text-sm text-slate-500">
          Emergency escape hatch — use when the results webhook fails to fire. Enter the final
          score and the system will automatically determine winners and losers.{" "}
          <span className="font-semibold text-slate-700">This moves money.</span> Confirm before submitting.
        </p>
      </div>

      {/* ── Step: Form ──────────────────────────────────────────────────── */}
      {step === "form" && (
        <div className="rounded-[20px] border border-slate-200 bg-white p-6 shadow-sm space-y-6">
          {validationError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {validationError}
            </div>
          )}

          {/* Event ID */}
          <div>
            <label className="block text-sm font-semibold text-slate-700" htmlFor="eventId">
              Event ID
            </label>
            <p className="mt-0.5 text-xs text-slate-400">
              The internal event / match ID (e.g. <code>evt_abc123</code> or the external odds event ID).
            </p>
            <input
              id="eventId"
              type="text"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              placeholder="e.g. evt_abc123"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 font-mono text-sm text-slate-900 outline-none transition focus:border-[#4a3aff] focus:bg-white"
              data-testid="event-id-input"
            />
          </div>

          {/* Score inputs */}
          <div>
            <p className="block text-sm font-semibold text-slate-700 mb-1">Final Score</p>
            <p className="text-xs text-slate-400 mb-3">
              Enter the final full-time score. The system will automatically grade all bets (Home Win / Draw / Away Win etc.) from these numbers.
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="homeScore">
                  Home Score
                </label>
                <input
                  id="homeScore"
                  type="number"
                  min="0"
                  step="1"
                  value={homeScore}
                  onChange={(e) => setHomeScore(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-2xl font-bold text-center text-slate-900 outline-none transition focus:border-[#4a3aff] focus:bg-white"
                  data-testid="home-score-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1" htmlFor="awayScore">
                  Away Score
                </label>
                <input
                  id="awayScore"
                  type="number"
                  min="0"
                  step="1"
                  value={awayScore}
                  onChange={(e) => setAwayScore(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-2xl font-bold text-center text-slate-900 outline-none transition focus:border-[#4a3aff] focus:bg-white"
                  data-testid="away-score-input"
                />
              </div>
            </div>

            {/* Live preview */}
            {homeScore !== "" && awayScore !== "" && (
              <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-center">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Result preview</span>
                <div className="mt-1 text-lg font-bold text-slate-800 font-mono">
                  {Number(homeScore) > Number(awayScore)
                    ? "🏠 Home Win"
                    : Number(awayScore) > Number(homeScore)
                    ? "✈️ Away Win"
                    : "🤝 Draw"}{" "}
                  <span className="text-slate-400">({homeScore} – {awayScore})</span>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleReview}
            className="w-full rounded-xl bg-[#4a3aff] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a2cee] active:scale-[0.99]"
            data-testid="review-btn"
          >
            Review settlement →
          </button>
        </div>
      )}

      {/* ── Step: Confirm ──────────────────────────────────────────────── */}
      {step === "confirm" && (
        <div className="rounded-[20px] border border-amber-200 bg-amber-50 p-6 shadow-sm space-y-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-900">Confirm settlement — this cannot be undone</p>
              <p className="mt-1 text-xs text-amber-700">
                All open bets on event <code className="font-mono bg-amber-100 px-1 rounded">{eventId}</code> will
                be graded and wallets credited/debited accordingly.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-white p-4 text-sm divide-y divide-slate-100">
            <div className="flex justify-between py-2">
              <span className="text-slate-500 font-medium">Event ID</span>
              <span className="font-mono font-semibold text-slate-800">{eventId}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500 font-medium">Home Score</span>
              <span className="font-mono font-bold text-slate-800 text-lg">{homeScore}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500 font-medium">Away Score</span>
              <span className="font-mono font-bold text-slate-800 text-lg">{awayScore}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500 font-medium">Outcome</span>
              <span className="font-semibold text-slate-800">
                {Number(homeScore) > Number(awayScore)
                  ? "🏠 Home Win"
                  : Number(awayScore) > Number(homeScore)
                  ? "✈️ Away Win"
                  : "🤝 Draw"}
              </span>
            </div>
          </div>

          {settle.error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {settle.error instanceof ApiClientError
                ? settle.error.message
                : "An unexpected error occurred. Please try again."}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setStep("form")}
              disabled={settle.isPending}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              ← Back
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={settle.isPending}
              className="flex-[2] rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 active:scale-[0.99] disabled:opacity-60"
              data-testid="confirm-settle-btn"
            >
              {settle.isPending ? "Settling…" : "Confirm & Settle"}
            </button>
          </div>
        </div>
      )}

      {/* ── Step: Result ───────────────────────────────────────────────── */}
      {step === "result" && settle.data && (
        <div className="rounded-[20px] border border-emerald-200 bg-emerald-50 p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <CheckCircle className="h-6 w-6 text-emerald-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-emerald-900">Settlement complete</p>
              <p className="mt-0.5 text-xs text-emerald-700">
                {settle.data.betsProcessed} bet{settle.data.betsProcessed !== 1 ? "s" : ""} processed on{" "}
                {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(
                  new Date(settle.data.settledAt)
                )}
              </p>
            </div>
          </div>

          {settle.data.results.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-2.5">Bet Slip</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5 text-right">Payout (KES)</th>
                  </tr>
                </thead>
                <tbody>
                  {settle.data.results.map((r) => (
                    <tr key={r.betSlipId} className="border-b border-slate-50 last:border-none">
                      <td className="px-4 py-2 font-mono text-xs text-slate-600 truncate max-w-[160px]">
                        {r.betSlipId}
                      </td>
                      <td className={`px-4 py-2 font-semibold text-xs ${
                        r.outcome === "WON" ? "text-emerald-700" :
                        r.outcome === "LOST" ? "text-red-600" : "text-amber-600"
                      }`}>
                        {r.outcome}
                      </td>
                      <td className="px-4 py-2 text-right font-mono font-semibold text-slate-800">
                        {r.payout != null ? r.payout.toFixed(2) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button
            type="button"
            onClick={reset}
            className="w-full rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
          >
            Settle another event
          </button>
        </div>
      )}
    </div>
  );
}
