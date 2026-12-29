# Module: Home

**Status:** v4.3 (Stitch 02 panel set, ADR-0067; My Day, ADR-0093; Team load, ADR-0100) · **Owner:** Founding CTO · **Last Updated:** 2026-12-28 (burn-up on the burndown's v2 replay and org days, RP-10/TZ-3); 2026-12-27 (v4.3: Team load for managers, BR-28, ADR-0100; Upcoming's "Due today by assignee", BR-16a, ADR-0099; v4.2: My Day row and "Add to My Day" on rows, 40_my_day; v4.1: every control does what it says, 05_UI/10_Interaction_Audit batch 1)
· **Decisions:** ADR-0100 (Team load: a fourteenth panel in an eighth row, for the people who may open a team on Workload), ADR-0093 (My Day: a thirteenth panel in a seventh row; amends ADR-0067 and ADR-0068), ADR-0067 (Stitch 02's twelve panels; team panels for team managers and org admins only; amends ADR-0057), ADR-0057 (personal work dashboard, closed set, real data only), ADR-0012 (unified attention model, still in force)
· **Supersedes:** the "Dashboard" concept (renamed — see §Naming)

## Overview

**Home** is the personal landing page after sign-in. It answers **"What needs
my attention right now, and how much of my work is in flight?"** and lets the
user act in one click. Since ADR-0057 it is a **personal work dashboard**: a
closed set of nine panels about *my* work. Team and organization analytics
still belong in Reports and Dashboards.

Home is still not a configurable gadget grid (the Jira mistake). Its panel set
is fixed by ADR-0057, and every element on it must be backed by real data
(BR-12).

## Naming & information architecture

- Nav label: **Home**. The durable container name that survives every future
  module. The hero content within it is "My Work".
- Reporting/metrics never live here (→ Reports). The org-wide project catalog
  never lives here (→ Projects). See ADR-0012.
- Long-term nav stays lean (~5–7 top-level items); new modules scale via
  **nesting + global search/⌘K + pins**, not new top-level tabs or new Home
  widgets.

## The panel set (ADR-0067, amending ADR-0057)

Since v4.0 Home has the **twelve panels of the approved Stitch 02 screen**,
since v4.2 a thirteenth, **My Day** (ADR-0093, module 40), and since v4.3 a
fourteenth, **Team load** (ADR-0100). Another needs a new ADR. Three of them
are about other people and the server builds them only for the people
allowed to see them (BR-22); Team load is a fourth.

| # | Panel | Who sees it | Rule |
|---|---|---|---|
| 1 | **Summary** (5 cards) | everyone | BR-10, BR-18 |
| 1b | **My Day**: my private plan for today, with suggestions | everyone (only the owner's own plan) | BR-27, 40_my_day |
| 1c | **Team load**: Workload's default team in three bands, overloaded people named first | team managers and org admins with `MANAGE_TEAMS` (Workload's team path) | BR-22, BR-28 |
| 2 | **Sprint burn-up** of my sprint | everyone with a sprint | BR-19 |
| 3 | **My week** (my timesheet) | everyone whose org has a timesheet policy | BR-20 |
| 4 | **My work** (Assigned / Reported / Mentioned) | everyone | BR-1, BR-13 |
| 5 | **Needs your attention** | everyone | BR-2, BR-21 |
| 6 | **Workload by status** (my open work) | everyone | BR-17 |
| 7 | **Completed by assignee** (my sprint) | team managers and org admins with `MANAGE_TEAMS` | BR-22, BR-23 |
| 8 | **Team timesheets** | team managers | BR-22, BR-24 |
| 9 | **Projects** | everyone | BR-5, BR-15 |
| 10 | **Upcoming · 14 days** | everyone | BR-16 |
| 11 | **Recent activity** | everyone | BR-14 |
| 12 | **Timesheet approvals** | anyone with a slot they can decide now | BR-25 |

Your focus, Continue working, Quick actions and the capacity Workload panel
left Home in v4.0 (ADR-0067 §1). Their rules below (BR-3, BR-4, BR-11) are kept
for the record and marked as retired.

### v3 panel set (ADR-0057, superseded by the table above)

ADR-0057 gave Home a **closed set of nine panels**.
Modules reach Home through these panels (attention through `AttentionSource`,
events through Recent activity and Upcoming, shortcuts through Quick actions),
never by adding a box.

| # | Panel | Phase | Data |
|---|---|---|---|
| 1 | **Summary**: open, due this week, in progress (+ in review), blocked, completed (30 days) | 1 | `Issue` (incl. `resolvedAt`), `IssueLink` (BR-10) |
| 2 | **My Work**: Assigned to me (phase 1); Reported by me, Mentioned (phase 2) | 1 / 2 | `Issue`, `CommentMention` |
| 3 | **Needs your attention**: the unified `AttentionSource` stream (BR-2) | 1 | existing sources |
| 4 | **Your focus**: due soon first, then my highest-priority open work (BR-11). Absorbs "Due soon" | 1 | `Issue` |
| 5 | **Projects**: up to 4 opened in the last 30 days, starred first (BR-5); progress and active-sprint counts in phase 2 | 1 / 2 | `Favorite`, `RecentItem`, `Project`, `Sprint` |
| 6 | **Recent activity**: comments and status changes around my work; assignments once audited | 2 | `AuditLog` |
| 7 | **Workload**: my queue compared with my team's, using the Workload module's definitions | 2 | Workload service |
| 8 | **Upcoming**: due dates and sprint dates; meetings only with a calendar source | 2 / 3 | `Issue`, `Sprint` |
| 9 | **Quick actions**: Create issue, Create project, Start sprint, Log time, Invite people, View reports, each shown only to people allowed to use it | 2 | existing endpoints + RBAC |

**Continue working** (BR-3) stays a Home panel until the app sidebar gains
"Recently viewed"; then it moves there.

### Mockup elements we cannot back yet (left out per BR-12)

| Element | Why | Unblocked by |
|---|---|---|
| Trend arrows ("↑2 vs last week") | No weekly history of these counts | Snapshot or audit replay (phase 3 ADR) |
| Meetings (design review, 1:1) in Upcoming / Your focus | No calendar source | Calendar integration (phase 3 ADR) |
| "Today's goal" and its progress ring | Goals are not a concept in EAGLES | Goals model (phase 3 ADR) |
| System alerts ("Payment service failing") | No monitoring feed | Out of scope |
| "PR needs review" attention items | Review requests are not stored | Code integration change (phase 3) |
| Assignments activity tab | Assignee changes are not audited | `ISSUE_ASSIGNEE_CHANGED` audit action (phase 2) |
| Focus mode | No such feature | Out of scope |

## Business Rules

- **BR-1 (My Work):** non-deleted `Issue` rows where `assigneeId = me`, across
  every project I am a `ProjectMember` of, in non-`DONE` statuses by default,
  ordered by (dueDate nulls-last, then priority desc, then updatedAt). Bounded
  (7 on Home since 2026-10-26; the panel is fixed-size and scrolls inside, see
  UI; "view all" → filtered Issues list). Tenant-scoped to my org.
- **BR-2 (Needs your attention):** a **unified, ranked stream** of items that
  need me, produced by composing one-or-more **AttentionSource** contributors
  (ADR-0012). V1 sources: *assigned-to-me-recently* and (as they ship)
  *@mentions*, *review requests*, *approvals waiting*. Each item is
  `{ id, kind, title, href, actorId?, occurredAt }`; the section renders them
  uniformly regardless of source. Adding a future source = implementing the
  contract, **not** adding a widget. Bounded to 20 on Home and every item is
  drawn (the fixed-size panel scrolls past what fits); the count pill is the
  number drawn, "20+" past the cap (BR-8). Newest first. The footer link is
  "Open Inbox" → `/notifications`, where mentions, assignments and comments
  live in full; it is not called "View all", because overdue and blocked items
  are not notifications (audit H-7, H-8). A mention item opens the comment
  itself (`/projects/<p>/issues/<i>/comments/<c>`, 08_comments), not the top
  of the issue (H-9).
- **BR-3 (Continue working)** *(retired in v4.0, ADR-0067; HOME-12)*: my most recently *engaged* issues, from the
  `RecentItem` signal (§Database), excluding items I've completed. Ranking is a
  **recency-weighted engagement score** (see §Continue-working algorithm), not
  raw "last viewed". Bounded (~5).
- **BR-4 (Due soon)** *(retired; absorbed into Your focus, then into My work's order)*: my assigned, non-`DONE` issues with a `dueDate` within a
  rolling window (default 7 days, plus overdue), soonest first. Bounded.
- **BR-5 (Projects strip):** the projects I am working in now — at most **4**,
  drawn only from projects I **opened in the last 30 days** (`RecentItem`,
  entityType PROJECT; opening any page under a project counts — the issue
  page records it on the server, every other page from the browser). Among those,
  **starred** ones (`Favorite`) come first, then the rest by most recent visit.
  `ACTIVE` only, deduped. A project I have not opened for 30 days is **stale**
  and does not show — starred or not (decided 2026-10-26). The cards share the
  row equally, so 1–4 cards always fill it; "View all projects" opens the
  Projects page for everything else. This is navigation, **not** the catalog.
- **BR-6 (Empty state):** a user with no assigned work / no history sees a
  purposeful onboarding state (create/join a project, pick up an issue), never a
  wall of empty widgets or zeros.
- **BR-7 (Scope & privacy):** every section is scoped to the caller's
  organization and to projects they can see; an item from a project the user is
  not a member of never appears (defense-in-depth: service-layer scope + the
  same tenant checks used elsewhere, F-1).

- **BR-8 (An honest count):** every section is a capped top-N list, and the
  count in its header must never present the cap as the total. Each capped
  query asks for `limit + 1`; the extra row is trimmed and becomes
  `truncated`, which renders the count as **"10+"**. A number that is quietly a
  floor is worse than no number — someone with forty open issues was being told
  they had ten.
  Since v4.1 My work's tabs carry **real totals** from count queries (open
  issues for that tab, and how many of them are due this week), not the
  length of the capped list (audit H-3).
- **BR-9 (Every link lands on the same question):** a section's "View all" goes
  to the page that can answer the section, filtered the way the section is.
  "My work" → `/issues?assigneeId=<me>&openOnly=true&sort=DUE_DATE_ASC` (the
  panel's own order, H-6); Reported by me → `/issues?reporterId=<me>&openOnly=true`;
  Mentioned → `/issues?mentionedUserId=<me>&openOnly=true` (22_saved_views
  BR-14b, H-5); "Due soon" → the same,
  sorted `DUE_DATE_ASC`, which is the closest `IssueFilter` can express (it has
  due-date filters now, but none that asks for "due, or else most urgent"). A
  link labelled "View all issues" that lands on the project list is a dead end
  wearing a shortcut's clothes.
- **BR-10 (Summary counts):** all counts cover non-deleted issues **assigned to
  me** in my member projects (BR-7), computed server-side in one request:
  - *Open*: status category ≠ `DONE`.
  - *Due*: open, due within the period's window (BR-18). For This week that
    is 12_Metrics' "Due this week" (Monday to Sunday). *Overdue* (open, due
    before today) is its own figure on the card's second line, "N overdue",
    linking to `due=OVERDUE` (decided 2026-12-26, audit A-5).
  - *In progress*: category `IN_PROGRESS`. *In review* (category `IN_REVIEW`)
    shows as a secondary line on the same card.
  - *Blocked*: open, with at least one open `BLOCKS` link pointing at it
    (ADR-0046 §3). "Blocked" is a question asked of the link table, never a
    status.
  - *Completed* (the period's window, BR-18): `resolvedAt` falls on one of
    the window's days on the organization's clock (12_Metrics "Completed", ADR-0088, ADR-0095). That means
    currently Done, counted once, on its latest finish: an issue reopened and
    finished again counts on the second day only, and one moved between two
    Done statuses keeps its first. Counted for the current assignee, so an
    issue reassigned after completion counts for its new assignee. The card
    links to `/issues?assigneeId=<me>&completedFrom=<first day>&completedTo=<today>`
    (04_issues BR-18), with the same projects as the count (BR-9), so the
    number and the list agree (audit H-14). *(Until 2026-12-27: issues
    currently Done with an audit move into Done in the window, which had no
    list to open.)*
  - No trend arrows until weekly history exists (BR-12).
- **BR-11 (Your focus)** *(retired in v4.0, ADR-0067)*: my open issues due within 7 days or overdue, soonest
  first; then my highest-priority open issues without a near due date, to fill
  the panel. Bounded (~5). No goal ring or meetings (BR-12).
- **BR-13 (My Work tabs):** all three lists and their totals load with the
  page, so a tab switches at once, in the browser; the `work` URL parameter
  is kept in step (replaced, not pushed), so a tab is linkable and survives a
  reload (v4.1, audit H-2). Each tab shows its total; the panel note reads
  "N open · M due this week" for the tab shown. Rows are links: the whole
  row opens the issue (H-1).
  - *Assigned to me* (default): BR-1.
  - *Reported by me*: open issues whose `reporterId` is me, same order as BR-1.
    "View all" → `reporterId` (BR-9).
  - *Mentioned*: open issues with a non-deleted comment that mentions me
    (`CommentMention`), most recent mention first, one row per issue.
    "View all" → `mentionedUserId` (BR-9).
- **BR-14 (Recent activity):** what other people did to my work in the last 14
  days, newest first, capped at 5 on Home so it sits level with Workload (BR-8). "My work" means non-deleted issues
  in my member projects where I am the assignee or the reporter. The candidate
  set is the 500 most recently updated of them, which keeps every read bounded.
  Three event kinds:
  - *Comment*: a non-deleted comment on one of those issues, from the
    `Comment` table, with a plain-text excerpt. A comment a rule posted shows
    as "An automation".
  - *Status change*: an `ISSUE_STATUS_CHANGED` audit row, showing the new
    status's name.
  - *Assignment*: an `ISSUE_ASSIGNEE_CHANGED` audit row (recorded since
    2026-10-23, HOME-5).

  My own actions are excluded. Tabs (All, Comments, Status changes,
  Assignments) load with the page and switch in the browser, keeping the
  `activity` URL parameter in step, like BR-13. A comment row opens the
  comment; status and assignment rows open the issue.
- **BR-15 (Project cards):** each strip project shows total non-deleted issues,
  % done (DONE-category issues ÷ total), active sprints and member count. These
  come from three grouped queries no matter how many cards there are, never
  one query per card.
- **BR-16 (Upcoming):** today and the next 14 days, in date order, capped at
  6: due dates of my open issues, plus start dates of PLANNED sprints and end
  dates of ACTIVE sprints in my member projects. The window starts at the
  start of today on the organization's clock (ADR-0095), so work due today is
  listed (audit H-10). A due date
  opens the issue, a sprint start the project's Backlog (where it is planned),
  a sprint end its Board (where it is run, H-11). No meetings (BR-12).
- **BR-16a (Due today by assignee, ADR-0099):** Upcoming's header links
  **"Due today by assignee"** to `/issues?due=TODAY&openOnly=true&group=assignee`:
  open work due today in the viewer's projects (22_saved_views BR-2), one
  group per person, most-loaded first, Unassigned last (22_saved_views BR-21).
  It sits on Upcoming because Upcoming is the due-date panel and its header had
  no link; Summary's Due card and My work count my own issues and open those,
  and this link is about everyone's work. `openOnly` matches the project Issues
  page's one-click view (04_issues BR-19). No Home number counts it, so it
  carries no project list (BR-9's admin scoping doesn't apply).
- **BR-17 (Workload by status, v4.0):** my **open** issues (BR-10's scope)
  split into To do, In progress and In review, with the total in the donut's
  hole and "N blocked" as a note, since blocked cuts across the three. Done is
  never in it. With the period on "Sprint" it counts only issues in my sprint.
  Footer: "N blocked" links to the same open work filtered `blocked=true`;
  "All my open work" (or "Sprint: <name>") links to the whole list the donut
  counts (audit H-12).
  The capacity view below moved to the Workload page. *(v3 text:)* my own queue, using the Workload module's
  definitions: remaining effort ÷ weekly capacity, the same status bands, and
  unestimated issues counted but never guessed. Home shows **no team
  comparison**. Workload only lets team managers and admins see other people's
  load (Workload BR-8), and a team median on everyone's Home would leak that
  through the back door. People who can open the Workload page get a link to
  it.
- **BR-18 (Period switch):** `period=week|sprint|30d` in the URL, default
  `week`; days and weeks are the organization's (12_Metrics rule 8,
  ADR-0095): in India the new week starts at 00:00 IST on Monday, and
  Completed counts from that instant. The header's date and greeting use the
  same zone. It sets:
  - *Due*: due this Monday–Sunday (12_Metrics "Due this week") / from my
    sprint's start to its end / from today to 30 days ahead. Overdue is shown
    beside it, never inside it.
  - *Completed*: since Monday / since my sprint started, across all my
    projects / the last 30 days including today (the organization's days, ADR-0095), compared with the window
    before it (last week to the same weekday / the same number of days before
    the sprint started / the 30 days before). The 30-day window is whole days
    (until 2026-12-27 it was the last 30 × 24 hours), so the list it opens can
    name its days.
  - *Workload by status*: only my sprint's issues on "Sprint".

  "Sprint" is disabled without a sprint (BR-19). Card second lines: "across N
  projects", "N overdue", "+N in review", "waiting on others", "+N vs last
  week" (or the period's wording). Only Completed has a sparkline
  (completions per day); the others have no history (BR-12). Each card links
  to the issue list filtered the same way where a filter exists (BR-9; Due →
  `due=THIS_WEEK` on This week; Completed → `completedFrom`/`completedTo`). My week and Team timesheets ignore the switch
  (BR-20, BR-24).
- **BR-19 (My sprint and the burn-up):** my sprint is the ACTIVE sprint with
  both dates set, in my member projects, holding the most issues assigned to
  me (open ones first), ties to the latest start. With none, there is no
  sprint and the panel shows an empty state. A sprint where I have no issues
  is never picked. The burn-up is the Reports burndown turned over (completed
  = scope − remaining, 11_reports BR-4, 12_Metrics §6), built by the same
  replay on the organization's calendar days, so the two agree day by day:
  for a sprint with scope tracking (ADR-0091), scope per day — a violet Scope
  step line once it has moved — with the ideal ending at the committed scope;
  for one started before tracking, its issues as they are now and a flat scope.
  Points, or issues when nothing is sized, and the
  same counters ("N unsized", "N Done without a recorded transition").
  *(Until 2026-12-28, RP-10/TZ-3: always the current contents and a flat
  scope, sampled at the UTC end of each day.)* It also
  draws the previous completed sprint of the same project by day number, with
  "+N vs <name>" at today's day; that sprint has the same caveat, said in its
  tooltip. A strip shows completed work by issue type, in the chart's unit
  ("Stories 39 pts"). The header reads "<weekday>, <d Mon> · <sprint>, day N
  of M" in calendar days. An active sprint past its end date is **overdue**
  (12_Metrics §6, decided 2026-12-26): "<sprint> · overdue by N days" in the
  header and "· Active · overdue" on the panel, and its chart keeps running
  to today with the ideal ending on the planned end. The comparison with the
  previous sprint is the share of scope completed by the same day number
  ("▲ 12 pts vs Sprint 3" becomes "▲ 8% vs Sprint 3"), because two sprints'
  scopes differ (audit A-4); each side's share is of its own scope on that day
  (2026-12-28). "View report" opens the project's Reports page on
  this sprint's burndown (H-13).
- **BR-20 (My week):** the timesheet policy's period containing today: hours
  per day, expected hours, billable and non-billable totals, the status
  ("Draft · due Fri"), and Submit while the week can be submitted (the
  existing submit endpoint, with the week's version). Left out when the
  organization has no timesheet policy. Expected is the timesheet's own
  figure (37 BR-16: frozen at submit), read as "of 40h this week · 24h to
  date" (to date hidden when equal). "Today" is the policy time zone's today (the organization's today
  everywhere since ADR-0095),
  and day bars scale to the organization's working day (2026-12-26, audit
  A-6/A-7).
- **BR-21 (More attention sources):** *blocked* (an open `BLOCKS` link onto
  my open issue, created in the last 14 days), *overdue* (my open issues past
  due), *mentioned* (a `CommentMention` of me in the last 14 days). Live kinds:
  ASSIGNED, UPDATED, MENTION, BLOCKED, OVERDUE; REVIEW_REQUEST and APPROVAL
  stay reserved. No "Dismiss all" (UI-31).
- **BR-22 (Team panels follow Workload BR-8, server-side):** a *team manager*
  manages at least one team, directly or through a parent team
  (`managesAnyTeam`, ADR-0032) and sees the people the people-visibility rule
  returns (`PeopleVisibility`, ADR-0096); an *org admin* here holds
  `MANAGE_TEAMS` — the rule's org-wide capability for this panel, as for
  Workload — and sees everyone.
  Completed by assignee is built for both; Team timesheets for team managers
  only. **Team load (v4.3)** is built for exactly the people who may open a
  team on Workload: `PeopleVisibility.scope(actor, MANAGE_TEAMS)` is org-wide
  or names a team (21_workload BR-8's team path; a project lead who manages no
  team does not get it, ADR-0100 §2). For anyone else the service never
  computes the panel and the response has no field for it. A saved layout
  (9b) is filtered by the same check.
- **BR-23 (Completed by assignee):** the burn-up's replay grouped by current
  assignee: the issues in the sprint on the last drawn day that were Done
  then, in the burn-up's unit — the same members the burn-up's scope counts,
  so the bars add up to its completed figure (2026-12-28, RP-10).
  Bars for the people BR-22 lets me see, at most 6, the viewer marked "You";
  the footer gives the whole sprint's total, which every member already sees
  in Reports.
- **BR-24 (Team timesheets):** for each person I manage (myself excluded):
  logged against expected minutes for their period containing today, people
  without a policy period left out. Sorted by expected − logged, furthest
  behind first; overtime in red. At most 8, with "+N more" and the team total.
  An empty team shows an empty state. **"View all →"** opens
  `/timesheets/team` (ADR-0083, 38_timesheet_approvals BR-22).
- **BR-25 (Timesheet approvals):** the queue is the sheets in which I hold a
  slot I can decide now: one pure predicate, shared with approve and return
  (ADR-0059 §6.3), read in two queries. Newest submission first. Each row
  carries the round and the minutes I may see (the whole week, or only my
  projects' lines for a PROJECT-only approver, BR-31 of 37_timesheets). Home
  loads up to 50 and shows 5. Approve decides one; "Approve all (n)" confirms,
  then sends the loaded rows with their rounds to the bulk endpoint. Each row
  is decided on its own (`decideApproval`, one transaction) and reported as
  APPROVED, SLOT_APPROVED, CONFLICT or NOT_FOUND. "Review details" opens
  `/timesheets?timesheet=<id>`. **"View all →"** opens `/timesheets/approvals`
  (ADR-0083, 38_timesheet_approvals BR-22).
- **BR-26 (Customize Home, ADR-0068, module 9b):** "Customize" opens a dialog
  that reorders Home's eight **rows** (Summary, My Day, Team load, Sprint, Work, Team,
  Projects, Activity; My Day since ADR-0093, Team load since ADR-0100) with Move up / Move down, shows or hides each **panel** the viewer
  can have, and resets to the default. A row with no panel the viewer can
  have (Team load for a member) is not listed, and Move up / Move down step
  over it to the next listed row (v4.3). A panel hidden beside its pair gives
  the pair the whole row; a row with nothing left disappears. Hidden panels
  are not computed. The layout never widens BR-22: team panels are built only
  for the people allowed them, whatever the layout says, and the dialog lists
  only the panels the viewer can have. Saved per person in `home_layouts`;
  reset is a soft delete. The period switch and the header are not part of
  the layout.
- **BR-27 (My Day, ADR-0093, module 40):** the `myDay` panel in its own
  `day` row, **second by default** (under Summary, above the sprint row):
  the plan is what a person acts on first, and Summary stays Stitch 02's
  first row. It spans the grid: the plan in two thirds, "Add to today"
  (search and suggestions) in one; below `lg` they stack. Everything about it
  is in `40_my_day.md`; it is private to its owner and never shown to
  managers (40 BR-12). My work rows and Upcoming's due-date rows carry an
  "Add to My Day" button at their end; those rows are no longer one link
  each but a link plus that button (H-1 still holds for the link).
- **BR-28 (Team load, ADR-0100, v4.3):** the `teamLoad` panel in its own
  `load` row, **third by default** (under My Day, above the sprint row), so a
  manager sees it on the first screen. For BR-22's Team load viewers only.
  - *Team:* Workload's default, the largest team in scope (21_workload BR-12).
    No switcher on Home (HOME-30); "Largest of N teams" when there are
    several, and the header's **"View workload ›"** opens
    `/workload?teamId=<team>`, where the picker is.
  - *Numbers:* `WorkloadService.getWorkload(actor, {}, now, "rows")` — the
    call `GET /api/workload` makes, asking for its rows and totals only
    (HOME-32, 2026-12-29: the week grid, Project balance and unassigned count
    aren't built) — mapped without arithmetic (`home/lib/team-load.ts`).
    Bands, weeks and order are Workload's.
  - *Bands:* **Overloaded** (> 2 weeks), **Balanced** (0.5–2 weeks) and
    **Has room** (< 0.5 week, holding idle people first, then light ones,
    21_workload BR-21), each with its count and threshold; Has room adds
    "N with no open work". Labels and colours are Workload's.
  - *Names:* the first five per band, overloaded first (the left column),
    then balanced, then has room, each in Workload's order (most loaded
    first; idle, then least loaded, under Has room), with their weeks ("2.6
    wk", or "no open work"). Each name opens that person on Workload
    (`/workload/people?teamId=<team>&person=<id>`); "+N more" opens the
    team's All people.
  - *No estimate:* the footer says "U of O open issues have no estimate →"
    when U > 0, linking to Workload's unestimated list for the team
    (`/issues?teamId=<team>&hasEstimate=false&openOnly=true`, 21_workload
    BR-4), and always states the basis ("Bands on a 8h × 5 days = 40h
    week").
  - *Empty and error:* "No teams yet" (an admin in an organization without
    teams); "No one in <team> yet" (no active members); a failed read shows
    an error state in the panel and the rest of Home renders.
  - *Not audited:* a roll-up like Workload's team list (ADR-0096 §4); the
    drill-in a name opens writes `MANAGEMENT_VIEW` as before.
- **BR-12 (Real data or nothing):** no element on Home ships with sample,
  estimated or decorative values. An element whose data does not exist is left
  out (see "Mockup elements we cannot back yet"), never imitated.

## Continue-working algorithm (BR-3)

Feels *magical, not random* because it ranks **active engagement**, not cursor
touches:

- Source: `RecentItem` (one row per user×entity, upserted on interaction).
- Score = `weight(interactionType) × timeDecay(now − lastInteractedAt)`, where
  `EDITED/COMMENTED/TRANSITIONED > ASSIGNED/MENTIONED > VIEWED`, and decay makes
  an hour-old edit outrank a week-old view.
- **Exclude** completed/closed issues and soft-deleted rows.
- Cap ~5, deduped, one-click resume.
- V1 stores the *latest* interaction's type + time per item (documented
  limitation: an old edit followed by a fresh view ranks as the view); richer
  multi-signal history is a future enhancement, not needed for a strong V1.

## Database

Reads `Issue`, `Project`, `ProjectMember`, `AuditLog` (all existing). Adds **two
small, generic, per-user tables** (see `docs/03_Database/01_Database_Design.md`):

- **`RecentItem`** — implicit engagement signal: `(userId, entityType, entityId,
  interactionType, lastInteractedAt, organizationId)`, unique
  `(userId, entityType, entityId)`, upserted on interaction; indexed
  `(userId, lastInteractedAt desc)`. Generic `entityType` (ISSUE now; extensible
  to future entities). **Distinct from `AuditLog`** — AuditLog is the immutable
  compliance record of *changes*; `RecentItem` is a mutable personal *navigation*
  signal (views included). Conflating them would bloat the audit log — kept
  separate on purpose.
- **`Favorite`** — explicit pin: `(userId, entityType, entityId, createdAt)`,
  unique `(userId, entityType, entityId)`, indexed `(userId, entityType)`.
  Generic (PROJECT now; extensible to issues/docs later).

No changes to existing entities.

## API

- **`GET /api/home/layout`** → `{ rows, hidden, customized }`;
  *(v4.3: `rows` is eight ids, `load` added after `day`; `hidden` may name
  `teamLoad`; a seven-row save reads back with `load` in front of the first
  saved row that follows it by default.)*
  **`PUT /api/home/layout`** `{ rows, hidden }` (rows: the six row ids, each
  once; hidden: known panel ids, no repeats) → the saved layout;
  **`DELETE /api/home/layout`** → 204, back to the default (BR-26, ADR-0068).
  The signed-in person's own layout only. Since ADR-0093 `rows` is seven ids
  (`day` added) and `hidden` may name `myDay`; a layout saved with six rows
  reads back with `day` in its default place, under Summary.
- **`GET /api/home?period=week|sprint|30d`** → `HomeDto` (v4.0, ADR-0067):
  composes all panels server-side in parallel, each bounded. Capped lists come
  back as `HomeList` (`{ items, truncated }`, BR-8).
  ```
  HomeDto {
    period: "week" | "sprint" | "30d"
    summary: HomeSummaryDto               // BR-10, BR-18
    sprint: HomeSprintDto | null          // BR-19
    myWeek: HomeWeekDto | null            // BR-20
    myWork: HomeList<IssueListItemDto>
    attention: HomeList<AttentionItemDto> // BR-2, BR-21; each with `detail`
                                          // and `occurredAgo` ("12m", "6 Dec")
    statusMix: { todo, inProgress, inReview, blocked }   // BR-17
    completedByAssignee?: { people: { userId, name, avatarUrl, value, isMe }[],
      total, unit }                       // only for BR-22's viewers
    teamTimesheets?: { people: { userId, name, avatarUrl, loggedMinutes,
      expectedMinutes }[], more, loggedMinutes, expectedMinutes }
                                          // team managers only (BR-22, BR-24)
    teamLoad?: { team: { id, name, memberCount } | null, teamCount, people,
      overloaded, balanced, hasRoom: { count, people: { userId, name,
      status, weeksOfWork, openIssues }[] }, idle, openIssues, unestimated,
      workingWeek }                       // BR-28; only for BR-22's Team load viewers
    approvals: TimesheetApprovalQueue | null   // BR-25; null with none waiting
    activity: HomeList<ActivityItemDto>   // BR-14, default tab
    upcoming: UpcomingItemDto[]           // BR-16
    starredProjects: HomeProjectDto[]     // each with stats (BR-15)
    recentProjects: HomeProjectDto[]      // starred + recent ≤ 4 in total (BR-5)
  }
  HomeSummaryDto { open, projects, due, overdue, inProgress, inReview, blocked,
    completed, completedBefore, completedFrom, completedTo, completedByDay[] }
                                          // completedFrom/To: the org days
                                          // `completed` covers, which the
                                          // card's list link uses (BR-10)
  HomeSprintDto { id, name, projectId, day, days, ended, unit, scope,
    completed, unsized, untrackedDone, points[{ date, completed | null }],
    previous { name, completed[] } | null, completedByType[{ type, value }] }
  HomeWeekDto { periodStart, periodEnd, status, dueDate, version, canSubmit,
    targetMinutes, billableMinutes, nonBillableMinutes, days[{ date, minutes }] }
  ActivityItemDto: unchanged from v3. UpcomingItemDto: v3 plus `issueId` on
  DUE items (v4.2, for "Add to My Day").
  ```
  `focus`, `continueWorking` and `workload` left in v4.0.
- **`GET /api/timesheets/approvals?limit=`** → `TimesheetApprovalQueue
  { total, items[{ timesheetId, round, owner, periodStart, periodLabel,
  visibleMinutes, submittedAt }] }` (BR-25).
- **`POST /api/timesheets/approvals/approve`** `{ items: [{ timesheetId,
  round }] }` (1–50, unique) → `{ results: [{ timesheetId, outcome }] }`,
  outcome APPROVED | SLOT_APPROVED | CONFLICT | NOT_FOUND (BR-25).
- **`POST /api/projects/{projectId}/star`** / **`DELETE …/star`**: toggle a
  `Favorite` for the current user (RBAC: any member who can see the project).
- **Interaction capture:** opening an issue upserts a `RecentItem`
  (fire-and-forget; may move off the hot path at scale, like audit).
- **`POST /api/projects/{projectId}/visit`** (2026-12-14): opening a project
  upserts its `RecentItem`. The browser sends it when the project is on screen.
  It used to be written while the project's layout rendered, but Next.js also
  renders that layout ahead of time for links that are merely in view, so
  looking at the Projects page marked every project on it as opened.

See `docs/04_API/openapi.yaml`.

## UI

### Stitch 02 (v4.0)

Port of the approved v14 screen (`docs/05_UI/stitch/02-home/`):

- **Header:** "Good evening, Arin", the date and sprint day line, the period
  switch (This week · Sprint · 30 days) and Customize (from 9b).
- **Row 1:** five Summary cards with duotone icon tiles (open blue, due
  orange, in progress violet, blocked pink, completed green).
- **Row 1b (v4.2, ADR-0093):** My Day, full width, 360px from `lg` up
  (40_my_day UI). Not in Stitch 02; it uses Stitch 02's card grammar.
- **Row 1c (v4.3, ADR-0100):** Team load, full width, 300px from `lg` up,
  for BR-28's viewers only (nobody else gets an empty row). Three bordered
  band boxes side by side (stacked below `sm`), each a `group` named by its
  heading (count, label, threshold), holding a list of name links with
  Workload's initials disc and weeks chip; a long list scrolls inside its
  box. Workload's band colours, with the label always beside the colour.
  Loading is the shared skeleton card; it is a server component with no
  client code of its own (no first-load JS). Not in Stitch; it follows the
  neighbouring team panels' grammar (Completed by assignee, Team timesheets).
- **Row 2:** Sprint burn-up (8 of 12) beside My week (4 of 12).
- **Row 3:** My work beside Needs your attention.
- **Row 4:** Workload by status, Completed by assignee and Team timesheets in
  thirds. Without the team panels, Workload by status takes their room.
- **Row 5:** Projects beside Upcoming (its header: "Due today by assignee",
  BR-16a). **Row 6:** Recent activity beside
  Timesheet approvals (Recent activity spans the row when there are none).
- Issue types use the type tokens (plan §2), not Stitch's sample colours.

### v3 layout (superseded)

Layout follows the management-approved mockup (design canvas "0 · Home"). A
greeting header with today's date, then the Summary row; below it a main
column (My Work beside Needs your attention, then Projects, then Recent
activity beside Workload) and a right rail (Your focus, Upcoming, Continue
working; Quick actions once built). Below about 1100px the rail drops under the main column, and side-by-side
pairs stack. **Each panel is its own streamed `<Suspense>` boundary** (the
Performance doc pattern). Every list is bounded, with a "View all" link to the
page that answers the same question (BR-9). Panels 1–8 and Continue working
render today. Quick actions waits on HOME-9. Panel tabs are links that change
one URL parameter each (`work`, `activity`), so switching one panel never
resets another.

**Fixed-size panels (2026-10-26).** From `lg` up, every panel has a set height
that grows with the screen's height (sized to the reference at 1024px tall,
capped), and side-by-side panels share it. A panel never grows with its
content: a longer list scrolls inside it, with a shadow at the edge that has
more. Panels hold up to their service cap (My work 7, attention 6, activity 5,
focus 5, Continue working 5, Upcoming 6), so a taller screen simply shows more
of each. Titles take whatever width the screen gives them. Projects is the
exception: at most 4 cards that share the row (BR-5).
`/dashboard` redirects to `/home`.

**Panel ⋯ menus (2026-12-16, Arin: every ⋯ Stitch draws gets one real
action).** Sprint burn-up, Needs your attention, Workload by status, Upcoming,
Timesheet approvals, My Day (v4.2) and Team load (v4.3) carry Stitch 02's ⋯, holding **Hide panel**: it hides
that panel through My Home layout (BR-26, `PUT /api/home/layout`, the same
call Customize makes), and Customize brings it back. No other panel has a ⋯,
as in Stitch.

## Acceptance Criteria

- Given I opened six projects in the last 30 days and one 40 days ago, when I
  open Home, then Projects shows four cards (starred first, then most recent),
  never the 40-day-old one, and the cards fill the row; with three projects,
  three cards fill it.
- Given an issue in My work, then its row shows the project's name.
- Given issues assigned to me across two projects, when I open Home, then My Work
  shows them (bounded, ordered by due/priority), each a one-click open.
- Given I edited issue A yesterday and viewed issue B a minute ago, when I open
  Home, then Continue working ranks by engagement+recency (not raw view time).
- Given I star a project, when I reload Home, then it appears in the starred
  strip and persists; unstarring removes it.
- Given an issue in a project I am **not** a member of, when I open Home, then it
  never appears in any section.
- Given a brand-new user with no work, when I open Home, then I see a purposeful
  empty/onboarding state, not empty widgets.
- Given a future module (e.g. Approvals) adds an AttentionSource, when it ships,
  then its items appear in "Needs your attention" with **no change to Home's
  structure**.
- Given 3 open issues assigned to me (one IN_PROGRESS, one IN_REVIEW, one TODO
  due tomorrow) and one DONE issue I completed yesterday, when I open Home, then
  Summary shows open 3, due this week 1, in progress 1 (+1 in review),
  completed 1.
- Given an open issue of mine with an open blocker, when the blocker moves to
  DONE, then Blocked drops by one on the next load.
- Given an issue assigned to me in a project I am no longer a member of, when I
  open Home, then no Summary count includes it.
- Given no data source exists for an element in the mockup (trend, meeting,
  goal), when Home renders, then that element is absent, never shown with a
  placeholder value.
- Given I manage no team and am not an org admin, when I open Home, then
  neither Completed by assignee nor Team timesheets is rendered, and the
  `/api/home` response has no field for them.
- Given I manage a team of three, when I open Home, then Team timesheets lists
  those three (not me) with this period's hours against expected.
- Given two submitted timesheets wait for my approval, when I press "Approve
  all (2)", then both are approved, each with its own audit row, and the panel
  empties; if one of them was decided by someone else meanwhile, the other is
  still approved and I am told which one failed.
- Given the period is "Sprint", then Due counts open issues due by my sprint's
  end or overdue, and Completed counts those finished since it started.
- Given I finished three issues this week and reopened one of them, when I
  open Home, then Completed says 2, and pressing it opens the Issues list
  with exactly those two (audit H-14).
- Given my sprint is on day 7 of 15, then the burn-up's today point is on day
  7 and the header says "day 7 of 15".
- Given I hide My week and move the Work row to the top in Customize, when I
  save and reload, then My work and attention are the first row and the
  burn-up spans its row alone (BR-26).
- Given I am a member, when I open Customize, then Completed by assignee and
  Team timesheets are not offered; and a layout that lists them as visible
  still does not show them to me (BR-22, BR-26).
- Given I press "Reset to default", then Home returns to the Stitch 02 order
  with every panel I can have shown.
- Given a layout saved before My Day, when I open Home, then My Day sits
  under the Summary cards and Customize lists its row (ADR-0093 §6).
- Given an issue in My work, when I press its sun button, then it joins My
  Day's plan without a reload (40_my_day).
- Given I manage a team of four where one person has 100 h queued on a 40 h
  week, one 30 h, one 2 h and one nothing, when I open Home, then Team load
  is the third row and shows Overloaded 1 (that person named), Balanced 1 and
  Has room 2 (the idle person first), each name opening that person on
  Workload, and "View workload ›" opening `/workload?teamId=<my team>`
  (BR-28).
- Given I am an org admin holding `MANAGE_TEAMS` and manage no team, when I
  open Home, then Team load shows the organization's largest team.
- Given I am a member, or a project lead who manages no team, when I open
  Home, then there is no Team load panel and no empty row for it, Customize
  does not list it, and `/api/home` has no `teamLoad` field.
- Given the same team, then every Team load count, name, band and week equals
  `GET /api/workload` for it.
- Given I open Home as a manager, then no `MANAGEMENT_VIEW` row is written;
  opening a name's Workload drill-in writes one, as before (ADR-0096 §4).
- Given a layout saved before Team load, when I open Home as a manager, then
  Team load sits under My Day, and I can hide it from its ⋯ or Customize.
- Given I am a member, when I press Move down on My Day in Customize, then it
  moves below the Sprint row in one press (the unlisted Team load row is
  stepped over).

## Validation

Star toggle: `projectId` must reference a non-deleted project in my org that I
can see. All reads are org/membership-scoped server-side (BR-7). Bounds
(`take`) are capped constants, never client-controlled beyond the cap.

## Future Scope

- **Phase 2 (ADR-0057):** built 2026-10-23: Reported by me / Mentioned tabs,
  Recent activity, `ISSUE_ASSIGNEE_CHANGED` auditing, project card stats,
  personal Workload panel, Upcoming. Still open: Quick actions (HOME-9), which
  needs a project-agnostic Create issue flow and the project-create permission
  decision.
- **Phase 3 (each its own ADR):** trend arrows, calendar meetings, goals, PR
  review requests, focus mode.

- Attention sources: @mentions, review requests, approvals-waiting, goal check-ins
  — each an `AttentionSource` implementation, no Home redesign (ADR-0012).
- `RecentItem`/`Favorite` extend to non-issue entities (docs, etc.) via
  `entityType`.
- Global command palette (⌘K) + global search as the primary at-scale navigation.
- Richer Continue-working (multi-signal history, cross-device).
- Move `RecentItem` upserts off the request hot path (queue) at volume.
