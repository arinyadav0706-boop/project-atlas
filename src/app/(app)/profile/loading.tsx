import { LoadingRegion, PageHeaderSkeleton, Skeleton } from "@/shared/components/ui/skeleton";

const CARD = "rounded-card border border-border bg-surface p-5 shadow-card";

function CardTitle() {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className="size-10 rounded-menu" />
      <Skeleton className="h-4 w-28" />
    </div>
  );
}

// Sized like the real cards, so the page hardly moves when they arrive.
export default function ProfileLoading() {
  return (
    <LoadingRegion label="Loading your profile" className="mx-auto max-w-[720px] space-y-4">
      <PageHeaderSkeleton />
      <div className={CARD}>
        <CardTitle />
        <div className="mt-4 flex items-center gap-4">
          <Skeleton className="size-[86px]" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
        <Skeleton className="mt-5 h-3 w-12" />
        <Skeleton className="mt-2 h-10 w-full rounded-field" />
        <Skeleton className="mt-5 h-3 w-12" />
        <Skeleton className="mt-2 h-10 w-full rounded-field" />
        <Skeleton className="ml-auto mt-10 h-9 w-32" />
      </div>
      <div className={CARD}>
        <CardTitle />
        <Skeleton className="mt-5 h-4 w-40" />
        <Skeleton className="mt-2 h-3 w-4/5" />
        <Skeleton className="mt-2 h-3 w-1/4" />
      </div>
      <div className={CARD}>
        <CardTitle />
        <Skeleton className="mt-5 h-3 w-3/5" />
        <Skeleton className="mt-4 h-44 w-full rounded-field" />
      </div>
    </LoadingRegion>
  );
}
