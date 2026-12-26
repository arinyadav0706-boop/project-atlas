# ADR-0088: `Issue.resolvedAt`, a resolution date kept with the status

**Status:** Accepted (2026-12-27). Owner approved the schema change for UX-15
on 2026-12-27.
**Date:** 2026-12-27
**Deciders:** Founders (Arin, 2026-12-27: "go ahead", UX-15 schema change)
**Implements:** backlog UX-15, interaction audit H-14.
**Amends:** 04_issues (BR-17, BR-18 the filter), 30_workflow (BR-2a, BR-6), 02_home
(BR-10, BR-18), 12_Metrics (Completed), 03_Database §2.7.

## Context

Home's Completed card counts the issues I finished in the period. Until now
the only record of "finished" was the audit log: an `ISSUE_STATUS_CHANGED`
row whose after-category is `DONE`. `Issue` had no completed-at column, so no
issue filter could ask "completed this week", and the card had no list to
open (H-14). Every other Summary card opens the list it counts.

Two ways to give the list a source were on the table (backlog UX-15):

- **(a)** an `Issue.resolvedAt` column, written by whatever writes the status:
  set on entering a `DONE`-category status, cleared on leaving it, and
  backfilled once from the audit log;
- **(b)** a `completedFrom/To` filter answered from the audit log, the way
  the Home count was.

How others do it. Jira keeps a **Resolution date** (`resolutiondate`) on the
issue: set when the issue gets a resolution (normally the transition into a
Done status), cleared when the resolution is cleared (reopen). JQL's
`resolved >= startOfWeek()` is a column predicate, not a history scan, and
"Resolved" is a list column and a sort. ClickUp has "Date closed" and Asana
`completed_at`, both on the task. Nobody answers "completed this week" from
the change log.

Status has many writers. Each was checked:

| Writer | Path | Reads the issue first? |
|---|---|---|
| Status menu / transition endpoint | `IssueService.transition` → `IssueRepository.setStatusWithVersion` | yes, version-checked |
| Board drag across columns | `IssueService.reorder` (board) → `reorderWithVersion` | yes, version-checked |
| Bulk edit "status" | `BulkEditService` → `updateWithVersion` | yes, version-checked |
| Automation `SET_STATUS` | `automation-actions` → `IssueService.transition` | via transition |
| Code integration "merged → status" | `CodeIntegrationService` → `IssueService.transition` | via transition |
| Create (lands on the default status) | `IssueRepository.createWithKey` | new row |
| Status category change | `WorkflowRepository.update` | set-based |
| Status delete with remap | `WorkflowRepository.deleteWithReassign` | set-based, same category (BR-6) |
| Seeds | `prisma/seed.ts`, `prisma/verus/generate.ts` | new rows |

The board and backlog drag inside one column, sprint moves, sprint completion
and the timeline write other columns, never the status.

## Decision

**Option (a): `Issue.resolvedAt DateTime?`, written in the same statement as
the status, by one shared rule.**

1. **The rule** lives in one pure function,
   `features/issues/lib/resolution.ts → resolutionWrite(from, to, now)`:
   - `to` is `DONE` and `from` is not (or the row is new): `resolvedAt = now`;
   - `to` is `DONE` and `from` is `DONE` (Done → Shipped, or a delete-remap
     between two Done statuses): unchanged. The work was already finished;
     moving it between finished columns does not finish it again;
   - `to` is not `DONE`: `resolvedAt = null`.

   Invariant: **`resolvedAt IS NOT NULL` exactly when `status = 'DONE'`**,
   pinned by an integration test across every writer.
2. **`from` is the category the writer read**, and optimistic concurrency
   (ADR-0011) is what makes that safe: the write only lands if the row is
   still at the version it was read at, so the category it was read with is
   the category it has. The repository methods take `from` as a required
   argument, so a new caller cannot forget it.
3. **A status's category change** rewrites `status` and `resolvedAt` on every
   live issue on that status in the same transaction (`now` into `DONE`,
   `null` out of it), and **bumps their `version`**. The bump was missing
   before; without it a transition read just before the change could carry a
   stale `from` past the version check. A detail page open on one of those
   issues now gets the usual "changed by someone else" on its next save,
   which is true.
