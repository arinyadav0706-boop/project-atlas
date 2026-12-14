import { ChartSkeleton, LoadingRegion } from "@/shared/components/ui/skeleton";

export default function ReportsLoading() {
  return (
    <LoadingRegion label="Loading reports" className="grid gap-4 lg:grid-cols-2">
      <ChartSkeleton />
      <ChartSkeleton />
      <ChartSkeleton />
      <ChartSkeleton />
    </LoadingRegion>
  );
}
