# Interaction audit — dead controls, wrong targets, wrong numbers

**Status:** v1.0 · **Owner:** Founding CTO · **Last Updated:** 2026-12-26

## Why this exists

The 28 Stitch screens were ported exactly (ADR-0067 onwards). A port copies
how a control *looks*; it does not guarantee the control *does* anything, goes
to the right place, or shows the right number. Arin reported many controls
that look clickable but lead nowhere, Home tabs that feel dead, and Home links
that all seem to open one story (VDP-889). This audit lists every such
control, the correction a mature tool (Jira, Asana, Linear, Tempo) would make,
and its fix status.

## How it was done (2026-12-26)

1. **Code review, six areas in parallel:** shell and Home; issues; planning
   views (Board, Backlog, Timeline, Calendar); numbers on Home, Reports,
   Dashboards and Workload, checked against `12_Metrics`; timesheets;
   projects, project settings, admin and developer. Every control was traced
   to its handler or link and to the target page's URL parser.
2. **Runtime checks** on a production build against a copy of the VERUS demo
   data, signed in as an org admin. A crawler clicked every visible
   clickable-looking element on 48 routes from a fresh page load and recorded
   whether anything happened (URL, content, overlay, state, request); WebKit
   and Chromium hit-tests on Home; Home tab timing and row targets.

### What the runtime checks showed about the two reports

- **Home tabs.** Locally, "Reported by me", "Mentioned" and the period pills
  change the list in ~130 ms. They are links that re-render the whole page
  on the server, with no pending state, so on a slow connection the old list
  stays up until every panel is recomputed and the click looks dead (H-2).
- **"Everything opens VDP-889".** Locally every Home row opens its own issue,
  in Chromium and in WebKit 26.5, and no Home link points at VDP-889. Two
  things can make a click land on the wrong issue and are fixed here: the
  My work rows use an invisible `::after` link layer anchored on a `<tr>`,
  which older Safari versions do not contain, so it can cover the page (H-1);
  and the issue page's ‹ › arrows walk the whole project when the page was
  not opened from a list, so "next" from a Home item goes to an unrelated
  story such as VDP-889 (I-1).

### Crawler result

2,430 controls clicked on 48 routes: 2,221 did something, 81 were skipped
as destructive (delete, archive, revoke, sign out), 101 did nothing visible,
21 changed only the URL, 6 could not be clicked. Of the 101, most are
correct behaviour the crawler cannot see: native selects, file and colour
pickers, date inputs, the current page number, the option already chosen,
"Today" when already on today. The real ones match findings below: rows on
the Issues workspace and on Workload › Projects do nothing when clicked
outside their title link (I-17, A-15). The 21 URL-only clicks were tabs over
data that was empty for every tab (no activity in the demo's last two
weeks). Five of the 6 unclickable controls are the Work flow chart's node links,
which a real pointer could not reach (A-18); the sixth is the issue title
while it was already being edited.

## Verdicts

DEAD — looks interactive, does nothing. WRONG-TARGET — goes somewhere other
than what it says. PARTIAL — works, but a mature tool would do more (usually
link to the filtered list behind a number). MISLEADING — the label promises
something else. CALC-WRONG — the number is wrong.

"Doc/API first" marks fixes that need a module-doc, metric or `openapi.yaml`
change before code (CLAUDE.md rule 2).

## Findings

### Shell and Home

