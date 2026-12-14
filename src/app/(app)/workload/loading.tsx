import {
  LoadingRegion,
  PageHeaderSkeleton,
  StatTilesSkeleton,
  TableSkeleton,
} from "@/shared/components/ui/skeleton";

export default function WorkloadLoading() {
  return (
    <LoadingRegion label="Loading workload" className="mx-auto max-w-7xl">
      <PageHeaderSkeleton />
      <StatTilesSkeleton />
      <TableSkeleton rows={6} className="mt-5" />
    </LoadingRegion>
  );
}
