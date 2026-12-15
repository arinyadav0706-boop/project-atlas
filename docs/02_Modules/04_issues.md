# Module: Issues

**Status:** Draft v1.2 · **Owner:** Founding CTO · **Last Updated:** 2026-12-15

## Overview

The core entity: a unit of work with a type, status, priority, optional
assignee/sprint, and its own permalink key (e.g. `ENG-42`). Board, Backlog,
and Sprint are all views over `Issue`.

## Business Rules

- BR-1 (key generation): on create, the service increments
  `Project.issueKeyCounter` and assigns `key = "<Project.key>-<counter>"`
  inside the same transaction — never generated client-side, never reused
  even if an issue is later deleted (soft delete preserves the key).
- BR-2 (permissions): `VIEWER` project role can read but not create/edit
  issues; `MEMBER` and `LEAD` can create/edit; only `LEAD` (or the
  assignee/reporter) can delete.
- BR-3 (assignee constraint): `assigneeId`, if set, must be a
  `ProjectMember` of the same project — validated in the service layer
  (not just Zod, since it's a cross-entity check).
- BR-4 (epic/hierarchy constraint — single level, ADR-0026): `epicId`, if set,
  must reference an `Issue` with `type = EPIC` in the **same project**. Enforced
  server-side (cross-entity check, not just Zod), and mirrored in the UI:
  - An `EPIC` **cannot** have a parent (`epicId` must be null for epics) — no
    Epic-under-Epic nesting.
  - An issue cannot be its own parent (`epicId !== id`).
  - Cross-project parenting is rejected (the lookup is scoped to the project).
  - Cycles are impossible by construction: only non-epics can have a parent and
    epics cannot, so the depth is at most one.
- BR-4a (epic delete — detach, ADR-0026): deleting an `EPIC` (soft delete)
  **detaches its children** (`epicId → null`); children are preserved as
  independent issues. Never a cascade delete, never an orphaned pointer —
  consistent with component soft-delete (ADR-0018 BR-6).
- BR-4b (hierarchy display): the issue detail shows the **parent Epic** (for a
  child) and the **child issues** (for an Epic), both clickable; the create/edit
  forms expose a searchable Epic selector for non-epic types only.
- BR-5 (status transitions — the one fixed V1 workflow, PRD FR-3.2): only
  the transitions below are allowed; anything else returns `422`:

  | From | Allowed To |
  |---|---|
  | `TODO` | `IN_PROGRESS` |
  | `IN_PROGRESS` | `TODO`, `IN_REVIEW` |
  | `IN_REVIEW` | `IN_PROGRESS`, `DONE` |
  | `DONE` | `IN_REVIEW` (reopen for follow-up review), `TODO` (full reopen) |

  Skipping directly from `TODO` to `DONE` (or the reverse) is disallowed —
  it must pass through `IN_PROGRESS`, keeping the workflow meaningful for
  cycle-time reporting (`11_reports.md`).
- BR-6: every status transition is additionally written to `AuditLog`
  (`action: ISSUE_STATUS_CHANGED`) — this is the dual-purpose audit entry
  that powers the cycle-time report (`docs/03_Database/01_Database_Design.md §2.13`).
- BR-7 (ordering): `rank` is a string fractional key (LexoRank-style);
  inserting between two issues generates a new key strictly between their
  neighbours' keys (`generateKeyBetween`). There is **no precision ceiling and
  no rebalance job** — a key can always be generated between two keys. This is
  the ordering scheme ratified in **ADR-0009** (supersedes the float scheme of
  ADR-0007); new issues **append** to the end of their column
  (`generateKeyBetween(lastRank, null)`, not `Date.now()`).
- BR-9 (one issue card): the board, the backlog, sprint sections and the
  project's issue list all read the same card (`issueCardSelect`,
  `toIssueCardDto`; `IssueCard` in the API doc). It carries the project's own
  status name, the due date and whether it is overdue, the epic's key and
  title, subtask progress (done of total), open blockers, labels and
  components. A field added to the card reaches all four at once. Overdue is
  decided on the server, once per request (definition: `12_Metrics`).

