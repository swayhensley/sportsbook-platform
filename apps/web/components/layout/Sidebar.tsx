"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";
import { COVERED_SPORTS } from "@repo/shared";
import {
  Home,
  FileText,
  Activity,
  Gift,
  Gamepad2,
  Dices,
  ChevronDown,
  Globe,
  HelpCircle,
  Share2,
} from "lucide-react";
import {
  SoccerBallIcon,
  TennisBallIcon,
  BasketballIcon,
  CricketIcon,
  VirtualSportsIcon,
  SPORT_ICON_BY_SLUG,
  DefaultSportIcon,
} from "@/components/shared/SportIcons";

type SidebarProps = {
  className?: string;
};

// The "All Sports" list is derived from ODDS_API_SPORTS (via COVERED_SPORTS) so
// it only ever lists sports we actually have odds for — no hand-maintained list
// to drift out of sync and silently route to an uncovered (empty) sport.
const ALL_SPORTS_LIST = COVERED_SPORTS;

export default function Sidebar({ className }: SidebarProps) {
  const pathname = usePathname();
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [currentLang, setCurrentLang] = useState("English");

  return (
    <aside
      className={cn(
        "fixed left-0 top-[56px] z-40",
        "bg-card border-r border-border-subtle",
        "flex flex-col overflow-hidden select-none",
        className
      )}
      style={{ width: "var(--sidebar-width)", height: "calc(100dvh - 56px)" }}
    >
      {/* ── Scrollable Nav ── */}
      <nav className="flex-1 overflow-y-auto py-3 scrollbar-hidden flex flex-col">
        
        {/* ── Top Items (No label) ── */}
        <NavItem
          Icon={Home}
          label="Home"
          href={ROUTES.HOME}
          isActive={pathname === ROUTES.HOME}
        />
        <NavItem
          Icon={FileText}
          label="My Bets"
          href={ROUTES.BET_HISTORY}
          isActive={pathname === ROUTES.BET_HISTORY}
        />
        <NavItem
          Icon={Activity}
          label="In-Play"
          href={ROUTES.LIVE}
          isActive={pathname === ROUTES.LIVE}
          badge={<span className="ml-auto px-1.5 py-0.5 rounded-full bg-state-green/10 text-state-green text-[10px] font-mono font-bold leading-none">8</span>}
        />
        <NavItem
          Icon={Gift}
          label="Promotions"
          href={ROUTES.PROMOTIONS}
          isActive={pathname === ROUTES.PROMOTIONS}
        />

        {/* Separator */}
        <div className="h-[1px] bg-border-subtle my-2 mx-4" />

        {/* ── Main Gaming items ── */}
        <NavItem
          Icon={Gamepad2}
          label="Casino"
          href={ROUTES.CASINO}
          isActive={pathname === ROUTES.CASINO}
        />
        <NavItem
          Icon={Dices}
          label="Live Casino"
          href={`${ROUTES.CASINO}?type=LIVE`}
          isActive={pathname.includes("type=LIVE")}
        />
        <NavItem
          Icon={VirtualSportsIcon}
          label="Virtuals"
          href={ROUTES.VIRTUALS}
          isActive={pathname === ROUTES.VIRTUALS}
        />

        {/* Separator */}
        <div className="h-[1px] bg-border-subtle my-2 mx-4" />

        <Suspense fallback={
          <div className="flex flex-col gap-2 px-4 py-3 animate-pulse">
            <div className="h-4 bg-border-subtle rounded w-3/4" />
            <div className="h-4 bg-border-subtle rounded w-1/2" />
            <div className="h-4 bg-border-subtle rounded w-5/8" />
          </div>
        }>
          <SportNavigation />
        </Suspense>
      </nav>

      {/* ── Bottom Section ── */}
      <div className="border-t border-border-subtle bg-card flex flex-col">
        {/* Support & Refer */}
        <div className="py-1">
          <NavItem Icon={HelpCircle} label="Live Support" href="#support" isActive={pathname === "#support"} />
          <NavItem Icon={Share2} label="Refer & Earn" href="/refer" isActive={pathname === "/refer"} />
        </div>

        {/* Language selector */}
        <div className="relative border-t border-border-subtle p-2 bg-card-hover">
          <button
            onClick={() => setLangDropdownOpen(!langDropdownOpen)}
            className="w-full flex items-center justify-between py-1.5 px-3 rounded-lg bg-card border border-border-subtle text-xs text-text-secondary hover:text-text transition-all"
          >
            <div className="flex items-center gap-2">
              <Globe size={13} className="text-primary" />
              <span>{currentLang}</span>
            </div>
            <ChevronDown size={11} className={cn("transition-transform duration-200", langDropdownOpen && "rotate-180")} />
          </button>

          {langDropdownOpen && (
            <div className="absolute bottom-full left-2 right-2 mb-1 bg-card rounded-lg border border-border-subtle shadow-md overflow-hidden z-50">
              <button
                onClick={() => { setCurrentLang("English"); setLangDropdownOpen(false); }}
                className="w-full text-left px-3 py-2 text-xs hover:bg-primary/5 text-text transition-colors"
              >
                🇬🇧 English
              </button>
              <button
                onClick={() => { setCurrentLang("Kiswahili"); setLangDropdownOpen(false); }}
                className="w-full text-left px-3 py-2 text-xs hover:bg-primary/5 text-text transition-colors"
              >
                🇰🇪 Kiswahili
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/* ── Nav Item Component ── */

function NavItem({
  Icon,
  label,
  href,
  isActive,
  badge,
  isFeatured = false
}: {
  Icon: any;
  label: string;
  href: string;
  isActive: boolean;
  badge?: React.ReactNode;
  isFeatured?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-3 px-4 py-2.5 text-xs lg:text-[13px] text-text-secondary transition-all relative border-l-[3px] border-transparent hover:bg-primary/5",
        isActive && "border-l-[3px] border-orange text-orange font-semibold bg-orange/5 hover:bg-orange/5",
        isFeatured && "font-bold text-text"
      )}
    >
      <Icon size={18} className={cn("flex-shrink-0 text-text-muted", isActive && "text-orange")} strokeWidth={2} />
      <span className="truncate">{label}</span>
      {badge}
    </Link>
  );
}

/* ── Sport Links Sub-Component (Suspense Guard) ── */

function SportNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isSportActive = (slug: string) => {
    if (pathname !== "/sports") return false;
    const activeSport = searchParams.get("sport");
    if (!activeSport) {
      return slug === "soccer";
    }
    return activeSport === slug;
  };

  return (
    <>
      {/* ── FEATURED section ── */}
      <div className="text-[10px] uppercase font-bold text-text-muted tracking-wider px-4 py-1.5">
        Featured
      </div>
      <NavItem
        Icon={SoccerBallIcon}
        label="Football"
        href={ROUTES.SPORT_DETAIL("soccer")}
        isActive={isSportActive("soccer")}
        isFeatured
      />
      <NavItem
        Icon={TennisBallIcon}
        label="Tennis"
        href={ROUTES.SPORT_DETAIL("tennis")}
        isActive={isSportActive("tennis")}
      />
      <NavItem
        Icon={BasketballIcon}
        label="Basketball"
        href={ROUTES.SPORT_DETAIL("basketball")}
        isActive={isSportActive("basketball")}
      />
      <NavItem
        Icon={CricketIcon}
        label="Cricket"
        href={ROUTES.SPORT_DETAIL("cricket")}
        isActive={isSportActive("cricket")}
      />

      {/* Separator */}
      <div className="h-[1px] bg-border-subtle my-2 mx-4" />

      {/* ── ALL SPORTS section ── */}
      <div className="text-[10px] uppercase font-bold text-text-muted tracking-wider px-4 py-1.5">
        All Sports
      </div>
      <div className="flex flex-col py-0.5">
        {ALL_SPORTS_LIST.map((sport) => {
          const isActive = isSportActive(sport.slug);
          const Icon = SPORT_ICON_BY_SLUG[sport.slug] ?? DefaultSportIcon;

          return (
            <Link
              key={sport.slug}
              href={ROUTES.SPORT_DETAIL(sport.slug)}
              className={cn(
                "flex items-center gap-2.5 px-4 py-2 text-xs text-text-secondary hover:bg-primary/5 transition-all",
                isActive && "text-orange font-semibold bg-orange/5"
              )}
            >
              <Icon
                size={16}
                className={cn("flex-shrink-0 text-text-muted", isActive && "text-orange")}
              />
              <span className="truncate">{sport.label}</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
