import { ChartSkeleton, LoadingRegion, PageHeaderSkeleton } from "@/shared/components/ui/skeleton";

export default function DeliveryLoading() {
  return (
    <LoadingRegion label="Loading delivery">
      <PageHeaderSkeleton />
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    </LoadingRegion>
  );
}
