import { LoadingRegion, PageHeaderSkeleton, TableSkeleton } from "@/shared/components/ui/skeleton";

export default function NotificationsLoading() {
  return (
    <LoadingRegion label="Loading the inbox" className="px-2">
      <PageHeaderSkeleton />
      <TableSkeleton rows={8} />
    </LoadingRegion>
  );
}
