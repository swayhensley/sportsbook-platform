"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiClientError } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

type DlqEntry = {
  id: string;
  jobId: string | null;
  jobName: string;
  failureReason: string;
  attemptsMade: number;
  exhaustedAt: string;
  resolvedAt: string | null;
};

type SettlementDlqEntry = {
  id: string;
  betSlipId: string;
  jobId: string | null;
  failureReason: string;
  attemptsMade: number;
  exhaustedAt: string;
  resolvedAt: string | null;
};

type DlqListResponse = {
  count: number;
  entries: DlqEntry[];
  settlementCount?: number;
  settlementEntries?: SettlementDlqEntry[];
};

// ── Helpers ────────────────────────────────────────────────────────────────

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  const h = Math.floor(diff / 3_600_000);
  const d = Math.floor(diff / 86_400_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  return `${d}d ago`;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso)
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function SkeletonRows() {
  return (
    <div className="rounded-[20px] border border-slate-200 bg-white overflow-hidden">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="flex gap-4 border-b border-slate-50 px-5 py-4 last:border-none animate-pulse">
          <div className="h-4 w-32 rounded bg-slate-100" />
          <div className="h-4 w-24 rounded bg-slate-100" />
          <div className="h-4 w-8 rounded bg-slate-100" />
          <div className="h-4 flex-1 rounded bg-slate-100" />
          <div className="h-4 w-20 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function DlqPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "dlq"],
    queryFn: () => api.get<DlqListResponse>("/admin/dlq"),
    refetchInterval: 30_000,
  });

  const resolve = useMutation({
    mutationFn: (id: string) =>
      api.patch<{ entry: DlqEntry }>(`/admin/dlq/${id}/resolve`),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["admin", "dlq"] });
      const prev = queryClient.getQueryData<DlqListResponse>(["admin", "dlq"]);
      queryClient.setQueryData<DlqListResponse>(["admin", "dlq"], (old) => {
        if (!old) return old;
        const entries = old.entries.filter((e) => e.id !== id);
        return { count: entries.length, entries };
      });
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(["admin", "dlq"], ctx.prev);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "dlq"] }),
  });

  const retrySettlement = useMutation({
    mutationFn: (id: string) =>
      api.post<{ result: { entryId: string; resolved: boolean; outcome: string } }>(
        `/admin/dlq/settlement/${id}/retry`
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "dlq"] }),
  });

  const resolveError = resolve.error instanceof ApiClientError ? resolve.error.message : null;
  const retryError = retrySettlement.error instanceof ApiClientError ? retrySettlement.error.message : null;
  const settlementEntries = data?.settlementEntries ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dead Letter Queue</h1>
        <p className="mt-1 text-sm text-slate-500">
          Unresolved webhook failures. Each entry is a job the system exhausted retries on.
          Resolve manually after verifying the event was handled elsewhere.
        </p>
      </div>

      {resolveError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Resolve failed: {resolveError}
        </div>
      )}

      {isLoading && <SkeletonRows />}

      {isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load DLQ:{" "}
          {error instanceof ApiClientError ? error.message : "Unknown error"}
        </div>
      )}

      {data && data.entries.length === 0 && (
        <div className="rounded-[20px] border border-emerald-200 bg-emerald-50 px-6 py-12 text-center">
          <p className="text-lg font-semibold text-emerald-800">No unresolved webhook failures</p>
          <p className="mt-1 text-sm text-emerald-600">
            All jobs processed successfully. This is the good state.
          </p>
        </div>
      )}

      {data && data.entries.length > 0 && (
        <div className="rounded-[20px] border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <p className="text-sm font-semibold text-slate-900">
              <span className="font-mono tabular-nums text-red-600">{data.count}</span> unresolved
            </p>
            <p className="text-xs text-slate-400">Auto-refreshes every 30s</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="dlq-table">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3">Job name</th>
                  <th className="px-5 py-3">Job ID</th>
                  <th className="px-5 py-3">Attempts</th>
                  <th className="px-5 py-3">Failure reason</th>
                  <th className="px-5 py-3 whitespace-nowrap">Exhausted</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-slate-50 last:border-none hover:bg-slate-50/50 transition-colors"
                    data-testid="dlq-row"
                  >
                    <td className="px-5 py-4 font-semibold text-slate-800">{entry.jobName}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-500">
                      {entry.jobId ?? "—"}
                    </td>
                    <td className="px-5 py-4 font-mono tabular-nums text-slate-700">
                      {entry.attemptsMade}
                    </td>
                    <td className="px-5 py-4 max-w-[300px] truncate text-slate-600" title={entry.failureReason}>
                      {entry.failureReason}
                    </td>
                    <td
                      className="px-5 py-4 text-xs text-slate-400 whitespace-nowrap"
                      title={formatDate(entry.exhaustedAt)}
                    >
                      {relativeTime(entry.exhaustedAt)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => resolve.mutate(entry.id)}
                        disabled={resolve.isPending && resolve.variables === entry.id}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        data-testid={`resolve-btn-${entry.id}`}
                      >
                        {resolve.isPending && resolve.variables === entry.id
                          ? "Resolving…"
                          : "Resolve"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {retryError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Retry failed: {retryError}
        </div>
      )}

      {settlementEntries.length > 0 && (
        <div className="rounded-[20px] border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <p className="text-sm font-semibold text-slate-900">
              Settlement failures —{" "}
              <span className="font-mono tabular-nums text-red-600">{settlementEntries.length}</span> unresolved
            </p>
            <p className="text-xs text-slate-400">Bets stuck in ACCEPTED — retry to settle</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="settlement-dlq-table">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3">Bet slip ID</th>
                  <th className="px-5 py-3">Attempts</th>
                  <th className="px-5 py-3">Failure reason</th>
                  <th className="px-5 py-3 whitespace-nowrap">Exhausted</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {settlementEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-slate-50 last:border-none hover:bg-slate-50/50 transition-colors"
                    data-testid="settlement-dlq-row"
                  >
                    <td className="px-5 py-4 font-mono text-xs text-slate-700">{entry.betSlipId}</td>
                    <td className="px-5 py-4 font-mono tabular-nums text-slate-700">
                      {entry.attemptsMade}
                    </td>
                    <td className="px-5 py-4 max-w-[300px] truncate text-slate-600" title={entry.failureReason}>
                      {entry.failureReason}
                    </td>
                    <td
                      className="px-5 py-4 text-xs text-slate-400 whitespace-nowrap"
                      title={formatDate(entry.exhaustedAt)}
                    >
                      {relativeTime(entry.exhaustedAt)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => retrySettlement.mutate(entry.id)}
                        disabled={retrySettlement.isPending && retrySettlement.variables === entry.id}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        data-testid={`retry-btn-${entry.id}`}
                      >
                        {retrySettlement.isPending && retrySettlement.variables === entry.id
                          ? "Retrying…"
                          : "Retry"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
