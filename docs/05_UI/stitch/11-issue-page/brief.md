# Screen 11 — Issue full page (brief)

Route: `/projects/:projectId/issues/:issueId` (existing page; drawer 10 "open full page" lands here). Same data as drawer 10 (PL-142) so both read as one product.

## Design
- 64px rail + page. Top row: breadcrumb "Projects / Platform / SSO revamp / PL-142"; right: prev/next issue arrows ("3 of 1,248"), watch (eye + 4), copy link, ⋯ (convert to subtask, move, delete).
- Two columns: main 760px, right sidebar 320px (sticky look not used — static).
- Main: type icon + title 28/600 (inline-editable look), description, Subtasks 2/5 table (headers TYPE · KEY · TITLE · STATUS · ASSIGNEE), Linked issues (Blocked by / Relates to), Development, Attachments.
- Below: tab strip Comments 6 · Activity · Time (Comments active here) — same content model as 10b/10d/10c; comments paged "Showing 3 of 6 threads".
- Sidebar card "Details": Status dropdown (only legal next statuses), Assignee, Reporter, Priority, Sprint, Epic, Labels, Components, Start, Due, Environment (custom field). Card "Time tracking": 8h / 6h 30m / 1h 30m bar + "Log time". Card meta: Created, Updated.
- No story points. No header-row action buttons in lists.

## Checks before showing
Every tab/button has a designed destination (tabs = 10b/10d/10c content); all numbers add up (subtasks 2 of 5 Done = 40%; time 6h30 of 8h = 81%); status shown = In Progress everywhere; board background not used here.

## Growth rule (added 2026-11-19, user feedback)
Every section on the issue page that can grow is bounded and has a "View all N →" route:
- Development: panel shows counts per group (Merge requests · Branches · Commits); at most 2 MRs, 1 branch, 3 latest commits; "View all development →" opens **11b** `/projects/:id/issues/:issueId/development` (tabs MRs/Branches/Commits, table TITLE · REPOSITORY · AUTHOR · PIPELINE · STATE · UPDATED, search, paging 10/page).
- Subtasks: max 5 rows + "View all N subtasks →" (goes to Issues list filtered by parent).
- Linked issues: max 5 + "View all N".
- Attachments: max 4 tiles + "View all N files".
- Comments: already paged ("Show older comments").
Real data (module 34): CodeLink kind BRANCH/COMMIT/MERGE_REQUEST, title, url, state OPEN/MERGED/CLOSED (branch/commit NONE), authorName, repository, pipelineStatus, occurredAt, provider GITLAB/GITHUB.
Backend gap: `GET /api/issues/{issueId}/code-links` returns all links with no paging; the current development-panel.tsx renders every link. Needs limit/cursor + per-kind counts.
Sample counts for PL-142: 2 MRs (!482 open, !476 closed), 2 branches, 12 commits. Drawer 10 summary must use the same counts at build time.

## Backend additions (decided 2026-11-19)
New APIs on top of the existing backend (existing GET /code-links stays):
- `GET /api/issues/{issueId}/code-links/summary` — counts per kind + top-N (2 MRs, 1 branch, 3 latest commits). Used by drawer 10 and page 11.
- `GET /api/issues/{issueId}/code-links?kind=MERGE_REQUEST|BRANCH|COMMIT&q=&repository=&cursor=&limit=10` — paged list for 11b.
- New route `/projects/[projectId]/issues/[issueId]/development` (11b).
