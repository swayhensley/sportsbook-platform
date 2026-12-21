"use client";

import { Zap } from "lucide-react";

export default function PriceBoosts() {
  return (
    <section className="mb-6">
      {/* Section Header */}
      <div className="flex items-center gap-2 mt-8 mb-4">
        <span className="text-lg">🚀</span>
        <h2 className="text-[16px] font-heading font-bold text-[#0D1117]">
          Boosts of the Day
        </h2>
      </div>

      {/* Empty state — no boosts backend yet */}
      <div className="bg-white border border-[#E8ECF0] rounded-xl p-8 flex flex-col items-center justify-center text-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[#F26522]/10 flex items-center justify-center">
          <Zap size={20} className="text-[#F26522]" />
        </div>
        <p className="text-sm font-semibold text-[#0D1117]">No boosts today</p>
        <p className="text-xs text-[#94A3B8] max-w-xs">
          Price boosts and rocket boosts will appear here. Check back soon.
        </p>
      </div>
    </section>
  );
}
