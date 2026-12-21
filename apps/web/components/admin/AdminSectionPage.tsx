import { ADMIN_ROUTES } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";

type SectionConfig = {
  title: string;
  subtitle: string;
  primaryMetric: string;
  secondaryMetric: string;
  rows: Array<{
    label: string;
    value: string;
    meta: string;
  }>;
};

const SECTION_CONFIG: Record<string, SectionConfig> = {
  users: {
    title: "User Profiles",
    subtitle: "Search, review, and manage player accounts.",
    primaryMetric: "33 active",
    secondaryMetric: "14 today",
    rows: [
      { label: "Hensley Omoni", value: "+254712345678", meta: "Active" },
      { label: "Mercy A.", value: "mercy@example.com", meta: "Pending KYC" },
      { label: "Brian K.", value: "Wallet linked", meta: "Verified" },
    ],
  },
  wallets: {
    title: "Wallets",
    subtitle: "Balances, reservations, and manual adjustments.",
    primaryMetric: formatCurrency(6201.7),
    secondaryMetric: "18 locked",
    rows: [
      { label: "Main wallet", value: formatCurrency(6201.7), meta: "Available" },
      { label: "Reserved funds", value: formatCurrency(420.0), meta: "Locked" },
      { label: "Manual adjustment", value: formatCurrency(0), meta: "Audit logged" },
    ],
  },
  ledger: {
    title: "Ledger",
    subtitle: "Posted entries and idempotent operations.",
    primaryMetric: "128 entries",
    secondaryMetric: "0 reversed",
    rows: [
      { label: "Deposit", value: formatCurrency(6159), meta: "Posted" },
      { label: "Withdrawal", value: formatCurrency(791), meta: "Posted" },
      { label: "Bonus", value: formatCurrency(250), meta: "Pending" },
    ],
  },
  deposits: {
    title: "Deposits",
    subtitle: "STK push, callbacks, and settlement status.",
    primaryMetric: formatCurrency(6159),
    secondaryMetric: "12 pending",
    rows: [
      { label: "M-Pesa STK", value: formatCurrency(3200), meta: "Succeeded" },
      { label: "Card", value: formatCurrency(1500), meta: "Processing" },
      { label: "Airtel Money", value: formatCurrency(1459), meta: "Succeeded" },
    ],
  },
  withdrawals: {
    title: "Withdrawals",
    subtitle: "Queue, reviews, and payout tracking.",
    primaryMetric: formatCurrency(791),
    secondaryMetric: "4 review",
    rows: [
      { label: "Approved", value: formatCurrency(440), meta: "Completed" },
      { label: "Pending", value: formatCurrency(240), meta: "Review queue" },
      { label: "Rejected", value: formatCurrency(111), meta: "Rejected" },
    ],
  },
  bets: {
    title: "Bets",
    subtitle: "Slip history, bet states, and settlement work.",
    primaryMetric: "86 slips",
    secondaryMetric: "19 open",
    rows: [
      { label: "Singles", value: "48", meta: "Won 29" },
      { label: "Multiples", value: "23", meta: "Won 8" },
      { label: "Systems", value: "15", meta: "In play" },
    ],
  },
  games: {
    title: "Games",
    subtitle: "Game catalog, launches, and sessions.",
    primaryMetric: "42 titles",
    secondaryMetric: "8 live",
    rows: [
      { label: "Crash", value: "12", meta: "Popular" },
      { label: "Slots", value: "18", meta: "Providers" },
      { label: "Live", value: "12", meta: "Streaming" },
    ],
  },
  providers: {
    title: "Providers",
    subtitle: "Catalog, statuses, credentials, and health.",
    primaryMetric: "9 active",
    secondaryMetric: "1 degraded",
    rows: [
      { label: "Sportsbook", value: "API-sports", meta: "Active" },
      { label: "Crash", value: "Spribe", meta: "Active" },
      { label: "Payments", value: "M-Pesa", meta: "Healthy" },
    ],
  },
  webhooks: {
    title: "Webhooks",
    subtitle: "Received callbacks, signatures, and processing.",
    primaryMetric: "311 events",
    secondaryMetric: "2 failed",
    rows: [
      { label: "Callback A", value: "Processed", meta: "200" },
      { label: "Callback B", value: "Failed", meta: "Retrying" },
      { label: "Callback C", value: "Ignored", meta: "Duplicate" },
    ],
  },
  reconciliation: {
    title: "Reconciliation",
    subtitle: "Cross-check provider totals and platform totals.",
    primaryMetric: "Today",
    secondaryMetric: "3 runs",
    rows: [
      { label: "Morning", value: "Matched", meta: "99.1%" },
      { label: "Afternoon", value: "Running", meta: "Live" },
      { label: "Night", value: "Queued", meta: "Scheduled" },
    ],
  },
  risk: {
    title: "Risk",
    subtitle: "Flags, exposure, and manual reviews.",
    primaryMetric: "8 open",
    secondaryMetric: "3 high",
    rows: [
      { label: "Exposure", value: "KES 1.2M", meta: "High" },
      { label: "Velocity", value: "6 alerts", meta: "Review" },
      { label: "Abuse", value: "2 flags", meta: "Open" },
    ],
  },
  kyc: {
    title: "KYC",
    subtitle: "Document review queue and verification status.",
    primaryMetric: "11 pending",
    secondaryMetric: "27 verified",
    rows: [
      { label: "ID cards", value: "7", meta: "Pending" },
      { label: "Selfies", value: "3", meta: "Pending" },
      { label: "Addresses", value: "1", meta: "Pending" },
    ],
  },
  responsible: {
    title: "Responsible Gaming",
    subtitle: "Limits and self-exclusion controls.",
    primaryMetric: "4 limits",
    secondaryMetric: "2 exclusions",
    rows: [
      { label: "Deposit limits", value: "2", meta: "Active" },
      { label: "Stake limits", value: "1", meta: "Active" },
      { label: "Session limits", value: "1", meta: "Active" },
    ],
  },
  audit: {
    title: "Audit Logs",
    subtitle: "Trace admin actions and sensitive operations.",
    primaryMetric: "3,204 rows",
    secondaryMetric: "Today 18",
    rows: [
      { label: "Wallet adjust", value: "Succeeded", meta: "Ops" },
      { label: "Role update", value: "Succeeded", meta: "Security" },
      { label: "Provider edit", value: "Succeeded", meta: "CMS" },
    ],
  },
  reports: {
    title: "Reports",
    subtitle: "Daily metrics and operational summaries.",
    primaryMetric: formatCurrency(6159),
    secondaryMetric: formatCurrency(791),
    rows: [
      { label: "Deposits", value: formatCurrency(6159), meta: "Month" },
      { label: "Withdrawals", value: formatCurrency(791), meta: "Month" },
      { label: "Registrations", value: "14", meta: "Month" },
    ],
  },
  settings: {
    title: "Settings",
    subtitle: "Roles, permissions, and admin access.",
    primaryMetric: "5 roles",
    secondaryMetric: "21 perms",
    rows: [
      { label: "Super admin", value: "2 users", meta: "Enabled" },
      { label: "Support", value: "3 users", meta: "Enabled" },
      { label: "Finance", value: "1 user", meta: "Enabled" },
    ],
  },
};

