"use client";

import { useState } from "react";
import { useBetSlipStore } from "@/store/betSlip.store";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import BetSlip from "./BetSlip";
import BottomTabBar from "./BottomTabBar";
import Footer from "./Footer";
import { cn } from "@/lib/utils";

type PageShellProps = {
  children: React.ReactNode;
};

export default function PageShell({ children }: PageShellProps) {
  const [mobileBetSlipOpen, setMobileBetSlipOpen] = useState(false);
  const { selections } = useBetSlipStore();

  const getSheetHeight = () => {
    return "85dvh";
  };

  return (
    <div className="min-h-dvh bg-page text-text relative overflow-x-hidden flex flex-col font-body">
      {/* ── Top Header Bar (56px, Full Width) ── */}
      <TopBar />

      {/* ── Outer Layout container for everything below TopBar ── */}
      <div className="flex-1 flex pt-[56px] relative min-h-[calc(100dvh-56px)]">
        {/* ── Desktop Sidebar (220px, left, below TopBar) ── */}
        <Sidebar className="hidden lg:flex" />

        {/* ── Main Fluid Content Area ── */}
        <main className="flex-1 lg:ml-[220px] lg:mr-[280px] pb-[56px] lg:pb-0 min-h-[calc(100dvh-56px)] bg-page overflow-x-hidden">
          <div className="px-0 py-0 lg:px-6 lg:py-6 max-w-full overflow-x-hidden page-transition">{children}</div>
        </main>

        {/* ── Desktop Bet Slip Panel (280px, right, below TopBar) ── */}
        <div className="hidden lg:block">
          <BetSlip />
        </div>
      </div>

      {/* ── Footer sits outside the layout flex row ── */}
      {/* Margin offsets left/right align the footer with the main content corridor */}
      <div className="lg:ml-[220px] lg:mr-[280px] z-30">
        <Footer />
      </div>

      {/* ── Mobile Bottom Navigation Bar (56px) ── */}
      <BottomTabBar onOpenBetSlip={() => setMobileBetSlipOpen(true)} />

      {/* ── Mobile Bet Slip Bottom Sheet Drawer (Spring/Slide animation) ── */}
      {mobileBetSlipOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-50 lg:hidden transition-opacity duration-300 cursor-pointer"
          onClick={() => setMobileBetSlipOpen(false)}
        />
      )}
      <div
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-card rounded-t-2xl border-t border-border-subtle overflow-hidden transition-all duration-280 ease-out flex flex-col",
          mobileBetSlipOpen ? "translate-y-0" : "translate-y-full"
        )}
        style={{ height: mobileBetSlipOpen ? getSheetHeight() : "0px" }}
      >
        {/* Draggable pull handle - top center, 40x4px pill, border-subtle, 8px from top */}
        <div 
          className="flex justify-center pt-2 pb-2 bg-card border-b border-border-subtle/60 cursor-pointer select-none" 
          onClick={() => setMobileBetSlipOpen(false)}
        >
          <div className="w-10 h-1 bg-border-subtle rounded-full" />
        </div>

        {/* Bet Slip Content */}
        <div className="flex-1 overflow-hidden">
          <BetSlip isMobileDrawer onCloseMobile={() => setMobileBetSlipOpen(false)} />
        </div>
      </div>
    </div>
  );
}
