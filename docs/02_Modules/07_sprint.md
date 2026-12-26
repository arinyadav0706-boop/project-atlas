# Module: Sprint

**Status:** v2.5 (committed scope, ADR-0091) · **Owner:** Founding CTO · **Last Updated:** 2026-12-27
· **Decisions:** ADR-0009 (rank), ADR-0011 (OCC), ADR-0013 (unified rank + scoped reorder), ADR-0014 (sprint assignment + backlog-page section), ADR-0065 (paging, status split, dialogs), ADR-0091 (committed scope and outcomes)

## Overview

A **Sprint** is a time-boxed set of a project's issues, cycling
`PLANNED → ACTIVE → COMPLETED`. Sprints are the second half of Scrum planning: the
Backlog (ADR-0013) is the groomable queue of unscheduled issues (`sprintId = null`);
a sprint holds the issues committed for one cycle (`sprintId = X`). Both are views
over the same `Issue` entity ordered by the shared `rank` — **no new tables**.

The sprint is **not a separate screen**: it appears as a droppable section above the
Backlog list on the Backlog page (ADR-0014), carrying its lifecycle controls, goal,
and progress. Dragging an issue between the section and the Backlog moves it in/out
of the sprint.

## Scope (v2.2)

**Multi-sprint planning** (ADR-0015): the Backlog page shows every non-completed
sprint (ACTIVE + all PLANNED) as its own droppable section; drag issues into any of
them. Plus: Create · Start · Complete · **Edit** name/goal/dates · **Delete**
(guarded) · **View completed sprints** (history) · dates + overdue on each sprint ·
goal (free text) · basic progress (done vs. total, story points). Still **deferred**
(see Future Scope): sprint-*queue* reordering (drag to reorder the planned sprints
themselves), follow-up-sprint at close, burndown/velocity.

## Business Rules

- **BR-1 (one active per project, PRD FR-4.1):** at most one `ACTIVE` sprint per
  project. Starting a sprint is a transactional check → `409` if another is already
  active.
- **BR-2 (start prerequisites, FR-4.2):** starting (`PLANNED → ACTIVE`) requires
  `name`, `startDate`, and `endDate`, with `endDate > startDate` (cross-field check
  in the service, not just per-field Zod).
- **BR-3 (complete, FR-4.3):** completing (`ACTIVE → COMPLETED`) moves every issue
  not in `DONE` status to the Backlog (`sprintId = null`) **or** to a chosen follow-up
  `PLANNED` sprint (`moveIncompleteToSprintId`), keeping its existing `rank`.
- **BR-3a (committed scope and outcomes, ADR-0091):** **starting** a sprint
  records its committed scope — a `sprint_scope_issues` row per live
  non-subtask issue in it, with its story points and estimate frozen — and
  `scopeSnapshotAt`, in the same transaction as the status change.
  **Completing** it records, before unfinished work is moved out, each issue's
  outcome: `DONE` or `CARRIED_OVER` for issues still in it (a row is added, sized
  at close, for issues that joined mid-sprint), `REMOVED` for committed issues no
  longer in it; and `completedAt`. Velocity and burndown read these
  (`11_reports` BR-1, BR-4). Subtasks are not scope (26_subtasks BR-5).
- **BR-4 (RBAC):** only `LEAD` can create, edit, start, or complete a sprint, and
  only `MEMBER`/`LEAD` can move issues in/out of a sprint. `VIEWER` and non-members
  get a read-only view (they still *see* the sprint — projects are org-visible).
- **BR-5 (immutability):** a `COMPLETED` sprint is frozen — no issue may be moved
  into or out of it. Its scope rows (BR-3a) are the historical record velocity
  reads (`11_reports.md`).
- **BR-6 (assignment, ADR-0014):** moving an issue between Backlog and a sprint (or
  repositioning it within a sprint) is one atomic `sprintId` + `rank` write, guarded
  by optimistic concurrency (ADR-0011); the target sprint must be in the same
  project and not `COMPLETED`. Neighbours are validated server-side, never trusted.
- **BR-7 (progress is derived, ADR-0014):** a sprint's progress is computed at read
  time (`GROUP BY status` over its issues) — no stored counters.
- **BR-8 (edit):** a `LEAD` may edit a non-completed sprint's name/goal/dates
  (`endDate > startDate`); a `COMPLETED` sprint is read-only (BR-5).
- **BR-9 (delete):** a `LEAD` may soft-delete a `PLANNED` or `COMPLETED` sprint; an
  `ACTIVE` sprint must be completed first. A deleted sprint's issues return to the
  backlog (keeping their rank) — never stranded.