4. **Delete with remap** goes through the same rule. BR-6 already forces the
   same category, so it never changes `resolvedAt`; the rule is applied anyway
   so the guarantee does not depend on a check in another layer.
5. **Backfill** (migration `20261227120000_issue_resolved_at`), for every
   issue now in `DONE`, soft-deleted ones included so the invariant has no
   exceptions:
   - the time of the **last** `ISSUE_STATUS_CHANGED` row that moved it **into**
     `DONE` from another category, when its latest status row ends in `DONE`.
     That is the start of the Done stretch it is in now; later Done → Done
     moves don't reset it, matching rule 1;
   - when its latest status row ends in another category (a status category
     change made it Done later, and those are not audited per issue): the time
     of that latest row. The issue became Done at or after it; the earlier
     bound never pushes old work into "this week";
   - with no status rows at all (created straight into Done, demo data, or
     older than status history): `createdAt`.

   Categories are read as `statusCategoryOf` reads them: `category`, else
   `status` (12_Metrics, Status in history).
6. **Index** `issues(projectId, resolvedAt)`. Every issue list query is
   scoped by `projectId IN (…)`; the completed filter is a range on
   `resolvedAt` inside it.
7. **Filter** `completedFrom` / `completedTo`: UTC days, both inclusive, on
   `resolvedAt`, the `dueFrom`/`dueTo` convention. A resolved date implies
   Done, so the filter needs no status.
8. **Home's Completed reads `resolvedAt`**, and its card links to
   `/issues?assigneeId=me&completedFrom=<first day>&completedTo=<today>`.
   The count and the list are the same predicate over the same days, so they
   agree exactly. The 30-day window becomes 30 whole UTC days ending today
   (it was "now minus 30 × 24 h"), which a day filter can express and which
   the sparkline already drew.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| (b) Audit-log-backed `completedFrom/To` filter | Every list read becomes a JSON-path scan of `audit_logs` joined back to issues, against the performance doc's rule that a filter ships with a covering index (`05_Performance` §Indexes, standard 4). It can't be a sort or a column. The Home count already needed a candidate cap (1,000 issues updated in the window) to stay bounded, and the filter would inherit it, so the count and the list could disagree past the cap. |
| A Postgres trigger keeping `resolvedAt` | One place, but invisible to anyone reading the services, untestable as a pure rule, and the first trigger in the schema (06_Portability_Boundary). The writers are few and all go through two repositories. |
| Re-stamp `resolvedAt` on every move into a Done status, Done → Done included | "Completed this week" would include work finished last month and dragged from Done to Shipped today. Jira's default workflows don't re-resolve on Done → Done either. |
| Derive `from` inside the repository (read, then write) | A second read per transition. The service already holds the row at a checked version; reading it twice adds a query and a race. |
| Count "moves into Done" (the old definition) next to a `resolvedAt` list | The number and its list would disagree whenever an issue was reopened and re-closed, the thing H-14 exists to stop. |

## Consequences

- Positive: Home's Completed opens its list, and the two always match. Any
  list can ask "completed between these days". A future Resolved column,
  sort, or throughput/lead-time read is a column read.
- Negative / trade-offs accepted:
  - **Completed changes meaning slightly.** It was "issues currently Done with
    a move into Done in the window". It is now "issues currently Done whose
    latest resolution is in the window". An issue finished last week, reopened
    and finished again this week counts this week only (it used to count in
    both weeks). An issue dragged Done → Done this week no longer counts this
    week. An issue finished last week and reopened since no longer counts in
    last week's comparison. All are closer to what "completed" means.
  - The backfill is exact for issues whose status history is complete, and an
    earlier-bound estimate where a status category change made them Done.
  - A status category change now bumps the version of every issue on it.
- Follow-up actions required: logged in the backlog as FILT-3 (show the
  resolution date on the issue page, as a list column and as a sort; a
  "Completed" range in More filters exists, a word window like `due` does
  not) and RP-5 (Throughput and Lead time, still planned, should read
  `resolvedAt` where they mean "currently resolved").
