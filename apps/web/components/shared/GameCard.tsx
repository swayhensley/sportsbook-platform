"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type GameCardProps = {
  name: string;
  thumbnailUrl: string | null;
  providerName: string;
  slug: string;
  /** CRASH | SLOT | LIVE | VIRTUAL | TABLE — determines gradient fallback */
  gameType?: string;
  className?: string;
  onClick?: () => void;
  providerSlug?: string;
};

/** Map game type to CSS gradient variable */
const GRADIENT_MAP: Record<string, string> = {
  CRASH: "var(--gradient-crash)",
  SLOT: "var(--gradient-slot)",
  LIVE: "var(--gradient-live)",
  VIRTUAL: "var(--gradient-virtual)",
  TABLE: "var(--gradient-table)",
};

export default function GameCard({
  name,
  thumbnailUrl,
  providerName,
  slug,
  gameType,
  className,
  onClick,
  providerSlug,
}: GameCardProps) {
  const gradient = (gameType && GRADIENT_MAP[gameType]) || "var(--gradient-default)";
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [thumbnailUrl]);

  const showImage = thumbnailUrl && !imageError;

  return (
    <button
      onClick={onClick}
      className={cn(
        "group relative aspect-[3/4] rounded-[12px] overflow-hidden",
        "transition-transform duration-150 ease-out cursor-pointer",
        "hover:scale-[1.03] active:scale-[0.98]",
        "focus-visible:outline-primary",
        className
      )}
      aria-label={`Play ${name}`}
    >
      {/* Game artwork or gradient fallback */}
      {showImage ? (
        <Image
          src={thumbnailUrl}
          alt={name}
          fill
          className="object-cover"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 16vw"
          onError={() => setImageError(true)}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: gradient }}
        />
      )}

      {/* Hover overlay with Play CTA - Hidden on mobile / touch, shown on desktop hover */}
      <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
        <div className="w-12 h-12 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow-lg transform scale-75 group-hover:scale-100 transition-transform duration-200">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 translate-x-0.5"
          >
            <path d="M8 5.14v14l11-7-11-7z" />
          </svg>
        </div>
      </div>

      {/* Bottom gradient overlay for text readability (transparent to rgba(0,0,0,0.75)) */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

      {/* Provider badge — top-right, uppercase, black/65 pill, white text */}
      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-[9px] uppercase tracking-wider font-semibold text-white">
        {providerName}
      </span>

      {/* Game title — bottom-left, 13px weight 600 white */}
      <div className="absolute bottom-0 left-0 right-0 p-3 text-left">
        <h3 className="text-[13px] font-semibold text-white leading-tight line-clamp-2">
          {name}
        </h3>
      </div>
    </button>
  );
}
