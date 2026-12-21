import Skeleton from "@/components/shared/Skeleton";

export default function DepositSkeleton() {
  return (
    <div className="bg-[#131720] rounded-2xl border border-white/5 p-6 space-y-6 animate-fade-in">
      <div className="flex flex-col items-center space-y-4">
        {/* Shimmer for status icon/loading indicator */}
        <Skeleton className="w-16 h-16 rounded-full skeleton-dark bg-transparent" />
        
        {/* Shimmer for heading */}
        <Skeleton className="h-5 w-48 skeleton-dark bg-transparent rounded-lg" />
        
        {/* Shimmer for descriptions */}
        <div className="flex flex-col items-center space-y-2 w-full">
          <Skeleton className="h-4 w-64 skeleton-dark bg-transparent rounded" />
          <Skeleton className="h-4 w-52 skeleton-dark bg-transparent rounded" />
        </div>
      </div>
      
      {/* Shimmer for bottom details */}
      <div className="border-t border-white/5 pt-4 space-y-3">
        <div className="flex justify-between items-center">
          <Skeleton className="h-3 w-20 skeleton-dark bg-transparent rounded" />
          <Skeleton className="h-3 w-16 skeleton-dark bg-transparent rounded" />
        </div>
        <div className="flex justify-between items-center">
          <Skeleton className="h-3 w-24 skeleton-dark bg-transparent rounded" />
          <Skeleton className="h-3 w-20 skeleton-dark bg-transparent rounded" />
        </div>
      </div>
    </div>
  );
}