| ID | Control | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| H-1 | My work rows | `home/components/sections/my-work-section.tsx` | WRONG-TARGET (older Safari) | Drop the `<tr>` overlay; key and title are real links and the row is a grid of links, as Attention and Activity already are | — |
| H-2 | My work / Activity tabs, period pills | `panel-tabs.tsx`, `home-header.tsx` | PARTIAL (feels dead) | Show a pending state the instant a tab is clicked (`useLinkStatus`), and keep the tab's own panel streaming | — |
| H-3 | My work "7+ open · 7 due this week" | `my-work-section.tsx` | CALC-WRONG | Real counts from the server per tab, not the length of the capped list | DTO `total` |
| H-4 | "Mentioned" tab rows | `home.service.ts` mentions | CALC-WRONG | Count and list issues (latest mention first), not mentions | — |
| H-5 | "View all" on Reported by me / Mentioned | `my-work-section.tsx` | PARTIAL (missing) | Link to `/issues?reporterId=…` / `?mentionedUserId=…` | `IssueFilter.reporterId`, `mentionedUserId` |
| H-6 | "View all" on Assigned | `my-work-section.tsx` | PARTIAL | Add `sort=DUE_DATE_ASC` so the list matches the panel | — |
| H-7 | Needs your attention "6+", 5 rows drawn | `home.service.ts`, `attention-section.tsx` | MISLEADING | Show the rows the cap implies; the pill says the real total | — |
| H-8 | Needs your attention "View all" | `attention-section.tsx` | WRONG-TARGET | Go to the Inbox (`/notifications`), where every kind of attention item lives | — |
| H-9 | Mention attention rows, Inbox/bell mention and comment rows | `attention/mention.source.ts`, `notification.service.ts` | PARTIAL | Open the comment permalink (`/issues/{i}/comments/{c}`) | — |
| H-10 | Upcoming · 14 days | `home.repository.ts` | CALC-WRONG | `dueDate >= start of today`; today's items were dropped | — |
| H-11 | Upcoming sprint-end rows | `home.service.ts` | WRONG-TARGET | Sprint end → Board; sprint start stays Backlog | — |
| H-12 | Workload by status footer, "N blocked" | `status-mix-section.tsx` | DEAD | Real links: open work (in this sprint) and `&blocked=true` | — |
| H-13 | Burn-up panel | `burn-up-section.tsx` | PARTIAL | "View report" link to the sprint's Reports page | — |
| H-14 | Completed KPI | `summary-section.tsx` | PARTIAL | Link to issues completed this week | `Issue.resolvedAt` + `completedFrom/To` (built 2026-12-27, ADR-0088) |
| H-15 | Approvals "Review details" | `approvals-card.tsx` | MISLEADING | Opens the queue, not only its first timesheet | — |
| H-16 | Breadcrumb after leaving an issue | `app-shell/breadcrumb.tsx` | WRONG | Project crumbs come back when the issue header unmounts | — |
| H-17 | Bell row for a deleted issue | `notification-bell.tsx` | PARTIAL | Disabled with "Issue deleted", like the Inbox | — |
| H-18 | My team rows | `teams/components/my-team-view.tsx` | MISLEADING | Row opens the person's open work; email is `mailto:` | — |
| H-19 | Profile → access rows | `profile/components/access-card.tsx` | PARTIAL | Whole row is the link | — |
| H-20 | Sign in "Forgot password?" / "Ask your admin" | `sign-in-form.tsx` | MISLEADING | Show the help inline instead of a toast styled as a link | — (an admin contact setting would be a doc change) |

### Issues

