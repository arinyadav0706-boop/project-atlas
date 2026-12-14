import { LoadingRegion, TableSkeleton } from "@/shared/components/ui/skeleton";

export default function BacklogLoading() {
  return (
    <LoadingRegion label="Loading the backlog" className="space-y-5">
      <TableSkeleton rows={5} />
      <TableSkeleton rows={8} />
    </LoadingRegion>
  );
}
