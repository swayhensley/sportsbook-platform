"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Check, Globe, HelpCircle, Palette, Landmark, Coins } from "lucide-react";

export default function GeneralSettingPage() {
  const [siteName, setSiteName] = useState("Sportsbook Platform");
  const [currency, setCurrency] = useState("KES");
  const [currencySymbol, setCurrencySymbol] = useState("KSh");
  const [timezone, setTimezone] = useState("Africa/Nairobi");
  const [baseColor, setBaseColor] = useState("#4a3aff");
  const [secondaryColor, setSecondaryColor] = useState("#0c1630");

  // Limits
  const [minDeposit, setMinDeposit] = useState(10);
  const [maxDeposit, setMaxDeposit] = useState(100000);
  const [minWithdrawal, setMinWithdrawal] = useState(50);
  const [maxWithdrawal, setMaxWithdrawal] = useState(150000);
  const [maxWin, setMaxWin] = useState(1000000);

  // Taxation & charges
  const [betTax, setBetTax] = useState(12.5); // KRA Betting Tax
  const [withdrawCharge, setWithdrawCharge] = useState(1.5);
  const [depositCharge, setDepositCharge] = useState(0);

  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">General Setting</h1>

      <form onSubmit={handleSave} className="space-y-6">
        
        {/* Grid for Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Card 1: Site Branding & Identity */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Palette className="h-4.5 w-4.5 text-[#4a3aff]" />
              Site Branding & Appearance
            </h3>

            <div className="space-y-4">
              {/* Site Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Site Title</label>
                <input
                  type="text"
                  required
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-semibold"
                />
              </div>

              {/* Timezone */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-semibold"
                >
                  <option value="Africa/Nairobi">Africa/Nairobi (GMT+3)</option>
                  <option value="Africa/Kampala">Africa/Kampala (GMT+3)</option>
                  <option value="Africa/Dar_es_Salaam">Africa/Dar_es_Salaam (GMT+3)</option>
                  <option value="UTC">UTC (GMT+0)</option>
                  <option value="Europe/London">Europe/London (GMT+1)</option>
                </select>
              </div>

              {/* Color Settings */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Primary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={baseColor}
                      onChange={(e) => setBaseColor(e.target.value)}
                      className="w-10 h-10 border border-slate-200 rounded-lg cursor-pointer bg-white overflow-hidden p-0"
                    />
                    <input
                      type="text"
                      value={baseColor}
                      onChange={(e) => setBaseColor(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-600 bg-white outline-none font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700">Secondary Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-10 h-10 border border-slate-200 rounded-lg cursor-pointer bg-white overflow-hidden p-0"
                    />
                    <input
                      type="text"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-600 bg-white outline-none font-mono uppercase"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Currency Settings */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Coins className="h-4.5 w-4.5 text-[#4a3aff]" />
              Base Currency Configuration
            </h3>

            <div className="space-y-4">
              {/* Currency Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Currency Code</label>
                <input
                  type="text"
                  required
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  placeholder="e.g. KES"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-bold"
                />
              </div>

              {/* Currency Symbol */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Currency Symbol</label>
                <input
                  type="text"
                  required
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  placeholder="e.g. KSh"
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-bold"
                />
              </div>

              <div className="flex items-start gap-2 text-xs text-slate-500 leading-relaxed bg-slate-50 rounded-xl p-3 border border-slate-100">
                <Globe className="h-4.5 w-4.5 text-[#4a3aff] shrink-0 mt-0.5" />
                <p>
                  Changing the site currency will update the display code across all bet balances, slips, ledgers, and payout requests. Make sure it matches your gateway processing units.
                </p>
              </div>
            </div>
          </div>

          {/* Card 3: Financial Limits */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Landmark className="h-4.5 w-4.5 text-[#4a3aff]" />
              System Financial Limits
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Min Deposit ({currencySymbol})</label>
                <input
                  type="number"
                  required
                  value={minDeposit}
                  onChange={(e) => setMinDeposit(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Max Deposit ({currencySymbol})</label>
                <input
                  type="number"
                  required
                  value={maxDeposit}
                  onChange={(e) => setMaxDeposit(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Min Withdrawal ({currencySymbol})</label>
                <input
                  type="number"
                  required
                  value={minWithdrawal}
                  onChange={(e) => setMinWithdrawal(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Max Withdrawal ({currencySymbol})</label>
                <input
                  type="number"
                  required
                  value={maxWithdrawal}
                  onChange={(e) => setMaxWithdrawal(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              <div className="col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Max Single Bet Winnings ({currencySymbol})</label>
                <input
                  type="number"
                  required
                  value={maxWin}
                  onChange={(e) => setMaxWin(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Card 4: Taxation & Platform Charges */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Check className="h-4.5 w-4.5 text-[#4a3aff]" />
              Taxation & Platform Charges
            </h3>

            <div className="space-y-4">
              {/* KRA Betting Tax */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    KRA Betting Tax (%)
                  </label>
                  <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-semibold">
                    Kenya Compliance
                  </span>
                </div>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={betTax}
                  onChange={(e) => setBetTax(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              {/* Deposit Charge */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Deposit Charge (%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={depositCharge}
                  onChange={(e) => setDepositCharge(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>

              {/* Withdrawal Charge */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Withdrawal Charge (%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={withdrawCharge}
                  onChange={(e) => setWithdrawCharge(parseFloat(e.target.value) || 0)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] transition-all font-semibold"
                />
              </div>
            </div>
          </div>

        </div>

        {/* Submit */}
        <div className="flex justify-end pt-4 border-t border-slate-100">
          <button
            type="submit"
            className={cn(
              "w-full sm:w-64 py-3.5 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
              saved
                ? "bg-[#22c55e] shadow-green-200"
                : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
            )}
          >
            {saved ? "✓ Saved Successfully" : "Submit"}
          </button>
        </div>

      </form>
    </div>
  );
}
