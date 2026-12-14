import {
  ChartSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
} from "@/shared/components/ui/skeleton";

export default function DashboardsLoading() {
  return (
    <LoadingRegion label="Loading dashboards">
      <PageHeaderSkeleton />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
    </LoadingRegion>
  );
}
