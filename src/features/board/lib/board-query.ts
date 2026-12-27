import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { parseBoardView } from "@/features/board/validation/board.schemas";
import type { BoardQuery } from "@/features/board/lib/board-url";

// The server's reader for the board URL. Apart from `board-url.ts` because the
// schemas bring zod, and the client only writes URLs (PERF-26).

/** A malformed filter means unfiltered, so a stale link still opens. */
export function readBoardQuery(q: URLSearchParams): BoardQuery {
  let filter: IssueFilter;
  try {
    filter = parseIssueFilter(q);
  } catch {
    filter = {};
  }
  return {
    filter,
    statusId: q.get("statusId")?.trim() || undefined,
    ...parseBoardView(q),
  };
}
