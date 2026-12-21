"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

type SportTab = {
  id: string;
  label: string;
  badge?: string;
};

const SPORT_TABS: SportTab[] = [
  { id: "in-play", label: "In-Play", badge: "Live" },
  { id: "world-cup", label: "World Cup" },
  { id: "football", label: "Football" },
  { id: "basketball", label: "Basketball" },
  { id: "next-races", label: "Next Races" },
  { id: "tennis", label: "Tennis" },
  { id: "darts", label: "Darts" },
  { id: "rugby", label: "Rugby League" },
  { id: "cricket", label: "Cricket" }
];

type SportFilterTabsProps = {
  activeTab: string;
  onTabChange: (tabId: string) => void;
};

export default function SportFilterTabs({ activeTab, onTabChange }: SportFilterTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative mb-6">
      {/* Horizontal scrollable container */}
      <div
        ref={containerRef}
        className="flex items-center gap-2 overflow-x-auto scrollbar-hidden py-1.5 px-0.5 select-none"
      >
        {SPORT_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "h-8 px-3.5 inline-flex items-center justify-center text-[13px] font-medium font-body rounded-full transition-all duration-120 whitespace-nowrap cursor-pointer border-0",
                isActive
                  ? "bg-[#2B3990] text-white font-semibold"
                  : "bg-[#F0F4FF] text-[#2B3990] hover:bg-[#2B3990]/[0.08]"
              )}
            >
              {tab.label}
              {tab.badge && (
                <span className={cn(
                  "ml-1.5 text-[9px] font-mono font-bold px-1 rounded uppercase tracking-wider",
                  isActive ? "bg-white/20 text-white" : "bg-[#16A34A] text-white"
                )}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
