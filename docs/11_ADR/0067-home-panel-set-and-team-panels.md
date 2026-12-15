# ADR-0067: Home's Stitch 02 panel set, and who sees the team panels (amends ADR-0057)

**Status:** Accepted (revised the same day after an adversarial review)
**Date:** 2026-12-16
**Deciders:** Founders (team-panel visibility decided in the build plan, `docs/05_UI/08_Implementation_Plan.md` §8 #1); the rest follows the approved Stitch 02 screen (v14)

## Context

ADR-0057 made Home a personal work dashboard with a closed set of nine panels
and three rules: the set is closed, numbers are personal, and nothing ships
without real data. The approved Stitch 02 screen (v14,
`docs/05_UI/stitch/02-home/final.png`, code in `code/02.html`) is now the
target, and it does not match that set:

- It **adds** a sprint burn-up, "My week" (my timesheet), a status donut, and
  three panels about other people: "Completed by assignee", "Team timesheets"
  and "Timesheet approvals".
- It **drops** Your focus, Quick actions, Continue working and the personal
  capacity Workload panel.
- It adds a **period switch** (This week · Sprint · 30 days) and a
  **Customize** button (module 9b, which gets its own ADR and migration).

Three of the new panels show other people's numbers. ADR-0057 rule 2 and
02_home BR-17 kept those off Home because only managers and admins may see
other people's load (Workload BR-8, ADR-0032). The founders decided (plan §8
#1) that **team panels show only to team managers and org admins**.

## Decision

### 1. The panel set (replaces ADR-0057's nine)

Home has a closed set of **twelve panels**, in Stitch order. A thirteenth
needs a new ADR; modules still reach Home through these panels, never with a
box of their own.

| # | Panel | Who sees it |
|---|---|---|
| 1 | **Summary**: open, due, in progress, blocked, completed | everyone |
| 2 | **Sprint burn-up** of my sprint | everyone (empty state without a sprint) |
| 3 | **My week**: my timesheet's current period | everyone whose organization has a timesheet policy |
| 4 | **My work**: Assigned / Reported / Mentioned | everyone |
| 5 | **Needs your attention** | everyone |
| 6 | **Workload by status**: my open work | everyone |
| 7 | **Completed by assignee** in my sprint | **team managers and org admins** (§2) |
| 8 | **Team timesheets** | **team managers** (§2) |
| 9 | **Projects** | everyone |
| 10 | **Upcoming · 14 days** | everyone |
| 11 | **Recent activity** | everyone |
| 12 | **Timesheet approvals** waiting for me | anyone holding a slot they can decide now (§5) |

Dropped from ADR-0057, with where the job goes:

| Dropped | Where it goes |
|---|---|
| Your focus | My work is already ordered by due date, then priority. Overdue work becomes an attention source (§4) |
| Continue working | Removed; `RecentItem` still feeds Projects. A sidebar "Recently viewed" stays in the backlog (HOME-12) |
| Quick actions (HOME-9) | Never built; the top bar's Create covers the main action |
| Personal capacity Workload | Stays on the Workload page; Home shows open work by status instead |

### 2. Who sees the team panels

The rule is Workload's (BR-8), so Home never shows a person's numbers to
someone the Workload page would not show them to:

- A **team manager** manages at least one team, directly or through a parent
  team (ADR-0032, `TeamService.managesAnyTeam`). They see the people
  `getManagedUserIds` returns.
- An **org admin** here is an admin holding `MANAGE_TEAMS`. That is the
  capability Workload checks before showing everyone, and they see everyone.
- **Completed by assignee** (panel 7) is built for both. Its bars cover only
  the people the viewer may see: the viewer, plus managed people for a
  manager, and everyone in the sprint for a `MANAGE_TEAMS` admin. The
  footer's sprint total covers the whole sprint, because Reports already
  shows that number to every member.
- **Team timesheets** (panel 8) is built for team managers only. It covers
  the people they manage, excluding themselves. A manager whose teams are
  empty sees an empty state. An admin who manages no team doesn't get the
  panel, because there is no team to show.
- The **service** decides. For anyone else the panel is never computed and
  the response carries no field for it: hiding it in the browser would still
  ship the numbers. A saved layout (9b) is filtered by the same service check,
  so it can hide a panel but never reveal one.

### 3. My sprint, the period switch and dates

- **Days are UTC days** everywhere on Home, as in 12_Metrics, the Timeline
  and the Calendar.
- **My sprint** is the ACTIVE sprint with both dates set, in my member
  projects, holding the most issues assigned to me (open ones first, then
  any). Ties go to the latest start. If no such sprint exists, I have no
  sprint: the burn-up shows an empty state, the "Sprint" option is disabled,
  and panel 7 shows its own empty state. A sprint where I have no issues is
  never picked for me.
- The **header line** reads "Friday, 13 Nov · Sprint 24, day 7 of 15".
  - Days are calendar days, the same days as the Reports burndown, so Home and
    Reports number a sprint the same way. Stitch's "of 10" counts working days.
  - Past its end date the line reads "Sprint 24 · ended 2 days ago" and the
    burn-up stops at the end.
- The **period** lives in the URL (`period=week|sprint|30d`, default `week`).
  It changes the Summary cards and the donut:

  | | This week | Sprint | 30 days |
  |---|---|---|---|
  | Due | due this Monday–Sunday, or overdue (12_Metrics "Due this week") | due by my sprint's end, or overdue | due in the next 30 days, or overdue |
  | Completed | since Monday | since my sprint started, across all my projects | last 30 days |
  | Compared with | last week, Monday to the same weekday | the same number of days before my sprint started | the 30 days before |
  | Workload by status | all my open work | my open work in my sprint | all my open work |

  "This week" is the shared 12_Metrics definition, so the Due card links to
  `due=THIS_WEEK` on the Issues page and both show the same number (closes
  HOME-10). Every card links to the issue list filtered the same way where a
  filter exists (BR-9).
- **Timesheet panels ignore the switch.** My week and Team timesheets always
  show the timesheet policy's period containing today, because a timesheet
  week is what gets submitted and approved.

### 4. Every element is real data, or left out (ADR-0057 rule 3 stands)

- **Summary cards.** Each card has a real second line:
  - Open: "across N projects".
  - Due: "N overdue".
  - In progress: "+N in review".
  - Blocked: "waiting on others".
  - Completed: "+N vs last week", from the same audit read over the earlier
    window.

  Only Completed has a sparkline: completions per day across the window. The
  others have no history, so they have no sparkline and no arrow.
- **Burn-up.** The Reports burndown, turned over: completed equals scope minus
  remaining, per day. It uses Reports' rules unchanged (12_Metrics §6): the
  sprint's issues as they are now, a flat scope (membership is not audited),
  and the same unit fallback.
  - Unit: points, or issues when nothing in the sprint is sized. The axis and
    labels say which.
  - The same honesty counters, shown as small chips: "N unsized" and "N Done
    without a recorded transition".
  - The previous completed sprint of the same project is drawn by day number,
    with "+N vs Sprint 23" at today's day number. That sprint's numbers have
    the same caveat (the issues in it now), and its tooltip says so. Without a
    previous sprint, both are left out.
  - The strip under the chart splits completed work by issue type, in the
    type colours, not Stitch's.
- **My week.**
  - Hours per day, with the target from 37_timesheets BR-13.
  - Billable and non-billable totals.
  - The status ("Draft · due Fri").
  - Submit, which calls the existing submit endpoint with the week's version
    and shows only while the week can be submitted.
- **Attention** gains three `AttentionSource`s:
  - *Blocked*: an open `BLOCKS` link onto my open issue, created in the last
    14 days.
  - *Overdue*: my open issues past due.
  - *Mentioned*: a `CommentMention` of me in the last 14 days.

  The live kinds are ASSIGNED, UPDATED, MENTION, BLOCKED and OVERDUE.
  REVIEW_REQUEST and APPROVAL stay reserved: review requests are not stored,
  and approvals have their own panel. "Dismiss all" is left out because
  dismissing is not stored (UI-31).
- **Workload by status.** My open work only, split into To do, In progress
  and In review, with "N blocked" as a note because blocked cuts across all
  three. Stitch's sample included Done and its rows didn't add up (151 against
  134).
- **Completed by assignee.**
  - The burn-up's own count, by current assignee: issues in the sprint that
    are Done on the last drawn day, by the same replay. The whole sprint's
    bars would therefore add up to the burn-up's completed number.
  - The bars show the people §2 allows, at most 6, with the viewer marked
    "You".
  - The footer gives the whole sprint's total in the burn-up's unit.
  - "92% on-track" is left out because it has no definition.
- **Team timesheets.**
  - For each managed person: logged against expected minutes for their
    current period. Expected is 37_timesheets BR-13, and a person without a
    policy period is left out.
  - Sorted by expected minus logged, furthest behind first. Overtime shows in
    red, as Stitch draws it.
  - At most 8 people, with a "+N more" count and the team total of logged and
    expected.
  - "Manage" is left out until the approver's screen exists.
- **Left out entirely:**
  - Trend arrows with no history.
  - "Sync calendar" and meetings.
  - "Dismiss all".
  - "View audit log" for anyone without access to the audit log.

### 5. Timesheet approvals: one rule, one decision path

- **One predicate.** The rule for who can decide a slot now (`actionableSlots`,
  ADR-0059 §6.3) becomes a pure function. It takes the round's slots, the
  owner, the actor, the org's admin ids and the approval mode. The approve
  endpoint, the return endpoint and the queue all call it, so the rule exists
  once.
- **The queue** (`GET /api/timesheets/approvals`) uses two reads, never one
  per sheet:
  1. SUBMITTED sheets in the org that have a PENDING slot in their current
     round held by me, or, for an admin, held by an admin as a stand-in.
  2. Those sheets' current-round slots.

  Each sheet is then filtered with the predicate. Newest submission first. A
  row gives the owner, the period, the round and the **minutes I may see**:
  the whole week for a REPORTING or FUNCTIONAL approver and for an admin
  stand-in, and only my projects' lines for a PROJECT-only approver
  (37_timesheets BR-31; the same rule as `weekForViewer`). Home loads up to 50
  rows and shows 5.
- **One decision path.** `decideApproval(actor, timesheetId, round)` does the
  following in one transaction:
  1. Checks the sheet is still SUBMITTED in that round.
  2. Re-runs the predicate.
  3. Approves my slots.
  4. If every slot is now decided, approves the sheet under its version check.

  It returns a small result. Audit rows and notifications are written after
  the commit, and only for what committed. The existing approve endpoint uses
  it too: today it marks the slots APPROVED before its version check, so a
  conflict leaves the sheet half-decided. This fixes that.
- **Bulk approve** (`POST /api/timesheets/approvals/approve`):
  - It takes `{ items: [{ timesheetId, round }] }`, 1–50 items. Zod rejects
    duplicate ids.
  - The client sends the rows it loaded, each with the round it saw, so a
    sheet that was returned and resubmitted (a new round) is never approved
    unseen.
  - Items run one after another through `decideApproval`.
  - Each item gets an `outcome`: `APPROVED` (the sheet is approved),
    `SLOT_APPROVED` (my part is done and others still have to decide),
    `CONFLICT` (it changed: another round, already decided, or not my turn)
    or `NOT_FOUND` (it doesn't exist or isn't mine to see; the two read the
    same).
  - One failure never stops the rest.
- **On Home**, "Approve all (n)" opens a confirmation naming how many weeks
  and whose. This matters for an admin stand-in, who may hold many slots.
  When more than 50 are waiting, it approves the 50 loaded and says how many
  remain.

## Alternatives considered

| Option | Rejected because |
|---|---|
| Keep ADR-0057's nine panels and skip Stitch's new ones | Stitch 02 is the approved design and beats the docs. The real-data rule can be kept without dropping the panels. |
| Show team panels to everyone, scoped to their projects | Goes against the founders' decision and Workload BR-8. |
| Show every sprint assignee in panel 7 to any manager | A manager of team A would see the output of people they don't manage, which is more than Workload allows. |
| Hide the team panels in the browser | Ships the numbers to people who must not see them. |
| Count working days in the sprint ("day 7 of 10") | Home and Reports would number the same sprint's days differently. |
| Keep the rolling 7 days for "This week" | The Issues filter and 12_Metrics count to Sunday, so the card and the list it links to would disagree (HOME-10). |
| Count Completed by assignee from audit transitions | Its total could differ from the burn-up's completed number in the same panel. |
| Approve all as one transaction | One sheet that can't be approved would block everyone else's. |
| Bulk approve with `{ all: true }` | It would approve weeks the approver never saw listed. |

## Consequences

- **Positive:**
  - Home matches the approved screen, and every number traces to a query.
  - The team panels follow the same visibility rule as Workload.
  - A team manager's daily jobs (who is behind on time, what is waiting for
    approval) sit on the first page they see.
  - The single approve endpoint loses its half-decided failure.
- **Negative:**
  - Home does more work per load: a burn-up for everyone, and two team reads
    for managers. Each panel stays its own `<Suspense>` boundary within the
    performance budget.
  - Team managers' Home differs from their reports' Home.
- **Follow-ups:**
  1. 02_home v4.0 (panels, business rules, API, acceptance criteria) and the
     openapi additions.
  2. Backlog: HOME-9 closes as dropped. HOME-10 closes when the cards link.
     HOME-12 keeps the sidebar "Recently viewed". The visual departures go in
     as a UI item.
  3. 12_Metrics: drop the note that Home uses the next 7 days.
  4. Module 9b gets its own ADR with the saved-layout migration.
