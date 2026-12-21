import { cn } from "@/lib/utils";

type SkeletonProps = {
  className?: string;
};

/** Gold shimmer skeleton loading placeholder */
export default function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn("skeleton", className)}
      aria-hidden="true"
    />
  );
}

/** Skeleton variant: game card placeholder */
export function GameCardSkeleton() {
  return (
    <div className="aspect-[3/4] rounded-2xl overflow-hidden">
      <Skeleton className="w-full h-full rounded-2xl" />
    </div>
  );
}

/** Skeleton variant: match row placeholder */
export function MatchRowSkeleton() {
  return (
    <div className="flex items-center gap-4 p-4 rounded-xl">
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-9 w-16 rounded-lg" />
        <Skeleton className="h-9 w-16 rounded-lg" />
        <Skeleton className="h-9 w-16 rounded-lg" />
      </div>
    </div>
  );
}

/** Skeleton variant: text line */
export function TextSkeleton({ width = "w-24" }: { width?: string }) {
  return <Skeleton className={cn("h-4 rounded", width)} />;
}
