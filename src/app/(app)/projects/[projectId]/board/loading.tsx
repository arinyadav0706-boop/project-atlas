import { BoardSkeleton, LoadingRegion } from "@/shared/components/ui/skeleton";

export default function BoardLoading() {
  return (
    <LoadingRegion label="Loading the board">
      <BoardSkeleton />
    </LoadingRegion>
  );
}
