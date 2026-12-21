"use client";

import Link from "next/link";
import { Gamepad2 } from "lucide-react";
import { ROUTES } from "@/lib/constants";

function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h2 className="text-base font-heading font-medium text-text-muted">{title}</h2>
      <Link
        href={href}
        className="text-[13px] font-medium text-primary hover:text-primary-light transition-colors"
      >
        View all
      </Link>
    </div>
  );
}

function CasinoComingSoon({ title, href }: { title: string; href: string }) {
  return (
    <section className="mb-10">
      <SectionHeader title={title} href={href} />
      <div className="rounded-xl border border-[#E8ECF0] bg-white p-8 flex flex-col items-center justify-center text-center gap-3">
        <div className="w-10 h-10 rounded-full bg-[#F0F4FF] flex items-center justify-center">
          <Gamepad2 size={20} className="text-[#2B3990]" />
        </div>
        <p className="text-sm font-semibold text-[#0D1117]">Casino coming soon</p>
        <p className="text-xs text-[#94A3B8]">Games will be available here once the casino module is live.</p>
      </div>
    </section>
  );
}

export default function PopularGames() {
  return <CasinoComingSoon title="Crash Games" href={`${ROUTES.CASINO}?type=CRASH`} />;
}

export function SlotsSection() {
  return <CasinoComingSoon title="Slots & Live Casino" href={`${ROUTES.CASINO}?type=SLOT`} />;
}
