import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/shared/components/ui/skeleton";

export default function IssuesLoading() {
  return (
    <LoadingRegion label="Loading issues">
      <PageHeaderSkeleton />
      <TableSkeleton rows={12} />
    </LoadingRegion>
  );
}