export default function AdminSectionPage({ section }: { section: string }) {
  const config = SECTION_CONFIG[section] ?? {
    title: section.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    subtitle: "Section scaffold for the admin workspace.",
    primaryMetric: "Ready",
    secondaryMetric: "Mock data",
    rows: [
      { label: "Status", value: "Scaffolded", meta: "UI ready" },
      { label: "API", value: "Pending", meta: "Backend later" },
      { label: "Filters", value: "Ready", meta: "Shared pattern" },
    ],
  };

  return (
    <div className="space-y-6">
      <section className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">Admin workspace</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{config.title}</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">{config.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <button className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">Today</button>
            <button className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Filter</button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <MiniPanel label="Primary metric" value={config.primaryMetric} />
        <MiniPanel label="Secondary metric" value={config.secondaryMetric} />
        <MiniPanel label="Route" value={section === "dashboard" ? ADMIN_ROUTES.DASHBOARD : `/admin/${section}`} />
      </section>

      <section className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-semibold tracking-tight text-slate-900">Recent records</h3>
            <p className="mt-1 text-sm text-slate-500">Read-only slice from the live admin schema.</p>
          </div>
          <button className="rounded-full border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Export</button>
        </div>

        <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[12px] uppercase tracking-[0.14em] text-slate-400">
              <tr>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3">Value</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {config.rows.map((row) => (
                <tr key={row.label} className="bg-white">
                  <td className="px-4 py-4 font-medium text-slate-900">{row.label}</td>
                  <td className="px-4 py-4 text-slate-600">{row.value}</td>
                  <td className="px-4 py-4 text-slate-500">{row.meta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MiniPanel({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-slate-400">{label}</p>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
    </div>
  );
}

