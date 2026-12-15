import { ChartSkeleton, LoadingRegion, StatTilesSkeleton } from "@/shared/components/ui/skeleton";

// The Stitch 16 layout in outline: KPI strip, Work flow, then 8 + 4 columns.
export default function ReportsLoading() {
  return (
    <LoadingRegion label="Loading reports" className="flex flex-col gap-4">
      <StatTilesSkeleton count={4} />
      <ChartSkeleton className="min-h-[560px]" />
      <div className="grid gap-4 lg:grid-cols-12">
        <ChartSkeleton className="lg:col-span-8" />
        <ChartSkeleton className="lg:col-span-4" />
      </div>
    </LoadingRegion>
  );
}
