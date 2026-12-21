"use client";

import { useState, useMemo } from "react";
import {
  Settings,
  Cpu,
  Sliders,
  Image as ImageIcon,
  Share2,
  Bell,
  CreditCard,
  Landmark,
  ScanFace,
  Layout,
  ChevronRight,
  Search,
  Globe,
  LogIn,
  Languages,
  Puzzle,
  Clock,
  FileText,
  Wrench,
  Cookie,
  Code2,
  Map,
  Bot,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

type SettingCard = {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  href: string;
};

const SETTING_CARDS: SettingCard[] = [
  /* ── Row 1 ── */
  {
    id: "general",
    title: "General Setting",
    description: "Configure the fundamental information of the site.",
    icon: <Settings className="h-6 w-6" />,
    href: "/admin/settings/general",
  },
  {
    id: "system-config",
    title: "System Configuration",
    description: "Control all of the basic modules of the system.",
    icon: <Cpu className="h-6 w-6" />,
    href: "/admin/settings/system",
  },
  /* ── Row 2 ── */
  {
    id: "api",
    title: "API Setting",
    description: "Configure the odds api configuration.",
    icon: <Sliders className="h-6 w-6" />,
    href: "/admin/settings/api",
  },
  {
    id: "logo",
    title: "Logo and Favicon",
    description: "Upload your logo and favicon here.",
    icon: <ImageIcon className="h-6 w-6" />,
    href: "/admin/settings/logo",
  },
  /* ── Row 3 ── */
  {
    id: "referral",
    title: "Referral Setting",
    description: "Configure the referral setting of the site.",
    icon: <Share2 className="h-6 w-6" />,
    href: "/admin/settings/referral",
  },
  {
    id: "notification",
    title: "Notification Setting",
    description: "Control and configure overall notification elements of the system.",
    icon: <Bell className="h-6 w-6" />,
    href: "/admin/settings/notifications",
  },
  /* ── Row 4 ── */
  {
    id: "payment-gateways",
    title: "Payment Gateways",
    description: "Configure automatic or manual payment gateways to accept payment from users.",
    icon: <CreditCard className="h-6 w-6" />,
    href: "/admin/settings/payment-gateways",
  },
  {
    id: "withdrawal-methods",
    title: "Withdrawals Methods",
    description:
      "Setup manual withdrawal method so that users of the system can make payout requests through those methods.",
    icon: <Landmark className="h-6 w-6" />,
    href: "/admin/settings/withdrawal-methods",
  },
  /* ── Row 5 ── */
  {
    id: "kyc",
    title: "KYC Setting",
    description: "Configure the dynamic input field to collect information of your client if you need.",
    icon: <ScanFace className="h-6 w-6" />,
    href: "/admin/settings/kyc",
  },
  {
    id: "frontend",
    title: "Manage Frontend",
    description: "Control all of the frontend contents of the system.",
    icon: <Layout className="h-6 w-6" />,
    href: "/admin/settings/frontend",
  },
  /* ── Row 6 ── (from screenshots) */
  {
    id: "seo",
    title: "SEO Configuration",
    description:
      "Configure proper meta title, meta description, meta keywords, etc to make the system SEO-friendly.",
    icon: <Globe className="h-6 w-6" />,
    href: "/admin/settings/seo",
  },
  {
    id: "social-login",
    title: "Social Login Setting",
    description: "Provide the required information here to use the login system by social media.",
    icon: <LogIn className="h-6 w-6" />,
    href: "/admin/settings/social-login",
  },
  /* ── Row 7 ── */
  {
    id: "language",
    title: "Language",
    description: "Configure your required languages and keywords to localize the system.",
    icon: <Languages className="h-6 w-6" />,
    href: "/admin/settings/language",
  },
  {
    id: "extensions",
    title: "Extensions",
    description: "Manage extensions of the system here to extend some extra features of the system.",
    icon: <Puzzle className="h-6 w-6" />,
    href: "/admin/settings/extensions",
  },
  /* ── Row 8 ── */
  {
    id: "cron-jobs",
    title: "Cron Jobs",
    description: "Configure cron jobs to automate various system operations.",
    icon: <Clock className="h-6 w-6" />,
    href: "/admin/settings/cron-jobs",
  },
  {
    id: "policy-pages",
    title: "Policy Pages",
    description: "Configure your policy and terms of the system here.",
    icon: <FileText className="h-6 w-6" />,
    href: "/admin/settings/policy-pages",
  },
  /* ── Row 9 ── */
  {
    id: "maintenance",
    title: "Maintenance Mode",
    description: "Enable or disable the maintenance mode of the system when required.",
    icon: <Wrench className="h-6 w-6" />,
    href: "/admin/settings/maintenance",
  },
  {
    id: "gdpr",
    title: "GDPR Cookie",
    description:
      "Set GDPR Cookie policy if required. It will ask visitor of the system to accept if enabled.",
    icon: <Cookie className="h-6 w-6" />,
    href: "/admin/settings/gdpr",
  },
  /* ── Row 10 ── */
  {
    id: "custom-css",
    title: "Custom CSS",
    description: "Write custom css here to modify some styles of frontend of the system if you need to.",
    icon: <Code2 className="h-6 w-6" />,
    href: "/admin/settings/custom-css",
  },
  {
    id: "sitemap",
    title: "Sitemap XML",
    description: "Insert the sitemap XML here to enhance SEO performance.",
    icon: <Map className="h-6 w-6" />,
    href: "/admin/settings/sitemap",
  },
  /* ── Row 11 ── */
  {
    id: "robots",
    title: "Robots.txt",
    description: "Insert the robots txt content here to enhance bot crawling and SEO performance.",
    icon: <Bot className="h-6 w-6" />,
    href: "/admin/settings/robots",
  },
];

/* ──────────────────────────────────────────────
   Setting Card Component
────────────────────────────────────────────── */
function SettingCard({ card }: { card: SettingCard }) {
  const [hovered, setHovered] = useState(false);

  return (
    <Link
      href={card.href}
      id={`setting-card-${card.id}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        "group relative flex items-start gap-4 p-5 bg-white border rounded-2xl transition-all duration-200 overflow-hidden",
        "border-slate-200 hover:border-[#4a3aff]/40 hover:shadow-[0_8px_30px_rgba(74,58,255,0.10)] hover:-translate-y-0.5"
      )}
    >
      {/* Decorative corner circles */}
      <div className="pointer-events-none absolute -bottom-5 -right-5 w-20 h-20 rounded-full bg-[#4a3aff]/5 transition-all duration-300 group-hover:scale-110" />
      <div className="pointer-events-none absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-[#4a3aff]/[0.06]" />

      {/* Icon Box */}
      <div
        className={cn(
          "shrink-0 w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-200",
          hovered
            ? "bg-[#4a3aff] text-white shadow-lg shadow-[#4a3aff]/30"
            : "bg-[#eeecff] text-[#4a3aff]"
        )}
      >
        {card.icon}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0 pr-4">
        <p className="text-sm font-bold text-slate-900 group-hover:text-[#4a3aff] transition-colors leading-tight">
          {card.title}
        </p>
        <p className="mt-1 text-xs text-slate-500 leading-relaxed line-clamp-3">
          {card.description}
        </p>
      </div>

      {/* Arrow */}
      <ChevronRight className="absolute top-4 right-4 h-4 w-4 text-slate-300 group-hover:text-[#4a3aff] transition-colors" />
    </Link>
  );
}

/* ──────────────────────────────────────────────
   Main Settings Page
────────────────────────────────────────────── */
export default function SystemSettingsPage() {
  const [query, setQuery] = useState("");

  const filtered = useMemo(
    () =>
      SETTING_CARDS.filter(
        (c) =>
          c.title.toLowerCase().includes(query.toLowerCase()) ||
          c.description.toLowerCase().includes(query.toLowerCase())
      ),
    [query]
  );

  return (
    <div className="space-y-5">
      {/* Page title */}
      <h1 className="text-xl font-bold text-slate-900 tracking-tight">System Settings</h1>

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
        <input
          id="settings-search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search..."
          className="w-full border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-sm text-slate-800 placeholder-slate-400 bg-white outline-none focus:border-[#4a3aff] focus:ring-2 focus:ring-[#4a3aff]/20 shadow-sm transition-all"
        />
      </div>

      {/* Cards Grid */}
      {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((card) => (
            <SettingCard key={card.id} card={card} />
          ))}
        </div>
      ) : (
        <p className="py-12 text-center text-sm font-semibold text-slate-400">
          No settings found for &ldquo;{query}&rdquo;
        </p>
      )}
    </div>
  );
}
