"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth.store";
import { ROUTES } from "@/lib/constants";
import PageShell from "@/components/layout/PageShell";
import { ArrowLeft, Gift, Award, CheckCircle2, Ticket, HelpCircle, Loader2 } from "lucide-react";

type Voucher = {
  id: string;
  code: string;
  title: string;
  description: string;
  value: string;
  expiry: string;
  status: "ACTIVE" | "CLAIMED" | "EXPIRED";
};

export default function GiftsPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading, syncBalance } = useAuthStore();
  const [activeTab, setActiveTab] = useState<"wheel" | "vouchers">("wheel");

  // Wheel States
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<string | null>(null);
  const [wheelAttempts, setWheelAttempts] = useState(1); // 1 spin daily

  // Vouchers state
  const [vouchers, setVouchers] = useState<Voucher[]>([
    {
      id: "v1",
      code: "WELCOME100",
      title: "KES 100 Free Bet Voucher",
      description: "Applies to accumulator bets with 3+ selections and 1.50 minimum odds per leg.",
      value: "KES 100",
      expiry: "Valid for 7 days",
      status: "ACTIVE"
    },
    {
      id: "v2",
      code: "MATCH50",
      title: "50% First Deposit Match Coupon",
      description: "Double your deposit power. Deposit at least KES 200 to receive a 50% bonus credit.",
      value: "50% Bonus",
      expiry: "Valid for 30 days",
      status: "ACTIVE"
    },
    {
      id: "v3",
      code: "LOYALTY20",
      title: "KES 20 Weekly Loyalty Gift",
      description: "Thank you for betting with Sportsbook Platform. Claim your weekly free reward.",
      value: "KES 20",
      expiry: "Expires in 3 days",
      status: "ACTIVE"
    }
  ]);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimSuccessMsg, setClaimSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    // Sync points or check states if user is logged in
  }, [isAuthenticated]);

  const spinSegments = [
    { text: "Try Again tomorrow", color: "#0D1622", outcome: "No Luck today. Try again tomorrow!" },
    { text: "Free KES 20", color: "#1E296B", outcome: "You won KES 20 Free Bet! Use code LOYALTY20." },
    { text: "Double Odds Boost", color: "#0D1622", outcome: "You won a 2x Accumulator Odds Boost!" },
    { text: "Try Again", color: "#151E2E", outcome: "No luck, but your next spin is free!" },
    { text: "10% Deposit Bonus", color: "#0D1622", outcome: "You won a 10% Extra Deposit Bonus!" },
    { text: "Free Bet KES 50", color: "#F26522", outcome: "Jackpot! You won KES 50 Free Bet! Code: FREE50." },
    { text: "Try Again", color: "#0D1622", outcome: "No prize. Better luck next time!" },
    { text: "KES 10 Cashback", color: "#1E296B", outcome: "You won KES 10 Casino Cashback!" },
  ];

  const handleSpinWheel = () => {
    if (isSpinning || wheelAttempts <= 0) return;

    setIsSpinning(true);
    setSpinResult(null);

    // Pick a random segment index (0 to 7)
    const randomIndex = Math.floor(Math.random() * spinSegments.length);
    
    // Calculate final rotation degrees: 5 full spins (1800 deg) + segment offset
    // Each segment is 45 degrees (360 / 8)
    const segmentAngle = 360 / spinSegments.length;
    // We target the center of the segment, hence segmentAngle * index + segmentAngle / 2
    // Subtract from 360 to make it spin clockwise matching top pointer
    const targetDegree = 360 - (segmentAngle * randomIndex + segmentAngle / 2);
    const totalRotation = rotation + 1800 + targetDegree - (rotation % 360);

    setRotation(totalRotation);
    setWheelAttempts((prev) => prev - 1);

    setTimeout(() => {
      setIsSpinning(false);
      setSpinResult(spinSegments[randomIndex]?.outcome || "Spin finished");
      
      // Auto add coupon if they won KES 20 or KES 50
      if (randomIndex === 1) {
        // KES 20 won
        // Already active in list
      } else if (randomIndex === 5) {
        // KES 50 won
        setVouchers((prev) => [
          ...prev,
          {
            id: `v-spin-${Date.now()}`,
            code: "FREE50",
            title: "Lucky Wheel KES 50 Free Bet",
            description: "Won from the Lucky Wheel spin. Can be claimed on any sports bets.",
            value: "KES 50",
            expiry: "Expires in 48 hours",
            status: "ACTIVE"
          }
        ]);
      }
    }, 4000); // 4 seconds spin animation
  };

  const handleClaimVoucher = (voucherId: string, title: string) => {
    setClaimingId(voucherId);
    setClaimSuccessMsg(null);

    // Simulated API call delay
    setTimeout(() => {
      setVouchers((prev) =>
        prev.map((v) => (v.id === voucherId ? { ...v, status: "CLAIMED" } : v))
      );
      setClaimingId(null);
      setClaimSuccessMsg(`Successfully claimed your reward: "${title}". Bonus has been applied to your coupon drawer.`);
      // Clear message after 4s
      setTimeout(() => setClaimSuccessMsg(null), 4000);
      syncBalance().catch(() => {});
    }, 1200);
  };

  if (authLoading) {
    return (
      <PageShell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 bg-[#080F1D] text-white">
          <div className="w-10 h-10 rounded-full border-2 border-[#F26522] border-t-transparent animate-spin mb-3" />
          <p className="text-xs text-slate-400">Loading rewards hub...</p>
        </div>
      </PageShell>
    );
  }

  if (!isAuthenticated) {
    return (
      <PageShell>
        <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] py-12 px-4 flex items-center justify-center">
          <div className="w-full max-w-md bg-[#0D1622] rounded-2xl border border-white/5 p-6 shadow-xl text-center">
            <div className="w-16 h-16 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center mx-auto mb-6">
              <span className="text-3xl">🎁</span>
            </div>
            <h1 className="text-xl font-heading font-bold text-white mb-2">Claim Your Rewards</h1>
            <p className="text-xs text-slate-400 max-w-xs mx-auto mb-8 leading-relaxed">
              Log in to your Sportsbook Platform account to spin the daily Lucky Wheel, collect bonuses, and redeem active betting vouchers.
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
              <h1 className="text-base font-heading font-bold text-white leading-tight">Gifts & Lucky Wheel</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Spin daily and redeem betting coupons</span>
            </div>
          </div>

          {/* Tab Switcher */}
          <div className="flex bg-[#0A101A] p-1 rounded-xl border border-white/5">
            <button
              onClick={() => setActiveTab("wheel")}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "wheel"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Award size={14} /> Lucky Wheel
            </button>
            <button
              onClick={() => setActiveTab("vouchers")}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
                activeTab === "vouchers"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Ticket size={14} /> My Vouchers ({vouchers.filter((v) => v.status === "ACTIVE").length})
            </button>
          </div>

          {/* Success Alerts */}
          {claimSuccessMsg && (
            <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 text-xs font-semibold leading-relaxed flex items-start gap-2.5 animate-fade-in">
              <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0 mt-0.5" />
              <span>{claimSuccessMsg}</span>
            </div>
          )}

          {/* Tab Content: Lucky Wheel */}
          {activeTab === "wheel" && (
            <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 shadow-lg space-y-6 text-center">
              <div>
                <h2 className="text-sm font-bold text-white font-heading">Spin and Win Free Bets</h2>
                <p className="text-[10px] text-slate-400 max-w-xs mx-auto mt-1">
                  Each Sportsbook Platform member gets 1 free daily spin. Prizes are applied instantly to your vouchers list below.
                </p>
              </div>

              {/* ── Visual Wheel Component ── */}
              <div className="relative w-64 h-64 mx-auto my-6 flex items-center justify-center">
                
                {/* The Wheel element itself */}
                <div
                  className="w-full h-full rounded-full border-4 border-[#F26522] shadow-[0_0_25px_rgba(242,101,34,0.25)] transition-transform duration-[4000ms] ease-out overflow-hidden relative"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    background: "conic-gradient(#0D1622 0deg 45deg, #151E2E 45deg 90deg, #0D1622 90deg 135deg, #151E2E 135deg 180deg, #0D1622 180deg 225deg, #151E2E 225deg 270deg, #0D1622 270deg 315deg, #151E2E 315deg 360deg)"
                  }}
                >
                  {/* Segment Text Markers (Rotated around the center) */}
                  {spinSegments.map((seg, idx) => {
                    const angle = 45 * idx + 22.5; // mid point of each 45deg segment
                    return (
                      <div
                        key={idx}
                        className="absolute top-0 left-0 w-full h-full flex justify-center pt-5 select-none"
                        style={{
                          transform: `rotate(${angle}deg)`,
                          transformOrigin: "50% 50%"
                        }}
                      >
                        <span 
                          className="text-[9px] font-bold tracking-tight text-white uppercase text-center max-w-[50px] leading-tight"
                          style={{ color: seg.color === "#F26522" ? "#FFF" : "#F26522" }}
                        >
                          {seg.text.split(" ").join("\n")}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Center Pin Indicator */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-[#F26522] border-2 border-white flex items-center justify-center shadow-lg pointer-events-none">
                  <span className="text-xs">🎯</span>
                </div>

                {/* Arrow pointer pointing down at the top segment */}
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-t-[18px] border-t-red-500 drop-shadow-md" />
              </div>

              {/* Action Spin Button */}
              <div className="space-y-3">
                {spinResult && (
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-xs text-white font-bold animate-bounce">
                    🎉 Spin Result: {spinResult}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSpinWheel}
                  disabled={isSpinning || wheelAttempts <= 0}
                  className="w-full py-4 rounded-xl bg-[#F26522] hover:bg-[#D4561C] disabled:bg-white/5 disabled:text-slate-500 transition-all text-white font-bold text-sm tracking-wide shadow-md shadow-[#F26522]/15 active:scale-95"
                >
                  {isSpinning ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 size={16} className="animate-spin" /> Spinning Wheel...
                    </span>
                  ) : wheelAttempts > 0 ? (
                    "SPIN WHEEL FOR FREE"
                  ) : (
                    "No remaining daily spins"
                  )}
                </button>
                <div className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider">
                  Remaining Spins Today: {wheelAttempts} / 1
                </div>

                {/* Debug reset button so user can test multiple spins */}
                {wheelAttempts === 0 && !isSpinning && (
                  <button
                    onClick={() => {
                      setWheelAttempts(1);
                      setSpinResult(null);
                    }}
                    className="text-[10px] text-[#F26522] hover:underline block mx-auto mt-2"
                  >
                    (Debug Reset Free Spin)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Tab Content: Vouchers */}
          {activeTab === "vouchers" && (
            <div className="space-y-4">
              {vouchers.length === 0 ? (
                <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                    <Gift size={20} />
                  </div>
                  <p className="text-xs font-semibold text-white">No vouchers available</p>
                  <p className="text-[10px] text-slate-400">You don&apos;t have any active coupons or free bet gifts at this moment.</p>
                </div>
              ) : (
                vouchers.map((voucher) => {
                  const isActive = voucher.status === "ACTIVE";
                  const isClaimed = voucher.status === "CLAIMED";
                  return (
                    <div
                      key={voucher.id}
                      className={`bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-center justify-between gap-4 shadow-md transition-all relative overflow-hidden ${
                        !isActive ? "opacity-65" : ""
                      }`}
                    >
                      {/* Left dashed edge decoration simulating a ticket */}
                      <div className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-[#F26522] to-transparent" />

                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-heading font-bold text-white">{voucher.title}</span>
                          <span className="text-[9px] font-mono font-bold bg-[#1E296B] px-1.5 py-0.5 rounded text-white uppercase tracking-wider">
                            {voucher.code}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 leading-snug max-w-xs">{voucher.description}</p>
                        <div className="flex items-center gap-1.5 text-[9px] font-semibold text-slate-500">
                          <span>{voucher.expiry}</span>
                        </div>
                      </div>

                      <div className="text-right flex flex-col items-end gap-2 shrink-0">
                        <span className="text-sm font-bold font-mono text-[#F26522]">{voucher.value}</span>
                        {isActive ? (
                          <button
                            onClick={() => handleClaimVoucher(voucher.id, voucher.title)}
                            disabled={claimingId === voucher.id}
                            className="py-1.5 px-4 rounded-lg bg-[#F26522] hover:bg-[#D4561C] text-white font-bold text-[10px] active:scale-95 transition-all shadow-sm flex items-center justify-center"
                          >
                            {claimingId === voucher.id ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              "Claim"
                            )}
                          </button>
                        ) : isClaimed ? (
                          <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded">
                            Claimed ✓
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold text-slate-500 bg-white/5 border border-white/10 px-2 py-1 rounded">
                            Expired
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-center justify-between shadow-md">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-[#F26522]">
                    <HelpCircle size={16} />
                  </div>
                  <div className="space-y-0.5">
                    <span className="block text-xs font-semibold text-white">How do I use vouchers?</span>
                    <span className="block text-[9px] text-slate-400">Learn about coupon terms and wagering rules.</span>
                  </div>
                </div>
                <Link
                  href="/account/how-to-play"
                  className="text-[10px] font-bold text-[#F26522] hover:underline"
                >
                  Read Guides
                </Link>
              </div>
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
