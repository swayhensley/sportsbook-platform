"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";
import { Search, Bell, Wallet, LogOut, User, X, Loader2, CheckCircle2, Phone } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export default function TopBar() {
  const { isAuthenticated, balance, user, logout, syncBalance } = useAuthStore();

  // Quick Deposit states
  const [showQuickDeposit, setShowQuickDeposit] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositPhone, setDepositPhone] = useState("");
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositStatus, setDepositStatus] = useState<"IDLE" | "PENDING" | "COMPLETED" | "FAILED">("IDLE");
  const [checkoutRequestId, setCheckoutRequestId] = useState<string | null>(null);
  const [depositSuccessAmount, setDepositSuccessAmount] = useState(0);

  const pollStartRef = useRef<number | null>(null);

  // Prefill phone from user details
  useEffect(() => {
    if (user?.phone) {
      setDepositPhone(user.phone);
    }
  }, [user]);

  // Status Polling using TanStack Query
  useQuery({
    queryKey: ["quick-deposit-status", checkoutRequestId],
    queryFn: async () => {
      if (!checkoutRequestId) return null;

      // Timeout guard: 90 seconds limit
      if (pollStartRef.current && Date.now() - pollStartRef.current > 90000) {
        setDepositStatus("FAILED");
        setDepositError("Transaction timed out. Please check your M-Pesa balance or try again.");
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
            setDepositStatus("COMPLETED");
            setDepositSuccessAmount(res.amount);
            setCheckoutRequestId(null);
            await syncBalance();
          } else if (res.status === "FAILED") {
            setDepositStatus("FAILED");
            setDepositError("Deposit failed or request was cancelled by user.");
            setCheckoutRequestId(null);
          }
        }
        return res;
      } catch (err) {
        console.error("Error checking payment status:", err);
        return null;
      }
    },
    enabled: !!checkoutRequestId && depositStatus === "PENDING",
    refetchInterval: 3000,
    staleTime: 0,
    gcTime: 0,
  });

  const handleInitiateQuickDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositError(null);
    setIsSubmittingDeposit(true);

    const amountNum = parseInt(depositAmount, 10);
    if (isNaN(amountNum) || amountNum < 100 || amountNum > 150000) {
      setDepositError("Amount must be between KES 100 and KES 150,000.");
      setIsSubmittingDeposit(false);
      return;
    }

    let cleanedPhone = depositPhone.replace(/\D/g, "");
    if (!cleanedPhone || cleanedPhone.length < 9) {
      setDepositError("Please enter a valid M-Pesa phone number.");
      setIsSubmittingDeposit(false);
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
        setDepositStatus("PENDING");
      } else {
        throw new Error(response.message || "Failed to initiate deposit request.");
      }
    } catch (err: any) {
      setDepositError(err.message || "Failed to connect to billing service.");
    } finally {
      setIsSubmittingDeposit(false);
    }
  };

  const handleBackdropClick = () => {
    if (depositStatus !== "PENDING" && !isSubmittingDeposit) {
      setShowQuickDeposit(false);
    }
  };

  // Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const desktopSearchRef = useRef<HTMLDivElement>(null);

  // Close search dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (desktopSearchRef.current && !desktopSearchRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const formattedBalance = balance
    ? Number(balance.availableAmount).toLocaleString("en-KE", {
        minimumFractionDigits: 2,
      })
    : "0.00";

  // Bonus shown as a SEPARATE pill beside cash — never summed in. Hidden when
  // the bonus bucket is empty (item 1).
  const bonusAmount = balance?.bonusAmount ?? "0";
  const showBonus = Number(bonusAmount) > 0;
  const formattedBonus = Number(bonusAmount).toLocaleString("en-KE", {
    minimumFractionDigits: 2,
  });

  return (
    <>
      {/* ── MOBILE TOP BAR (Viewport < 1024px) ── */}
      <header
        className="fixed top-0 left-0 right-0 z-50 bg-topbar lg:hidden flex items-center justify-between px-4 border-b border-white/10"
        style={{
          height: "56px",
        }}
      >
        {/* Left: Logo */}
        <Link href={ROUTES.HOME} className="flex items-center">
          <Image
            src="/assets/logo.jpeg"
            alt="SPORTSBOOK PLATFORM"
            width={118}
            height={28}
            className="h-7 w-auto object-contain rounded"
            priority
          />
        </Link>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          {/* Search Button */}
          <button
            onClick={() => setMobileSearchOpen(true)}
            className="p-1.5 rounded-lg text-white hover:bg-white/10 transition-colors border-0 bg-transparent cursor-pointer flex items-center justify-center"
            aria-label="Search"
          >
            <Search size={18} />
          </button>

          {isAuthenticated ? (
            <>
              {/* Balance Pill (cash) */}
              <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/10">
                <Wallet size={12} className="text-gold" />
                <span className="text-[11px] font-mono font-bold text-gold leading-none tabular-nums">
                  KES {formattedBalance}
                </span>
              </div>

              {/* Bonus Pill (separate from cash, never summed) */}
              {showBonus && (
                <div
                  data-testid="topbar-bonus-pill"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange/15 border border-orange/25"
                >
                  <span className="text-[9px] font-bold text-orange leading-none uppercase">Bonus</span>
                  <span className="text-[11px] font-mono font-bold text-orange leading-none tabular-nums">
                    {formattedBonus}
                  </span>
                </div>
              )}

              {/* Deposit Button */}
              <button
                onClick={() => setShowQuickDeposit(true)}
                className="h-8 px-3 rounded-full text-[11px] font-bold text-white bg-primary hover:bg-primary-light active:scale-95 transition-all shadow-sm flex items-center justify-center cursor-pointer border-0"
              >
                Deposit
              </button>
            </>
          ) : (
            <>
              {/* Log In Link */}
              <Link
                href={ROUTES.LOGIN}
                className="text-white hover:text-white/80 text-xs font-semibold px-2 py-1.5 transition-all whitespace-nowrap"
              >
                Log In
              </Link>
              {/* Sign Up / Register Button */}
              <Link
                href={ROUTES.REGISTER}
                className="h-8 px-3.5 rounded-full text-xs font-bold text-white bg-primary hover:bg-primary-light transition-all shadow-sm flex items-center justify-center whitespace-nowrap"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </header>

      {/* ── DESKTOP TOP BAR (Viewport >= 1024px) ── */}
      <header
        className="fixed top-0 left-0 right-0 z-50 bg-topbar hidden lg:flex items-center justify-between px-5 text-white shadow-md"
        style={{ height: "var(--topbar-height)" }}
      >
        {/* Left: Brand Logo */}
        <div className="flex items-center gap-3">
          <Link href={ROUTES.HOME} className="flex items-center">
            <Image
              src="/assets/logo.jpeg"
              alt="SPORTSBOOK PLATFORM"
              width={135}
              height={32}
              className="h-8 w-auto object-contain rounded"
              priority
            />
          </Link>
        </div>

        {/* Center: Search Bar */}
        <div ref={desktopSearchRef} className="flex flex-1 justify-center max-w-md mx-8 relative items-center">
          <Search size={16} className="absolute left-4 text-white/50 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setShowDropdown(true); }}
            onFocus={() => setShowDropdown(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchQuery.trim()) {
                window.location.href = `/sports?q=${encodeURIComponent(searchQuery.trim())}`;
              }
            }}
            placeholder="Search team, league or sport..."
            className="w-full h-10 pl-11 pr-4 rounded-full bg-white/10 border border-white/15 text-sm text-white placeholder-white/50 focus:outline-none focus:bg-white/15 focus:border-white/30 focus:ring-2 focus:ring-white/5 transition-all"
          />

          {/* Search hint dropdown */}
          {showDropdown && searchQuery.trim() && (
            <div className="absolute top-12 left-0 right-0 bg-card border border-border rounded-xl shadow-lg z-50 overflow-hidden">
              <Link
                href={`/sports?q=${encodeURIComponent(searchQuery.trim())}`}
                onClick={() => { setShowDropdown(false); setSearchQuery(""); }}
                className="flex items-center gap-3 px-4 py-3 text-sm text-text hover:bg-primary/5 transition-colors"
              >
                <Search size={14} className="text-text-muted flex-shrink-0" />
                <span>
                  Search for <span className="font-semibold text-primary">&ldquo;{searchQuery}&rdquo;</span>
                </span>
                <span className="ml-auto text-xs text-text-muted">All sports →</span>
              </Link>
            </div>
          )}
        </div>

        {/* Right: Widgets & Auth */}
        <div className="flex items-center gap-4">
          {/* Notification Bell */}
          <button
            className="relative p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors border-0 bg-transparent cursor-pointer flex items-center justify-center"
            aria-label="Notifications"
          >
            <Bell size={18} />
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-orange" />
          </button>

          {/* Wallet Balance (cash + separate bonus) */}
          {isAuthenticated && (
            <div className="flex items-center gap-1.5">
              <Link
                href="/account/wallet"
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 border border-white/10 hover:bg-white/15 transition-all cursor-pointer text-white no-underline"
              >
                <Wallet size={14} className="text-gold" />
                <span className="text-xs font-mono font-medium text-gold tabular-nums">
                  KES {formattedBalance}
                </span>
              </Link>
              {showBonus && (
                <Link
                  href="/account/wallet"
                  data-testid="topbar-bonus-pill"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-orange/15 border border-orange/25 hover:bg-orange/20 transition-all cursor-pointer no-underline"
                >
                  <span className="text-[9px] font-bold text-orange uppercase tracking-wide">Bonus</span>
                  <span className="text-xs font-mono font-medium text-orange tabular-nums">
                    {formattedBonus}
                  </span>
                </Link>
              )}
            </div>
          )}

          {/* Auth buttons */}
          <div className="flex items-center gap-2.5 ml-1">
            {isAuthenticated ? (
              <>
                <Link
                  href="/account"
                  className="flex items-center gap-2 px-3.5 py-2 h-9 rounded-full bg-white/10 text-xs border border-white/10 hover:bg-white/15 transition-all cursor-pointer text-white no-underline"
                >
                  <User size={14} className="text-white/80 shrink-0" />
                  <span className="text-white font-medium text-[13px] leading-none font-sans">
                    {user?.profile?.firstName || user?.phone || "Player"}
                  </span>
                </Link>
                <button
                  onClick={logout}
                  className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-full border border-white/30 hover:border-white/55 text-[13px] font-semibold text-white/90 hover:text-white bg-transparent cursor-pointer transition-all whitespace-nowrap"
                >
                  <LogOut size={14} className="shrink-0" />
                  <span className="hidden sm:inline">Log Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href={ROUTES.LOGIN}
                  className="inline-flex items-center justify-center h-9 min-w-[5.5rem] px-5 text-[13px] font-semibold leading-none rounded-full border border-white/40 text-white hover:border-white hover:bg-white/10 transition-all whitespace-nowrap"
                >
                  Log In
                </Link>
                <Link
                  href={ROUTES.REGISTER}
                  className="inline-flex items-center justify-center h-9 min-w-[6rem] px-5 text-[13px] font-semibold leading-none rounded-full text-white bg-primary hover:bg-primary-light transition-all shadow-sm whitespace-nowrap"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── MOBILE SEARCH OVERLAY ── */}
      {mobileSearchOpen && (
        <div className="fixed inset-x-0 top-0 bottom-[56px] z-50 bg-card flex flex-col lg:hidden">
          {/* Search Input Bar */}
          <div className="h-14 bg-topbar flex items-center px-4 gap-3">
            <button
              onClick={() => { setMobileSearchOpen(false); setSearchQuery(""); }}
              className="text-white p-1 hover:bg-white/10 rounded-full cursor-pointer border-0 bg-transparent flex items-center justify-center"
              aria-label="Close search"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchQuery.trim()) {
                  setMobileSearchOpen(false);
                  window.location.href = `/sports?q=${encodeURIComponent(searchQuery.trim())}`;
                }
              }}
              placeholder="Search team, league or sport..."
              className="flex-1 h-9 bg-white/15 border border-white/10 rounded-full px-4 text-sm text-white placeholder-white/50 focus:outline-none focus:ring-1 focus:ring-white/20"
              autoFocus
            />
          </div>

          {/* Search content */}
          <div className="flex-1 overflow-y-auto bg-card">
            {!searchQuery ? (
              <div className="px-4 py-8 text-center text-xs text-text-muted bg-card">
                Type a team, league or sport then press Enter to search.
              </div>
            ) : (
              <Link
                href={`/sports?q=${encodeURIComponent(searchQuery.trim())}`}
                onClick={() => { setMobileSearchOpen(false); setSearchQuery(""); }}
                className="flex items-center gap-3 px-4 py-4 text-sm text-text border-b border-border hover:bg-primary/5 transition-colors"
              >
                <Search size={14} className="text-text-muted" />
                <span>
                  Search for <span className="font-semibold text-primary">&ldquo;{searchQuery}&rdquo;</span>
                </span>
                <span className="ml-auto text-xs text-text-muted">All sports →</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ── MOBILE QUICK DEPOSIT DRAWER (BOTTOM SHEET) ── */}
      {showQuickDeposit && (
        <div
          className="fixed inset-0 bg-black/60 z-50 transition-opacity duration-300 cursor-pointer"
          onClick={handleBackdropClick}
        />
      )}
      <div
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-2xl border-t border-[#E8ECF0] overflow-hidden transition-all duration-300 ease-out flex flex-col max-h-[90vh]",
          showQuickDeposit ? "translate-y-0" : "translate-y-full"
        )}
        style={{
          boxShadow: "0 -8px 30px rgba(0,0,0,0.12)"
        }}
      >
        {/* Pull handle indicator */}
        <div
          className="flex justify-center pt-2 pb-1 cursor-pointer select-none"
          onClick={handleBackdropClick}
        >
          <div className="w-10 h-1 bg-slate-300 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E8ECF0]">
          <h3 className="text-sm font-heading font-extrabold text-[#0D1117]">Quick Deposit</h3>
          <button
            onClick={() => setShowQuickDeposit(false)}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer flex items-center justify-center"
            disabled={depositStatus === "PENDING" || isSubmittingDeposit}
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[#0D1117]">
          {/* Current Balance */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2">
              <Wallet size={14} className="text-primary shrink-0" />
              <span className="text-xs font-medium text-slate-500">Available Balance</span>
            </div>
            <span className="text-xs font-bold text-[#0D1117] font-mono tabular-nums">KES {formattedBalance}</span>
          </div>

          {/* Flow states */}
          {depositStatus === "IDLE" && (
            <form onSubmit={handleInitiateQuickDeposit} className="space-y-4">
              {/* Presets */}
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Select Amount (KES)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDepositAmount(String(amt))}
                      className={cn(
                        "h-10 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center justify-center",
                        depositAmount === String(amt)
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Input */}
              <div className="space-y-1.5">
                <label htmlFor="quick-deposit-amount" className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Or Enter Custom Amount
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-xs font-bold text-slate-400">KES</span>
                  <input
                    id="quick-deposit-amount"
                    type="number"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="Min 100"
                    className="w-full h-10 pl-12 pr-4 rounded-xl border border-slate-200 text-xs font-medium text-[#0D1117] focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                    min={100}
                    max={150000}
                    required
                  />
                </div>
              </div>

              {/* Phone number */}
              <div className="space-y-1.5">
                <label htmlFor="quick-deposit-phone" className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  M-Pesa Mobile Number
                </label>
                <div className="relative flex items-center">
                  <Phone size={14} className="absolute left-3 text-slate-400" />
                  <input
                    id="quick-deposit-phone"
                    type="text"
                    value={depositPhone}
                    onChange={(e) => setDepositPhone(e.target.value)}
                    placeholder="e.g., 07XXXXXXXX"
                    className="w-full h-10 pl-9 pr-4 rounded-xl border border-slate-200 text-xs font-medium text-[#0D1117] focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10"
                    required
                  />
                </div>
                <p className="text-[9px] text-slate-400">
                  Enter number formatted as 07XXXXXXXX or 2547XXXXXXXX
                </p>
              </div>

              {/* Error area */}
              {depositError && (
                <div className="p-3 text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl">
                  {depositError}
                </div>
              )}

              {/* Action Button */}
              <button
                type="submit"
                disabled={isSubmittingDeposit}
                className="w-full h-11 bg-primary hover:bg-primary-dark disabled:bg-slate-300 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all border-0 shadow-sm"
              >
                {isSubmittingDeposit ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Initiating STK Push...</span>
                  </>
                ) : (
                  <span>Deposit Now</span>
                )}
              </button>
            </form>
          )}

          {/* Pending State */}
          {depositStatus === "PENDING" && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary relative flex-shrink-0">
                <Loader2 size={24} className="animate-spin" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-800">Check your phone...</h4>
                <p className="text-xs text-slate-500 max-w-[280px]">
                  Enter your M-Pesa PIN on the prompt sent to your phone to authorize the transaction.
                </p>
              </div>
            </div>
          )}

          {/* Completed State */}
          {depositStatus === "COMPLETED" && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 flex-shrink-0">
                <CheckCircle2 size={24} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-800">Deposit Confirmed</h4>
                <p className="text-xs text-slate-500">
                  Successfully deposited KES {Number(depositSuccessAmount).toLocaleString("en-KE")} into your wallet.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowQuickDeposit(false);
                  setDepositStatus("IDLE");
                  setDepositAmount("");
                }}
                className="w-full h-10 bg-primary hover:bg-primary-dark text-white font-semibold text-xs rounded-xl cursor-pointer transition-all border-0 shadow-sm"
              >
                Done
              </button>
            </div>
          )}

          {/* Failed State */}
          {depositStatus === "FAILED" && (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center text-red-600 flex-shrink-0">
                <X size={24} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-800">Transaction Failed</h4>
                <p className="text-xs text-red-600 px-4">
                  {depositError || "M-Pesa STK push request failed or was cancelled."}
                </p>
              </div>
              <button
                onClick={() => setDepositStatus("IDLE")}
                className="w-full h-10 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl cursor-pointer transition-all border-0 shadow-sm"
              >
                Try Again
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