- **BR-10 (history):** `COMPLETED` sprints are listed on the Backlog page (name,
  dates, final progress), most-recently-ended first, so they don't vanish.
- **BR-11 (queue order, FUT-8):** a `LEAD` may reorder the `PLANNED` sprint queue
  (up/down); order is a small integer `position` (ACTIVE always sorts first).
- **BR-12 (bulk move):** `MEMBER`/`LEAD` may multi-select issues and move them all
  to a sprint or the backlog in one action (each a version-checked move).
- **BR-7 (amended 2026-12-15, ADR-0065):** progress also carries the count per
  status **category** (To Do, In Progress, In Review, Done) — the stacked bar
  and the complete dialog's breakdown — and `unassignedOpen`, the open issues
  nobody is assigned to (the start dialog). Subtasks stay out (26_subtasks
  BR-5). A sprint card's progress is always the whole sprint, never the
  filtered slice.
- **BR-13 (paged, filtered sections):** the planning read takes the page's
  filter. Each open sprint returns its first **25** issues under it, by rank,
  with the filtered `total` and a `nextCursor`. Further pages come from
  `GET /api/sprints/{sprintId}/issues` (filter, `cursor`, `take` ≤ 100). Reorder
  and drag follow 06_backlog BR-8: off while a filter is on.
