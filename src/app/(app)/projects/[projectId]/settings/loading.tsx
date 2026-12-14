import { LoadingRegion, TableSkeleton } from "@/shared/components/ui/skeleton";

export default function ProjectSettingsLoading() {
  return (
    <LoadingRegion label="Loading settings" className="space-y-5">
      <TableSkeleton rows={3} />
      <TableSkeleton rows={5} />
    </LoadingRegion>
  );
}
