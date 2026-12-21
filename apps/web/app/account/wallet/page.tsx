"use client";

import { useEffect, useState, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { useBonusGrant } from "@/hooks/useBonusGrant";
import BonusBalanceLine from "@/components/wallet/BonusBalanceLine";
import BonusGrantCard from "@/components/wallet/BonusGrantCard";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { api, ApiClientError } from "@/lib/api";
import {
  ArrowLeft,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  XCircle,
  Loader2,
  Phone,
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  History
} from "lucide-react";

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

function WalletPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, balance, isAuthenticated, isLoading: authLoading, syncBalance } = useAuthStore();
  const { data: bonusGrant } = useBonusGrant({ enabled: isAuthenticated });

  // Selected tab: deposit, withdraw, or transactions
  const [activeTab, setActiveTab] = useState<"deposit" | "withdraw" | "transactions">("deposit");

  // KYC gate for withdrawals — surfaced as a route-to-verification CTA, not a
  // dead error (item 3).
  const [kycRequired, setKycRequired] = useState(false);
  // Withdrawals kill switch (WITHDRAWALS_PAUSED 503) → banner + disabled submit.
  const [withdrawalsPaused, setWithdrawalsPaused] = useState(false);

  const [depositAmount, setDepositAmount] = useState<string>("");
  const [depositPhone, setDepositPhone] = useState<string>("");
  const [withdrawAmount, setWithdrawAmount] = useState<string>("");

  // The payout destination is NOT a client input — the server pins withdrawals to
  // the account's registered number and rejects any other (422). It is displayed,
  // never edited, and never sent.
  const registeredPhone = user?.phone ?? "";

  // OTP states for withdrawal re-auth
  const [withdrawOtp, setWithdrawOtp] = useState<string>("");
  const [isSendingOtp, setIsSendingOtp] = useState<boolean>(false);
  const [otpCooldown, setOtpCooldown] = useState<number>(0);
  const [otpSent, setOtpSent] = useState<boolean>(false);

  // Transaction history states
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);

  // Transaction form states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Deposit Status Polling State
  const [pollingState, setPollingState] = useState<"IDLE" | "PENDING" | "COMPLETED" | "FAILED">("IDLE");
  const [pollMessage, setPollMessage] = useState<string>("");
  const [pollingCheckoutId, setPollingCheckoutId] = useState<string | null>(null);

  // Withdrawal Success State
  const [withdrawalSuccess, setWithdrawalSuccess] = useState<boolean>(false);
  const [withdrawalMessage, setWithdrawalMessage] = useState<string>("");

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch transaction history
  const fetchTransactions = async () => {
    setLoadingTransactions(true);
    try {
      const response = await api.get<{
        success: boolean;
        data: TransactionItem[];
      }>("/wallets/transactions", { limit: 50 });

      if (response.success) {
        setTransactions(response.data);
      }
    } catch (err) {
      console.error("Error fetching transactions:", err);
    } finally {
      setLoadingTransactions(false);
    }
  };

  // Initialize tabs and prefilled numbers
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "withdraw") {
      setActiveTab("withdraw");
    } else if (tabParam === "transactions") {
      setActiveTab("transactions");
    } else {
      setActiveTab("deposit");
    }

    if (user?.phone) {
      setDepositPhone(user.phone);
    }
  }, [searchParams, user]);

  // Load transactions when tab is selected
  useEffect(() => {
    if (isAuthenticated && activeTab === "transactions") {
      fetchTransactions();
    }
  }, [isAuthenticated, activeTab]);

  // Clean up polling interval
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  // OTP cooldown timer for withdrawals
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const interval = setInterval(() => {
      setOtpCooldown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [otpCooldown]);

  const handleSendWithdrawOtp = async () => {
    setErrorMsg(null);
    setIsSendingOtp(true);

    // The code goes to the account's registered number — the same line the money
    // goes to. There is no typed number to send it to any more.
    let cleaned = registeredPhone.replace(/\D/g, "");
    if (!cleaned || cleaned.length < 9) {
      setErrorMsg("No registered phone number on your account. Contact support.");
      setIsSendingOtp(false);
      return;
    }
    if (cleaned.startsWith("0")) {
      cleaned = "254" + cleaned.substring(1);
    } else if (!cleaned.startsWith("254")) {
      cleaned = "254" + cleaned;
    }
    const formattedPhone = "+" + cleaned;

    try {
      await api.post("/auth/otp/send", { phone: formattedPhone });
      setOtpSent(true);
      setOtpCooldown(60);
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || "Failed to send verification code.");
      }
    } finally {
      setIsSendingOtp(false);
    }
  };

  // Poll Deposit Status Helper
  const startDepositPolling = (checkoutRequestId: string) => {
    setPollingCheckoutId(checkoutRequestId);
    setPollingState("PENDING");
    setPollMessage("Awaiting M-Pesa PIN prompt entry on your phone...");

    let attempts = 0;
    const maxAttempts = 25; // ~60 seconds total

    pollIntervalRef.current = setInterval(async () => {
      attempts++;
      try {
        const response = await api.get<{
          success: boolean;
          status: "PENDING" | "COMPLETED" | "FAILED";
          amount: number;
        }>(`/payments/mpesa/${checkoutRequestId}`);

        if (response.success) {
          if (response.status === "COMPLETED") {
            setPollingState("COMPLETED");
            setPollMessage(`Successfully deposited KES ${response.amount.toFixed(2)} into your wallet.`);
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            // Sync new balance
            await syncBalance();
          } else if (response.status === "FAILED") {
            setPollingState("FAILED");
            setPollMessage("Deposit failed or request was cancelled by user.");
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          }
        }
      } catch (err) {
        console.error("Error polling deposit status:", err);
      }

      if (attempts >= maxAttempts) {
        setPollingState("FAILED");
        setPollMessage("Transaction timed out. Please check your M-Pesa balance or try again.");
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      }
    }, 2500);
  };

  // Submit Deposit
  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);

    const amountNum = parseInt(depositAmount, 10);
    if (isNaN(amountNum) || amountNum < 100 || amountNum > 150000) {
      setErrorMsg("Amount must be between KES 100 and KES 150,000.");
      setIsSubmitting(false);
      return;
    }

    try {
      const response = await api.post<{
        success: boolean;
        checkoutRequestId: string;
        message: string;
      }>("/payments/mpesa", {
        amount: amountNum,
        phone: depositPhone
      });

      if (response.success && response.checkoutRequestId) {
        startDepositPolling(response.checkoutRequestId);
      } else {
        throw new Error(response.message || "Failed to initiate deposit request.");
      }
    } catch (err: any) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || "An unexpected error occurred.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Withdrawal
  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setKycRequired(false);
    setIsSubmitting(true);
    setWithdrawalSuccess(false);

    const amountNum = parseInt(withdrawAmount, 10);
    if (isNaN(amountNum) || amountNum < 100 || amountNum > 150000) {
      setErrorMsg("Amount must be between KES 100 and KES 150,000.");
      setIsSubmitting(false);
      return;
    }

    const needsOtp = amountNum > 5000;
    if (needsOtp && (!withdrawOtp || withdrawOtp.length !== 6)) {
      setErrorMsg("Please enter the 6-digit verification code sent to your phone.");
      setIsSubmitting(false);
      return;
    }

    try {
      // No `phone` in the body. The server pins the payout to the registered number;
      // the field is `.optional()` precisely so clients can stop sending it, and
      // omitting it is the forward path to removing it from the contract.
      const response = await api.post<{
        success: boolean;
        withdrawalId: string;
        message?: string;
      }>("/payments/withdrawal", {
        amount: amountNum,
        ...(needsOtp ? { otpCode: withdrawOtp } : {})
      });

      if (response.success) {
        setWithdrawalSuccess(true);
        setWithdrawalMessage(`Successfully submitted withdrawal request for KES ${amountNum.toLocaleString()}. Your funds will be disbursed shortly.`);
        setWithdrawAmount("");
        setWithdrawOtp("");
        setOtpSent(false);
        await syncBalance();
      } else {
        throw new Error(response.message || "Failed to submit withdrawal request.");
      }
    } catch (err: any) {
      // KYC_REQUIRED → route the user toward verification, not a dead error.
      if (err instanceof ApiClientError && err.code === "KYC_REQUIRED") {
        setKycRequired(true);
        setErrorMsg(err.message);
      } else if (err instanceof ApiClientError && err.code === "WITHDRAWALS_PAUSED") {
        // Kill switch is on — reassuring banner + disable submit.
        setWithdrawalsPaused(true);
        setErrorMsg(err.message);
      } else if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || "An unexpected error occurred.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Presets clicker
  const selectPreset = (amount: number) => {
    if (activeTab === "deposit") {
      setDepositAmount(amount.toString());
    } else {
      setWithdrawAmount(amount.toString());
    }
  };

  // Formatting date helper
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString("en-KE", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Helper to translate ledger types to clean titles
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

  // Helper to check if type is credit (increases wallet balance)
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

  // Loading spinner during initial auth check
  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading wallet details...</p>
        </div>
      </PageShell>
    );
  }

  // Auth gate
  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] py-12 px-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-[#0D1622] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">🔒</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">
              Authentication Required
            </h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              Log in to your Sportsbook Platform account to make secure deposits, withdrawals, and check your real-time balance.
            </p>
            <div className="flex flex-col gap-3">
              <Link
                href={ROUTES.LOGIN}
                className="w-full py-3 rounded-full font-semibold text-xs text-white bg-[#0255F8] hover:bg-[#0244D4] transition-all flex items-center justify-center shadow-sm"
              >
                Log In
              </Link>
              <Link
                href={ROUTES.REGISTER}
                className="w-full py-3 rounded-xl font-semibold text-xs text-white border border-white/10 hover:bg-white/5 transition-all flex items-center justify-center"
              >
                Create Account
              </Link>
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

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
              <h1 className="text-base font-heading font-bold text-white leading-tight">My Wallet</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Manage your KES balance</span>
            </div>
          </div>

          {/* ── Balance Card (Deep navy card #0D1622) ── */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E296B] to-[#0D1622] text-white p-5 border border-white/5 shadow-md">
            <div className="absolute top-0 right-0 p-4 opacity-5">
              <Wallet size={80} />
            </div>
            <span className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
              Available Balance
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-bold text-slate-400">KES</span>
              <span className="text-2xl font-mono font-bold tracking-tight tabular-nums">
                {balance ? Number(balance.availableAmount).toLocaleString("en-KE", { minimumFractionDigits: 2 }) : "0.00"}
              </span>
            </div>

            {/* Bonus bucket — SEPARATE line, never summed into the cash balance. */}
            <BonusBalanceLine
              bonusAmount={balance?.bonusAmount ?? "0"}
              hasLiveGrant={!!bonusGrant}
              className="mt-3 pt-3 border-t border-white/10"
            />

            <div className="flex items-center gap-2 mt-4 text-[10px] text-slate-400 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
              <span>Connected to Safaricom M-Pesa</span>
            </div>
          </div>

          {/* ── Bonus wagering card (live grant only) ── */}
          {bonusGrant && <BonusGrantCard grant={bonusGrant} />}

          {/* ── Tab Switcher (Deposit vs Withdraw vs Transactions) ── */}
          <div className="flex bg-[#0A101A] p-1 rounded-xl border border-white/5">
            <button
              onClick={() => {
                setActiveTab("deposit");
                setErrorMsg(null);
                setWithdrawalSuccess(false);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "deposit"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ArrowDownCircle size={14} /> Deposit
            </button>
            <button
              onClick={() => {
                setActiveTab("withdraw");
                setErrorMsg(null);
                setWithdrawalSuccess(false);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "withdraw"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ArrowUpCircle size={14} /> Withdraw
            </button>
            <button
              onClick={() => {
                setActiveTab("transactions");
                setErrorMsg(null);
                setWithdrawalSuccess(false);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "transactions"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ArrowRightLeft size={14} /> Records
            </button>
          </div>

          {/* ── KYC Verification CTA (withdrawal gated on VERIFIED) ── */}
          {kycRequired && (
            <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-950/20 text-amber-200 text-xs leading-relaxed space-y-2.5">
              <div className="flex gap-2">
                <span className="text-sm font-bold">🪪</span>
                <div>
                  <p className="font-bold text-amber-300">Verify your identity to withdraw</p>
                  <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
                </div>
              </div>
              <Link
                href="/account/settings"
                className="inline-flex items-center justify-center w-full py-2.5 rounded-lg bg-[#F26522] hover:bg-[#D4561C] text-white font-bold text-[11px] transition-all"
              >
                Complete verification
              </Link>
            </div>
          )}

          {/* ── Withdrawals kill switch (WITHDRAWALS_PAUSED) ── */}
          {withdrawalsPaused && (
            <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-950/20 text-amber-200 text-xs leading-relaxed flex gap-2">
              <span className="text-sm font-bold">⏸️</span>
              <div>
                <p className="font-bold text-amber-300">Withdrawals temporarily paused</p>
                <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* ── Error Alerts ── */}
          {errorMsg && !kycRequired && !withdrawalsPaused && (
            <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-950/20 text-red-400 text-xs leading-relaxed flex gap-2">
              <span className="text-sm font-bold">⚠️</span>
              <div>
                <p className="font-semibold">Transaction Failed</p>
                <p className="text-[11px] opacity-90 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* ── Polling Overlay status ── */}
          {pollingState !== "IDLE" && (
            <div className="rounded-2xl border border-white/5 bg-[#0D1622] p-6 shadow-md text-center space-y-4 animate-fade-in">
              {pollingState === "PENDING" && (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 size={36} className="text-[#F26522] animate-spin" />
                  <h3 className="font-heading font-semibold text-sm text-white">STK Push Sent</h3>
                  <p className="text-xs text-slate-400 max-w-xs leading-normal">{pollMessage}</p>
                </div>
              )}
              {pollingState === "COMPLETED" && (
                <div className="flex flex-col items-center gap-3">
                  <CheckCircle2 size={36} className="text-[#16A34A]" />
                  <h3 className="font-heading font-bold text-sm text-[#16A34A]">Deposit Confirmed</h3>
                  <p className="text-xs text-slate-400 max-w-xs leading-normal">{pollMessage}</p>
                  <button
                    onClick={() => setPollingState("IDLE")}
                    className="mt-2 py-1.5 px-4 rounded-lg bg-white/5 hover:bg-white/10 font-semibold text-xs text-white transition-all"
                  >
                    Done
                  </button>
                </div>
              )}
              {pollingState === "FAILED" && (
                <div className="flex flex-col items-center gap-3">
                  <XCircle size={36} className="text-red-500" />
                  <h3 className="font-heading font-semibold text-sm text-red-500">Deposit Unsuccessful</h3>
                  <p className="text-xs text-slate-400 max-w-xs leading-normal">{pollMessage}</p>
                  <button
                    onClick={() => setPollingState("IDLE")}
                    className="mt-2 py-1.5 px-4 rounded-lg bg-white/5 hover:bg-white/10 font-semibold text-xs text-white transition-all"
                  >
                    Try Again
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── Withdrawal Success Alert ── */}
          {withdrawalSuccess && (
            <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs leading-relaxed flex gap-2.5">
              <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Request Submitted</p>
                <p className="text-[11px] opacity-90 mt-0.5">{withdrawalMessage}</p>
              </div>
            </div>
          )}

          {/* ── Deposit Form ── */}
          {activeTab === "deposit" && pollingState === "IDLE" && (
            <form onSubmit={handleDepositSubmit} className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Select Amount (KES)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => selectPreset(amt)}
                      className={`py-2 rounded-lg font-mono font-bold text-xs border transition-all ${
                        parseInt(depositAmount, 10) === amt
                          ? "bg-[#F26522]/10 border-[#F26522] text-[#F26522]"
                          : "border-white/10 text-slate-300 hover:bg-white/5"
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="custom-deposit" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  Or enter custom amount
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">KES</span>
                  <input
                    id="custom-deposit"
                    type="number"
                    placeholder="Min 100 — Max 150,000"
                    className="input-field pl-12 bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="deposit-phone" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  M-Pesa Mobile Number
                </label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    id="deposit-phone"
                    type="text"
                    placeholder="07XXXXXXXX or +2547XXXXXXXX"
                    className="input-field pl-10 font-mono text-xs bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                    value={depositPhone}
                    onChange={(e) => setDepositPhone(e.target.value)}
                  />
                </div>
                <span className="block text-[10px] text-slate-400 mt-1">
                  Enter number formatted as 0712345678 or 254712345678.
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 mt-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Initiating STK Push...
                  </>
                ) : (
                  "Deposit via M-Pesa"
                )}
              </button>
            </form>
          )}

          {/* ── Withdrawal Form ── */}
          {activeTab === "withdraw" && (
            <form onSubmit={handleWithdrawSubmit} className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-4">

              {/* KYC Notice Warning */}
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-[10px] leading-relaxed">
                <strong>⚠️ KYC Regulatory Requirement:</strong> Under BCLB betting regulations in Kenya, all disbursements must be processed to your registered phone holder account. Large withdrawals are subject to manual review.
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Select Amount (KES)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[500, 1000, 2000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => selectPreset(amt)}
                      className={`py-2 rounded-lg font-mono font-bold text-xs border transition-all ${
                        parseInt(withdrawAmount, 10) === amt
                          ? "bg-[#F26522]/10 border-[#F26522] text-[#F26522]"
                          : "border-white/10 text-slate-300 hover:bg-white/5"
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="custom-withdraw" className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  Or enter custom withdrawal amount
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">KES</span>
                  <input
                    id="custom-withdraw"
                    type="number"
                    placeholder="Min 100 — Max 150,000"
                    className="input-field pl-12 bg-[#151E2E] border-white/10 text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                  />
                </div>
              </div>

              {/* Payout destination — display, not input. The server pins withdrawals
                  to the registered number, so an editable field could only ever produce
                  a 422. Mirrors the mobile app's read-only destination. */}
              <div>
                <span className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                  Payout Phone Number
                </span>
                <div className="relative flex items-center rounded-xl border border-white/10 bg-[#151E2E]/60 py-2.5 pl-10 pr-3.5">
                  <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <span data-testid="withdraw-phone" className="font-mono text-xs tabular-nums text-white">
                    {registeredPhone}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Withdrawals are paid to your registered M-Pesa number.
                </p>
              </div>

              {/* Dynamic OTP Verification Gate */}
              {parseInt(withdrawAmount, 10) > 5000 && (
                <div className="p-4 rounded-xl border border-white/5 bg-[#151E2E]/60 space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="block text-[11px] font-semibold text-slate-300">
                      Security Verification (Required for &gt; KES 5,000)
                    </span>
                    <button
                      type="button"
                      onClick={handleSendWithdrawOtp}
                      disabled={isSendingOtp || otpCooldown > 0}
                      className="text-[#F26522] hover:text-[#D4561C] font-semibold text-[11px] transition-colors disabled:opacity-40"
                    >
                      {otpCooldown > 0
                        ? `Resend in ${otpCooldown}s`
                        : isSendingOtp
                        ? "Sending..."
                        : otpSent
                        ? "Resend Code"
                        : "Send Code"}
                    </button>
                  </div>
                  {otpSent && (
                    <div>
                      <input
                        type="text"
                        maxLength={6}
                        pattern="\d*"
                        inputMode="numeric"
                        placeholder="Enter 6-digit code"
                        className="input-field text-center font-mono text-sm tracking-[0.2em] bg-[#0A101A] border-white/10 focus:border-[#F26522] focus:ring-0"
                        value={withdrawOtp}
                        onChange={(e) => setWithdrawOtp(e.target.value.replace(/\D/g, ""))}
                      />
                      <span className="block text-[9px] text-slate-400 mt-1.5 text-center">
                        For security, this code is one-time use and expires in 5 minutes.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || withdrawalsPaused}
                className="w-full py-3.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-xs flex items-center justify-center gap-1.5 mt-2 shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Submitting Request...
                  </>
                ) : (
                  "Request Payout"
                )}
              </button>
            </form>
          )}

          {/* ── Transaction Records List ── */}
          {activeTab === "transactions" && (
            <div className="space-y-4">
              <h2 className="text-xs font-heading font-bold text-white border-b border-white/5 pb-2">
                Transaction History
              </h2>

              {loadingTransactions ? (
                <div className="flex flex-col items-center justify-center py-12 gap-2">
                  <Loader2 size={24} className="text-[#F26522] animate-spin" />
                  <span className="text-[11px] text-slate-400">Loading records...</span>
                </div>
              ) : transactions.length === 0 ? (
                <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-8 text-center space-y-3 shadow-md">
                  <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                    <History size={20} />
                  </div>
                  <p className="text-xs font-semibold text-white">No transactions found</p>
                  <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                    You have not made any wallet deposits, withdrawals, or bet entries yet.
                  </p>
                </div>
              ) : (
                <div className="bg-[#0D1622] rounded-2xl border border-white/5 overflow-hidden shadow-md divide-y divide-white/5">
                  {transactions.map((tx) => {
                    const credit = isCreditType(tx.type);
                    return (
                      <div key={tx.id} className="p-4 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            credit
                              ? "bg-emerald-500/10 text-emerald-400"
                              : "bg-red-500/10 text-red-400"
                          }`}>
                            {credit ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                          </div>
                          <div className="space-y-0.5">
                            <span className="block text-xs font-semibold text-white">
                              {getTransactionTitle(tx.type)}
                            </span>
                            <div className="flex items-center gap-1.5 text-[9px] text-slate-500">
                              <span>{formatDate(tx.createdAt)}</span>
                              <span>•</span>
                              <span className="font-mono">Ref: {tx.reference.slice(0, 15)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className={`block text-xs font-mono font-bold ${
                            credit ? "text-emerald-400" : "text-red-400"
                          }`}>
                            {credit ? "+" : "-"} KES {Number(tx.amount).toFixed(2)}
                          </span>
                          <span className="block text-[8px] font-mono text-slate-500 mt-0.5">
                            Bal: {Number(tx.balanceAfter).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}

export default function WalletPage() {
  return (
    <Suspense fallback={
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading wallet details...</p>
        </div>
      </PageShell>
    }>
      <WalletPageContent />
    </Suspense>
  );
}
