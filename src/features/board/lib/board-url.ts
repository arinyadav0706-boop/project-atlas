import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { parseBoardView } from "@/features/board/validation/board.schemas";
import type { BoardGroupDto, BoardSortDto } from "@/features/board/types/board.types";

// The board keeps its state in the URL (05_board BR-13), like the Issues page:
// a grouped, filtered board can be shared, and Back restores it. The server
// reads it to render; the client only writes it.

export interface BoardQuery {
  filter: IssueFilter;
  /** The Status filter: the board narrows to this one column. */
  statusId?: string;
  sort: BoardSortDto;
  group: BoardGroupDto;
}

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

/** The query string for a state; defaults are left out so URLs stay short. */
export function boardSearch(query: BoardQuery): string {
  const q = issueFilterToQuery(query.filter);
  // The board is already one project.
  q.delete("projectIds");
  if (query.statusId) q.set("statusId", query.statusId);
  if (query.sort !== "RANK") q.set("sort", query.sort);
  if (query.group !== "NONE") q.set("group", query.group);
  const text = q.toString();
  return text ? `?${text}` : "";
}

/** The filter and view as API query fields, for the lane and column reads. */
export function boardApiQuery(query: BoardQuery, extra: Record<string, string> = {}): string {
  const q = issueFilterToQuery(query.filter);
  q.delete("projectIds");
  q.set("sort", query.sort);
  q.set("group", query.group);
  for (const [key, value] of Object.entries(extra)) q.set(key, value);
  return `?${q.toString()}`;
}

/** True when anything narrows the board: what decides 07c's "Clear filters". */
export function isBoardNarrowed(query: BoardQuery): boolean {
  const q = issueFilterToQuery(query.filter);
  q.delete("projectIds");
  return [...q.keys()].length > 0 || Boolean(query.statusId);
}
