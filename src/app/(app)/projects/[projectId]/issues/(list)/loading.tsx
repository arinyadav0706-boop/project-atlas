import { LoadingRegion, TableSkeleton } from "@/shared/components/ui/skeleton";

// In a `(list)` group so a missing issue still answers 404; see projects/(list).
export default function ProjectIssuesLoading() {
  return (
    <LoadingRegion label="Loading issues">
      <TableSkeleton rows={12} />
    </LoadingRegion>
  );
}
