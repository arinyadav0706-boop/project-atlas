import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/shared/components/ui/skeleton";

export default function MyTeamLoading() {
  return (
    <LoadingRegion label="Loading your team">
      <PageHeaderSkeleton />
      <TableSkeleton rows={8} />
    </LoadingRegion>
  );
}
