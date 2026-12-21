"use client";

import React, { Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/api";
import type { BetSlipItem } from "@repo/shared";
import BetReceipt from "@/components/betting/BetReceipt";

// Centered Loading Spinner Component
function LoadingSpinner() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
      <div className="w-8 h-8 border-4 border-[#0255F8] border-t-transparent rounded-full animate-spin"></div>
      <span className="text-sm font-medium text-[#4A5568]">Loading receipt...</span>
    </div>
  );
}

// Friendly Not Found State
function NotFoundState({ message = "Bet not found" }: { message?: string }) {
  return (
    <div
      data-testid="betslip-not-found-state"
      className="flex flex-col items-center justify-center min-h-[400px] text-center px-6 gap-6"
    >
      <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-3xl">
        ✕
      </div>
      <div>
        <h2 className="text-xl font-bold text-[#0D1117] font-heading">
          {message}
        </h2>
        <p className="text-sm text-[#4A5568] mt-1">
          We couldn&apos;t retrieve the receipt. It may not exist or belongs to another account.
        </p>
      </div>
      <Link
        href="/"
        className="px-6 py-2.5 bg-[#0255F8] text-white text-sm font-semibold rounded-lg shadow-sm hover:bg-[#0047D4] transition-colors"
      >
        Go Back Home
      </Link>
    </div>
  );
}

// Main page content that reads searchParams
function ConfirmationContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const betId = searchParams.get("id");

  const [copied, setCopied] = React.useState(false);
  const [shareUrl, setShareUrl] = React.useState("");

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setShareUrl(window.location.href);
    }
  }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["bet-confirmation", betId],
    queryFn: async () => {
      if (!betId) throw new Error("No betId");
      // Fetch from GET /api/v1/bets/:betId
      const res = await api.get<{ success: boolean; bet: BetSlipItem }>(
        `/bets/${betId}`
      );
      return res.bet;
    },
    enabled: !!betId,
    retry: false,
  });

  const handleCopy = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!betId) {
    return <NotFoundState message="Missing Bet ID" />;
  }

  if (isLoading) {
    return <LoadingSpinner />;
  }

  if (isError || !data) {
    return <NotFoundState />;
  }

  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `I just placed a bet on Sportsbook Platform! Check it out: ${shareUrl}`
  )}`;

  return (
    <div className="w-full flex flex-col items-center gap-6 animate-fade-in-up">
      {/* CSS Spring Scale-Up Animation */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @keyframes checkmark-spring {
          0% { transform: scale(0); opacity: 0; }
          70% { transform: scale(1.15); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        .animate-checkmark-spring {
          animation: checkmark-spring 400ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
      `,
        }}
      />

      {/* Top Animated Checkmark */}
      <div className="flex flex-col items-center gap-2 mt-4">
        <div
          data-testid="checkmark-container"
          className="w-16 h-16 bg-[#16A34A] rounded-full flex items-center justify-center animate-checkmark-spring shadow-md"
        >
          <svg
            className="w-8 h-8 text-white"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-[#0D1117] font-heading mt-2">
          Bet Placed!
        </h1>
        <p className="text-sm text-[#4A5568]">Good luck! 🤞</p>
      </div>

      {/* Bet Receipt Card */}
      <BetReceipt bet={data} />

      {/* Actions */}
      <div className="w-full flex flex-col gap-3">
        <Link
          href="/"
          data-testid="place-another-bet-button"
          className="w-full h-11 bg-[#0255F8] text-white flex items-center justify-center rounded-lg font-semibold text-sm shadow-sm hover:bg-[#0047D4] transition-colors"
        >
          Place Another Bet
        </Link>
        <Link
          href="/account/bets"
          data-testid="view-my-bets-button"
          className="w-full h-11 bg-[#F5F7FA] text-[#0D1117] border border-[#E8ECF0] flex items-center justify-center rounded-lg font-semibold text-sm hover:bg-[#E8ECF0] transition-colors"
        >
          View My Bets
        </Link>
      </div>

      {/* Share Row */}
      <div className="flex items-center gap-2 text-[11px] text-[#94A3B8] font-mono mt-1">
        <span>Share this bet:</span>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="share-whatsapp-link"
          className="text-[#0255F8] hover:underline"
        >
          WhatsApp
        </a>
        <span>•</span>
        <button
          onClick={handleCopy}
          data-testid="copy-share-link"
          className="text-[#0255F8] hover:underline focus:outline-none"
        >
          {copied ? "Copied!" : "Copy Link"}
        </button>
      </div>
    </div>
  );
}

// Wrapper with Suspense boundary to guard useSearchParams deopt
export default function BetConfirmationPage() {
  return (
    <div className="min-h-screen bg-[#F5F7FA] py-10 px-4 flex flex-col items-center">
      <div className="w-full max-w-[480px] flex flex-col items-center">
        <Suspense fallback={<LoadingSpinner />}>
          <ConfirmationContent />
        </Suspense>
      </div>
    </div>
  );
}
