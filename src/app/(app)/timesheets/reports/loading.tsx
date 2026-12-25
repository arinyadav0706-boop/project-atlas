import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";

// Stitch 31's frame — head, tabs, toolbar, four tiles, the chart, the table.
export default function TimeReportsLoading() {
  return (
    <LoadingRegion label="Loading time reports" className="-my-1 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-xl" />
        <Skeleton className="h-8 w-40" />
      </div>
      <Skeleton className="h-9 w-96" />
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-64 rounded-full" />
        <Skeleton className="h-8 w-[68px] rounded-full" />
        <Skeleton className="h-9 w-56 rounded-full" />
        <Skeleton className="h-9 w-48 rounded-full" />
        <Skeleton className="h-9 w-80 rounded-full" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[104px] rounded-[14px]" />
        ))}
      </div>
      <Skeleton className="h-[300px] w-full rounded-[14px]" />
      <Skeleton className="h-[480px] w-full rounded-[14px]" />
    </LoadingRegion>
  );
}
