"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { ADMIN_ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  Home,
  Users,
  Layers,
  Flag,
  Trophy,
  Gamepad2,
  Receipt,
  Gavel,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Settings,
  Ticket,
  AlertTriangle,
  RefreshCw,
  CheckSquare,
} from "lucide-react";

type SidebarLink = {
  type: "link";
  label: string;
  href: string;
  icon: React.ReactNode;
};

type SidebarHeader = {
  type: "header";
  label: string;
};

type SidebarDropdown = {
  type: "dropdown";
  label: string;
  icon: React.ReactNode;
  topBadge?: number;
  items: Array<{ label: string; href: string; badge?: number }>;
};

type SidebarItem = SidebarLink | SidebarHeader | SidebarDropdown;

const SIDEBAR_ITEMS: SidebarItem[] = [
  {
    type: "link",
    label: "Dashboard",
    href: ADMIN_ROUTES.DASHBOARD,
    icon: <Home className="h-4 w-4" />,
  },
  {
    type: "dropdown",
    label: "Manage Bettors",
    icon: <Users className="h-4 w-4" />,
    items: [
      { label: "Active Bettors", href: `${ADMIN_ROUTES.USERS}?filter=active` },
      { label: "Banned Bettors", href: `${ADMIN_ROUTES.USERS}?filter=banned` },
      { label: "Email Unverified", href: `${ADMIN_ROUTES.USERS}?filter=email_unverified` },
      { label: "Mobile Unverified", href: `${ADMIN_ROUTES.USERS}?filter=mobile_unverified` },
      { label: "KYC Unverified", href: `${ADMIN_ROUTES.USERS}?filter=kyc_unverified`, badge: 5 },
      { label: "KYC Pending", href: ADMIN_ROUTES.KYC },
      { label: "With Balance", href: `${ADMIN_ROUTES.USERS}?filter=with_balance` },
      { label: "All Bettors", href: ADMIN_ROUTES.USERS },
      { label: "Send Notification", href: "/admin/notifications" },
    ],
  },
  {
    type: "header",
    label: "BETTING",
  },
  {
    type: "link",
    label: "Categories",
    href: "/admin/categories",
    icon: <Layers className="h-4 w-4" />,
  },
  {
    type: "link",
    label: "Teams",
    href: "/admin/teams",
    icon: <Flag className="h-4 w-4" />,
  },
  {
    type: "dropdown",
    label: "Leagues",
    icon: <Trophy className="h-4 w-4" />,
    items: [
      { label: "Leagues List", href: "/admin/leagues" },
    ],
  },
  {
    type: "dropdown",
    label: "Manage Games",
    icon: <Gamepad2 className="h-4 w-4" />,
    items: [
      { label: "Games List", href: ADMIN_ROUTES.GAMES },
    ],
  },
  {
    type: "dropdown",
    label: "Bets Placed",
    icon: <Receipt className="h-4 w-4" />,
    items: [
      { label: "Bets List", href: ADMIN_ROUTES.BETS },
    ],
  },
  {
    type: "dropdown",
    label: "Declare Outcomes",
    icon: <Gavel className="h-4 w-4" />,
    items: [
      { label: "Outcomes List", href: "/admin/outcomes" },
    ],
  },
  {
    type: "header",
    label: "MANAGE FINANCE",
  },
  {
    type: "dropdown",
    label: "Deposits",
    icon: <ArrowDownRight className="h-4 w-4" />,
    items: [
      { label: "Pending Deposits", href: `${ADMIN_ROUTES.DEPOSITS}?filter=pending` },
      { label: "Approved Deposits", href: `${ADMIN_ROUTES.DEPOSITS}?filter=approved` },
      { label: "Rejected Deposits", href: `${ADMIN_ROUTES.DEPOSITS}?filter=rejected` },
      { label: "All Deposits", href: ADMIN_ROUTES.DEPOSITS },
    ],
  },
  {
    type: "dropdown",
    label: "Withdrawals",
    icon: <ArrowUpRight className="h-4 w-4" />,
    items: [
      { label: "Pending Withdrawals", href: `${ADMIN_ROUTES.WITHDRAWALS}?filter=pending` },
      { label: "Approved Withdrawals", href: `${ADMIN_ROUTES.WITHDRAWALS}?filter=approved` },
      { label: "Rejected Withdrawals", href: `${ADMIN_ROUTES.WITHDRAWALS}?filter=rejected` },
      { label: "All Withdrawals", href: ADMIN_ROUTES.WITHDRAWALS },
    ],
  },
  {
    type: "dropdown",
    label: "GGR",
    icon: <BarChart3 className="h-4 w-4" />,
    items: [
      { label: "GGR List", href: "/admin/ggr" },
      { label: "KRA Reports", href: `${ADMIN_ROUTES.REPORTS}?view=ggr` },
    ],
  },
  {
    type: "header",
    label: "CMS",
  },
  {
    type: "dropdown",
    label: "Casino Games",
    icon: <Gamepad2 className="h-4 w-4" />,
    items: [
      { label: "Game List", href: "/admin/casino/games" },
      { label: "Casino Providers", href: "/admin/casino/providers" },
      { label: "Casino Categories", href: "/admin/casino/categories" },
      { label: "Casino Game Categories", href: "/admin/casino/game-categories" },
    ],
  },
  {
    type: "header",
    label: "OPERATIONS",
  },
  {
    type: "link",
    label: "DLQ",
    href: ADMIN_ROUTES.DLQ,
    icon: <AlertTriangle className="h-4 w-4" />,
  },
  {
    type: "link",
    label: "Reconciliation",
    href: ADMIN_ROUTES.RECONCILIATION,
    icon: <RefreshCw className="h-4 w-4" />,
  },
  {
    type: "link",
    label: "Manual Settlement",
    href: ADMIN_ROUTES.SETTLEMENT,
    icon: <CheckSquare className="h-4 w-4" />,
  },
  {
    type: "header",
    label: "SETTINGS",
  },
  {
    type: "link",
    label: "System Settings",
    href: ADMIN_ROUTES.SETTINGS,
    icon: <Settings className="h-4 w-4" />,
  },
  {
    type: "header",
    label: "OTHERS",
  },
  {
    type: "dropdown",
    label: "Support Ticket",
    icon: <Ticket className="h-4 w-4" />,
    topBadge: 1,
    items: [
      { label: "Pending Ticket", href: "/admin/support?filter=pending", badge: 1 },
      { label: "Closed Ticket", href: "/admin/support?filter=closed" },
      { label: "Answered Ticket", href: "/admin/support?filter=answered" },
      { label: "All Ticket", href: "/admin/support" },
    ],
  },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>({});

  // Auto-expand dropdowns that contain the active path
  useEffect(() => {
    SIDEBAR_ITEMS.forEach((item) => {
      if (item.type === "dropdown") {
        const hasActiveChild = item.items.some(
          (sub) => pathname === sub.href || pathname.startsWith(`${sub.href}/`)
        );
        if (hasActiveChild) {
          setOpenDropdowns((prev) => ({ ...prev, [item.label]: true }));
        }
      }
    });
  }, [pathname]);

  const toggleDropdown = (label: string) => {
    setOpenDropdowns((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const isLinkActive = (href: string) => {
    if (href === ADMIN_ROUTES.DASHBOARD) {
      return pathname === ADMIN_ROUTES.DASHBOARD;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside className="hidden xl:flex xl:w-[280px] xl:h-screen xl:sticky xl:top-0 xl:shrink-0 xl:flex-col xl:bg-[#0c1630] xl:text-slate-100">
      {/* Brand Header */}
      <Link href="/admin" className="flex items-center gap-3 px-5 py-4 border-b border-[#1b2b4e]/60 hover:bg-[#0f1e40] transition-colors">
        <Image
          src="/assets/logo.jpeg"
          alt="Sportsbook Platform"
          width={140}
          height={40}
          className="h-10 w-auto object-contain"
          priority
        />
        <span className="text-[10px] font-bold text-[#5d7290] tracking-widest uppercase whitespace-nowrap">Admin</span>
      </Link>

      <div className="flex-1 overflow-y-auto py-4">
        <nav className="space-y-1">
          {SIDEBAR_ITEMS.map((item, index) => {
            if (item.type === "header") {
              return (
                <div
                  key={`header-${index}`}
                  className="px-6 pt-5 pb-2 text-[11px] font-bold tracking-widest text-[#5d7290] uppercase"
                >
                  {item.label}
                </div>
              );
            }

            if (item.type === "link") {
              const active = isLinkActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 py-3 px-6 mx-3 rounded-lg text-sm font-semibold transition-all my-0.5",
                    active
                      ? "bg-[#4a3aff] text-white"
                      : "text-[#c2cfe0] hover:bg-slate-800/40 hover:text-white"
                  )}
                >
                  <span className={cn("flex items-center justify-center")}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            }

            if (item.type === "dropdown") {
              const isOpen = !!openDropdowns[item.label];
              const hasActiveChild = item.items.some(
                (sub) => pathname === sub.href || pathname.startsWith(`${sub.href}/`)
              );

              return (
                <div key={item.label} className="mx-3 my-0.5">
                  <button
                    type="button"
                    onClick={() => toggleDropdown(item.label)}
                    className={cn(
                      "flex w-full items-center justify-between py-3 px-6 rounded-lg text-sm font-semibold transition-all",
                      hasActiveChild && !isOpen
                        ? "bg-slate-800/30 text-white"
                        : "text-[#c2cfe0] hover:bg-slate-800/40 hover:text-white"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <span>{item.icon}</span>
                      <span>{item.label}</span>
                      {item.topBadge !== undefined && item.topBadge > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-white text-[10px] font-black flex items-center justify-center leading-none">
                          {item.topBadge}
                        </span>
                      )}
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-[#8a99ad]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#8a99ad]" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="mt-1 ml-4 border-l border-slate-800/60 pl-3 space-y-1">
                      {item.items.map((sub) => {
                        const active = isLinkActive(sub.href);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            className={cn(
                              "flex items-center justify-between py-2 px-4 rounded-md text-xs font-semibold transition-all",
                              active
                                ? "bg-[#4a3aff] text-white"
                                : "text-[#8a99ad] hover:bg-slate-800/30 hover:text-white"
                            )}
                          >
                            <span>{sub.label}</span>
                            {sub.badge !== undefined && sub.badge > 0 && (
                              <span className="ml-2 min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-white text-[10px] font-black flex items-center justify-center leading-none">
                                {sub.badge}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return null;
          })}
        </nav>
      </div>

      {/* Bottom Admin Badge */}
      <div className="border-t border-[#1b2b4e]/60 px-6 py-4">
        <p className="text-[10px] text-[#3d5270] font-semibold text-center tracking-widest uppercase">Admin Dashboard v1.0</p>
      </div>
    </aside>
  );
}
