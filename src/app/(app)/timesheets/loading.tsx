import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";

// Stitch 21's frame — header, HR note, info row, three tiles, the grid — so
// nothing moves when the week arrives.
export default function TimesheetsLoading() {
  return (
    <LoadingRegion label="Loading the timesheet" className="-my-1 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-xl" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-6 w-14" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="size-9" />
          <Skeleton className="size-9" />
          <Skeleton className="h-9 w-60" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-xl" />
      <div className="flex gap-10 px-1 py-0.5">
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-9 w-48 rounded-lg" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex h-[106px] items-center gap-3 rounded-[14px] border border-line bg-background p-5">
            <Skeleton className="size-10 rounded-[10px]" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-[14px] border border-line bg-background">
        <div className="h-14 border-b border-line bg-surface-sunken" />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex h-[60px] items-center gap-3 border-b border-line px-4">
            <Skeleton className="size-7 rounded-lg" />
            <Skeleton className="h-3.5 w-64" />
          </div>
        ))}
        <div className="h-12 bg-surface-sunken" />
      </div>
    </LoadingRegion>
  );
}
