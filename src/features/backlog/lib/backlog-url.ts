import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import { BACKLOG_GROUPS, type BacklogGroupDto } from "@/features/backlog/types/backlog.types";

// The Backlog keeps its filter and group in the URL (06_backlog BR-12), like
// the Board: the server renders from it (`backlog-query.ts`) and the client
// only writes it. A plain module, so the page (server) and the view (client)
// share it; the reader is apart because the filter schema brings zod (PERF-26).

export interface BacklogQuery {
  filter: IssueFilter;
  group: BacklogGroupDto;
}

/** Unknown values mean ungrouped, so a stale link still opens. */
export function parseBacklogGroup(raw: string | null): BacklogGroupDto {
  const value = raw?.trim().toUpperCase();
  return BACKLOG_GROUPS.find((g) => g === value) ?? "NONE";
}

/** The page's query string; defaults are left out so URLs stay short. */
export function backlogSearch(query: BacklogQuery): string {
  const q = issueFilterToQuery(query.filter);
  if (query.group !== "NONE") q.set("group", query.group);
  const text = q.toString();
  return text ? `?${text}` : "";
}

/** The filter as API query fields, with extras (cursor, take, epicId…). */
export function backlogApiQuery(filter: IssueFilter, extra: Record<string, string> = {}): string {
  const q = issueFilterToQuery(filter);
  for (const [key, value] of Object.entries(extra)) q.set(key, value);
  return `?${q.toString()}`;
}
