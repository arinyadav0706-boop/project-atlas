import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/shared/components/ui/skeleton";

export default function NotificationsLoading() {
  return (
    <LoadingRegion label="Loading notifications" className="mx-auto max-w-2xl">
      <PageHeaderSkeleton />
      <TableSkeleton rows={12} />
    </LoadingRegion>
  );
}
