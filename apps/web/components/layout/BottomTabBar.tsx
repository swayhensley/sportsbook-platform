"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants";
import { Home, Trophy, Gem, FileText, User } from "lucide-react";
import { useBetSlipStore, accaOdds } from "@/store/betSlip.store";

type BottomTabBarProps = {
  onOpenBetSlip: () => void;
};

export default function BottomTabBar({ onOpenBetSlip }: BottomTabBarProps) {
  const pathname = usePathname();
  const { selections } = useBetSlipStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isGamePage = pathname?.startsWith("/casino/") && pathname.split("/").length > 2;
  if (isGamePage) return null;

  const hasSelections = selections.length > 0;

  // Total odds for the floating bet-slip button
  const totalOdds = accaOdds(selections);

  return (
    <>
      {/* ── Floating Bet Slip button (mobile slip drawer trigger; visible only with selections) ── */}
      {mounted && hasSelections && (
        <button
          key={selections.length}
          onClick={onOpenBetSlip}
          type="button"
          className="fixed bottom-[72px] right-4 z-40 w-14 h-14 rounded-full bg-state-green text-white flex flex-col items-center justify-center shadow-lg active:scale-[0.95] transition-all border-0 lg:hidden animate-[betslip-pop_0.4s_ease-out_1]"
          aria-label="Open bet slip"
        >
          <span className="text-[13px] font-black font-heading leading-tight tracking-tight mt-0.5">
            {selections.length}
          </span>
          <span className="text-[10px] font-extrabold font-mono leading-tight text-white/90 mb-0.5">
            {totalOdds.toFixed(2)}
          </span>
        </button>
      )}

      {/* ── Bottom Tab Bar Container ── */}
      <div
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 lg:hidden",
          "bg-card border-t border-border-subtle shadow-lg",
          "flex items-center justify-around px-1"
        )}
        style={{ height: "56px" }}
      >
        {/* Home Tab */}
        <TabLink
          label="Home"
          Icon={Home}
          href={ROUTES.HOME}
          isActive={pathname === ROUTES.HOME}
        />

        {/* Sports Tab */}
        <TabLink
          label="Sports"
          Icon={Trophy}
          href={ROUTES.SPORTS}
          isActive={pathname.startsWith(ROUTES.SPORTS)}
        />

        {/* Casino Tab */}
        <TabLink
          label="Casino"
          Icon={Gem}
          href={ROUTES.CASINO}
          isActive={pathname.startsWith(ROUTES.CASINO)}
        />

        {/* My Bets Tab */}
        <TabLink
          label="My Bets"
          Icon={FileText}
          href={ROUTES.BET_HISTORY}
          isActive={pathname.startsWith(ROUTES.BET_HISTORY)}
        />

        {/* Account Tab */}
        <TabLink
          label="Account"
          Icon={User}
          href={ROUTES.ACCOUNT}
          isActive={pathname.startsWith(ROUTES.ACCOUNT) || pathname.startsWith("/auth")}
        />
      </div>
    </>
  );
}

/* ── Individual Tab Link Subcomponent ── */

function TabLink({
  label,
  Icon,
  href,
  isActive,
  badge
}: {
  label: string;
  Icon: any;
  href: string;
  isActive: boolean;
  badge?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col items-center justify-center gap-0.5 w-14 h-full select-none cursor-pointer relative",
        isActive ? "text-primary" : "text-text-muted"
      )}
    >
      <div className="relative flex items-center justify-center">
        <Icon size={22} className={cn("transition-colors duration-120", isActive ? "text-primary" : "text-text-muted")} />
        {badge}
      </div>
      <span className="text-[10px] font-medium font-body leading-none mt-1">
        {label}
      </span>
    </Link>
  );
}
