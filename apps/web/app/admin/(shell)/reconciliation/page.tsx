"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, RefreshCw } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────

type ReconciliationRun = {
  id: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  scope: string;
  startedAt: string;
  finishedAt: string | null;
  totalCount: number;
  matchedCount: number;
  mismatchCount: number;
};

type ReconciliationDiscrepancy = {
  id: string;
  runId: string;
  paymentTransactionId: string | null;
  type: string;
  description: string;
  amount: string;
  currency: string;
  resolvedAt: string | null;
  createdAt: string;
};

type RunsResponse = { runs: ReconciliationRun[] };
type RunDetailResponse = { runId: string; count: number; discrepancies: ReconciliationDiscrepancy[] };

// ── Helpers ────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso)
  );
}

function statusBadge(status: string) {
  if (status === "COMPLETED") return "bg-emerald-100 text-emerald-700";
  if (status === "RUNNING") return "bg-sky-100 text-sky-700";
  if (status === "FAILED") return "bg-red-100 text-red-700";
  return "bg-slate-100 text-slate-600";
}

// ── Run row with expandable discrepancies ──────────────────────────────────

function RunRow({ run }: { run: ReconciliationRun }) {
  const [open, setOpen] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin", "reconciliation", run.id],
    queryFn: () => api.get<RunDetailResponse>(`/admin/dlq/reconciliation/${run.id}`),
    enabled: open,
  });

  return (
    <div className="border-b border-slate-100 last:border-none">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-slate-50/50 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold",
                statusBadge(run.status)
              )}
            >
              {run.status}
            </span>
            <span className="text-sm font-semibold text-slate-800 truncate">{run.scope}</span>
          </div>
          <div className="mt-1 flex items-center gap-4 text-xs text-slate-400">
            <span>Started: {formatDate(run.startedAt)}</span>
            {run.finishedAt && <span>Finished: {formatDate(run.finishedAt)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-5 shrink-0 text-sm font-mono tabular-nums">
          <span className="text-slate-500">
            <span className="text-slate-900 font-semibold">{run.totalCount}</span> checked
          </span>
          <span className="text-emerald-600">
            <span className="font-semibold">{run.matchedCount}</span> matched
          </span>
          {run.mismatchCount > 0 ? (
            <span className="text-red-600">
              <span className="font-semibold">{run.mismatchCount}</span> mismatches
            </span>
          ) : (
            <span className="text-slate-400">0 mismatches</span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-4">
          {isLoading && (
            <div className="space-y-2 animate-pulse">
              {[...Array(2)].map((_, i) => (
                <div key={i} className="h-10 rounded-lg bg-slate-200" />
              ))}
            </div>
          )}

          {isError && (
            <p className="text-sm text-red-600">Failed to load discrepancies.</p>
          )}

          {data && data.discrepancies.length === 0 && (
            <p className="text-sm text-emerald-700 font-medium">No discrepancies for this run.</p>
          )}

          {data && data.discrepancies.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-red-500">
                {data.count} discrepancy{data.count !== 1 ? "s" : ""} — for manual investigation only
              </p>
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-left font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Transaction</th>
                      <th className="px-4 py-2.5">Amount</th>
                      <th className="px-4 py-2.5">Description</th>
                      <th className="px-4 py-2.5">Detected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.discrepancies.map((d) => (
                      <tr key={d.id} className="border-b border-slate-50 last:border-none">
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                            {d.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {d.paymentTransactionId ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                          {d.currency} {d.amount}
                        </td>
                        <td className="px-4 py-3 max-w-[260px] text-slate-600 leading-tight">
                          {d.description}
                        </td>
                        <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                          {formatDate(d.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-400">
                Detection only — no auto-fix. Investigate each discrepancy against the Daraja STK
                push records and the ledger before taking action.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function ReconciliationPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "reconciliation"],
    queryFn: () => api.get<RunsResponse>("/admin/dlq/reconciliation"),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reconciliation</h1>
          <p className="mt-1 text-sm text-slate-500">
            Each run compares Daraja transaction records against the ledger. Discrepancies
            are surfaced here for <span className="font-semibold text-slate-700">manual investigation only</span> — no
            auto-correction is applied.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {isLoading && (
        <div className="rounded-[20px] border border-slate-200 bg-white overflow-hidden animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-slate-50 px-5 py-5 last:border-none">
              <div className="flex-1 space-y-2">
                <div className="h-4 w-48 rounded bg-slate-100" />
                <div className="h-3 w-32 rounded bg-slate-100" />
              </div>
              <div className="h-4 w-36 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load reconciliation runs:{" "}
          {error instanceof ApiClientError ? error.message : "Unknown error"}
        </div>
      )}

      {data && data.runs.length === 0 && (
        <div className="rounded-[20px] border border-emerald-200 bg-emerald-50 px-6 py-12 text-center">
          <p className="text-lg font-semibold text-emerald-800">No discrepancies detected</p>
          <p className="mt-1 text-sm text-emerald-600">
            No reconciliation runs found. Runs are triggered automatically on deposit/withdrawal
            webhook processing.
          </p>
        </div>
      )}

      {data && data.runs.length > 0 && (
        <div className="rounded-[20px] border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <p className="text-sm font-semibold text-slate-900">
              Last{" "}
              <span className="font-mono tabular-nums">{data.runs.length}</span> reconciliation
              runs — click a row to inspect discrepancies
            </p>
          </div>
          {data.runs.map((run) => (
            <RunRow key={run.id} run={run} />
          ))}
        </div>
      )}
    </div>
  );
}
