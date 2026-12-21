"use client";

import { useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ROUTES } from "@/lib/constants";
import { ArrowLeft, BookOpen, ChevronDown, Trophy, ShieldAlert, Zap, Landmark } from "lucide-react";

type GuideItem = {
  title: string;
  icon: React.ReactNode;
  content: string[];
};

export default function HowToPlayPage() {
  const [activeTab, setActiveTab] = useState<"sports" | "casino" | "wallet">("sports");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const sportsGuides: GuideItem[] = [
    {
      title: "1. Making Sports Selections",
      icon: <Trophy size={16} className="text-[#F26522]" />,
      content: [
        "Browse matches across soccer, basketball, tennis, and live matches.",
        "Click on the odds (1X2, Over/Under, double chance) to add them to your bet slip.",
        "Your selection counts will display in the bottom navigation bar sheet."
      ]
    },
    {
      title: "2. Single vs Multi accumulator bets",
      icon: <Zap size={16} className="text-[#F26522]" />,
      content: [
        "Single Bet: Place a stake on a single match selection. The potential payout is your stake times the odds.",
        "Multi Accumulator Bet: Combine 2 or more separate match outcomes. The total odds multiply together for a massive potential payout, but all selections must win."
      ]
    },
    {
      title: "3. Utilizing Live Cashout",
      icon: <BookOpen size={16} className="text-[#F26522]" />,
      content: [
        "If your active multi-bet is winning but you want to secure profits early, check 'Bet History' > 'Open Bets'.",
        "If a cashout offer is available, you will see the orange 'Cashout KES XX' button.",
        "Confirm the cashout to instantly end the bet and receive funds into your wallet."
      ]
    }
  ];

  const casinoGuides: GuideItem[] = [
    {
      title: "1. Crash Games (e.g. Aviator)",
      icon: <Zap size={16} className="text-[#F26522]" />,
      content: [
        "Place your starting bet amount before the round begins.",
        "Watch the crash plane take off. As the plane flies higher, the payout multiplier increases.",
        "Click 'Cash Out' at any moment to win. If the plane crashes before you cash out, you lose your stake."
      ]
    },
    {
      title: "2. Slot Games & Roulette",
      icon: <Trophy size={16} className="text-[#F26522]" />,
      content: [
        "Configure your bet level using the plus and minus buttons.",
        "Press 'Spin' to turn the reels. Winning combinations on active paylines award credits.",
        "Winnings are calculated automatically based on the game symbols paytable."
      ]
    }
  ];

  const walletGuides: GuideItem[] = [
    {
      title: "1. Instant M-Pesa Deposit",
      icon: <Landmark size={16} className="text-[#F26522]" />,
      content: [
        "Go to Account > Wallet > Deposit.",
        "Select or type an amount (Minimum KES 100).",
        "Enter your registered Safaricom phone number and submit.",
        "Unlock your phone and key in your M-Pesa PIN on the STK prompt. Funds credit instantly."
      ]
    },
    {
      title: "2. Safe Payout Withdrawals",
      icon: <ShieldAlert size={16} className="text-[#F26522]" />,
      content: [
        "Go to Account > Wallet > Withdraw.",
        "Specify the payout amount (Minimum KES 100).",
        "Submit the request. Your payout is automatically routed to your registered Safaricom M-Pesa holder phone."
      ]
    }
  ];

  const currentGuides = 
    activeTab === "sports" ? sportsGuides : 
    activeTab === "casino" ? casinoGuides : 
    walletGuides;

  const toggleExpand = (index: number) => {
    setExpandedIndex((prev) => (prev === index ? null : index));
  };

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
              <h1 className="text-base font-heading font-bold text-white leading-tight">How to Play</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Rules, guides, and safe play checks</span>
            </div>
          </div>

          {/* Tab Filter Switcher */}
          <div className="flex bg-[#0A101A] p-1 rounded-xl border border-white/5">
            <button
              onClick={() => {
                setActiveTab("sports");
                setExpandedIndex(null);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs transition-all ${
                activeTab === "sports"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sports
            </button>
            <button
              onClick={() => {
                setActiveTab("casino");
                setExpandedIndex(null);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs transition-all ${
                activeTab === "casino"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Casino
            </button>
            <button
              onClick={() => {
                setActiveTab("wallet");
                setExpandedIndex(null);
              }}
              className={`flex-1 py-2.5 rounded-lg font-semibold text-xs transition-all ${
                activeTab === "wallet"
                  ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              M-Pesa
            </button>
          </div>

          {/* Accordion guides corridor */}
          <div className="space-y-3.5">
            {currentGuides.map((guide, index) => {
              const isExpanded = expandedIndex === index;
              return (
                <div
                  key={index}
                  className="bg-[#0D1622] rounded-2xl border border-white/5 overflow-hidden shadow-md transition-all"
                >
                  {/* Guide Header clicker */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(index)}
                    className="w-full p-4 flex items-center justify-between text-left group hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {guide.icon}
                      <span className="text-xs font-bold text-white group-hover:text-[#F26522] transition-colors">
                        {guide.title}
                      </span>
                    </div>
                    <ChevronDown
                      size={16}
                      className={`text-slate-400 group-hover:text-[#F26522] transition-transform duration-200 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* Guide Content expanded */}
                  {isExpanded && (
                    <div className="px-4 pb-4 space-y-2.5 bg-[#0A101A]/20">
                      {guide.content.map((step, idx) => (
                        <div key={idx} className="flex items-start gap-2.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F26522] mt-1.5 shrink-0" />
                          <p className="text-[10px] text-slate-300 leading-normal">{step}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Responsible gaming footer alert */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex gap-3 shadow-md">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <ShieldAlert size={16} />
            </div>
            <div className="space-y-1">
              <span className="block text-xs font-bold text-white">Responsible Gaming notice</span>
              <p className="text-[10px] text-slate-400 leading-normal">
                Betting is an entertainment activity. Never stake funds you cannot afford to lose. You can contact support to set limits or self-exclude.
              </p>
            </div>
          </div>

        </div>
      </div>
    </PageShell>
  );
}
