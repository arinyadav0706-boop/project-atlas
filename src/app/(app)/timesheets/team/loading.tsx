import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";

// Stitch 29d's frame — head, tabs, controls, five tiles, the table.
export default function TeamTimesheetsLoading() {
  return (
    <LoadingRegion label="Loading team timesheets" className="-my-1 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-xl" />
        <Skeleton className="h-8 w-40" />
      </div>
      <Skeleton className="h-9 w-72" />
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-56 rounded-full" />
        <Skeleton className="h-9 w-20 rounded-full" />
        <Skeleton className="h-9 w-64 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[88px] rounded-[14px]" />
        ))}
      </div>
      <Skeleton className="h-[480px] w-full rounded-[14px]" />
    </LoadingRegion>
  );
}
