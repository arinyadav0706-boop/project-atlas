import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";

// Stitch 29's frame — head, tabs, three tiles, the switch and filters, a week group.
export default function ApprovalsLoading() {
  return (
    <LoadingRegion label="Loading approvals" className="-my-1 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-xl" />
        <Skeleton className="h-8 w-40" />
      </div>
      <Skeleton className="h-9 w-72" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-[14px]" />
        ))}
      </div>
      <div className="flex items-center gap-2.5">
        <Skeleton className="h-[34px] w-44 rounded-full" />
        <Skeleton className="h-[34px] w-28 rounded-full" />
        <Skeleton className="h-[34px] w-32 rounded-full" />
      </div>
      <Skeleton className="h-[320px] w-full rounded-[14px]" />
    </LoadingRegion>
  );
}
