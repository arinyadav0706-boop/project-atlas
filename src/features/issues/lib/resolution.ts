import type { StatusCategoryDto } from "@/features/workflow/types/workflow.types";

/**
 * What a status write does to `Issue.resolvedAt` (04_issues BR-17, ADR-0088).
 * Every writer of `status` spreads this into the same update, so the column
 * is set exactly when the category is DONE.
 *
 * `from` is the category the writer read, or null for a new issue. A
 * version-checked write only lands if the row is still as it was read, which
 * is what makes `from` trustworthy.
 *
 * Done → Done returns nothing to write: moving finished work between finished
 * columns does not finish it again, so the first finish stands.
 */
export function resolutionWrite(
  from: StatusCategoryDto | null,
  to: StatusCategoryDto,
  now: Date,
): { resolvedAt?: Date | null } {
  if (to !== "DONE") return { resolvedAt: null };
  return from === "DONE" ? {} : { resolvedAt: now };
}

/**
 * A status change as one write: the status, its cached category (30_workflow
 * BR-2) and the resolution date, so no caller can write one without the
 * others.
 */
export function statusWrite(
  to: { id: string; category: StatusCategoryDto },
  from: StatusCategoryDto | null,
  now: Date,
): { statusId: string; status: StatusCategoryDto; resolvedAt?: Date | null } {
  return { statusId: to.id, status: to.category, ...resolutionWrite(from, to.category, now) };
}
