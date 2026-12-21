"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { 
  User, 
  Wallet, 
  History, 
  Settings, 
  LogOut, 
  ChevronRight, 
  Eye, 
  EyeOff, 
  Gift, 
  MessageSquare, 
  Bell, 
  Smartphone, 
  HelpCircle,
  Trophy,
  ArrowRightLeft,
  Bug
} from "lucide-react";

export default function AccountOverviewPage() {
  const router = useRouter();
  const { user, balance, isAuthenticated, isLoading: authLoading, logout, syncProfile, syncBalance } = useAuthStore();
  
  // State for hiding/showing balance
  const [showBalance, setShowBalance] = useState(true);

  useEffect(() => {
    if (isAuthenticated) {
      syncProfile().catch(() => {});
      syncBalance().catch(() => {});
    }
  }, [isAuthenticated, syncProfile, syncBalance]);

  const handleLogout = () => {
    logout();
    router.push(ROUTES.HOME);
    router.refresh();
  };

  // Loading state
  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading your account session...</p>
        </div>
      </PageShell>
    );
  }

  // Unauthenticated Gate
  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] py-12 px-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-[#0F172A] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">🔒</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">
              Authentication Required
            </h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              Log in or register for an Sportsbook Platform account to manage your funds, track open bet slips, and claim rewards.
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

  // Format balance helper
  const formatMoney = (amount: string | undefined) => {
    if (!amount) return "0.00";
    return Number(amount).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Mask phone number (e.g. 07******89)
  const maskPhone = (phoneStr: string | undefined) => {
    if (!phoneStr) return "07********";
    const clean = phoneStr.replace(/^\+/, "");
    if (clean.length >= 9) {
      const start = clean.startsWith("254") ? "0" + clean.slice(3, 5) : clean.slice(0, 2);
      const end = clean.slice(-1);
      return `${start}*******${end}`;
    }
    return phoneStr;
  };

  return (
    <PageShell>
      {/* Outer wrapper overriding layout background to custom dark navy #080F1D */}
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-4">
        <div className="max-w-md mx-auto space-y-4">

          {/* ── PROFILE HEADER CONTAINER (Dark Card #0D1622) ── */}
          <div className="bg-[#0D1622] text-white p-5 rounded-2xl border border-white/5 shadow-lg space-y-5 relative overflow-hidden">
            
            {/* Top Row: User Avatar, Name/Phone, Settings Icon */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Profile Avatar (Vibrant red/orange gradient) */}
                <Link href={ROUTES.SETTINGS} className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#E63946] to-[#F26522] flex items-center justify-center border border-white/10 shadow-md">
                  <span className="text-xl">🏃</span>
                </Link>

                <div className="space-y-0.5">
                  <Link href={ROUTES.SETTINGS} className="flex items-center gap-1 group">
                    <span className="font-heading font-bold text-sm tracking-wide text-white group-hover:text-[#F26522] transition-colors">
                      {maskPhone(user?.phone)}
                    </span>
                    <ChevronRight size={14} className="text-white/40 group-hover:text-[#F26522] transition-colors" />
                  </Link>
                  <span className="text-[9px] text-[#94A3B8] font-mono tracking-wider">MEMBER ACCOUNT</span>
                </div>
              </div>

              {/* Settings gear icon */}
              <Link 
                href={ROUTES.SETTINGS}
                className="p-2 rounded-full hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
              >
                <Settings size={20} />
              </Link>
            </div>

            {/* Total Balance Card Panel */}
            <div className="flex items-center justify-between pt-1">
              <div className="space-y-0.5">
                <span className="text-[10px] text-slate-400 font-semibold tracking-wide uppercase">
                  Total Balance
                </span>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs font-bold text-slate-400">KES</span>
                  <span className="text-2xl font-mono font-bold tracking-tight tabular-nums text-white">
                    {showBalance ? formatMoney(balance?.availableAmount) : "••••••"}
                  </span>
                </div>
              </div>
              
              {/* Eye Hide/Show Button */}
              <button 
                onClick={() => setShowBalance(!showBalance)}
                className="p-2 text-slate-400 hover:text-white transition-colors"
              >
                {showBalance ? <Eye size={18} /> : <EyeOff size={18} />}
              </button>
            </div>

            {/* Deposit / Withdraw Action Buttons */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              {/* Deposit button: Solid brand orange */}
              <Link 
                href={ROUTES.WALLET + "?tab=deposit"}
                className="py-3 px-4 rounded-xl bg-[#F26522] hover:bg-[#D4561C] active:scale-[0.98] transition-all text-white font-bold text-xs text-center flex items-center justify-center gap-1.5 shadow-sm shadow-[#F26522]/15"
              >
                <Wallet size={14} /> Deposit
              </Link>

              {/* Withdraw button: Outlined in brand orange */}
              <Link 
                href={ROUTES.WALLET + "?tab=withdraw"}
                className="py-3 px-4 rounded-xl border border-[#F26522] hover:bg-[#F26522]/10 active:scale-[0.98] transition-all text-[#F26522] font-semibold text-xs text-center flex items-center justify-center gap-1.5"
              >
                Withdraw
              </Link>
            </div>

          </div>

          {/* ── SPORTSBOOK PLATFORM DEPOSIT SPECIAL BANNER ── */}
          <div className="relative overflow-hidden bg-gradient-to-r from-[#0255F8] to-[#123E9C] rounded-2xl border border-white/5 p-4 flex items-center justify-between shadow-md group">
            {/* Absolute design circle decoration */}
            <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 w-24 h-24 bg-white/5 rounded-full blur-xl group-hover:scale-110 transition-transform" />
            
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-[#F26522] border border-white/10">
                <Trophy size={18} className="text-[#F26522]" />
              </div>
              <div className="space-y-0.5">
                <span className="block text-[8px] font-bold text-[#F26522] uppercase tracking-wider">
                  Deposit Special
                </span>
                <span className="block text-xs font-heading font-bold text-white">
                  Double your deposit up to KES 10k
                </span>
              </div>
            </div>

            <Link 
              href={ROUTES.WALLET + "?tab=deposit"}
              className="relative z-10 py-1.5 px-3.5 rounded-full bg-[#F26522] hover:bg-[#D4561C] text-white text-[10px] font-bold transition-all shadow-md active:scale-95"
            >
              Claim Now
            </Link>
          </div>

          {/* ── 3-COLUMN ACTION GRID ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 shadow-md py-4 grid grid-cols-3 divide-x divide-white/5">
            
            {/* Column 1: Sports Bet History */}
            <Link href={ROUTES.BET_HISTORY} className="flex flex-col items-center justify-center text-center px-2 hover:opacity-80 transition-opacity space-y-1 group">
              <History size={18} className="text-[#F26522] group-hover:scale-105 transition-transform" />
              <span className="text-[10px] font-semibold text-white leading-tight mt-1">Sports Bet<br/>History</span>
            </Link>

            {/* Column 2: Transaction Records */}
            <Link href={ROUTES.WALLET + "?tab=transactions"} className="flex flex-col items-center justify-center text-center px-2 hover:opacity-80 transition-opacity space-y-1 group">
              <ArrowRightLeft size={18} className="text-[#F26522] group-hover:scale-105 transition-transform" />
              <span className="text-[10px] font-semibold text-white leading-tight mt-1">Transaction<br/>Records</span>
            </Link>

            {/* Column 3: Gifts & Lucky Wheel */}
            <Link href={ROUTES.GIFTS} className="flex flex-col items-center justify-center text-center px-2 hover:opacity-80 transition-opacity space-y-1 group">
              <Gift size={18} className="text-[#F26522] group-hover:scale-105 transition-transform" />
              <span className="text-[10px] font-semibold text-white leading-tight mt-1">Gifts &<br/>Lucky Wheel</span>
            </Link>

          </div>

          {/* ── LIST MENU OPTIONS (Dark panel cards) ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 shadow-md overflow-hidden divide-y divide-white/5">

            {/* Customer Service */}
            <Link href={ROUTES.SUPPORT} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors group">
              <div className="flex items-center gap-3">
                <MessageSquare size={18} className="text-slate-400 group-hover:text-[#F26522] transition-colors" />
                <span className="text-xs font-medium text-white">Customer Service</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-semibold">
                <span className="text-[#16A34A]">24/7 Online</span>
                <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            {/* Notification Center */}
            <Link href={ROUTES.NOTIFICATIONS} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors group">
              <div className="flex items-center gap-3">
                <Bell size={18} className="text-slate-400 group-hover:text-[#F26522] transition-colors" />
                <span className="text-xs font-medium text-white">Notification Center</span>
              </div>
              <div className="relative">
                {/* Notification badge dot */}
                <span className="absolute -left-3 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-red-500 rounded-full" />
                <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            {/* Report a Bug */}
            <Link href={ROUTES.REPORT_BUG} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors group">
              <div className="flex items-center gap-3">
                <Bug size={18} className="text-slate-400 group-hover:text-[#F26522] transition-colors" />
                <span className="text-xs font-medium text-white">Report a Bug</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-semibold">
                <span className="text-amber-500">Report</span>
                <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            {/* Rate Our App */}
            <Link href={ROUTES.RATE} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors group">
              <div className="flex items-center gap-3">
                <Smartphone size={18} className="text-slate-400 group-hover:text-[#F26522] transition-colors" />
                <span className="text-xs font-medium text-white">Rate Our App</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-semibold">
                <span className="text-[#0255F8]">New</span>
                <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>

            {/* How to play */}
            <Link href={ROUTES.HOW_TO_PLAY} className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors group">
              <div className="flex items-center gap-3">
                <HelpCircle size={18} className="text-slate-400 group-hover:text-[#F26522] transition-colors" />
                <span className="text-xs font-medium text-white">How to play</span>
              </div>
              <ChevronRight size={14} className="text-slate-400 group-hover:translate-x-0.5 transition-transform" />
            </Link>

          </div>

          {/* ── Logout Button ── */}
          <div className="py-2">
            <button 
              onClick={handleLogout}
              className="w-full py-3.5 rounded-xl border border-red-500/20 hover:bg-red-500/5 text-red-500 font-semibold text-xs flex items-center justify-center gap-2 transition-all shadow-sm"
            >
              <LogOut size={14} /> Log Out Account
            </button>
          </div>

        </div>
      </div>
    </PageShell>
  );
}
