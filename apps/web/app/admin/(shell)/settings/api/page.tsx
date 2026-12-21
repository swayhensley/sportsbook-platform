"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { Info, Check, Eye, EyeOff } from "lucide-react";

export default function OddsApiSettingPage() {
  const [apiKey, setApiKey] = useState("8739d090-59b5-4de4-82c4-9951a1d0e691");
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);

  // Region Checkboxes
  const [regions, setRegions] = useState({
    us: true,
    uk: true,
    eu: false,
    au: false,
  });

  // Market Checkboxes
  const [markets, setMarkets] = useState({
    h2h: true,
    spreads: true,
    totals: true,
    outrights: true,
  });

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Page Title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">Odds API Setting</h1>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        
        {/* Left Column: API Key and Bookmaker Regions */}
        <div className="space-y-6">
          
          {/* Card 1: API Key */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
              API Key
            </h3>
            
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="w-full border border-slate-200 rounded-xl pl-4 pr-12 py-3 text-sm text-slate-800 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/10 transition-all font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex items-start gap-2 text-xs text-slate-500 leading-relaxed">
              <Info className="h-4 w-4 text-[#4a3aff] shrink-0 mt-0.5" />
              <p>
                Get an API key via email by subscribing a plan.{" "}
                <a
                  href="https://the-odds-api.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#4a3aff] hover:underline font-semibold"
                >
                  See Plans
                </a>
              </p>
            </div>
          </div>

          {/* Card 2: Bookmaker Regions */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
              Bookmaker Regions
            </h3>

            {/* Checkboxes row */}
            <div className="flex flex-wrap items-center gap-6 py-1">
              {Object.entries(regions).map(([key, checked]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setRegions((prev) => ({
                        ...prev,
                        [key]: !prev[key as keyof typeof regions],
                      }))
                    }
                    className="h-4.5 w-4.5 rounded border-slate-300 text-[#4a3aff] focus:ring-[#4a3aff] transition-all"
                  />
                  <span className="uppercase">{key}</span>
                </label>
              ))}
            </div>

            {/* Info and Description */}
            <div className="flex items-start gap-2 text-xs text-slate-500 leading-relaxed">
              <Info className="h-4 w-4 text-[#4a3aff] shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>
                  The bookmakers provide the odds, and the integrated API offers several bookmakers from various regions.
                  Valid regions are listed above—select the ones you want to use. Before selecting a region, ensure you
                  understand both the region and the bookmaker, as this will impact the Usage Quota Cost of your API subscription.{" "}
                  <a
                    href="https://the-odds-api.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#4a3aff] hover:underline font-semibold"
                  >
                    See the list of bookmakers by region.
                  </a>
                </p>
              </div>
            </div>
          </div>

        </div>

        {/* Right Column: Markets */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-[0_4px_20px_rgba(0,0,0,0.02)] space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
            Markets
          </h3>

          {/* Market checkboxes */}
          <div className="space-y-3">
            {[
              { id: "h2h", label: "Head to head / Moneyline" },
              { id: "spreads", label: "Points spread / Handicap" },
              { id: "totals", label: "Total / Over/Under" },
              { id: "outrights", label: "Outrights / Futures" },
            ].map((market) => (
              <label
                key={market.id}
                className="flex items-center gap-2.5 text-sm font-bold text-slate-700 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={markets[market.id as keyof typeof markets]}
                  onChange={() =>
                    setMarkets((prev) => ({
                      ...prev,
                      [market.id]: !prev[market.id as keyof typeof markets],
                    }))
                  }
                  className="h-4.5 w-4.5 rounded border-slate-300 text-[#4a3aff] focus:ring-[#4a3aff] transition-all"
                />
                <span>{market.label}</span>
              </label>
            ))}
          </div>

          {/* Detail Texts */}
          <div className="flex items-start gap-2 text-xs text-slate-500 leading-relaxed border-t border-slate-100 pt-4 space-y-2 flex-col">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 text-[#4a3aff] shrink-0 mt-0.5" />
              <p>
                For more information on the betting market list,{" "}
                <a
                  href="https://the-odds-api.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#4a3aff] hover:underline font-semibold"
                >
                  Click here.
                </a>
              </p>
            </div>
            
            <p className="pl-6">
              We are fetching the odds of the market list above from the api. We fetch odds for the featured market
              types listed above from the API. Only the odds of these featured market types are retrieved from the provider.
              You also have the option to add more predefined markets for each game from Game Management &gt; Markets of
              a game, as well as the option to add custom markets.
            </p>
          </div>
        </div>

      </div>

      {/* Submit button */}
      <div className="flex justify-center pt-4">
        <button
          id="api-config-submit"
          type="button"
          onClick={handleSave}
          className={cn(
            "w-full py-4 rounded-xl text-white font-bold text-sm tracking-wide transition-all duration-200 shadow-md active:scale-[0.98]",
            saved
              ? "bg-[#22c55e] shadow-green-200"
              : "bg-[#4a3aff] hover:bg-[#3528cc] shadow-[#4a3aff]/30"
          )}
        >
          {saved ? (
            <span className="flex items-center justify-center gap-1.5">
              <Check className="h-4.5 w-4.5 stroke-[3px]" />
              Saved Successfully
            </span>
          ) : (
            "Submit"
          )}
        </button>
      </div>

    </div>
  );
}
