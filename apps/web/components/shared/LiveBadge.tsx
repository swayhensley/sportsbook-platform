import { cn } from "@/lib/utils";

type LiveBadgeProps = {
  className?: string;
  size?: "sm" | "md";
};

export default function LiveBadge({ className, size = "md" }: LiveBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider",
        size === "sm" ? "text-[10px]" : "text-xs",
        "text-state-green",
        className
      )}
    >
      <span
        className={cn(
          "rounded-full bg-state-green live-pulse",
          size === "sm" ? "w-1.5 h-1.5" : "w-2 h-2"
        )}
      />
      Live
    </span>
  );
}
