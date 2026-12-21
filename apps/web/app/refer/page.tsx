"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { useAuthStore } from "@/store/auth.store";
import { 
  ArrowLeft, 
  Copy, 
  Check, 
  Gift, 
  MessageSquare,
  Send
} from "lucide-react";

export default function ReferPage() {
  const { user, isAuthenticated } = useAuthStore();
  const [copied, setCopied] = useState(false);
  const [referralLink, setReferralLink] = useState("https://sportsbook.example/register?ref=guest");

  useEffect(() => {
    if (user?.phone) {
      setReferralLink(`https://sportsbook.example/register?ref=${user.phone}`);
    }
  }, [user]);

  const handleCopy = () => {
    navigator.clipboard.writeText(referralLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareText = `Join Sportsbook Platform today and start winning! Register here: ${referralLink}`;
  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralLink)}`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent("Join Sportsbook Platform today!")}`;

  const mockReferrals = [
    { phone: "0712 *** 890", date: "15 Jun 2026", status: "Bonus Credited", amount: "KES 50" },
    { phone: "0733 *** 412", date: "14 Jun 2026", status: "Bonus Credited", amount: "KES 50" },
    { phone: "0756 *** 987", date: "12 Jun 2026", status: "Bonus Credited", amount: "KES 50" },
    { phone: "0701 *** 345", date: "10 Jun 2026", status: "Pending Registration", amount: "—" },
    { phone: "0722 *** 112", date: "08 Jun 2026", status: "Bonus Credited", amount: "KES 50" },
  ];

  return (
    <PageShell>
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
        <div className="max-w-xl mx-auto space-y-6">
          
          {/* Header navigation bar */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex flex-col">
              <h1 className="text-base font-heading font-bold text-white leading-tight">Refer & Earn</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Invite friends and claim free bonuses</span>
            </div>
          </div>

          {/* Banner */}
          <div className="bg-gradient-to-br from-[#0D1622] to-[#122237] rounded-2xl border border-white/5 p-6 relative overflow-hidden shadow-lg flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="space-y-2 max-w-sm text-left">
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[9px] font-bold text-white uppercase tracking-wider bg-[#0255F8]">
                Exclusive Program
              </span>
              <h2 className="text-lg md:text-xl font-heading font-extrabold text-white leading-snug">
                Get KES 50 Free Bonus
              </h2>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Invite your friends to Sportsbook Platform. Every time a friend completes registration using your link, you instantly receive a <span className="text-[#0255F8] font-bold">KES 50 Free Bonus</span> credited directly to your account.
              </p>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-[#0255F8]/10 border border-[#0255F8]/20 flex items-center justify-center shrink-0">
              <Gift size={32} className="text-[#0255F8] animate-bounce" />
            </div>
          </div>

          {/* Referral Link Copy Widget */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 space-y-4 text-left">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">Your Referral Link</h3>
            
            {isAuthenticated ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={referralLink}
                  className="flex-1 bg-[#080F1D] border border-white/10 rounded-xl px-4 py-3 text-xs text-slate-200 font-mono focus:outline-none"
                />
                <button
                  onClick={handleCopy}
                  className="bg-[#0255F8] hover:bg-[#0255F8]/90 text-white rounded-xl px-4 flex items-center justify-center transition-all cursor-pointer shadow-md shadow-[#0255F8]/15"
                >
                  {copied ? <Check size={16} strokeWidth={2.5} /> : <Copy size={16} />}
                </button>
              </div>
            ) : (
              <div className="bg-[#080F1D] border border-white/5 rounded-xl p-4 text-center space-y-2">
                <p className="text-[11px] text-slate-400">Please log in to generate your custom referral link.</p>
                <Link href="/auth/login" className="inline-block bg-[#0255F8] hover:bg-[#0255F8]/90 text-white font-bold text-xs px-4 py-2 rounded-full transition-all">
                  Log In
                </Link>
              </div>
            )}

            {/* Social Share Buttons */}
            {isAuthenticated && (
              <div className="pt-2">
                <p className="text-[10px] text-slate-400 mb-2 font-medium">Quick share via:</p>
                <div className="grid grid-cols-4 gap-2">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 rounded-xl bg-white/[0.02] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-emerald-400"
                  >
                    <MessageSquare size={16} />
                    <span className="text-[9px] text-slate-300 mt-1 font-semibold">WhatsApp</span>
                  </a>
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 rounded-xl bg-white/[0.02] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-sky-400"
                  >
                    <Send size={16} />
                    <span className="text-[9px] text-slate-300 mt-1 font-semibold">Telegram</span>
                  </a>
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 rounded-xl bg-white/[0.02] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-blue-500"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                    </svg>
                    <span className="text-[9px] text-slate-300 mt-1 font-semibold">Facebook</span>
                  </a>
                  <a
                    href={twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 rounded-xl bg-white/[0.02] border border-white/5 hover:bg-white/[0.06] hover:border-white/10 transition-all text-sky-400"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
                      <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
                    </svg>
                    <span className="text-[9px] text-slate-300 mt-1 font-semibold">Twitter</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Referral Statistics Panel */}
          {isAuthenticated && (
            <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 space-y-4 text-left">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">Your Earnings</h3>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-[#080F1D] rounded-xl p-3 border border-white/5 text-center">
                  <span className="text-[9px] text-slate-400 font-semibold block uppercase">Invites Sent</span>
                  <span className="text-base font-mono font-bold text-white mt-1 block">12</span>
                </div>
                <div className="bg-[#080F1D] rounded-xl p-3 border border-white/5 text-center">
                  <span className="text-[9px] text-slate-400 font-semibold block uppercase">Successful</span>
                  <span className="text-base font-mono font-bold text-emerald-400 mt-1 block">8</span>
                </div>
                <div className="bg-[#080F1D] rounded-xl p-3 border border-white/5 text-center">
                  <span className="text-[9px] text-slate-400 font-semibold block uppercase">Earned Bonus</span>
                  <span className="text-base font-mono font-bold text-[#F26522] mt-1 block">KES 400</span>
                </div>
              </div>
            </div>
          )}

          {/* Step Instructions */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 space-y-4 text-left">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">How it works</h3>
            
            <div className="space-y-3.5">
              <div className="flex gap-3 items-start">
                <div className="w-5 h-5 rounded-full bg-[#0255F8]/10 text-[#0255F8] border border-[#0255F8]/20 flex items-center justify-center font-bold font-mono text-[10px] shrink-0 mt-0.5">
                  1
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">Share Your Code</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">Copy your unique link and send it to your friends or share on social media.</p>
                </div>
              </div>
              <div className="flex gap-3 items-start">
                <div className="w-5 h-5 rounded-full bg-[#0255F8]/10 text-[#0255F8] border border-[#0255F8]/20 flex items-center justify-center font-bold font-mono text-[10px] shrink-0 mt-0.5">
                  2
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">Friend Registers</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">Your friend opens the link and completes their registration on Sportsbook Platform.</p>
                </div>
              </div>
              <div className="flex gap-3 items-start">
                <div className="w-5 h-5 rounded-full bg-[#0255F8]/10 text-[#0255F8] border border-[#0255F8]/20 flex items-center justify-center font-bold font-mono text-[10px] shrink-0 mt-0.5">
                  3
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">Claim Free Bonus</h4>
                  <p className="text-[10px] text-slate-400 leading-relaxed">You instantly receive KES 50 free bonus inside your wallet to place bets with!</p>
                </div>
              </div>
            </div>
          </div>

          {/* Referral History List */}
          {isAuthenticated && (
            <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 space-y-4 text-left">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Recent Referrals</h3>
                <span className="text-[9px] text-slate-400 font-semibold uppercase">Last 5 registrations</span>
              </div>

              <div className="space-y-2">
                {mockReferrals.map((ref, idx) => (
                  <div key={idx} className="bg-[#080F1D] border border-white/5 rounded-xl p-3 flex justify-between items-center gap-3">
                    <div className="space-y-0.5">
                      <span className="font-mono text-xs font-bold text-white block">{ref.phone}</span>
                      <span className="text-[9px] text-slate-400 block">{ref.date}</span>
                    </div>
                    <div className="text-right space-y-0.5">
                      <span className={`text-[10px] font-semibold block ${
                        ref.status === "Bonus Credited" ? "text-emerald-400" : "text-amber-500"
                      }`}>{ref.status}</span>
                      <span className="text-[10px] font-bold font-mono text-slate-300 block">{ref.amount}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
