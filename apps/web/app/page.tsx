"use client";

import { useState } from "react";
import PageShell from "@/components/layout/PageShell";
import MobileHome from "@/components/home/MobileHome";

// Desktop Layout Components
import HeroBanner from "@/components/home/HeroBanner";
import FeaturedMatches from "@/components/home/FeaturedMatches";
import SportFilterTabs from "@/components/home/SportFilterTabs";
import CompetitionSection from "@/components/home/CompetitionSection";

export default function Home() {
  const [activeTab, setActiveTab] = useState("football");

  return (
    <PageShell>
      {/* ── Mobile Viewport Layout (< 1024px) ── */}
      <div className="block lg:hidden">
        <MobileHome activeSport={activeTab} setActiveSport={setActiveTab} />
      </div>

      {/* ── Desktop Viewport Layout (>= 1024px) ── */}
      <div className="hidden lg:block">
        <HeroBanner />
        <FeaturedMatches />
        <SportFilterTabs activeTab={activeTab} onTabChange={setActiveTab} />
        <CompetitionSection activeTab={activeTab} />
      </div>
    </PageShell>
  );
}
