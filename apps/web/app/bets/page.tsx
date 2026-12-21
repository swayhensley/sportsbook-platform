"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES, CASHOUT_ENABLED } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { api, ApiClientError } from "@/lib/api";
import CashoutSkeleton from "@/components/ui/skeletons/CashoutSkeleton";
import DepositSkeleton from "@/components/ui/skeletons/DepositSkeleton";
import {
  ArrowLeft,
  History,
  Check,
  X,
  Clock,
  AlertCircle,
  HelpCircle,
  TrendingUp,
  Loader2,
  ArrowDownLeft,
  ArrowUpRight
} from "lucide-react";

// ── Translation Dictionary (next-intl compatible) ──
const TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {
    "bets.title": "Bet History",
    "bets.subtitle": "Track your sports predictions and cash out early",
    "bets.open": "Open Bets",
    "bets.settled": "Settled Bets",
    "bets.transactions": "Transactions",
    "bets.stake": "Stake",
    "bets.odds": "Total Odds",
    "bets.return": "Return",
    "bets.estReturn": "Est. Return",
    "bets.cashout": "Cashout",
    "bets.cashoutValue": "Cashout: {amount} KES",
    "bets.cashoutProcessing": "Processing Cashout...",
    "bets.cashoutSuccess": "Bet successfully cashed out for {amount} KES.",
    "bets.cashoutFailed": "Cashout failed. Please try again.",
    "bets.emptyActive": "You don't have any active open bets at the moment.",
    "bets.emptySettled": "You don't have any settled bet slips in your history.",
    "bets.emptyTx": "No transactions found in your history.",
    "bets.startBetting": "Start Betting",
    "bets.loading": "Loading your history...",
    "bets.error": "Failed to load history.",
    "bets.tryAgain": "Try Again",
    "bets.id": "ID",
    "bets.pick": "Pick",
    "bets.payout": "Payout",
    "bets.txType": "Type",
    "bets.txAmount": "Amount",
    "bets.txBalance": "Balance",
    "bets.txRef": "Reference",
    "bets.txDate": "Date",
    "bets.prevPage": "Previous",
    "bets.nextPage": "Next",
    "bets.authenticating": "Verifying session...",
    "bets.authRequired": "Authentication Required",
    "bets.authRequiredMsg": "Log in to your Sportsbook Platform account to track wagers, inspect results, and process cashouts.",
    "bets.logIn": "Log In",
    "bets.createAccount": "Create Account"
  },
  sw: {
    "bets.title": "Historia ya Ubashiri",
    "bets.subtitle": "Fuatilia utabiri wako na upate pesa mapema",
    "bets.open": "Mabashiri Wazi",
    "bets.settled": "Mabashiri Yaliyolipwa",
    "bets.transactions": "Miamala",
    "bets.stake": "Dau",
    "bets.odds": "Alama Zote",
    "bets.return": "Mawindo",
    "bets.estReturn": "Mawindo Kadiri",
    "bets.cashout": "Cashout",
    "bets.cashoutValue": "Cashout: {amount} KES",
    "bets.cashoutProcessing": "Inakata Cashout...",
    "bets.cashoutSuccess": "Ubashiri umefanikiwa kutoa cashout ya {amount} KES.",
    "bets.cashoutFailed": "Kutoa pesa mapema kumeshindwa. Tafadhali jaribu tena.",
    "bets.emptyActive": "Huna ubashiri wowote unaoendelea kwa sasa.",
    "bets.emptySettled": "Huna historia ya ubashiri uliokamilika.",
    "bets.emptyTx": "Hakuna miamala iliyopatikana kwenye historia yako.",
    "bets.startBetting": "Anza Kubeti",
    "bets.loading": "Kupakia historia yako...",
    "bets.error": "Imeshindwa kupakia historia.",
    "bets.tryAgain": "Jaribu Tena",
    "bets.id": "ID",
    "bets.pick": "Chaguo",
    "bets.payout": "Malipo",
    "bets.txType": "Aina",
    "bets.txAmount": "Kiasi",
    "bets.txBalance": "Salio",
    "bets.txRef": "Rejea",
    "bets.txDate": "Tarehe",
    "bets.prevPage": "Kabla",
    "bets.nextPage": "Mbele",
    "bets.authenticating": "Inathibitisha akaunti...",
    "bets.authRequired": "Unatakiwa Kuingia",
    "bets.authRequiredMsg": "Ingia kwenye akaunti yako ya Sportsbook Platform ili kufuatilia mabashiri, kuangalia matokeo na kukata cashout.",
    "bets.logIn": "Ingia",
    "bets.createAccount": "Fungua Akaunti"
  }
};

