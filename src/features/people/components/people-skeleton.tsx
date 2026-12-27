import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

// Rows shaped like the picker's own, so nothing jumps when people arrive.
const NAME = ["w-28", "w-36", "w-24", "w-32", "w-28"];
const MAIL = ["w-44", "w-52", "w-40", "w-48", "w-36"];

export function PeopleSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <LoadingRegion label="Loading people" className="flex flex-col p-1.5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2.5 py-2">
          <Skeleton className="size-8 shrink-0" />
          <div className="flex flex-col gap-1.5">
            <Skeleton className={cn("h-3", NAME[i % NAME.length])} />
            <Skeleton className={cn("h-2.5", MAIL[i % MAIL.length])} />
          </div>
        </div>
      ))}
    </LoadingRegion>
  );
}
