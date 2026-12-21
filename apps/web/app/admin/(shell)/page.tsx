"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api, ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AlertTriangle, ChevronRight, Info, Maximize2, Users, Key, Calendar, Wallet, Landmark, CreditCard, Coins } from "lucide-react";
import { ADMIN_ROUTES } from "@/lib/constants";

// ── Types ──────────────────────────────────────────────────────────────────

type DlqListResponse = { count: number };
type ReconciliationRunsResponse = {
  runs: Array<{
    id: string;
    status: string;
    mismatchCount: number;
    finishedAt: string | null;
    startedAt: string;
  }>;
};
type MetricsResponse = {
  metrics: {
    since: string;
    betsToday: number;
    stakesToday: string;
    ggrToday: string;
    openLiability: string;
    totalUsers: number;
    todayRegs: number;
    monthlyRegs: number;
    totalBalance: string;
    todayDepositCount: number;
    todayDepositAmount: string;
    todayWithdrawalCount: number;
    todayWithdrawalAmount: string;
    monthlyDepositCount: number;
    monthlyDepositAmount: string;
    monthlyWithdrawalCount: number;
    monthlyWithdrawalAmount: string;
  };
};

function kes(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return `KES ${new Intl.NumberFormat("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(value)
  )}`;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso)
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function LiveCard({
  label,
  value,
  href,
  accent,
  loading,
  error,
}: {
  label: string;
  value: string | number | undefined;
  href?: string;
  accent: string;
  loading: boolean;
  error: boolean;
}) {
  const inner = (
    <div
      className={cn(
        "flex items-center justify-between p-6 bg-white border rounded-[20px] shadow-[0_4px_20px_rgba(0,0,0,0.01)] transition-all duration-200",
        href ? "hover:shadow-md hover:-translate-y-0.5 cursor-pointer" : "",
        accent
      )}
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        {loading ? (
          <div className="mt-2 h-8 w-16 animate-pulse rounded-lg bg-slate-100" />
        ) : error ? (
          <p className="mt-1 text-sm text-red-500">Error</p>
        ) : (
          <p className="mt-1 font-mono tabular-nums text-3xl font-bold text-slate-900">
            {value ?? "—"}
          </p>
        )}
      </div>
      {href && <ChevronRight className="h-5 w-5 text-slate-300" />}
    </div>
  );

  return href ? <Link href={href}>{inner}</Link> : inner;
}

function PendingCard({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between p-6 bg-white border border-slate-100 rounded-[20px] opacity-60">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        <p className="mt-1 font-mono text-sm text-slate-400">pending endpoint</p>
      </div>
      <Info className="h-4 w-4 text-slate-300" />
    </div>
  );
}