function useTranslations(namespace?: string) {
  const locale = (typeof window !== "undefined" && localStorage.getItem("sportsbook_platform_locale")) || "en";
  const dict = TRANSLATIONS[locale] || TRANSLATIONS.en;
  return (key: string) => {
    const fullKey = namespace ? `${namespace}.${key}` : key;
    return (dict && dict[fullKey]) || fullKey;
  };
}

type BetLegItem = {
  id: string;
  status: "PENDING" | "WON" | "LOST" | "VOID";
  odds: string;
  selectionName: string;
  marketName: string;
  eventName: string;
};

type BetItem = {
  id: string;
  type: "SINGLE" | "MULTI";
  status: "ACCEPTED" | "PENDING" | "WON" | "LOST" | "VOID" | "CANCELLED" | "CASHED_OUT";
  stakeAmount: string;
  totalOdds: string;
  potentialPayout: string;
  settledPayout: string | null;
  currency: string;
  legs: BetLegItem[];
  acceptedAt: string | null;
  settledAt: string | null;
  createdAt: string;
};

type TransactionItem = {
  id: string;
  type: string;
  status: string;
  amount: string;
  currency: string;
  balanceBefore: string;
  balanceAfter: string;
  reference: string;
  createdAt: string;
};

export default function BetsPage() {
  const router = useRouter();
  const t = useTranslations("bets");
  const queryClient = useQueryClient();

  const { isAuthenticated, isLoading: authLoading, syncBalance } = useAuthStore();

  const [activeTab, setActiveTab] = useState<"open" | "settled" | "transactions">("open");
  const [page, setPage] = useState<number>(1);
  const [txPage, setTxPage] = useState<number>(1);
  const limit = 20;

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cashoutSuccess, setCashoutSuccess] = useState<string | null>(null);

  // Fetch Bets History Query
  const { data: betsData, isLoading: loadingBets, error: betsError } = useQuery({
    queryKey: ["bets-history", activeTab, page],
    queryFn: async () => {
      const params: Record<string, string | number | boolean | undefined> = {
        page,
        limit
      };
      if (activeTab === "open") {
        params.status = "ACCEPTED";
      }
      return api.get<{ success: boolean; bets: BetItem[] }>("/bets", params);
    },
    enabled: activeTab !== "transactions" && isAuthenticated,
  });

  // Fetch Transaction History Query
  const { data: txData, isLoading: loadingTx, error: txError } = useQuery({
    queryKey: ["wallet-transactions", txPage],
    queryFn: async () => {
      const offset = (txPage - 1) * limit;
      return api.get<{ success: boolean; data: TransactionItem[] }>("/wallets/transactions", {
        limit,
        offset
      });
    },
    enabled: activeTab === "transactions" && isAuthenticated,
  });

  // Cashout Mutation using TanStack Mutation
  const cashoutMutation = useMutation({
    mutationFn: async (betId: string) => {
      return api.post<{ success: boolean; cashoutAmount: string; status: string }>(
        `/bets/${betId}/cashout`
      );
    },
    onSuccess: async (res) => {
      setCashoutSuccess(
        t("cashoutSuccess").replace("{amount}", Number(res.cashoutAmount).toFixed(2))
      );
      await syncBalance();
      queryClient.invalidateQueries({ queryKey: ["bets-history"] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(t("cashoutFailed"));
      }
    }
  });

  // Classification Helpers
  const openBets = activeTab === "open" ? (betsData?.bets ?? []) : [];
  const settledBets = activeTab === "settled" 
    ? (betsData?.bets ?? []).filter((b) => b.status !== "ACCEPTED" && b.status !== "PENDING")
    : [];

  const transactions = txData?.data ?? [];

  const hasMoreBets = (betsData?.bets ?? []).length === limit;
  const hasMoreTx = transactions.length === limit;

  // Format Helper
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString("en-KE", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "ACCEPTED":
      case "PENDING":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0255F8]/20 border border-[#0255F8]/40 text-[10px] font-bold text-[#60a5fa]">
            <Clock size={10} /> Active
          </span>
        );
      case "WON":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-400">
            <Check size={10} /> Won
          </span>
        );
      case "LOST":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-[10px] font-bold text-red-400">
            <X size={10} /> Lost
          </span>
        );
      case "CASHED_OUT":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-400">
            <TrendingUp size={10} /> Cashed Out
          </span>
        );
      case "VOID":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold text-slate-400">
            <AlertCircle size={10} /> Void
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold text-slate-400">
            <HelpCircle size={10} /> {status}
          </span>
        );
    }
  };

  const getLegStatusIcon = (status: string) => {
    switch (status) {
      case "WON":
        return <Check size={14} className="text-emerald-400" />;
      case "LOST":
        return <X size={14} className="text-red-400" />;
      case "VOID":
        return <AlertCircle size={14} className="text-slate-400" />;
      default:
        return <Clock size={14} className="text-slate-500 animate-pulse" />;
    }
  };

  const isCreditType = (type: string) => {
    const credits = [
      "DEPOSIT",
      "BET_WIN_CREDIT",
      "BET_REFUND",
      "GAME_WIN_CREDIT",
      "GAME_REFUND",
      "BONUS_CREDIT",
      "ADJUSTMENT_CREDIT",
      "WITHDRAWAL_REVERSAL"
    ];
    return credits.includes(type);
  };

  const getTransactionTitle = (type: string) => {
    switch (type) {
      case "DEPOSIT":
        return "M-Pesa Deposit";
      case "WITHDRAWAL":
      case "WITHDRAWAL_HOLD":
        return "M-Pesa Withdrawal";
      case "WITHDRAWAL_REVERSAL":
        return "Withdrawal Reversal";
      case "BET_DEBIT":
        return "Sports Bet Placement";
      case "BET_WIN_CREDIT":
        return "Sports Bet Winnings";
      case "BET_REFUND":
        return "Sports Bet Refund";
      case "GAME_DEBIT":
        return "Casino Play Debit";
      case "GAME_WIN_CREDIT":
        return "Casino Play Winnings";
      case "GAME_REFUND":
        return "Casino Play Refund";
      case "BONUS_CREDIT":
        return "Bonus Awarded";
      case "BONUS_DEBIT":
        return "Bonus Deduction";
      default:
        return type.replace(/_/g, " ");
    }
  };

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace(ROUTES.LOGIN);
    }
  }, [isAuthenticated, authLoading, router]);

  // Loading spinner during initial auth check
  if (authLoading || !isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#0C0E14] text-white">
          <Loader2 size={40} className="text-[#F36B21] animate-spin mb-3" />
          <p className="text-xs text-slate-400 font-medium">{t("authenticating")}</p>
        </div>
      </PageShell>
    );
  }

  // Determine which list to display
  const activeBetsList = activeTab === "open" ? openBets : settledBets;
  const isBetsTab = activeTab !== "transactions";
  const hasItems = isBetsTab ? activeBetsList.length > 0 : transactions.length > 0;
  const isLoadingData = isBetsTab ? loadingBets : loadingTx;
  const hasError = isBetsTab ? !!betsError : !!txError;

  return (
    <PageShell>
      {/* Outer wrapper overriding layout background to custom dark navy #0C0E14 */}
      <div className="min-h-[calc(100dvh-112px)] bg-[#0C0E14] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-3 space-y-6">
        <div className="max-w-md mx-auto space-y-6">

          {/* Header navigation bar */}
          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.ACCOUNT}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex flex-col">
              <h1 className="text-base font-heading font-bold text-white leading-tight">
                {t("title")}
              </h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-1">
                {t("subtitle")}
              </span>
            </div>
          </div>

          {/* ── Tab Switcher ── */}
          <div className="flex border-b border-white/5">
            {[
              { id: "open", label: t("open") },
              { id: "settled", label: t("settled") },
              { id: "transactions", label: t("transactions") }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  setPage(1);
                  setTxPage(1);
                  setErrorMsg(null);
                  setCashoutSuccess(null);
                }}
                className={`flex-1 pb-3 text-xs font-semibold border-b-2 text-center transition-all ${
                  activeTab === tab.id
                    ? "text-[#F36B21] border-[#F36B21]"
                    : "text-[#64748B]/55 border-transparent hover:text-white/80"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── Cashout success messages ── */}
          {cashoutSuccess && (
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs font-semibold leading-relaxed flex gap-2">
              <Check size={16} className="text-emerald-500 flex-shrink-0 mt-0.5" />
              <span className="font-mono tabular-nums">{cashoutSuccess}</span>
            </div>
          )}

          {/* ── Error messages ── */}
          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-950/20 text-red-400 text-xs leading-relaxed flex gap-2">
              <AlertCircle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{t("error")}</p>
                <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* ── Loading Skeleton screens ── */}
          {isLoadingData && (
            <div className="space-y-4">
              <DepositSkeleton />
              <DepositSkeleton />
            </div>
          )}

          {/* ── Error state ── */}
          {!isLoadingData && hasError && (
            <div className="bg-[#131720] rounded-2xl border border-white/5 p-8 text-center space-y-3">
              <AlertCircle size={32} className="text-red-500 mx-auto" />
              <p className="text-xs font-semibold text-white">{t("error")}</p>
              <button
                onClick={() => (isBetsTab ? queryClient.invalidateQueries({ queryKey: ["bets-history"] }) : queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] }))}
                className="py-2 px-5 rounded-full bg-[#F36B21] text-white font-bold text-xs hover:bg-[#D4561C] transition-all"
              >
                {t("tryAgain")}
              </button>
            </div>
          )}

          {/* ── Empty lists ── */}
          {!isLoadingData && !hasError && !hasItems && (
            <div className="bg-[#131720] rounded-2xl border border-white/5 p-8 text-center space-y-3 shadow-md">
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                <History size={20} />
              </div>
              <p className="text-xs font-semibold text-white">No records found</p>
              <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                {activeTab === "open"
                  ? t("emptyActive")
                  : activeTab === "settled"
                  ? t("emptySettled")
                  : t("emptyTx")}
              </p>
              {isBetsTab && (
                <Link
                  href={ROUTES.HOME}
                  className="inline-flex py-2.5 px-5 rounded-full bg-[#F36B21] text-white font-bold text-xs hover:bg-[#D4561C] transition-all"
                >
                  {t("startBetting")}
                </Link>
              )}
            </div>
          )}

          {/* ── Bets lists layout (Open Bets or Settled Bets) ── */}
          {!isLoadingData && !hasError && isBetsTab && hasItems && (
            <div className="space-y-4">
              {activeBetsList.map((bet) => {
                const estimatedCashout = Number(bet.stakeAmount) * 0.70;
                const isEligibleForCashout = CASHOUT_ENABLED && bet.status === "ACCEPTED" && !bet.legs.some((l) => l.status === "LOST");

                // Layout settled colors
                let accentClasses = "bg-[#131720] border-[rgba(46,49,146,0.15)]";
                if (activeTab === "settled") {
                  if (bet.status === "WON") {
                    accentClasses = "bg-[#22C55E]/10 border-[#22C55E]/20 text-emerald-400";
                  } else if (bet.status === "LOST") {
                    accentClasses = "bg-[#DC2626]/10 border-[#DC2626]/20 text-red-400";
                  } else if (bet.status === "VOID" || bet.status === "CANCELLED") {
                    accentClasses = "bg-slate-900/40 border-white/5 text-slate-400";
                  }
                }

                return (
                  <div
                    key={bet.id}
                    className={`rounded-2xl border overflow-hidden shadow-md flex flex-col transition-all duration-150 ${accentClasses}`}
                  >
                    {/* Bet Card Header */}
                    <div className="p-4 bg-black/10 border-b border-white/5 flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 tracking-wide uppercase">
                          {bet.type} Bet
                        </span>
                        <span className="text-[9px] text-slate-500 font-mono mt-0.5 tabular-nums">
                          {t("id")}: {bet.id.slice(0, 12)}...
                        </span>
                      </div>
                      {getStatusBadge(bet.status)}
                    </div>

                    {/* Bet Legs detail list */}
                    <div className="p-4 divide-y divide-white/5 space-y-3.5">
                      {bet.legs.map((leg, index) => (
                        <div
                          key={leg.id || index}
                          className={`flex items-start justify-between gap-3 ${index > 0 ? "pt-3.5" : ""}`}
                        >
                          <div className="space-y-1">
                            <p className="text-xs font-bold leading-snug">
                              {leg.eventName}
                            </p>
                            <div className="flex items-center gap-1.5 text-[10px] font-medium">
                              <span className="text-slate-500">{t("pick")}:</span>
                              <span className="text-[#F36B21] font-mono font-semibold tabular-nums">{leg.selectionName}</span>
                              <span className="text-slate-500 font-sans">({leg.marketName})</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold tabular-nums">
                              {Number(leg.odds).toFixed(2)}
                            </span>
                            {getLegStatusIcon(leg.status)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Bet Card Footer / Summary */}
                    <div className="p-4 bg-black/5 border-t border-white/5 mt-auto space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">{t("stake")}</span>
                          <span className="font-mono font-bold tabular-nums">{Number(bet.stakeAmount).toFixed(2)} KES</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">{t("odds")}</span>
                          <span className="font-mono font-bold tabular-nums">{Number(bet.totalOdds).toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">
                            {bet.status === "WON" ? t("return") : t("estReturn")}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-emerald-400">
                            {bet.status === "WON" && bet.settledPayout
                              ? `${Number(bet.settledPayout).toFixed(2)} KES`
                              : `${Number(bet.potentialPayout).toFixed(2)} KES`
                            }
                          </span>
                        </div>
                      </div>

                      {/* Cashout Button Option */}
                      {activeTab === "open" && isEligibleForCashout && (
                        <div className="mt-2.5">
                          {cashoutMutation.isPending && cashoutMutation.variables === bet.id ? (
                            <CashoutSkeleton />
                          ) : (
                            <button
                              onClick={() => cashoutMutation.mutate(bet.id)}
                              disabled={cashoutMutation.isPending}
                              className="w-full h-10 rounded-lg border border-[#D4A843]/30 hover:bg-[#D4A843]/10 active:scale-[0.98] transition-all text-[#D4A843] font-mono font-bold text-xs flex items-center justify-center gap-1.5"
                            >
                              <TrendingUp size={14} />
                              {t("cashoutValue").replace("{amount}", estimatedCashout.toFixed(2))}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Bets Pagination Controls */}
              <div className="flex items-center justify-between pt-4">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((prev) => Math.max(prev - 1, 1))}
                  className="py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-white/5 font-bold text-xs text-white transition-all font-mono"
                >
                  &larr; {t("prevPage")}
                </button>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  Page {page}
                </span>
                <button
                  disabled={!hasMoreBets}
                  onClick={() => setPage((prev) => prev + 1)}
                  className="py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-white/5 font-bold text-xs text-white transition-all font-mono"
                >
                  {t("nextPage")} &rarr;
                </button>
              </div>
            </div>
          )}

          {/* ── Transactions list layout (Transactions tab) ── */}
          {!isLoadingData && !hasError && activeTab === "transactions" && hasItems && (
            <div className="space-y-4">
              <div className="bg-[#131720] rounded-2xl border border-[rgba(46,49,146,0.15)] overflow-hidden shadow-md divide-y divide-white/5">
                {transactions.map((tx) => {
                  const credit = isCreditType(tx.type);
                  return (
                    <div key={tx.id} className="p-4 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${credit ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                          {credit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-white leading-normal">
                            {getTransactionTitle(tx.type)}
                          </span>
                          <span className="text-[9px] text-slate-400 font-mono tracking-normal select-all">
                            {tx.reference}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end">
                        <span className={`text-xs font-mono font-bold tabular-nums ${credit ? "text-emerald-400" : "text-red-400"}`}>
                          {credit ? "+" : "-"}{Number(tx.amount).toFixed(2)} KES
                        </span>
                        <span className="text-[9px] text-slate-500 font-mono mt-1 tabular-nums">
                          {formatDate(tx.createdAt)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Transactions Pagination Controls */}
              <div className="flex items-center justify-between pt-4">
                <button
                  disabled={txPage === 1}
                  onClick={() => setTxPage((prev) => Math.max(prev - 1, 1))}
                  className="py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-white/5 font-bold text-xs text-white transition-all font-mono"
                >
                  &larr; {t("prevPage")}
                </button>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  Page {txPage}
                </span>
                <button
                  disabled={!hasMoreTx}
                  onClick={() => setTxPage((prev) => prev + 1)}
                  className="py-2 px-4 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-white/5 font-bold text-xs text-white transition-all font-mono"
                >
                  {t("nextPage")} &rarr;
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
