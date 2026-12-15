import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";
import { Bleed } from "@/shared/components/layout/app-frame";

// The shapes of Stitch 06 as IssuesView draws them, so nothing moves when the
// list arrives. In a `(list)` group so a missing issue still answers 404; see
// projects/(list).
export default function ProjectIssuesLoading() {
  return (
    <LoadingRegion label="Loading issues">
      <Bleed fill={false} className="pb-10">
        <div className="flex items-center gap-2 px-4 py-4 md:px-8">
          <Skeleton className="h-8 w-48 rounded-full" />
          {[64, 72, 112, 80].map((w) => (
            <Skeleton key={w} className="h-8 rounded-full" style={{ width: w }} />
          ))}
          <Skeleton className="ml-auto h-8 w-28 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
        <div className="px-4 md:px-8">
          <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
            <div className="flex h-12 items-center gap-2 border-b border-border px-4">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-5 w-10 rounded-full" />
            </div>
            <div className="h-10 border-b border-border bg-surface-sunken" />
            <div className="flex h-10 items-center gap-2 border-b border-border bg-surface-sunken px-4">
              <Skeleton className="h-5 w-16 rounded-[6px]" />
            </div>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex h-[44px] items-center gap-3 border-b border-border px-4">
                <Skeleton className="size-4 rounded-full" />
                <Skeleton className="size-4" />
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-4" style={{ width: `${28 - (i % 4) * 4}%` }} />
                <Skeleton className="ml-auto h-5 w-[84px] rounded-[6px]" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="size-6 rounded-full" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            ))}
          </div>
        </div>
      </Bleed>
    </LoadingRegion>
  );
}
