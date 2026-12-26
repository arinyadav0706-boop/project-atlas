import type { IssueStatusDto, SubtaskProgressDto } from "@/features/issues/types/issue.types";

/**
 * Roll up a parent + its subtasks (26_subtasks BR-11).
 *
 * Counts and minutes only. Story points are absent by design, not by omission:
 * a subtask cannot carry them (BR-6), because a 5-point story split into a 3
 * and a 2 would make velocity read 10.
 *
 * `loggedMinutes` is Σ live work logs across the parent AND its subtasks, or
 * null when there are no subtasks: then the roll-up is only this issue, which
 * the Time card already says, so the service skips the read.
 */
export function rollUp(
  parentEstimate: number | null,
  subtasks: { status: IssueStatusDto; estimateMinutes: number | null }[],
  loggedMinutes: number | null = null,
): SubtaskProgressDto {
  const estimates = [parentEstimate, ...subtasks.map((s) => s.estimateMinutes)].filter(
    (m): m is number => m !== null,
  );
  // Null rather than 0 when nothing is estimated — "0 minutes of work left"
  // and "nobody has estimated this" are different claims, and showing the
  // first when you mean the second is how a plan quietly lies.
  const estimateMinutes = estimates.length ? estimates.reduce((a, b) => a + b, 0) : null;
  return {
    total: subtasks.length,
    done: subtasks.filter((s) => s.status === "DONE").length,
    estimateMinutes,
    loggedMinutes,
    // Negative is kept (19_time_tracking BR-6): an overrun clamped to 0 reads
    // as "on budget, finished", which is the one thing it isn't.
    remainingMinutes:
      estimateMinutes !== null && loggedMinutes !== null ? estimateMinutes - loggedMinutes : null,
  };
}