| ID | Control | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| I-1 | "672 of 1,300" and ‹ › | `detail/issue-page-header.tsx` | MISLEADING / WRONG-TARGET | Show position and arrows only when the page was opened from a list | — |
| I-2 | Subtasks "· 12h estimated in total" with no subtasks | `subtask-panel.tsx`, `issue.service.ts` | CALC-WRONG | Only with subtasks; say what it sums ("Σ 12h · this issue 4h + subtasks 8h") | — |
| I-3 | Σ, Activity, "Updated" after Edit estimate / Log time | `time-tracking-provider.tsx` | PARTIAL (stale) | Refresh the issue after estimate and work-log writes | — |
| I-4 | "Comments N" tab badge | `issue-tabs.tsx`, `comment.service.ts` | CALC-WRONG | All live comments incl. replies, and it updates after a post or delete | — |
| I-5 | "N% used · M% left" | `time-tracking/lib/summary.ts` | CALC-WRONG (edge) | Never 100% / 0% while time remains | — |
| I-6 | Story points | issue page, drawer | PARTIAL (invisible) | A Story points row (not on subtasks) | — |
| I-7 | Label / component chips | `issue-classification.tsx` | PARTIAL | Lead to the project list filtered by that label / component | — |
| I-8 | Activity tab | `activity-feed.tsx` | PARTIAL (stale) | Refetch when the issue changes | — |
| I-9 | "Watching · N" | `watch-button.tsx` | MISLEADING | Skeleton while loading; refetch after a comment | — |
| I-10 | Epic "Child issues" | `epic-children.tsx`, drawer | PARTIAL | Add child issue, done/total bar, and the section in the drawer | — |
| I-11 | Linked issue status pill | `link-panel.tsx` | MISLEADING | Workflow status name, not category | `IssueLinkDto.workflowStatus` |
| I-12 | Attachment tile | `attachments-section.tsx` | PARTIAL | Tile opens a preview; image thumbnails; undo on delete | `GET /attachments/{id}/preview`, `AttachmentDto.previewKind/previewUrl`, 09_attachments BR-8–BR-11, ADR-0089 (UX-18) |
| I-13 | Comment timestamp | `comment-row.tsx` | PARTIAL | Timestamp is the permalink; "Copy link" | — |
| I-14 | Drawer "N commits · latest 2h" | `development-panel.tsx` | WRONG-TARGET | Count opens the Development tab; SHA keeps the external link | — |
| I-15 | Drawer subtask / link rows | `subtask-panel.tsx`, `link-panel.tsx` | PARTIAL | Stay in the drawer for same-project issues | — |
| I-16 | /issues after a new `/issues?…` URL | `saved-views/components/issue-workspace.tsx` | WRONG-TARGET | Re-key the workspace on the query string; sidebar "Issues", ⌘K "Search issues", people results all kept the old filter | — |
| I-17 | /issues table row | `saved-views/components/issue-table.tsx` | PARTIAL | Whole row opens the issue; key is a link | — |
| I-18 | Bulk "Set status" / "Set assignee" | `bulk-action-bar.tsx` | PARTIAL | Disabled with a reason across projects; full people picker | — |
| I-19 | Chips "One sprint / epic / team" | `workspace-filter-row.tsx` | MISLEADING | Show the names | — |
| I-20 | `?view=X&teamId=…` | `app/(app)/issues/page.tsx` | WRONG-TARGET | `teamId` counts as a filter | — |
| I-21 | Reporter row | details card | PARTIAL | Editable by a lead | PATCH `reporterId` |

### Planning views

| ID | Control | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| P-1 | Timeline bar click (viewer, rolled-up epic) | `timeline-bar.tsx` | DEAD | Open the issue on click; gate only the drag | — |
| P-2 | Calendar bar click (viewer) | `calendar-grid.tsx`, `use-day-drag.ts` | DEAD | Same | — |
| P-3 | Calendar bar Enter / Space | `calendar-grid.tsx` | DEAD | Opens the issue | — |
| P-4 | Calendar unscheduled row (viewer, keyboard) | `unscheduled-panel.tsx` | DEAD | Key and title open the issue | — |
| P-5 | Timeline unscheduled tray row | `unscheduled-tray.tsx` | DEAD | Key and title open the issue | — |
| P-6 | Timeline banner "Clear filters" | `timeline-view.tsx` | WRONG-TARGET | Also cleared "Open only", making truncation worse; offer Add filter / Open in Issues | — |
| P-7 | Backlog "+ Create issue" in an epic group | `sprint-planning-view.tsx` | WRONG-TARGET | Preset the group's epic | — |
| P-8 | Completed sprint "n of n done" | `backlog-card.tsx` | MISLEADING | "X completed" (open issues were moved out at close) | — |
| P-9 | Completed sprint name | `backlog-card.tsx` | PARTIAL | Link to that sprint's report | — |
| P-10 | Sprint header progress | `sprint-card.tsx` | PARTIAL | Points next to issue counts | — |
| P-11 | Sprint "View all →" | `sprint-planning-view.tsx` | PARTIAL | Carry the filter; exclude subtasks so totals match | — |
| P-12 | Board lane count with a Status filter | `board-lane.tsx` | MISLEADING | Count only the visible status | — |
| P-13 | Board card body | `board-card.tsx` | PARTIAL | Whole card opens the drawer | — |
| P-14 | Board "Blocked by N" chip | `board-card.tsx` | PARTIAL | Opens the issue at its Linked issues, where the N blockers are | — |
| P-15 | Timeline / Calendar issue clicks | `timeline-view.tsx`, `calendar-view.tsx` | PARTIAL | Open the drawer, like Board and Backlog | — |
| P-16 | Timeline / Calendar view state | same | PARTIAL | Filters, zoom, mode and month in the URL | — |
| P-17 | Timeline "the 200 due soonest" | `timeline.service.ts` | CALC-WRONG (edge) | Cut by due date, then sort by start | — |
| P-18 | Unscheduled "View all N →" | tray, panel | MISLEADING | "Show all {loaded}", plus Open in Issues when more exist | — |
| P-19 | Timeline "This week" | `unscheduled-tray.tsx` | CALC-WRONG | Keep an existing start; due = end of this week | — |
| P-20 | Today marker / Today / today cell | `shared/lib/day.ts` | CALC-WRONG | Local date, not UTC date | — |
| P-21 | "N scheduling conflicts" pill | `timeline-view.tsx` | PARTIAL | Steps through the conflicting bars | — |
| P-22 | Project header member avatars | `project-header.tsx` | PARTIAL | Open Settings › Members | — |

