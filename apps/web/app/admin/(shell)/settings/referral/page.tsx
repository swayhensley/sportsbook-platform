"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  Info,
  Check,
  Percent,
  Plus,
  Trash2,
  AlertCircle,
  HelpCircle,
} from "lucide-react";

type CommissionTier = {
  level: number;
  value: number;
};

type CommissionCardState = {
  id: string;
  title: string;
  isEnabled: boolean;
  levelsCount: number;
  tiers: CommissionTier[];
};

export default function ReferralSettingPage() {
  // Referral cards state
  const [cards, setCards] = useState<Record<string, CommissionCardState>>({
    deposit: {
      id: "deposit",
      title: "Deposit Commission",
      isEnabled: false,
      levelsCount: 3,
      tiers: [
        { level: 1, value: 5 },
        { level: 2, value: 3 },
        { level: 3, value: 1 },
      ],
    },
    betPlace: {
      id: "betPlace",
      title: "Bet Place Commission",
      isEnabled: false,
      levelsCount: 2,
      tiers: [
        { level: 1, value: 2 },
        { level: 2, value: 1 },
      ],
    },
    betWin: {
      id: "betWin",
      title: "Bet Win Commission",
      isEnabled: true,
      levelsCount: 3,
      tiers: [
        { level: 1, value: 3 },
        { level: 2, value: 1.5 },
        { level: 3, value: 0.5 },
      ],
    },
  });

  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const toggleCard = (id: string) => {
    setCards((prev) => ({
      ...prev,
      ...(prev[id] ? { [id]: { ...prev[id], isEnabled: !prev[id].isEnabled } } : {}),
    }));
  };

  const handleLevelCountChange = (id: string, val: string) => {
    const num = Math.max(1, Math.min(10, parseInt(val) || 1));
    setCards((prev) => ({
      ...prev,
      ...(prev[id] ? { [id]: { ...prev[id], levelsCount: num } } : {}),
    }));
  };

  const generateTiers = (id: string) => {
    const card = cards[id];
    if (!card) return;

    const newTiers: CommissionTier[] = [];
    
    // Distribute percentages reasonably (e.g. 5%, 3%, 1%, then 0.5% onwards)
    for (let i = 1; i <= card.levelsCount; i++) {
      let defaultValue = 1;
      if (i === 1) defaultValue = 5;
      else if (i === 2) defaultValue = 3;
      else if (i === 3) defaultValue = 1.5;
      else defaultValue = 0.5;

      // Keep existing value if available
      const existing = card.tiers.find((t) => t.level === i);
      newTiers.push({
        level: i,
        value: existing ? existing.value : defaultValue,
      });
    }

    setCards((prev) => ({
      ...prev,
      ...(prev[id] ? { [id]: { ...prev[id], tiers: newTiers } } : {}),
    }));
  };

  const updateTierValue = (id: string, level: number, value: string) => {
    const num = Math.max(0, Math.min(100, parseFloat(value) || 0));
    setCards((prev) => ({
      ...prev,
      ...(prev[id]
        ? {
            [id]: {
              ...prev[id],
              tiers: prev[id].tiers.map((t) =>
                t.level === level ? { ...t, value: num } : t
              ),
            },
          }
        : {}),
    }));
  };

  const saveCommission = (id: string) => {
    setSavingId(id);
    setTimeout(() => {
      setSavingId(null);
      setSavedId(id);
      setTimeout(() => setSavedId(null), 2000);
    }, 1200);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Referral Setting</h1>

      {/* Alert bar (from screenshot 4) */}
      <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 flex items-start gap-3 text-emerald-800 shadow-[0_2px_8px_rgba(16,185,129,0.04)]">
        <Info className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        <p className="text-xs md:text-sm font-medium leading-relaxed">
          Referral Program module is currently enabled. To use this feature, you must enable the Referral Program from the{" "}
          <Link
            href="/admin/settings/system"
            className="text-emerald-700 underline hover:text-emerald-950 font-bold decoration-2 underline-offset-2 transition-colors"
          >
            System Configuration
          </Link>
          .
        </p>
      </div>

      {/* Responsive Grid of 3 Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {Object.values(cards).map((card) => (
          <div
            key={card.id}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,0,0,0.02)] flex flex-col min-h-[460px]"
          >
            {/* Card Header: Title + Status Switch */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 leading-none">
                  {card.title}
                </h3>
                <span
                  className={cn(
                    "inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded mt-2 border",
                    card.isEnabled
                      ? "bg-green-50 text-green-600 border-green-200"
                      : "bg-red-50 text-red-600 border-red-200"
                  )}
                >
                  {card.isEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => toggleCard(card.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 active:scale-95 border",
                  card.isEnabled
                    ? "border-red-200 text-red-600 hover:bg-red-50"
                    : "border-green-200 text-green-600 hover:bg-green-50"
                )}
              >
                {card.isEnabled ? "Disable Now" : "Enable Now"}
              </button>
            </div>

            {/* Card Body: Interactive Level Table */}
            <div className="flex-1 space-y-4">
              <div className="overflow-x-auto min-h-[140px]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider border-b border-slate-200">
                      <th className="px-3 py-2">Level</th>
                      <th className="px-3 py-2 text-right">Commission (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {card.tiers.map((tier) => (
                      <tr key={tier.level} className="hover:bg-slate-50/30">
                        <td className="px-3 py-2.5 font-bold text-slate-800">
                          Level {tier.level}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 focus-within:border-[#4a3aff] focus-within:ring-2 focus-within:ring-[#4a3aff]/10 transition-all max-w-[100px]">
                            <input
                              type="number"
                              step="0.1"
                              value={tier.value}
                              onChange={(e) =>
                                updateTierValue(card.id, tier.level, e.target.value)
                              }
                              className="w-full text-right outline-none text-xs font-bold text-slate-800 bg-transparent"
                            />
                            <Percent className="h-3 w-3 text-slate-400 shrink-0" />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Card Footer: Level Generation inputs */}
              <div className="bg-slate-50/50 border border-slate-100 rounded-xl p-4 space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
                    How many level
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={card.levelsCount}
                    onChange={(e) => handleLevelCountChange(card.id, e.target.value)}
                    placeholder="Enter tier count..."
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#4a3aff] bg-white transition-all"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => generateTiers(card.id)}
                  className="w-full bg-[#4a3aff] hover:bg-[#3528cc] text-white text-xs font-bold py-2.5 rounded-lg tracking-wider uppercase transition-all shadow-sm active:scale-[0.98]"
                >
                  Generate Tiers
                </button>
              </div>
            </div>

            {/* Save Card Settings */}
            <div className="border-t border-slate-100 pt-4 mt-4">
              <button
                type="button"
                onClick={() => saveCommission(card.id)}
                className={cn(
                  "w-full py-2.5 rounded-xl text-white font-bold text-xs tracking-wider uppercase transition-all duration-200 shadow-sm flex items-center justify-center gap-1.5",
                  savedId === card.id
                    ? "bg-[#22c55e]"
                    : "bg-slate-900 hover:bg-slate-800"
                )}
                disabled={savingId === card.id}
              >
                {savingId === card.id ? (
                  <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : savedId === card.id ? (
                  <>
                    <Check className="h-4 w-4 stroke-[3px]" />
                    Saved Successfully
                  </>
                ) : (
                  "Save Card Configuration"
                )}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