- BR-10 (the project's Issues page, Stitch 06/06b/06c): the list is grouped
  by the project's **own workflow statuses**, in workflow order — never a
  fixed four (30_workflow BR-1). Each group:
  - shows its total under the current filters in its header;
  - pages on its own: 25 rows by default (25/50/100), keyset like every list
    (ADR-0040 §6), with "Showing 1–25 of N · Show 25 more · View all →" and
    the pages the cursor stack can reach;
  - starts collapsed when its category is Done, so finished work does not
    push open work off the screen;
  - "View all" narrows the page to that status.
  Filters (type, status, assignee, priority, labels, epic, sprint, blocked,
  due, search) and the sort (Rank by default, or updated, created, due,
  priority, key) live in the URL, so a filtered list can be shared and Back
  restores it. A column header row (Type · Key · Title · Status · Priority ·
  Assignee · Due) sits above the groups; no story-points column. Rows can be
  selected for bulk edit and bulk delete (23_bulk_edit BR-15) by anyone who can
  write; a viewer sees no checkboxes.
- BR-11 (create into a group): "Create issue" inside a group creates the issue
  in the project's default status and then moves it to the group's status
  through the normal transition (BR-5, 30_workflow), so the move is audited
  and cycle time stays honest. If the workflow does not allow that move, the
  issue stays in the default status and the person is told so.
- BR-12 (more fields at creation, Stitch 12): besides the fields above, a new
  issue may carry a **sprint**, **labels** and **components**, so nobody has to
  create an issue and then open it again to finish it.
  - Sprint: `null` (the Backlog) or an `ACTIVE`/`PLANNED` sprint of the same
    project (07_sprint BR-5, BR-6). Setting one needs `MEMBER`/`LEAD`, which
    creating already needs (07_sprint BR-4).
  - Labels: live labels of the organization (17_labels BR-1). A label typed in
    the dialog that doesn't exist yet is created first through
    `POST /labels`, as anywhere else.
  - Components: live components of the project. As when they are added later
    (18_components BR-3), if no assignee is given, the first chosen component
    with an owner makes that owner the assignee.
  - Every id is checked before anything is written. The issue, its key, its
    sprint, labels and components are then written in **one transaction**:
    saved together or not at all, so a bad id never leaves a half-made issue
    or a used-up key. Custom field values are still written just after
    (ADR-0042), as before.
  - Status is not chosen at creation: a new issue starts in the project's
    default status, and BR-11 moves it when it is created inside a group.
  - Story points are not set at creation in the app (founder decision
    2026-12-14, 08_Implementation_Plan §8). The API still accepts them.

## Database

`Issue`, `Label`, `IssueLabel` — `docs/03_Database/01_Database_Design.md §2.7-2.9`.

## API

`GET/POST /projects/{projectId}/issues` (the GET takes the full issue filter,
`statusId`, `sort` and returns per-status totals — BR-10; the POST takes
`sprintId`, `labelIds` and `componentIds` — BR-12),
`GET/PATCH/DELETE /issues/{issueId}`, `POST /issues/bulk/delete`
(23_bulk_edit BR-15),
`POST /issues/{issueId}/transition`, `PATCH /issues/{issueId}/rank` —
`docs/04_API/openapi.yaml`.

## UI

Issue detail as a slide-over panel (screen #5 in
`docs/05_UI/02_Screens_and_Information_Architecture.md`) with an "expand to
full page" option for permalinks. Create-issue is a modal reachable from
Board, Backlog, and the project header. Status changes in the panel use
the same transition rules as drag-and-drop on the Board (single source of
truth: `POST /issues/{id}/transition`).

**The description is edited in place**, not only through the Edit dialog: an
empty one renders as an "Add a description" control, a filled one is
click-to-edit, ⌘↵ saves and Esc cancels. Version-checked like every other edit
(ADR-0011), so a description written over a stale read is refused rather than
overwriting someone else's. It was previously a static paragraph reading "No
description." whose only editor lived in a modal in the rail — it worked, but
nothing on the page said so, which made an editable field look like a dead end
(backlog UI-11).

**Project Issues page (v1.1, Stitch 06, 06b, 06c):** project header (key
tile, name, star, description and lead, member stack, "Create issue"),
underline tabs, a row of filter pills with Group and Sort on the right, then
one card holding the column header row and the status groups (BR-10). Rows are
44px: checkbox, type icon, key, title, then Blocked-by, label, epic and subtask
chips; on the right status, priority, assignee and due date (red when
overdue). Selecting rows raises the floating bulk bar (06b). When filters match
nothing the card shows "No issues match these filters" with Clear filters
(06c); a project with no issues at all offers Create issue instead.

**Create issue dialog (v1.2, Stitch 12, 12b, 12c):** a 680px dialog opened from
the project header, a group's "Create issue" row, the top bar's "+ Create" and
the `C` key. Project (prefilled from the page; any project where the person is
a member or lead), Type as four segments (Epic, Story, Task, Bug; subtasks are
made from their parent), Title with a 200 counter, Description with a small
Markdown toolbar (bold, italic, code, link, list), Priority, Assignee with
"Assign to me" (members only), Epic (hidden for an epic), Due date and the
Hours/Minutes estimate (leads; others see it locked with the reason). "More
fields" folds Sprint, Components and Labels (BR-12) and counts what is set.
The project's custom fields follow under "Project fields", required ones
starred. A failed check lists every problem at the top and marks each field
(12b). The footer has "Create another", "Creates in {default status}" and ⌘↵.
After creating, a toast "KEY created · View issue" (12c); with Create another
on, the dialog stays open, keeps everything but Title and Description, and
focuses Title.

## Acceptance Criteria

- Given a project with `issueKeyCounter = 5`, when a new issue is created,
  then it receives key `<key>-6` and the counter becomes `6`, atomically.
- Given an issue in `TODO`, when a transition to `DONE` is attempted
  directly, then the API returns `422` and the UI shows why (must go
  through In Progress / In Review).
- Given an assignee who is not a member of the issue's project, when an
  update tries to set them as assignee, then the request is rejected.
- Given two issues with adjacent `rank` keys, when a third issue is inserted
  between them, then a new key strictly between the two is generated and the
  row is written without any column rebalance.
- Given a project whose workflow has five statuses, when its Issues page opens,
  then it shows five groups in workflow order, each header with its own total,
  and the Done group collapsed.
- Given a group of 60 issues, when "Show 25 more" is pressed, then rows 26–50
  are added under the first 25 and the footer reads "Showing 1–50 of 60".
- Given filters that match nothing, then the card reads "No issues match these
  filters", and Clear filters restores the full list.
- Given a create with a sprint, two labels and a component, then the issue is
  returned with all of them; given one label id that no longer exists, then
  the request fails with 404, no issue is created and the key counter is
  unchanged.
- Given a component with an owner and no assignee chosen, when an issue is
  created with that component, then the owner is its assignee.
- Given a completed sprint, when an issue is created in it, then the request
  fails and nothing is written.

## Validation

`CreateIssueInput`: `type` (enum, required), `title` (1–200 chars,
required), `description` (optional, sanitized on render, not on write —
raw Markdown source stored per `docs/03_Database/01_Database_Design.md §6`
open item), `priority` (enum, defaults `MEDIUM`), `storyPoints` (optional,
0–100 int), `sprintId` (optional, nullable), `labelIds` and `componentIds`
(optional, at most 50 each, duplicates ignored — BR-12). `UpdateIssueInput` mirrors the same field constraints,
all optional.

## Future Scope

- Subtasks (distinct from the Epic→Story/Task/Bug hierarchy).
- Custom fields per project/issue type.
- Configurable workflows (today: one fixed workflow, BR-5).
- Issue linking (`blocks` / `relates to` / `duplicates`).
