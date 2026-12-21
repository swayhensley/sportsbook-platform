"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES, CASHOUT_ENABLED } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { api, ApiClientError } from "@/lib/api";
import { 
  ArrowLeft, 
  History, 
  Calendar, 
  DollarSign, 
  Check, 
  X, 
  Clock, 
  AlertCircle,
  HelpCircle,
  TrendingUp,
  Loader2
} from "lucide-react";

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

export default function BetHistoryPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, syncBalance } = useAuthStore();

  const [activeTab, setActiveTab] = useState<"open" | "settled">("open");
  const [bets, setBets] = useState<BetItem[]>([]);
  const [loadingBets, setLoadingBets] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Cashout state management
  const [cashingOutId, setCashingOutId] = useState<string | null>(null);
  const [cashoutSuccessMessage, setCashoutSuccessMessage] = useState<string | null>(null);

  const fetchBets = async () => {
    setLoadingBets(true);
    setErrorMsg(null);
    try {
      const response = await api.get<{ success: boolean; bets: BetItem[] }>("/bets", {
        page: 1,
        limit: 50
      });
      if (response.success) {
        setBets(response.bets);
      } else {
        throw new Error("Failed to load your bets.");
      }
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || "An unexpected error occurred while fetching bet history.");
      }
    } finally {
      setLoadingBets(false);
    }
  };

  const handleCashout = async (betId: string) => {
    setCashingOutId(betId);
    setCashoutSuccessMessage(null);
    setErrorMsg(null);

    try {
      const response = await api.post<{
        success: boolean;
        cashoutAmount: string;
        status: string;
      }>(`/bets/${betId}/cashout`);

      if (response.success) {
        setCashoutSuccessMessage(`Bet successfully cashed out for KES ${Number(response.cashoutAmount).toFixed(2)}.`);
        // Sync balance
        await syncBalance();
        // Refresh bets list
        await fetchBets();
      } else {
        throw new Error("Cashout was rejected.");
      }
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || "Cashout failed. Please try again.");
      }
    } finally {
      setCashingOutId(null);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchBets();
    }
  }, [isAuthenticated]);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace(ROUTES.LOGIN);
    }
  }, [isAuthenticated, authLoading, router]);

  // Loading state (or redirecting state)
  if (authLoading || !isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-[#94A3B8]">Loading bet history...</p>
        </div>
      </PageShell>
    );
  }

  // Filter open vs settled
  const openBets = bets.filter((b) => b.status === "ACCEPTED" || b.status === "PENDING");
  const settledBets = bets.filter((b) => b.status !== "ACCEPTED" && b.status !== "PENDING");
  const displayBets = activeTab === "open" ? openBets : settledBets;

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString("en-KE", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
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
            <DollarSign size={10} /> Cashed Out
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

  return (
    <PageShell>
      {/* Outer wrapper overriding layout background to custom dark navy #080F1D */}
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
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
              <h1 className="text-base font-heading font-bold text-white leading-tight">Bet History</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Track your sport predictions</span>
            </div>
          </div>

          {/* ── Tab Switcher ── */}
          <div className="flex bg-[#0A101A] p-1 rounded-xl border border-white/5">
            <button 
              onClick={() => {
                setActiveTab("open");
                setCashoutSuccessMessage(null);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "open" 
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5" 
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Open Bets ({openBets.length})
            </button>
            <button 
              onClick={() => {
                setActiveTab("settled");
                setCashoutSuccessMessage(null);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "settled" 
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5" 
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Settled Bets ({settledBets.length})
            </button>
          </div>

          {/* ── Cashout / Error Status Messages ── */}
          {cashoutSuccessMessage && (
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs font-semibold leading-relaxed flex gap-2">
              <Check size={16} className="text-emerald-500 flex-shrink-0 mt-0.5" />
              <span>{cashoutSuccessMessage}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-950/20 text-red-400 text-xs leading-relaxed flex gap-2">
              <AlertCircle size={16} className="text-red-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Error</p>
                <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* ── Bets History Container ── */}
          {loadingBets ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2">
              <Loader2 size={24} className="text-[#F26522] animate-spin" />
              <span className="text-[11px] text-slate-400">Loading bets...</span>
            </div>
          ) : displayBets.length === 0 ? (
            <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-8 text-center space-y-3 shadow-md">
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                <History size={20} />
              </div>
              <p className="text-xs font-semibold text-white">No bets found</p>
              <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                {activeTab === "open" 
                  ? "You don't have any active open bets at the moment."
                  : "You don't have any settled bet slips in your history."}
              </p>
              <Link 
                href={ROUTES.HOME}
                className="inline-flex py-2.5 px-5 rounded-full bg-[#F26522] text-white font-bold text-xs hover:bg-[#D4561C] transition-all"
              >
                Start Betting
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {displayBets.map((bet) => {
                const estimatedCashout = Number(bet.stakeAmount) * 0.70;
                const isEligibleForCashout = CASHOUT_ENABLED && bet.status === "ACCEPTED" && !bet.legs.some((l) => l.status === "LOST");

                return (
                  <div 
                    key={bet.id} 
                    className="bg-[#0D1622] rounded-2xl border border-white/5 overflow-hidden shadow-md flex flex-col"
                  >
                    {/* Bet Card Header */}
                    <div className="p-4 bg-[#0A101A]/60 border-b border-white/5 flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 tracking-wide uppercase">
                          {bet.type} Bet
                        </span>
                        <span className="text-[9px] text-slate-500 font-mono mt-0.5">
                          ID: {bet.id.slice(0, 12)}...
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
                            <p className="text-xs font-bold text-white leading-snug">
                              {leg.eventName}
                            </p>
                            <div className="flex items-center gap-1.5 text-[10px] font-medium">
                              <span className="text-slate-500">Pick:</span> 
                              <span className="text-[#F26522] font-semibold">{leg.selectionName}</span>
                              <span className="text-slate-500">({leg.marketName})</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-white tabular-nums">
                              {Number(leg.odds).toFixed(2)}
                            </span>
                            {getLegStatusIcon(leg.status)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Bet Card Footer / Summary */}
                    <div className="p-4 bg-[#0A101A]/30 border-t border-white/5 mt-auto space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">Stake</span>
                          <span className="font-mono font-bold text-white">{Number(bet.stakeAmount).toFixed(2)} KES</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">Total Odds</span>
                          <span className="font-mono font-bold text-white">{Number(bet.totalOdds).toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-semibold text-slate-400 uppercase">
                            {bet.status === "WON" ? "Return" : "Est. Return"}
                          </span>
                          <span className="font-mono font-bold text-emerald-400">
                            {bet.status === "WON" 
                              ? Number(bet.settledPayout).toFixed(2)
                              : Number(bet.potentialPayout).toFixed(2)
                            } KES
                          </span>
                        </div>
                      </div>

                      {/* Cashout Button Option */}
                      {isEligibleForCashout && (
                        <button 
                          onClick={() => handleCashout(bet.id)}
                          disabled={cashingOutId === bet.id}
                          className="w-full mt-1.5 py-2.5 px-4 rounded-xl border border-amber-500/20 hover:bg-amber-500/10 active:scale-[0.98] transition-all text-amber-400 font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          {cashingOutId === bet.id ? (
                            <>
                              <Loader2 size={12} className="animate-spin" /> Processing Cashout...
                            </>
                          ) : (
                            <>
                              <TrendingUp size={14} /> Cashout: {estimatedCashout.toFixed(2)} KES
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
