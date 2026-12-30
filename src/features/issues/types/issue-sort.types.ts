// The orders an issue list can be read in. Owned here, beside the filter,
// because both the cross-project list (saved views) and the project Issues page
// sort the same rows; saved views re-export these rather than keep a copy.

export const ISSUE_SORTS = [
  "UPDATED_DESC",
  "UPDATED_ASC",
  "CREATED_DESC",
  "CREATED_ASC",
  "DUE_DATE_ASC",
  "DUE_DATE_DESC",
  "PRIORITY_DESC",
  "PRIORITY_ASC",
  "KEY_ASC",
  "KEY_DESC",
] as const;

export type IssueSortDto = (typeof ISSUE_SORTS)[number];

/**
 * Inside one project there is also the team's own order (04_issues BR-7).
 * It means nothing across projects — two ranks from different boards do not
 * compare — which is why it is not in `ISSUE_SORTS`.
 *
 * Recently resolved (BR-17) is here only for now: `ISSUE_SORTS` is also what a
 * saved view and a dashboard widget store, in the `SavedViewSort` enum, and
 * that needs a migration to learn a new value (FILT-35).
 */
export const PROJECT_ISSUE_SORTS = ["RANK", ...ISSUE_SORTS, "RESOLVED_DESC"] as const;

export type ProjectIssueSortDto = (typeof PROJECT_ISSUE_SORTS)[number];

export const DEFAULT_PROJECT_ISSUE_SORT: ProjectIssueSortDto = "RANK";
