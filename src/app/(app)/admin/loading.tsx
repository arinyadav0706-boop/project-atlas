import { LoadingRegion, TableSkeleton } from "@/shared/components/ui/skeleton";

// Inside the admin layout, which answers 404 to everyone else before this shows.
export default function AdminLoading() {
  return (
    <LoadingRegion label="Loading">
      <TableSkeleton rows={8} />
    </LoadingRegion>
  );
}
