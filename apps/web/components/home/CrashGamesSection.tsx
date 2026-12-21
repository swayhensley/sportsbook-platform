"use client";

import Link from "next/link";
import { ChevronRight, Gamepad2 } from "lucide-react";
import { ROUTES } from "@/lib/constants";

function SectionHeader({ emoji, title, href }: { emoji: string; title: string; href: string }) {
  return (
    <div className="flex items-center justify-between mt-8 mb-4">
      <div className="flex items-center gap-2">
        <span className="text-lg">{emoji}</span>
        <h2 className="text-[16px] font-heading font-bold text-[#0D1117]">{title}</h2>
      </div>
      <Link
        href={href}
        className="text-xs font-semibold text-[#0255F8] flex items-center gap-0.5 hover:text-[#0244D4] transition-colors"
      >
        <span>View all</span>
        <ChevronRight size={14} />
      </Link>
    </div>
  );
}

function ComingSoonGrid() {
  return (
    <div className="rounded-xl border border-[#E8ECF0] bg-white p-8 flex flex-col items-center justify-center text-center gap-3">
      <div className="w-10 h-10 rounded-full bg-[#F0F4FF] flex items-center justify-center">
        <Gamepad2 size={20} className="text-[#2B3990]" />
      </div>
      <p className="text-sm font-semibold text-[#0D1117]">Casino coming soon</p>
      <p className="text-xs text-[#94A3B8]">
        Games will be available here once the casino module is live.
      </p>
    </div>
  );
}

export default function CrashGamesSection() {
  return (
    <div className="flex flex-col">
      <section className="mb-6">
        <SectionHeader emoji="🚀" title="Crash Games" href={`${ROUTES.CASINO}?type=CRASH`} />
        <ComingSoonGrid />
      </section>

      <section className="mb-10">
        <SectionHeader emoji="🎰" title="Slots & Live Casino" href={`${ROUTES.CASINO}?type=SLOT`} />
        <ComingSoonGrid />
      </section>
    </div>
  );
}
