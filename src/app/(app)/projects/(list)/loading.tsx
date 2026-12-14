import {
  CardsSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
} from "@/shared/components/ui/skeleton";

// In a `(list)` group so it covers the list only. One level up it would wrap
// every project page too: opening a project would flash this grid, and a missing
// project would answer 200 instead of 404 (Next can't change the status once it
// has started streaming a loading state).
export default function ProjectsLoading() {
  return (
    <LoadingRegion label="Loading projects">
      <PageHeaderSkeleton />
      <CardsSkeleton />
    </LoadingRegion>
  );
}
