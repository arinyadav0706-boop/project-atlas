import { z } from "zod";
import { ValidationError } from "@/shared/lib/errors";
import {
  BOARD_GROUPS,
  BOARD_SORTS,
  NO_VALUE_LANE,
  type BoardGroupDto,
  type BoardSortDto,
  type BoardViewDto,
} from "@/features/board/types/board.types";
import type { IssuePriorityDto } from "@/features/issues/types/issue.types";

// The board's filter parsing now lives in the shared issue filter schema
// (`features/issues/validation/issue-filter.schemas.ts`) — Backlog parses the
// same query contract, and two hand-written parsers would drift. Re-exported
// under the board's own names so existing imports and docs still read.
export {
  issueFilterSchema as boardFilterSchema,
  parseIssueFilter,
  type IssueFilterInput as BoardFilterInput,
} from "@/features/issues/validation/issue-filter.schemas";

/** Highest first: the order priority lanes are drawn in (ADR-0064). */
export const LANE_PRIORITIES: readonly IssuePriorityDto[] = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"];

/**
 * Sort and group from a query string (05_board BR-10, BR-11). An unknown
 * value falls back to the default rather than failing, so an old link still
 * opens, the way the Issues page reads its own.
 */
export function parseBoardView(q: URLSearchParams): BoardViewDto {
  const sort = q.get("sort");
  const group = q.get("group");
  return {
    sort: (BOARD_SORTS as readonly string[]).includes(sort ?? "") ? (sort as BoardSortDto) : "RANK",
    group: (BOARD_GROUPS as readonly string[]).includes(group ?? "")
      ? (group as BoardGroupDto)
      : "NONE",
  };
}

const idLane = z.string().trim().min(1).max(64);

/**
 * A lane key the group can produce, or a 400. A lane narrows the read, so it
 * is validated like any other filter value, never trusted.
 */
export function parseLane(group: BoardGroupDto, raw: string): string {
  if (group === "NONE") throw new ValidationError("A lane needs a group.");
  if (group === "PRIORITY") {
    return z.enum(LANE_PRIORITIES as [IssuePriorityDto, ...IssuePriorityDto[]]).parse(raw);
  }
  return raw === NO_VALUE_LANE ? raw : idLane.parse(raw);
}
