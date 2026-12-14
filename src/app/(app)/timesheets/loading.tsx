import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from "@/shared/components/ui/skeleton";

export default function TimesheetsLoading() {
  return (
    <LoadingRegion label="Loading the timesheet">
      <PageHeaderSkeleton />
      <TableSkeleton rows={6} />
    </LoadingRegion>
  );
}
