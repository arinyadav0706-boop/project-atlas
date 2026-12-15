import type { IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";
import type { WorkFlowData, WorkFlowPath } from "@/features/reports/types/report.types";

// Work flow arithmetic (11_reports BR-6, 12_Metrics §9, ADR-0066). Pure: the
// repository has already grouped status history per issue in Postgres, so this
// only decides each group's path and folds the groups into the response.

/** One group of live issues that share a type, a stage and a history. */
export interface WorkFlowRow {
  type: IssueTypeDto;
  stage: IssueStatusDto;
  /** Some recorded change moved it to an earlier stage. */
  sentBack: boolean;
  /** Some recorded change touched a stage other than To do. */
  leftTodo: boolean;
  /** It has at least one recorded status change. */
  tracked: boolean;
  count: number;
}

const TYPE_ORDER: IssueTypeDto[] = ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"];
const PATH_ORDER: WorkFlowPath[] = ["NOT_STARTED", "STRAIGHT", "SENT_BACK"];
const STAGE_ORDER: IssueStatusDto[] = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];

/** First match wins: sent back, then not started, then straight through. */
export function pathOf(row: Pick<WorkFlowRow, "stage" | "sentBack" | "leftTodo">): WorkFlowPath {
  if (row.sentBack) return "SENT_BACK";
  if (row.stage === "TODO" && !row.leftTodo) return "NOT_STARTED";
  return "STRAIGHT";
}

export function buildWorkFlow(
  rows: WorkFlowRow[],
): Pick<WorkFlowData, "total" | "untracked" | "flows"> {
  const cells = new Map<string, WorkFlowData["flows"][number]>();
  let total = 0;
  let untracked = 0;

  for (const row of rows) {
    if (row.count <= 0) continue;
    total += row.count;
    // Outside To do with no history: it moved before history existed (or was
    // created past To do), so whether it was ever sent back is unknown.
    if (!row.tracked && row.stage !== "TODO") untracked += row.count;

    const path = pathOf(row);
    const key = `${row.type}|${path}|${row.stage}`;
    const cell = cells.get(key);
    if (cell) cell.count += row.count;
    else cells.set(key, { type: row.type, path, stage: row.stage, count: row.count });
  }

  const flows = [...cells.values()].sort(
    (a, b) =>
      TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
      PATH_ORDER.indexOf(a.path) - PATH_ORDER.indexOf(b.path) ||
      STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage),
  );
  return { total, untracked, flows };
}
