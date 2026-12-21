import type { Metadata } from "next";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";

export const metadata: Metadata = {
  title: "Promotions",
  description: "Explore Sportsbook Platform bonuses and promotions.",
};

const PROMOS = [
  {
    id: "1",
    title: "Welcome Bonus",
    subtitle: "Up to KES 10,000",
    description: "Get a 100% bonus on your first deposit. Minimum deposit KES 100.",
    badge: "New Users",
  },
  {
    id: "2",
    title: "Cashback Friday",
    subtitle: "10% Weekly Cashback",
    description: "Get 10% cashback on your net losses every Friday, up to KES 5,000.",
    badge: "Weekly",
  },
  {
    id: "3",
    title: "Aviator Free Round",
    subtitle: "Daily Free Spin",
    description: "Get one free Aviator round every day when you deposit KES 500+.",
    badge: "Daily",
  },
  {
    id: "4",
    title: "Multi Bet Boost",
    subtitle: "Up to 100% Boost",
    description: "Boosted odds on multi bets with 3+ selections. More legs, bigger boost.",
    badge: "Sports",
  },
  {
    id: "5",
    title: "Refer & Earn",
    subtitle: "KES 50 Free Bonus",
    description: "Invite friends and get a KES 50 Free Bonus instantly when they register using your referral link.",
    badge: "Ongoing",
  },
];

export default function PromotionsPage() {
  return (
    <PageShell>
      <div className="mb-8">
        <h1 className="text-xl font-heading font-semibold text-text mb-1">Promotions</h1>
        <p className="text-[13px] text-text-muted">Boost your winnings with our latest offers.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PROMOS.map((promo) => (
          <div key={promo.id} className="card p-6 flex flex-col gap-3 hover:bg-card-hover transition-colors">
            <span className="self-start px-2 py-0.5 rounded text-[10px] font-semibold text-text-muted uppercase tracking-wider bg-surface-elevated"
              style={{ background: "var(--color-surface-elevated)" }}
            >
              {promo.badge}
            </span>

            <div>
              <h2 className="text-base font-heading font-semibold text-text">{promo.title}</h2>
              {/* Gold for reward amounts only */}
              <p className="text-sm font-medium text-gold">{promo.subtitle}</p>
            </div>

            <p className="text-[13px] text-text-muted leading-relaxed flex-1">{promo.description}</p>

            {promo.id === "5" ? (
              <Link href="/refer" className="btn-primary w-full mt-1 text-center block">
                Go to Refer
              </Link>
            ) : (
              <button className="btn-primary w-full mt-1">Claim</button>
            )}
          </div>
        ))}
      </div>
    </PageShell>
  );
}