- **BR-14 (start dialog, Stitch 09a/09c):** name, goal, start and end dates,
  duration chips (1, 2, 3 weeks, Custom — a chip sets the end date from the
  start date), and a summary: issues, unassigned open issues, "Ends in N
  days". If another sprint is active the dialog says so, links to it and
  cannot submit (BR-1). An end date not after the start is shown inline and
  blocks submit (BR-2). The UI does not offer Start on a sprint with no
  issues (Jira's rule); the API still accepts it (SPRINT-1).
- **BR-15 (complete dialog, Stitch 09b):** shows "x of y issues done", the
  per-category breakdown, and a choice for the open issues: each `PLANNED`
  sprint ("n issues already planned") or the Backlog ("n issues · keeps their
  current order"). "Show n open issues" lists them (the sprint issue read with
  `openOnly=true`). A note says a completed sprint can't be reopened and done
  issues stay with it for reports.
- **BR-16 (what a sprint card says, audit P-8…P-11):** an open sprint's
  header gives issues done of total and, when anything is estimated, points
  done of total. A completed sprint's row says what it delivered — "N
  completed", its points, and "M not done" only if some of its issues have
  since been reopened — because closing moves open work out, which made "n of n done" true
  of every sprint. Its name opens that sprint in Reports
  (`/reports?sprintId=`). "View all →" opens the Issues list under the page's
  filter, that sprint, and no subtasks, so its total is the card's.

## Database

Reads/writes `Sprint` and `Issue` (`sprintId`, `rank`, `version`). v2.5
(ADR-0091, migration `20261227140000_sprint_scope_snapshot`) adds
`Sprint.scopeSnapshotAt`, `Sprint.scopeSnapshotLate`, `Sprint.completedAt` and
the `sprint_scope_issues` table (BR-3a), written only by start and complete. The sprint issue list query
(`WHERE projectId, sprintId = X ORDER BY rank`) is covered by the existing
`issues(projectId, sprintId, rank)` index (ADR-0013); `Sprint` has
`@@index([projectId, status])` for the active/planned lookup. See
`docs/03_Database/01_Database_Design.md`.

## API

- **`GET /api/projects/{projectId}/sprints`** — sprints for a project, each with
  derived progress (`SprintWithProgressDto`).
- **`POST /api/projects/{projectId}/sprints`** — create a `PLANNED` sprint (LEAD).
- **`PATCH /api/sprints/{sprintId}`** — edit `name`/`goal`/`startDate`/`endDate` (LEAD, BR-8).
- **`DELETE /api/sprints/{sprintId}`** — soft-delete a PLANNED/COMPLETED sprint (LEAD, BR-9).
- **`POST /api/sprints/{sprintId}/start`** — `PLANNED → ACTIVE` (BR-1, BR-2; LEAD).
- **`POST /api/sprints/{sprintId}/complete`** — `ACTIVE → COMPLETED`, incomplete
  issues → Backlog (BR-3; LEAD).
- **`GET /api/sprints/{sprintId}/issues`** — one page of the sprint's issues by
  rank under the shared filter (`cursor`, `take` ≤ 100): `{ items, nextCursor,
  total }`. Subtasks excluded (BR-13, ADR-0065).
- **`PATCH /api/issues/{issueId}/sprint`** — move an issue to a sprint or back to the
  Backlog, positioned between neighbours (ADR-0014, BR-6). Body:
  `{ sprintId: string | null, beforeId, afterId, expectedVersion }`.

See `docs/04_API/openapi.yaml`.

## UI

Backlog page (`/projects/{id}/backlog`) gains a **Sprint section** above the Backlog
list (ADR-0014):
- Shows the project's current sprint — the `ACTIVE` one, else the next `PLANNED`.
  If none, a "Create sprint" affordance (LEAD).
- Header: name, goal, dates, a basic **progress bar** (done/total), and the
  lifecycle button — **Start** on a `PLANNED` sprint (opens a modal for the required
  dates, BR-2), **Complete** on an `ACTIVE` one (modal showing the incomplete count
  that will return to the Backlog, BR-3). An irreversible-feeling action gets an
  explicit modal step, not a silent toast+Undo.
- Drag issues between the Sprint section and the Backlog (dnd-kit, same motion as the
  Board/Backlog): optimistic move + animate-back on server rejection (illegal / lost
  race / `COMPLETED`), OCC. `VIEWER` sees a read-only view.

## Acceptance Criteria

- Given a project with an `ACTIVE` sprint, when a user starts another, then the API
  returns `409` and the UI explains only one sprint can be active (BR-1).
- Given a `PLANNED` sprint without dates, when a user starts it, then it is rejected
  until `startDate`/`endDate` are set with `endDate > startDate` (BR-2).
- Given a sprint with 3 incomplete issues at completion, when the user completes it,
  then all 3 return to the Backlog with `sprintId = null` and their ranks intact (BR-3).
- Given a `COMPLETED` sprint, when any client moves an issue into or out of it, then
  the request is rejected (BR-5).
- Given a `MEMBER` drags an issue from the Backlog into the sprint, then `sprintId`
  is set and its rank places it between its dropped neighbours, in one write (BR-6).
- Given a `VIEWER`, when they attempt any sprint action or drag, then it is disabled;
  a direct API call returns `403`.
- Given a sprint with 5 issues (2 DONE), when it is read, then progress shows 2/5 (BR-7).
- Given a planned sprint with two tasks and a subtask, when it starts, then two
  committed scope rows are written with the tasks' points, and `scopeSnapshotAt`
  is set (BR-3a).
- Given an active sprint where one committed issue is Done, one is open, one was
  moved out and one was added, when it is completed, then their outcomes are
  `DONE`, `CARRIED_OVER`, `REMOVED`, and `CARRIED_OVER` with `committed = false`,
  and `completedAt` is set (BR-3a).

## Validation

`CreateSprintInput`: `name` (1–100, required), `goal` (≤2000, optional).
`UpdateSprintInput`: `name`/`goal`/`startDate`/`endDate` optional; `endDate >
startDate` enforced in the service. `MoveIssueToSprintInput`: `sprintId` (string or
null), `beforeId`/`afterId` (nullable), `expectedVersion` (required, OCC).

## Planning-view UI additions (v2.3)

Built on the existing backend, no schema change: **duration** and **issue count**
on each sprint header; a per-row **"…" actions menu** (open the issue; move it into
any sprint or back to the backlog via the move endpoint — a non-drag path; replaced
in v2.4 by the bulk bar's "Move to sprint", UI-58); and a
**star/pin toggle** on the project header (Favorites, ADR-0012). Depends on modules
**not yet built** and deferred (see Future Scope / tech-debt): global search (⌘K),
notifications, per-column search/filters, and the burndown chart.

## Stitch 08/09 UI (v2.4, 2026-12-15)

Each open sprint is a card: collapse chevron, name, status pill (Active green,
Planned grey), dates ("9 Nov – 18 Nov · 3 days left", or "No dates"), the goal,
and on the right "x of y done" (with the stacked status bar on the active
sprint), **Complete sprint** (outlined) or **Start sprint** (filled; grey and
disabled when the sprint is empty), and a "⋯" menu (Edit, Move up/down for
planned sprints, Delete). The body is the 06 issue table with "+ Create issue"
and the paging footer; an empty sprint shows a dashed drop zone ("Drag issues
here to plan Sprint 26"). The panel also carries `backlogIssues`, the
unfiltered backlog size the complete dialog quotes.

## Future Scope

- **Follow-up sprint at completion** (`moveIncompleteIssuesToSprintId`) instead of
  always returning to the Backlog.
- **Multi-sprint planning** — several `PLANNED` sprints visible/orderable at once.
- ~~**Reports**~~ — velocity (committed vs completed) and burndown consume the
  scope rows (BR-3a, `11_reports.md` v3.1).
- Sprint templates / recurring cadence; sprint-level goals as a checklist.
