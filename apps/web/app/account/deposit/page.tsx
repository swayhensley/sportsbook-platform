"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { api, ApiClientError } from "@/lib/api";
import DepositSkeleton from "@/components/ui/skeletons/DepositSkeleton";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Loader2,
  Phone,
  Wallet
} from "lucide-react";

// ── Translation Dictionary (next-intl compatible) ──
const TRANSLATIONS: Record<string, Record<string, string>> = {
  en: {
    "deposit.title": "Deposit Funds",
    "deposit.subtitle": "Secure and instant M-Pesa STK Push",
    "deposit.balance": "Available Balance",
    "deposit.selectAmount": "Select Amount (KES)",
    "deposit.customAmount": "Or enter custom amount",
    "deposit.phoneLabel": "M-Pesa Mobile Number",
    "deposit.phoneHint": "Enter number formatted as 07XXXXXXXX or 2547XXXXXXXX",
    "deposit.submit": "Deposit Now",
    "deposit.submitting": "Initiating STK Push...",
    "deposit.pending": "Check your phone for the M-Pesa PIN prompt...",
    "deposit.completed": "Deposit Confirmed",
    "deposit.completedMsg": "Successfully deposited {amount} into your wallet.",
    "deposit.failed": "Deposit Unsuccessful",
    "deposit.failedMsg": "Deposit failed or request was cancelled by user.",
    "deposit.timeoutMsg": "Transaction timed out. Please check your M-Pesa balance or try again.",
    "deposit.error": "Transaction Failed",
    "deposit.amountValidationError": "Amount must be between KES 100 and KES 150,000.",
    "deposit.phoneValidationError": "Please enter a valid M-Pesa phone number.",
    "deposit.done": "Done",
    "deposit.tryAgain": "Try Again",
    "deposit.paused": "Deposits Temporarily Paused",
    "deposit.pausedMsg": "Deposits are temporarily unavailable. Your funds are safe — please try again shortly.",
    "deposit.authenticating": "Verifying session...",
    "deposit.authRequired": "Authentication Required",
    "deposit.authRequiredMsg": "Log in to your Sportsbook Platform account to make secure deposits, withdrawals, and check your real-time balance.",
    "deposit.logIn": "Log In",
    "deposit.createAccount": "Create Account"
  },
  sw: {
    "deposit.title": "Weka Pesa",
    "deposit.subtitle": "M-Pesa STK Push salama na ya haraka",
    "deposit.balance": "Salio Linalopatikana",
    "deposit.selectAmount": "Chagua Kiasi (KES)",
    "deposit.customAmount": "Au weka kiasi chako",
    "deposit.phoneLabel": "Nambari ya Simu ya M-Pesa",
    "deposit.phoneHint": "Weka nambari katika mfumo wa 07XXXXXXXX au 2547XXXXXXXX",
    "deposit.submit": "Weka Sasa",
    "deposit.submitting": "Kuanzisha STK Push...",
    "deposit.pending": "Angalia simu yako ili kuingiza PIN ya M-Pesa...",
    "deposit.completed": "Amana Imethibitishwa",
    "deposit.completedMsg": "Kufanikiwa kuweka {amount} kwenye pochi yako.",
    "deposit.failed": "Amana Haikufanikiwa",
    "deposit.failedMsg": "Amana imeshindwa au ombi lilighairiwa na mtumiaji.",
    "deposit.timeoutMsg": "Muda wa muamala umeisha. Tafadhali angalia salio lako la M-Pesa au jaribu tena.",
    "deposit.error": "Muamala Umeshindwa",
    "deposit.amountValidationError": "Kiasi lazima kiwe kati ya KES 100 na KES 150,000.",
    "deposit.phoneValidationError": "Tafadhali weka nambari halali ya simu ya M-Pesa.",
    "deposit.done": "Kamilisha",
    "deposit.tryAgain": "Jaribu Tena",
    "deposit.paused": "Amana Zimesimamishwa kwa Muda",
    "deposit.pausedMsg": "Amana hazipatikani kwa muda. Pesa zako ziko salama — tafadhali jaribu tena hivi punde.",
    "deposit.authenticating": "Inathibitisha akaunti...",
    "deposit.authRequired": "Unatakiwa Kuingia",
    "deposit.authRequiredMsg": "Ingia kwenye akaunti yako ya Sportsbook Platform ili kuweka pesa, kutoa pesa na kuangalia salio lako la sasa.",
    "deposit.logIn": "Ingia",
    "deposit.createAccount": "Fungua Akaunti"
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

export default function DepositPage() {
  const router = useRouter();
  const t = useTranslations("deposit");

  const { user, balance, isAuthenticated, isLoading: authLoading, syncBalance } = useAuthStore();

  const [depositAmount, setDepositAmount] = useState<string>("");
  const [depositPhone, setDepositPhone] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Deposits kill switch (DEPOSITS_PAUSED 503) → banner + disabled submit.
  const [depositsPaused, setDepositsPaused] = useState<boolean>(false);

  // Status flow states: IDLE | PENDING | COMPLETED | FAILED
  const [txStatus, setTxStatus] = useState<"IDLE" | "PENDING" | "COMPLETED" | "FAILED">("IDLE");
  const [checkoutRequestId, setCheckoutRequestId] = useState<string | null>(null);
  const [creditedAmount, setCreditedAmount] = useState<number>(0);

  const pollStartRef = useRef<number | null>(null);

  // Prefill phone from user details
  useEffect(() => {
    if (user?.phone) {
      setDepositPhone(user.phone);
    }
  }, [user]);

  // Status Polling using TanStack Query
  useQuery({
    queryKey: ["mpesa-status", checkoutRequestId],
    queryFn: async () => {
      if (!checkoutRequestId) return null;

      // Timeout guard: 90 seconds limit (30 attempts * 3 seconds)
      if (pollStartRef.current && Date.now() - pollStartRef.current > 90000) {
        setTxStatus("FAILED");
        setErrorMsg(t("timeoutMsg"));
        setCheckoutRequestId(null);
        return { success: true, status: "FAILED" as const, amount: 0 };
      }

      try {
        const res = await api.get<{
          success: boolean;
          status: "PENDING" | "COMPLETED" | "FAILED";
          amount: number;
        }>(`/payments/mpesa/${checkoutRequestId}`);

        if (res.success) {
          if (res.status === "COMPLETED") {
            setTxStatus("COMPLETED");
            setCreditedAmount(res.amount);
            setCheckoutRequestId(null);
            await syncBalance();
          } else if (res.status === "FAILED") {
            setTxStatus("FAILED");
            setErrorMsg(t("failedMsg"));
            setCheckoutRequestId(null);
          }
        }
        return res;
      } catch (err) {
        console.error("Error checking payment status:", err);
        return null;
      }
    },
    enabled: !!checkoutRequestId && txStatus === "PENDING",
    refetchInterval: 3000,
    staleTime: 0,
    gcTime: 0,
  });

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const amountNum = parseInt(depositAmount, 10);
    if (isNaN(amountNum) || amountNum < 100 || amountNum > 150000) {
      setErrorMsg(t("amountValidationError"));
      setIsSubmitting(false);
      return;
    }

    let cleanedPhone = depositPhone.replace(/\D/g, "");
    if (!cleanedPhone || cleanedPhone.length < 9) {
      setErrorMsg(t("phoneValidationError"));
      setIsSubmitting(false);
      return;
    }

    if (cleanedPhone.startsWith("0")) {
      cleanedPhone = "254" + cleanedPhone.substring(1);
    } else if (!cleanedPhone.startsWith("254")) {
      cleanedPhone = "254" + cleanedPhone;
    }
    const formattedPhone = "+" + cleanedPhone;

    try {
      const response = await api.post<{
        success: boolean;
        checkoutRequestId: string;
        message: string;
      }>("/payments/mpesa/initiate", {
        amount: amountNum,
        phone: formattedPhone
      });

      if (response.success && response.checkoutRequestId) {
        pollStartRef.current = Date.now();
        setCheckoutRequestId(response.checkoutRequestId);
        setTxStatus("PENDING");
      } else {
        throw new Error(response.message || "Failed to initiate deposit request.");
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.code === "DEPOSITS_PAUSED") {
        // Kill switch is on — surface the reassuring banner and disable submit.
        setDepositsPaused(true);
        setErrorMsg(err.message);
      } else if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(t("failedMsg"));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectPreset = (amount: number) => {
    setDepositAmount(amount.toString());
  };

  const handleReset = () => {
    setTxStatus("IDLE");
    setCheckoutRequestId(null);
    setDepositAmount("");
    setErrorMsg(null);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("en-KE", {
      style: "currency",
      currency: "KES"
    }).format(value);
  };

  // Loading spinner during initial authentication check
  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#0C0E14] text-white">
          <Loader2 size={40} className="text-[#F36B21] animate-spin mb-3" />
          <p className="text-xs text-slate-400 font-medium">{t("authenticating")}</p>
        </div>
      </PageShell>
    );
  }

  // Auth gate
  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#0C0E14] py-12 px-[12px] flex items-center justify-center">
          <div className="w-full max-w-md bg-[#131720] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F36B21]/10 border border-[#F36B21]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">🔒</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">
              {t("authRequired")}
            </h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              {t("authRequiredMsg")}
            </p>
            <div className="flex flex-col gap-3">
              <Link
                href={ROUTES.LOGIN}
                className="w-full py-3.5 rounded-full font-semibold text-xs text-white bg-[#0255F8] hover:bg-[#0244D4] transition-all flex items-center justify-center shadow-sm"
              >
                {t("logIn")}
              </Link>
              <Link
                href={ROUTES.REGISTER}
                className="w-full py-3.5 rounded-xl font-semibold text-xs text-white border border-white/10 hover:bg-white/5 transition-all flex items-center justify-center"
              >
                {t("createAccount")}
              </Link>
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Outer container matching Sportsbook Platform luxury dark background */}
      <div className="min-h-[calc(100dvh-112px)] bg-[#0C0E14] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-3 space-y-6">
        <div className="max-w-md mx-auto space-y-6">

          {/* Header Back Navigation */}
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

          {/* Available Wallet Balance card */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1F2169] to-[#131720] text-white p-5 border border-white/5 shadow-md">
            <div className="absolute top-0 right-0 p-4 opacity-[0.03]">
              <Wallet size={80} />
            </div>
            <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
              {t("balance")}
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-bold text-slate-400">KES</span>
              <span className="text-2xl font-mono font-bold tracking-tight tabular-nums">
                {balance ? Number(balance.availableAmount).toLocaleString("en-KE", { minimumFractionDigits: 2 }) : "0.00"}
              </span>
            </div>
          </div>

          {/* Kill switch banner — deposits paused (DEPOSITS_PAUSED) */}
          {depositsPaused && (
            <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-950/20 text-amber-300 text-xs leading-relaxed flex gap-2">
              <span className="text-sm font-bold flex-shrink-0">⏸️</span>
              <div>
                <p className="font-semibold text-amber-400">{t("paused")}</p>
                <p className="text-[11px] opacity-90 mt-0.5">{t("pausedMsg")}</p>
              </div>
            </div>
          )}

          {/* Error alert box */}
          {errorMsg && !depositsPaused && (
            <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-950/20 text-red-400 text-xs leading-relaxed flex gap-2">
              <span className="text-sm font-bold flex-shrink-0">⚠️</span>
              <div>
                <p className="font-semibold text-[#DC2626]">{t("error")}</p>
                <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* Polling State: PENDING */}
          {txStatus === "PENDING" && (
            <div className="space-y-4">
              <DepositSkeleton />
              <div className="bg-[#131720] rounded-2xl border border-white/5 p-5 text-center">
                <p className="text-xs text-slate-300 animate-pulse font-medium">
                  {t("pending")}
                </p>
              </div>
            </div>
          )}

          {/* Polling State: COMPLETED */}
          {txStatus === "COMPLETED" && (
            <div className="bg-[#131720] rounded-2xl border border-white/5 p-6 text-center space-y-4 animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto">
                <CheckCircle2 size={36} className="text-emerald-500" />
              </div>
              <h2 className="font-heading font-bold text-base text-emerald-500">
                {t("completed")}
              </h2>
              <p className="text-xs text-slate-300 max-w-xs mx-auto leading-relaxed">
                {t("completedMsg").replace("{amount}", formatCurrency(creditedAmount))}
              </p>
              <div className="border-t border-white/5 pt-4">
                <button
                  onClick={handleReset}
                  className="w-full py-3 rounded-lg bg-white/5 hover:bg-white/10 font-bold text-xs text-white transition-all"
                >
                  {t("done")}
                </button>
              </div>
            </div>
          )}

          {/* Deposit input form */}
          {txStatus === "IDLE" && (
            <form onSubmit={handleDepositSubmit} className="bg-[#131720] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  {t("selectAmount")}
                </label>
                {/* Scrollable preset amount pills grid */}
                <div className="flex gap-2 overflow-x-auto scrollbar-hidden py-1">
                  {[100, 500, 1000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => selectPreset(amt)}
                      className={`flex-shrink-0 px-5 py-2.5 rounded-lg font-mono font-bold text-xs border-0 transition-all ${
                        parseInt(depositAmount, 10) === amt
                          ? "bg-[#F36B21] text-white"
                          : "bg-[#252D3D] text-slate-300 hover:bg-[#252D3D]/80"
                      }`}
                    >
                      KES {amt.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="custom-amount" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  {t("customAmount")}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">KES</span>
                  <input
                    id="custom-amount"
                    type="number"
                    placeholder="Min 100 — Max 150,000"
                    className="input-field pl-12 bg-[#252D3D] border-white/10 text-white placeholder-slate-500 focus:border-[#F36B21] focus:ring-0 font-mono text-xs tabular-nums"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mpesa-phone" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  {t("phoneLabel")}
                </label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    id="mpesa-phone"
                    type="text"
                    placeholder="07XXXXXXXX or +2547XXXXXXXX"
                    className="input-field pl-10 font-mono text-xs bg-[#252D3D] border-white/10 text-white placeholder-slate-500 focus:border-[#F36B21] focus:ring-0"
                    value={depositPhone}
                    onChange={(e) => setDepositPhone(e.target.value)}
                  />
                </div>
                <span className="block text-[10px] text-slate-400 mt-1.5 leading-normal">
                  {t("phoneHint")}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || depositsPaused}
                className="w-full h-11 rounded-lg bg-[#F36B21] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 mt-2 shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> {t("submitting")}
                  </>
                ) : (
                  t("submit")
                )}
              </button>
            </form>
          )}

          {/* Polling State: FAILED (Render form with inline error block) */}
          {txStatus === "FAILED" && (
            <div className="space-y-4">
              <form onSubmit={handleDepositSubmit} className="bg-[#131720] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                    {t("selectAmount")}
                  </label>
                  <div className="flex gap-2 overflow-x-auto scrollbar-hidden py-1">
                    {[100, 500, 1000, 5000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => selectPreset(amt)}
                        className={`flex-shrink-0 px-5 py-2.5 rounded-lg font-mono font-bold text-xs border-0 transition-all ${
                          parseInt(depositAmount, 10) === amt
                            ? "bg-[#F36B21] text-white"
                            : "bg-[#252D3D] text-slate-300 hover:bg-[#252D3D]/80"
                        }`}
                      >
                        KES {amt.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="failed-custom-amount" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    {t("customAmount")}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">KES</span>
                    <input
                      id="failed-custom-amount"
                      type="number"
                      placeholder="Min 100 — Max 150,000"
                      className="input-field pl-12 bg-[#252D3D] border-white/10 text-white placeholder-slate-500 focus:border-[#F36B21] focus:ring-0 font-mono text-xs tabular-nums"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="failed-mpesa-phone" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                    {t("phoneLabel")}
                  </label>
                  <div className="relative">
                    <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="failed-mpesa-phone"
                      type="text"
                      placeholder="07XXXXXXXX or +2547XXXXXXXX"
                      className="input-field pl-10 font-mono text-xs bg-[#252D3D] border-white/10 text-white placeholder-slate-500 focus:border-[#F36B21] focus:ring-0"
                      value={depositPhone}
                      onChange={(e) => setDepositPhone(e.target.value)}
                    />
                  </div>
                  <span className="block text-[10px] text-slate-400 mt-1.5 leading-normal">
                    {t("phoneHint")}
                  </span>
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="flex-1 py-3 rounded-lg bg-white/5 hover:bg-white/10 font-bold text-xs text-white transition-all text-center"
                  >
                    {t("tryAgain")}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || depositsPaused}
                    className="flex-[2] h-11 rounded-lg bg-[#F36B21] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" /> {t("submitting")}
                      </>
                    ) : (
                      t("submit")
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
