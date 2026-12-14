import { STATUS_CATEGORIES, type StatusCategoryDto } from "@/features/workflow/types/workflow.types";

// Reading `ISSUE_STATUS_CHANGED` audit rows (12_Metrics §Shared vocabulary).
//
// Two shapes exist and both are permanent, because audit rows are never
// rewritten:
//   - until 2026-08-22: { status: "IN_PROGRESS" }: the category itself
//   - since custom statuses (ADR-0049): { status: "Doing", category: "IN_PROGRESS" }
//
// `category` wins whenever it is present: `status` is then a name a project
// chose, and a review column called "DONE" must not read as finished work.
export function statusCategoryOf(snapshot: unknown): StatusCategoryDto | null {
  if (typeof snapshot !== "object" || snapshot === null) return null;
  const { status, category } = snapshot as { status?: unknown; category?: unknown };
  const value = category ?? status;
  return STATUS_CATEGORIES.find((c) => c === value) ?? null;
}