function PremiumDashboardCard({
  title,
  value,
  subtitle,
  icon: Icon,
  symbol,
  gradient,
  href,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ComponentType<any>;
  symbol?: string;
  gradient: string;
  href: string;
}) {
  return (
    <Link href={href}>
      <div
        className={cn(
          "relative flex flex-col justify-between p-5 border rounded-2xl shadow-[0_4px_12px_rgba(0,0,0,0.02)] transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 cursor-pointer overflow-hidden h-full",
          gradient
        )}
      >
        {/* Top row */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800 tracking-wide select-none">{title}</span>
          <Maximize2 className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600 transition-colors" />
        </div>

        {/* Bottom row */}
        <div className="mt-5 flex items-center gap-3">
          {/* White square card for the icon */}
          <div className="w-9 h-9 rounded-xl bg-white border border-slate-100/80 flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.03)] shrink-0">
            {Icon ? (
              <Icon className="h-4 w-4 text-slate-700" />
            ) : (
              <span className="font-mono font-bold text-xs text-slate-700">{symbol}</span>
            )}
          </div>
          <div className="min-w-0">
            <span className="font-mono font-bold text-lg md:text-xl text-slate-900 tracking-tight select-all leading-none">
              {value}
            </span>
            {subtitle && (
              <p className="mt-0.5 text-[11px] text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
// ── Page ───────────────────────────────────────────────────────────────────

export default function AdminDashboardPage() {
  const dlq = useQuery({
    queryKey: ["admin", "dlq"],
    queryFn: () => api.get<DlqListResponse>("/admin/dlq"),
    refetchInterval: 60_000,
  });

  const reconciliation = useQuery({
    queryKey: ["admin", "reconciliation"],
    queryFn: () => api.get<ReconciliationRunsResponse>("/admin/dlq/reconciliation"),
  });

  const metrics = useQuery({
    queryKey: ["admin", "metrics"],
    queryFn: () => api.get<MetricsResponse>("/admin/metrics"),
    refetchInterval: 10_000, // 10-second live refresh for deposits/balances
  });
  const m = metrics.data?.metrics;

  const latestRun = reconciliation.data?.runs[0] ?? null;
  const totalMismatches = reconciliation.data?.runs
    .slice(0, 5)
    .reduce((sum, r) => sum + r.mismatchCount, 0);

  const totalUsersCount = m?.totalUsers ?? 0;
  const todayRegsCount = m?.todayRegs ?? 0;
  const monthlyRegsCount = m?.monthlyRegs ?? 0;
  const totalBalanceVal = m?.totalBalance != null ? parseFloat(m.totalBalance) : 0;
  const formattedTotalBalance = m?.totalBalance != null ? kes(m.totalBalance) ?? "KES 0.00" : "KES 0.00";
  // Deposit / withdrawal live values
  const todayDeposits = kes(m?.todayDepositAmount) ?? "KES 0.00";
  const todayDepositsCount = m?.todayDepositCount ?? 0;
  const todayWithdrawals = kes(m?.todayWithdrawalAmount) ?? "KES 0.00";
  const todayWithdrawalsCount = m?.todayWithdrawalCount ?? 0;
  const monthlyDeposits = kes(m?.monthlyDepositAmount) ?? "KES 0.00";
  const monthlyDepositsCount = m?.monthlyDepositCount ?? 0;
  const monthlyWithdrawals = kes(m?.monthlyWithdrawalAmount) ?? "KES 0.00";
  const monthlyWithdrawalsCount = m?.monthlyWithdrawalCount ?? 0;

  return (
    <div className="space-y-8 pb-10">
      <div className="flex items-start justify-between gap-4 py-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
        <p className="text-xs text-slate-400 mt-1">Live data · auto-refreshes</p>
      </div>

      {/* ── Platform metrics (live) ──────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Platform metrics — today
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <LiveCard
            label="GGR (today)"
            value={kes(m?.ggrToday)}
            accent="border-emerald-200"
            loading={metrics.isLoading}
            error={metrics.isError}
          />
          <LiveCard
            label="Bets placed (today)"
            value={m?.betsToday}
            accent="border-slate-200"
            loading={metrics.isLoading}
            error={metrics.isError}
          />
          <LiveCard
            label="Stakes (today)"
            value={kes(m?.stakesToday)}
            accent="border-slate-200"
            loading={metrics.isLoading}
            error={metrics.isError}
          />
          <LiveCard
            label="Open liability"
            value={kes(m?.openLiability)}
            accent="border-amber-200"
            loading={metrics.isLoading}
            error={metrics.isError}
          />
        </div>
      </div>

      {/* ── Operations (live) ────────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Operations — live
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <LiveCard
            label="DLQ — Unresolved failures"
            value={dlq.data?.count}
            href={ADMIN_ROUTES.DLQ}
            loading={dlq.isLoading}
            error={dlq.isError}
            accent={
              dlq.data?.count
                ? "border-red-200 hover:border-red-300"
                : "border-emerald-200 hover:border-emerald-300"
            }
          />
          <LiveCard
            label="Reconciliation mismatches (last 5 runs)"
            value={totalMismatches}
            href={ADMIN_ROUTES.RECONCILIATION}
            loading={reconciliation.isLoading}
            error={reconciliation.isError}
            accent={
              totalMismatches
                ? "border-amber-200 hover:border-amber-300"
                : "border-slate-200 hover:border-slate-300"
            }
          />
        </div>
      </div>

      {/* DLQ alert banner */}
      {dlq.data != null && dlq.data.count > 0 && (
        <Link
          href={ADMIN_ROUTES.DLQ}
          className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 transition hover:bg-red-100"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          <p className="text-sm font-semibold text-red-700">
            <span className="font-mono tabular-nums">{dlq.data.count}</span> unresolved webhook
            failure{dlq.data.count !== 1 ? "s" : ""} in the DLQ — review now
          </p>
          <ChevronRight className="ml-auto h-4 w-4 text-red-400" />
        </Link>
      )}

      {/* Last reconciliation run */}
      {latestRun && (
        <div className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Last reconciliation run
          </p>
          <div className="mt-3 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">{latestRun.status}</p>
              <p className="text-xs text-slate-400">{formatDate(latestRun.startedAt)}</p>
            </div>
            <p className={cn(
              "font-mono tabular-nums text-2xl font-bold",
              latestRun.mismatchCount > 0 ? "text-red-600" : "text-emerald-600"
            )}>
              {latestRun.mismatchCount} mismatch{latestRun.mismatchCount !== 1 ? "es" : ""}
            </p>
          </div>
          {latestRun.mismatchCount > 0 && (
            <Link
              href={ADMIN_ROUTES.RECONCILIATION}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 hover:text-amber-700"
            >
              Review discrepancies <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* ── Platform metrics cards ─────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Platform Metrics
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <PremiumDashboardCard
            title="Total Users"
            value={metrics.isLoading ? "..." : totalUsersCount.toLocaleString()}
            icon={Users}
            gradient="bg-gradient-to-br from-[#EBF0FF] to-[#E3DFFF] border-indigo-100/60"
            href={ADMIN_ROUTES.USERS}
          />
          <PremiumDashboardCard
            title="Today's Registrations"
            value={metrics.isLoading ? "..." : todayRegsCount.toLocaleString()}
            icon={Key}
            gradient="bg-gradient-to-br from-[#E2F7FC] to-[#DDF0FF] border-sky-100/60"
            href={ADMIN_ROUTES.USERS}
          />
          <PremiumDashboardCard
            title="Today's Deposits"
            value={metrics.isLoading ? "..." : todayDeposits}
            subtitle={metrics.isLoading ? undefined : `${todayDepositsCount} transaction${todayDepositsCount !== 1 ? "s" : ""}`}
            symbol="KES"
            gradient="bg-gradient-to-br from-[#FFF1F2] to-[#FFE4E6] border-rose-100/60"
            href={ADMIN_ROUTES.DEPOSITS}
          />
          <PremiumDashboardCard
            title="Today's Withdrawals"
            value={metrics.isLoading ? "..." : todayWithdrawals}
            subtitle={metrics.isLoading ? undefined : `${todayWithdrawalsCount} transaction${todayWithdrawalsCount !== 1 ? "s" : ""}`}
            icon={Coins}
            gradient="bg-gradient-to-br from-[#E6F9F0] to-[#D1FAE5] border-emerald-100/60"
            href={ADMIN_ROUTES.WITHDRAWALS}
          />
          <PremiumDashboardCard
            title="Monthly Registrations"
            value={metrics.isLoading ? "..." : monthlyRegsCount.toLocaleString()}
            icon={Calendar}
            gradient="bg-gradient-to-br from-[#FFFBEB] to-[#FEF3C7] border-amber-100/60"
            href={ADMIN_ROUTES.USERS}
          />
          <PremiumDashboardCard
            title="Monthly Deposits"
            value={metrics.isLoading ? "..." : monthlyDeposits}
            subtitle={metrics.isLoading ? undefined : `${monthlyDepositsCount} transaction${monthlyDepositsCount !== 1 ? "s" : ""}`}
            icon={Wallet}
            gradient="bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] border-blue-100/60"
            href={ADMIN_ROUTES.DEPOSITS}
          />
          <PremiumDashboardCard
            title="Monthly Withdrawals"
            value={metrics.isLoading ? "..." : monthlyWithdrawals}
            subtitle={metrics.isLoading ? undefined : `${monthlyWithdrawalsCount} transaction${monthlyWithdrawalsCount !== 1 ? "s" : ""}`}
            icon={Landmark}
            gradient="bg-gradient-to-br from-[#FAF5FF] to-[#F3E8FF] border-purple-100/60"
            href={ADMIN_ROUTES.WITHDRAWALS}
          />
          <PremiumDashboardCard
            title="Total Wallet Balance"
            value={metrics.isLoading ? "..." : formattedTotalBalance}
            icon={CreditCard}
            gradient="bg-gradient-to-br from-[#FFF7ED] to-[#FFEDD5] border-orange-100/60"
            href={ADMIN_ROUTES.WALLETS}
          />
        </div>
      </div>
      {/* ── Quick links ───────────────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Quick actions
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: "Inspect DLQ", href: ADMIN_ROUTES.DLQ, desc: "Review failed webhooks" },
            { label: "Manual Settlement", href: ADMIN_ROUTES.SETTLEMENT, desc: "Settle an event by ID" },
            { label: "Reconciliation", href: ADMIN_ROUTES.RECONCILIATION, desc: "Ledger vs Daraja check" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md hover:-translate-y-0.5"
            >
              <p className="font-semibold text-slate-800">{item.label}</p>
              <p className="mt-1 text-xs text-slate-400">{item.desc}</p>
              <ChevronRight className="mt-3 h-4 w-4 text-slate-300" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
