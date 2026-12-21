"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";
import {
  Shield,
  ChevronDown,
  MessageCircle
} from "lucide-react";

export default function Footer() {
  // Mobile accordion state
  const [openCols, setOpenCols] = useState<Record<string, boolean>>({
    sports: false,
    help: false,
    company: false,
  });

  const toggleSection = (section: string) => {
    setOpenCols((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  return (
    <footer
      className="bg-slate-950 border-t-[3px] border-orange text-white relative select-none w-full pb-[72px] lg:pb-0"
    >
      {/* ── FOOTER TOP SECTION (4-column grid, padding 48px 24px 32px) ── */}
      <div className="max-w-7xl mx-auto px-6 pt-12 pb-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">

          {/* COLUMN 1 — Brand */}
          <div className="flex flex-col text-left">
            {/* White Sportsbook Platform Logo */}
            <svg width="135" height="32" viewBox="0 0 135 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-8 w-auto">
              <path
                d="M16 6C16 6 13 10 13 14C13 18 16 22 16 22C16 22 10 20 9 14C8 8 16 6 16 6Z"
                fill="currentColor"
              />
              <path
                d="M18 6V15C18 18.3137 20.6863 21 24 21C27.3137 21 30 18.3137 30 15V6H26.5V15C26.5 16.3807 25.3807 17.5 24 17.5C22.6193 17.5 21.5 16.3807 21.5 15V6H18Z"
                fill="currentColor"
              />
              <text
                x="38"
                y="22"
                fill="currentColor"
                fontFamily="var(--font-heading)"
                fontWeight="800"
                fontSize="15"
                letterSpacing="0.04em"
              >
                SPORTSBOOK PLATFORM
              </text>
            </svg>

            {/* Tagline */}
            <p className="mt-4 text-xs font-body font-normal text-text-muted leading-relaxed max-w-[180px]">
              Kenya&apos;s Home of Football Betting
            </p>

            {/* BCLB License block */}
            <div className="mt-6 flex items-center gap-2">
              <Shield size={16} className="text-orange flex-shrink-0" />
              <div className="flex flex-col text-left">
                <span className="text-[11px] font-body font-semibold text-white leading-none">
                  Licensed by BCLB
                </span>
                <span className="text-[11px] font-mono font-medium text-text-muted/65 mt-0.5 leading-none">
                  License Number: <span className="text-primary font-bold">BK 0000808</span>
                </span>
              </div>
            </div>

            {/* Age restriction badge */}
            <div className="mt-5 flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-orange text-white flex items-center justify-center font-bold text-xs font-mono leading-none flex-shrink-0">
                18+
              </span>
              <span className="text-[11px] font-body font-normal text-text-muted/65">
                Must be 18+ to use this site
              </span>
            </div>
          </div>

          {/* COLUMN 2 — Sports Accordion */}
          <div className="flex flex-col text-left">
            <button
              onClick={() => toggleSection("sports")}
              className="w-full flex items-center justify-between border-0 bg-transparent text-left py-2 sm:py-0 focus:outline-none cursor-pointer"
            >
              <h3 className="text-xs font-heading font-semibold text-white uppercase tracking-widest sm:mb-4">
                Sports
              </h3>
              <ChevronDown
                size={14}
                className={cn(
                  "text-text-muted transition-transform duration-200 sm:hidden",
                  openCols.sports ? "rotate-0" : "-rotate-90"
                )}
              />
            </button>

            {/* Links scrollport */}
            <div
              className={cn(
                "overflow-hidden transition-all duration-200 ease-out sm:max-h-none sm:opacity-100 sm:mt-0",
                openCols.sports ? "max-h-[300px] opacity-100 mt-2" : "max-h-0 opacity-0 sm:max-h-none"
              )}
            >
              <div className="flex flex-col gap-2.5 font-body text-xs text-text-muted">
                <Link href={ROUTES.SPORT_DETAIL("soccer")} className="hover:text-orange transition-colors duration-120">Football</Link>
                <Link href={ROUTES.SPORT_DETAIL("basketball")} className="hover:text-orange transition-colors duration-120">Basketball</Link>
                <Link href={ROUTES.SPORT_DETAIL("tennis")} className="hover:text-orange transition-colors duration-120">Tennis</Link>
                <Link href={ROUTES.SPORT_DETAIL("cricket")} className="hover:text-orange transition-colors duration-120">Cricket</Link>
                <Link href={ROUTES.SPORT_DETAIL("rugby")} className="hover:text-orange transition-colors duration-120">Rugby</Link>
                <Link href={ROUTES.SPORT_DETAIL("volleyball")} className="hover:text-orange transition-colors duration-120">Volleyball</Link>
                <Link href={ROUTES.SPORT_DETAIL("ice-hockey")} className="hover:text-orange transition-colors duration-120">Ice Hockey</Link>
                <Link href={ROUTES.LIVE} className="hover:text-orange transition-colors duration-120 font-semibold text-primary">In-Play Betting</Link>
              </div>
            </div>
          </div>

          {/* COLUMN 3 — Help & Account Accordion */}
          <div className="flex flex-col text-left">
            <button
              onClick={() => toggleSection("help")}
              className="w-full flex items-center justify-between border-0 bg-transparent text-left py-2 sm:py-0 focus:outline-none cursor-pointer"
            >
              <h3 className="text-xs font-heading font-semibold text-white uppercase tracking-widest sm:mb-4">
                Help
              </h3>
              <ChevronDown
                size={14}
                className={cn(
                  "text-text-muted transition-transform duration-200 sm:hidden",
                  openCols.help ? "rotate-0" : "-rotate-90"
                )}
              />
            </button>

            <div
              className={cn(
                "overflow-hidden transition-all duration-200 ease-out sm:max-h-none sm:opacity-100 sm:mt-0",
                openCols.help ? "max-h-[300px] opacity-100 mt-2" : "max-h-0 opacity-0 sm:max-h-none"
              )}
            >
              <div className="flex flex-col gap-2.5 font-body text-xs text-text-muted">
                <Link href="#help" className="hover:text-orange transition-colors duration-120">How to Bet</Link>
                <Link href={ROUTES.BET_HISTORY} className="hover:text-orange transition-colors duration-120">My Bets</Link>
                <Link href="#deposit" className="hover:text-orange transition-colors duration-120">Deposit</Link>
                <Link href="#withdraw" className="hover:text-orange transition-colors duration-120">Withdraw</Link>
                <Link href="/responsible-gaming" className="hover:text-orange transition-colors duration-120">Responsible Gambling</Link>
                <Link href="#exclude" className="hover:text-orange transition-colors duration-120">Self Exclusion</Link>
                <Link href="#support" className="hover:text-orange transition-colors duration-120">Live Support</Link>
                <Link href="#faqs" className="hover:text-orange transition-colors duration-120">FAQs</Link>
              </div>
            </div>
          </div>

          {/* COLUMN 4 — Company & Socials Accordion */}
          <div className="flex flex-col text-left">
            <button
              onClick={() => toggleSection("company")}
              className="w-full flex items-center justify-between border-0 bg-transparent text-left py-2 sm:py-0 focus:outline-none cursor-pointer"
            >
              <h3 className="text-xs font-heading font-semibold text-white uppercase tracking-widest sm:mb-4">
                Company
              </h3>
              <ChevronDown
                size={14}
                className={cn(
                  "text-text-muted transition-transform duration-200 sm:hidden",
                  openCols.company ? "rotate-0" : "-rotate-90"
                )}
              />
            </button>

            <div
              className={cn(
                "overflow-hidden transition-all duration-200 ease-out sm:max-h-none sm:opacity-100 sm:mt-0",
                openCols.company ? "max-h-[380px] opacity-100 mt-2" : "max-h-0 opacity-0 sm:max-h-none"
              )}
            >
              <div className="flex flex-col gap-2.5 font-body text-xs text-text-muted pb-1">
                <Link href="#about" className="hover:text-orange transition-colors duration-120">About Sportsbook Platform</Link>
                <Link href={ROUTES.PROMOTIONS} className="hover:text-orange transition-colors duration-120">Promotions</Link>
                <Link href="/terms" className="hover:text-orange transition-colors duration-120">Terms & Conditions</Link>
                <Link href="/privacy" className="hover:text-orange transition-colors duration-120">Privacy Policy</Link>
                <Link href="#cookies" className="hover:text-orange transition-colors duration-120">Cookie Policy</Link>
                <Link href="#sitemap" className="hover:text-orange transition-colors duration-120">Sitemap</Link>
                <Link href="#careers" className="hover:text-orange transition-colors duration-120">Careers</Link>

                {/* Social icons row */}
                <div className="mt-4 pt-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block mb-2">
                    Follow Us
                  </span>
                  <div className="flex items-center gap-3">
                    {/* Facebook Inline SVG */}
                    <a href="#fb" className="text-text-muted hover:text-orange transition-colors" aria-label="Facebook">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                      </svg>
                    </a>
                    {/* Twitter/X Inline SVG */}
                    <a href="#tw" className="text-text-muted hover:text-orange transition-colors" aria-label="Twitter">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 4l11.733 16h4.267l-11.733 -16z" />
                        <path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" />
                      </svg>
                    </a>
                    {/* Instagram Inline SVG */}
                    <a href="#ig" className="text-text-muted hover:text-orange transition-colors" aria-label="Instagram">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                      </svg>
                    </a>
                    {/* TikTok Inline SVG */}
                    <a href="#tt" className="text-text-muted hover:text-orange transition-colors" aria-label="TikTok">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
                      </svg>
                    </a>
                    {/* WhatsApp */}
                    <a href="#wa" className="text-text-muted hover:text-orange transition-colors" aria-label="WhatsApp">
                      <MessageCircle size={18} />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* ── RESPONSIBLE GAMBLING STRIP (full width) ── */}
      <div className="bg-white/[0.04] border-y border-white/[0.08] py-5 px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Logo badges group */}
          <div className="flex items-center flex-wrap gap-4 opacity-60">
            <span className="border border-text-muted/30 text-text-muted font-extrabold text-[10px] uppercase tracking-wider px-2 py-0.5 rounded select-none">
              BeGambleAware
            </span>
            <span className="border border-text-muted/30 text-text-muted font-extrabold text-[10px] uppercase tracking-wider px-2 py-0.5 rounded select-none">
              GAMSTOP
            </span>
            <span className="w-7 h-7 rounded-full bg-orange text-white flex items-center justify-center font-extrabold text-xs font-mono select-none">
              18+
            </span>
            <span className="border border-text-muted/30 text-text-muted font-extrabold text-[9px] uppercase tracking-wider px-2 py-0.5 rounded select-none">
              Gamble Responsibly
            </span>
          </div>

          {/* Legal Warning */}
          <div className="text-left md:text-right text-[11px] font-body font-normal text-text-muted leading-relaxed select-none">
            <p>You have to be 18 years and above to bet.</p>
            <p>Betting is addictive and can be psychologically harmful.</p>
          </div>
        </div>
      </div>

      {/* ── PAYMENT LOGOS STRIP ── */}
      <div className="border-b border-white/[0.08] py-5 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <span className="text-[11px] font-body font-semibold uppercase tracking-wider text-text-muted">
            Payments
          </span>
          {/* Logos Row */}
          <div className="flex items-center flex-wrap gap-6 text-white select-none">
            <span className="text-xs font-heading font-extrabold tracking-tight italic opacity-50 hover:opacity-85 transition-opacity duration-150 cursor-default">
              M-PESA
            </span>
          </div>
        </div>
      </div>

      {/* ── BOTTOM BAR (copyright + social icons) ── */}
      <div className="bg-black/20 py-4 px-6 border-t border-white/[0.06]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-body font-normal text-text-muted">
          <span>
            © 2026 Sportsbook Platform. All rights reserved.
          </span>
          <span>
            Powered by{" "}
            <a
              href="https://sportsbook.example"
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-muted hover:text-orange transition-colors duration-120"
            >
              Sportsbook Platform
            </a>
          </span>
        </div>
      </div>

    </footer>
  );
}