### Numbers: Home, Reports, Dashboards, Workload

| ID | Number / control | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| A-1 | "VDP Sprint 4 · ended 132 days ago" with "· Active sprint" | `home-display.ts`, `burn-up-section.tsx` | MISLEADING | An active sprint past its end is **overdue**: "overdue by 132 days" and "· Active · past end date" | 02_home BR-19 |
| A-2 | Burn-up / Reports burndown on an overdue active sprint | `reports/lib/burndown.ts` | CALC-WRONG | Days run to today while the sprint is active; ideal still ends at the planned end; "% complete" as of today | 12_Metrics §6 |
| A-3 | "Bugs 16 · Stories 39 · Tasks 27" | `burn-up-section.tsx` | MISLEADING | These are points: say "pts" | — |
| A-4 | "▼ 196 vs VDP Sprint 3" | `home-display.ts` | MISLEADING | Compare % of scope at the same day | 02_home |
| A-5 | "Due this week 45 · 45 overdue" | `home-period.ts`, `home.repository.ts` | MISLEADING | Jira's due-this-week is Mon–Sun and open; overdue is its own figure ("+45 overdue") | 12_Metrics "Due this week" |
| A-6 | My week "9h / 6h target" | `my-week-card.tsx` | MISLEADING | "Expected 6h this week" (the code reads the period's expected time correctly; 6h comes from the org/leave/frozen figure) | — |
| A-7 | My week today highlight, bar scale | `my-week-section.tsx` | PARTIAL | Today in the timesheet time zone; bars scaled to the org's working day | — |
| A-8 | Open issues link for an admin | `summary-section.tsx` | MISLEADING | The list is scoped to the same projects as the count | — |
| A-9 | Reports velocity ⋯ "Open done issues" | `report-charts.tsx` | WRONG-TARGET | Per-bar link to that sprint's done issues | — |
| A-10 | Reports cycle time | `report.repository.ts`, `report-parts.tsx` | PARTIAL / MISLEADING | Median beside the mean; honest empty reason; honest ⋯ label | — |
| A-11 | Reports status legend | `report-charts.tsx` | PARTIAL | Legend rows open that status | — |
| A-12 | Dashboards breakdown bars | `widget-card.tsx` | PARTIAL | Each slice opens its filtered list ("Other" excepted) | — |
| A-13 | Dashboards "SUBTASK" label | `dashboard.service.ts` | MISLEADING | "Subtask" | — |
| A-14 | Dashboards list widget total, ⋯ for viewers | `widget-card.tsx` | PARTIAL | "10 of 87 · View all" for everyone | — |
| A-15 | Workload project row | `project-balance-*.tsx` | WRONG-TARGET | `openOnly=true&teamId=` (what the row counts) | — |
| A-16 | Workload current-week % | `workload.service.ts` | MISLEADING | Divide by the working days left this week | 12_Metrics §2 |
| A-17 | Charts have no click-through | `shared/components/charts/chart-canvas.tsx` | PARTIAL | One `onSelect → href` on the shared chart | — |
| A-18 | Work flow node links ("Bug: 270 issues… Open them.") | `reports/components/work-flow-card.tsx` | DEAD (unreachable) | A pointer click times out on the node link; make it receive the pointer | — |

### Timesheets

| ID | Control / number | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| T-1 | Logged / expected, three definitions | `timesheet-week.ts`, `time-report.service.ts`, team service | CALC-WRONG | One function; "expected this week" and "expected to date" labelled | 36 BR-8 |
| T-2 | "Edit timesheet" (always disabled) | `my-timesheet.tsx` | DEAD + MISLEADING | Tooltip says "Approved" on approved weeks; SUBMITTED offers Recall | Recall: 37 BR-25 + API |
| T-3 | Edit line dialog has no Client | `timesheet-dialogs.tsx` | PARTIAL | Client picker (the API already accepts it) | — |
| T-4 | Add activity: Client only when required | `add-row-dialog.tsx` | PARTIAL | Optional Client whenever the org has clients (37 BR-22) | — |
| T-5 | Multi-log cell | `timesheet-cell.tsx` | PARTIAL | List the logs; link issue rows | logs per cell |
| T-6 | Overtime chip shows the day total | `timesheet-grid.tsx` | MISLEADING | "+1h" over the threshold | — |
| T-7 | Issue key/title in a grid row | `timesheet-grid.tsx` | PARTIAL | Link to the issue | row `projectId` |
| T-8 | Pinned rows' billable before the week exists | `timesheet-week.ts` | CALC-WRONG | Per-row billable rule | — |
| T-9 | Review breadcrumb | `timesheet-parts.tsx` | DEAD | Links back to Approvals / Team | — |
| T-10 | Project approver tiles | `timesheet-week.ts` | MISLEADING | Expected hidden or "your projects only" | — |
| T-11 | Approvals "Late" / "Resubmitted" tiles | `approvals-inbox.tsx` | PARTIAL | Filter tiles | filter params |
| T-12 | Approvals week label | `approvals-inbox.tsx` | CALC-WRONG (edge) | Server's `periodLabel` | — |
| T-13 | Waiting/Decided switch | `approvals-inbox.tsx` | PARTIAL | Keep week and person | — |
| T-14 | Team "N overdue" vs Overdue chips | `team-week.ts` | CALC-WRONG | One rule | — |
| T-15 | Team coral day cells | `team-week-view.tsx` | CALC-WRONG | Policy overtime threshold | — |
| T-16 | Team expected per person | team service | CALC-WRONG (edge) | Frozen value when submitted | — |
| T-17 | Team weekend shading, ‹ › | `team-week-view.tsx` | CALC-WRONG (edge) | By weekday; step by period | — |
| T-18 | Reports expected with a project/activity/client filter | `time-reports-view.tsx` | MISLEADING | "—" (not meaningful with a filter) | — |
| T-19 | Reports person drill-down drops filters | `time-reports-view.tsx` | MISLEADING | Keep filters | items endpoint params |
| T-20 | Drill-down work item rows | `time-reports-view.tsx` | PARTIAL | Link to the issue | `projectId` |
| T-21 | Drill-down weeks row | `time-reports-view.tsx` | PARTIAL | Whole row clickable | — |
| T-22 | Admin activities hours, name | `activities-admin.tsx` | PARTIAL | Hours open Reports filtered; name opens the editor | — |
| T-23 | Admin clients / policy page-size dropdown | `clients-admin.tsx`, `policy-admin.tsx` | DEAD | Hide a one-option size picker | — |
| T-24 | Policy "Undo" failure | `policy-admin.tsx` | PARTIAL | Toast on failure | — |

### Projects, settings, admin, developer

| ID | Control / number | Where | Verdict | Correction | Doc/API first |
|---|---|---|---|---|---|
| S-1 | Settings nav count pills | `settings/layout.tsx` + managers | CALC-WRONG (stale) | Refresh after create / delete / enable | — |
| S-2 | Delete label / component | `labels-manager.tsx`, `components-manager.tsx` | PARTIAL | Confirm, naming that it leaves every issue | — |
| S-3 | Status issue count | `status-manager.tsx` | PARTIAL | Links to the list filtered by that status | — |
| S-4 | Label chip, component name | managers | PARTIAL | Link to the filtered list | — |
| S-5 | "Fields are defined in Admin → Custom fields." | `project-custom-fields.tsx` | MISLEADING | A link for admins | — |
| S-6 | Automation last-run pill | `automations-manager.tsx`, `run-log.tsx` | PARTIAL | Opens the run log for that rule | — |
| S-7 | Automations example rule | `automations-manager.tsx` | MISLEADING | "Start from this example" | — |
| S-8 | Projects list Open issues / Active sprint cells | `projects-table.tsx` | PARTIAL | Open issues → open list; sprint → Board | — |
| S-9 | Audit log rows | `audit-log-view.tsx` | DEAD (no way to the thing) | Each row links to what it describes | `entity.href` on AuditLogEntryDto |
| S-10 | Audit log "Who" | `audit-log-view.tsx` | PARTIAL | Actor filter; click an actor to apply it | `actorId` query param |
| S-11 | Custom fields "Used in N" | `custom-field.repository.ts` | CALC-WRONG | Exclude deleted projects | — |
| S-12 | Custom fields name, tiles, search | `custom-fields-admin.tsx` | PARTIAL | Name opens the editor; search box | — |
| S-13 | Code connection edit | `code-connections-admin.tsx` | PARTIAL | Edit name and host (API accepts it) | — |
| S-14 | Make admin / Deactivate | `users-view.tsx` | PARTIAL | Confirm | — |
| S-15 | "Invited" pill vs Status filter | `users-view.tsx` | PARTIAL | "Invited" status option | `status=invited` |
| S-16 | Teams parent name, member count | `teams-view.tsx` | PARTIAL | Open that team / its members | — |
| S-17 | Developer "Active tokens", expired tokens | `developer-display.ts`, `api-token.repository.ts` | CALC-WRONG | Expired tokens are not active, not counted, no Revoke | — |
| S-18 | Revoke token, delete webhook | `token-list.tsx`, `webhook-list.tsx` | PARTIAL | Confirm | — |
| S-19 | Webhook row actions | `webhook-list.tsx` | PARTIAL | Edit (API accepts url and events) | Redeliver: API |

## Systemic causes

1. **Look without behaviour.** Text styled as a link, rows that highlight on
   hover, chips and pills with no target — carried over from Stitch.
2. **Counts from capped lists** ("7+", "6+", "7 due") instead of server
   counts; counts that ignore lifecycle (expired tokens, deleted projects).
3. **Drill-downs to a wider set than the number counted**, or none at all,
   where Jira links every number to exactly its list.
4. **Props copied into state without a key**, so a new URL or a write does
   not reach the screen (Issues workspace, time tracking, comments badge).
5. **Definitions that disagree**: expected time three ways, "due this week"
   including overdue, an active sprint past its end called "ended".
6. **Dates in UTC where the user's day matters** (today markers, Upcoming).
7. **Click tied to drag**, so read-only users cannot open issues on Timeline
   and Calendar.
8. **Tests ran Chromium only**, so a WebKit layout difference could not show.

## Decisions (Arin, 2026-12-26)

1. **Due this week** (A-5): open issues due Monday to Sunday of the current
   week. Overdue is its own figure beside it ("+45 overdue"), with its own
   link. 12_Metrics changes to match.
2. **Active sprint past its end date** (A-1, A-2): called "overdue by N
   days". Burn-up and burndown keep counting to today until the sprint is
   completed; the ideal line still ends on the planned end date.
3. **Recall** (T-2): the person who submitted a week can withdraw it until
   it is approved, edit it and submit again. New recall endpoint and a
   timesheet rule; an approved week only says "Approved".
4. **Expected time** (T-1): one shared calculation everywhere, showing the
   week's expected time with "expected to date" beside it, frozen at submit
   for a submitted week.

## Fix order

Fixes land area by area, each with tests, after a full suite run twice.
Wrong numbers and dead controls first; then drill-down links; then the
PARTIAL improvements. Items marked "Doc/API first" get their doc and
`openapi.yaml` change in the same change, and are listed in the commit.
Status per item is tracked in the table below as fixes land.

## Fix status

| Batch | Items | Status |
|---|---|---|
| 1 — Home and shell | H-1…H-20, A-1…A-8 | Fixed 2026-12-26 (UX-13); H-9 for the Inbox and bell fixed 2026-12-26 too (UX-14, `notifications.commentId`, ADR-0086); except H-14 (fixed 2026-12-27 in UX-15: `Issue.resolvedAt`, ADR-0088; the card opens `/issues?assigneeId=me&completedFrom=…&completedTo=…`, the same days and projects as the count, which now reads the resolution date, 12_Metrics §11) and A-6/A-7 (UX-16, moved to batch 5 with T-1) |
| 2 — Issues | I-1…I-21 | Fixed 2026-12-26 (UX-17). I-12 fixed 2026-12-27 (UX-18, ADR-0089): a tile opens a viewer (images and PDFs inline, others "No preview" + Download, ← / → between files), image thumbnails, and Undo on delete. I-21 fixed 2026-12-27 (UX-19): a project lead changes the reporter from the Details card or the drawer through `reporterId` on the issue PATCH (04_issues BR-16). Notes: I-1 keeps the arrows when the page wasn't opened from a list, since 04_issues BR-14 (founder decision 2026-12-15) has them walk the project's list then; the position now links to that list and names it. Found while fixing I-13: Home's mention link for a reply went to a thread page that 404s for replies; it now opens the root's thread at the reply. |
| 3 — Planning views | P-1…P-22 | Fixed 2026-12-26 (UX-20). Notes: P-14 — the chip carries a count of open blockers, not a key, so it opens the issue at its Linked issues (`#linked-issues`) rather than one blocker. P-17 restores 28_timeline BR-10 as written; the code had drifted to cutting by start. P-6 now links to the Issues list sorted by due date instead of offering a weaker "Clear filters". |
| 4 — Reports, Dashboards, Workload | A-9…A-18 | Fixed 2026-12-26 (UX-21). Notes: A-10 — the list has no done-date filter (UX-15), so cycle time's ⋯ now says it opens *all* done issues rather than pretending to be the sample. A-16 changes a number on purpose: the current week's % is of the working days left, so a Thursday with 40 h due Friday reads 250%, not 100% (21_workload BR-13a). A-17 is the shared chart's `onSelect` (05_UI/03 rule 11), used by velocity and the status donut; keyboard users get the same links in the legend or ⋯. Found while fixing A-9: `openapi.yaml`'s VelocityReport described fields the API never returned; it now matches. |
| 5 — Timesheets | T-1…T-24, A-6/A-7 | Fixed 2026-12-26 (UX-22; UX-16 closed). Recall notification to approvers added 2026-12-26 (`TIMESHEET_RECALLED`, ADR-0086) |
| 6 — Settings, admin, developer | S-1…S-19 | Fixed 2026-12-26 (UX-23). Webhook Redeliver deferred (API-10: needs an endpoint); actor-filter index deferred (PERF-24). Both done 2026-12-27 (API-10: 33_public_api BR-16, ADR-0087; PERF-24: migration `20261227110000_audit_log_actor_index`). Notes: found while fixing S-9 — the audit log's name read includes deleted rows on purpose (names outlive what they describe), so links are built only from live rows, or a deleted issue's row would open a 404. S-17 also fixes the server: the 20-token cap no longer counts expired tokens. |
