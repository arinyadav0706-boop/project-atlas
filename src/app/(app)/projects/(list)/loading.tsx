import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";

// The shapes of Stitch 05 as ProjectsView draws them, so nothing moves when the
// page arrives.
const SECTION =
  "rounded-[14px] border border-border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]";

function ProjectCardSkeleton() {
  return (
    <div className="flex h-[247px] flex-col justify-between rounded-xl border border-border bg-surface p-4">
      <div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-8 rounded-lg" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3.5 w-12 rounded-full" />
          </div>
        </div>
        <Skeleton className="mt-3 h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-3/5" />
      </div>
      <div className="space-y-4 border-t border-border-subtle pt-3">
        <Skeleton className="h-1.5 w-full" />
        <Skeleton className="h-1 w-full" />
        <Skeleton className="ml-auto h-6 w-24 rounded-full" />
      </div>
    </div>
  );
}

// In a `(list)` group so it covers the list only. One level up it would wrap
// every project page too: opening a project would flash this list, and a missing
// project would answer 200 instead of 404 (Next can't change the status once it
// has started streaming a loading state).
export default function ProjectsLoading() {
  return (
    <LoadingRegion label="Loading projects">
      <div className="mx-auto flex w-full max-w-[1376px] flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1.5 py-1">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="hidden h-8 w-[520px] rounded-full md:block" />
        </div>
        <div className={`${SECTION} flex flex-col gap-4 p-5`}>
          <div className="flex h-6 items-center">
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
          </div>
        </div>
        <div className={`${SECTION} overflow-hidden`}>
          <div className="flex h-[57px] items-center border-b border-border px-5">
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="h-10 border-b border-border bg-surface-sunken" />
          {Array.from({ length: 6 }, (_, row) => (
            <div
              key={row}
              className="flex h-[49px] items-center gap-3 border-b border-border px-5 last:border-0"
            >
              <Skeleton className="size-8 rounded-lg" />
              <Skeleton className="h-3.5 w-48" />
              <Skeleton className="ml-auto h-3.5 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}
