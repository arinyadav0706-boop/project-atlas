# Module 38 — Timesheet approvals and team timesheets

**Status:** v1.0 spec (2026-12-17) · **ADR:** 0083 (Accepted) · **Backlog:** TS-9
**Stitch:** 29 group, `docs/05_UI/stitch/29-timesheet-approvals/` (plan row 25)
**Depends on:** Timesheets (37, ADR-0059), Teams (20, ADR-0031/0032), Admin
capabilities (ADR-0022), User management (14), Home (02, ADR-0067 §2, §5).
**Enables:** Time reports (36, TS-13) on the same visibility rule.

## 1. Overview

Module 37 built the whole approval lifecycle, but an approver can only reach a
week from a notification or from Home's five-row card, and a manager sees only
the current week's totals. This module adds:

- **Approvals** (`/timesheets/approvals`): every week waiting for my decision,
  grouped by week, with bulk approve; and the decisions I made.
- **Team** (`/timesheets/team`): one week for the people I may see — status,
  hours per day, logged against expected — with filters by team and status.
- **Access to time reports** for non-admins: an org admin grants
  `VIEW_TIME_REPORTS` to a person in Admin → Users (ADR-0083 §1).

Approve, return and unlock are unchanged (37 BR-26–BR-34). Opening a week goes
to the existing view `/timesheets?timesheet=<id>` (Stitch 21h).

## 2. Business Rules

### Who sees whose time
| | |
|---|---|
| BR-1 | **One rule, in the service (`timeScope`).** Anyone sees their own weeks. An approver sees the weeks they are or were asked to approve (a PROJECT-only approver: their projects' lines only, 37 BR-31). A team manager sees everyone in the teams they manage and their descendant teams (ADR-0032; computed by the people-visibility rule, `PeopleVisibility`, ADR-0096, with `VIEW_TIME_REPORTS` as the org-wide capability). A holder of `VIEW_TIME_REPORTS` — every org admin, and members granted it — sees everyone in the organization.  A manager or holder opening someone else's week this way is a management read, audited `MANAGEMENT_VIEW` once per viewer, person and day; an approver opening a week through their slot is not (the approval is on the trail already). |
| BR-2 | **Seeing is not deciding.** Only a slot holder (or an admin stand-in, 37 BR-30) approves or returns; only an org admin unlocks (37 BR-34). A manager or holder without a slot gets the week read-only. |
| BR-3 | Out-of-scope or cross-org → **404**, never 403 (37 BR-32). `/timesheets/team` answers 404 to someone whose scope is empty. |
| BR-4 | `VIEW_TIME_REPORTS` grants nothing outside timesheets and (later) time reports: not Workload, My team or Reports. |

### Capability grants (ADR-0083 §1)
| | |
|---|---|
| BR-5 | Only **allow-listed** capabilities are grantable; today only `VIEW_TIME_REPORTS`. Admin-console capabilities are never grantable. Any other value → 422. |
| BR-6 | An org admin with `MANAGE_USERS` grants and revokes, from Admin → Users. The person must be an **active MEMBER** of the same org: an ADMIN (which includes yourself) → 409 "Admins already see everyone's time."; a deactivated person → 409 "Reactivate {name} first." Revoking from a deactivated person is allowed. |
| BR-7 | Grant and revoke are idempotent. A revoke is a soft delete; a later grant writes a new row. Both are audited (`CAPABILITY_GRANTED`, `CAPABILITY_REVOKED`). |
| BR-8 | A grant takes effect on the person's next request (it is read with the actor, ADR-0029 F2). Making the person ADMIN revokes it (audited; a demotion restores nothing). It is kept, inert, while the person is deactivated and applies again on reactivation; the Users table always shows it. |

### Approvals inbox
| | |
|---|---|
| BR-9 | **Waiting** lists the weeks where I hold a slot I can decide now — the shared predicate (ADR-0067 §5). Newest submission first, grouped by week. Each row: person, team, week, hours I may see / expected, billable hours I may see, my slot ("Reporting manager", "Project lead · Platform", "Stand-in for an admin"), and badges: Late (`submittedLate`), Resubmitted (round > 1). **The Late and Resubmitted tiles filter the list** by the same tests they count (`flag=late|resubmitted`); Waiting for me clears it. Resubmitted means sent again after a return or a recall (37 BR-25a). A recall takes the week out of Waiting and tells me why if my slot was still pending (`TIMESHEET_RECALLED`, ADR-0086). Week labels use each period's own start and end, since a transition period need not be seven days. Switching Waiting ↔ Decided keeps the Week and Person filters (2026-12-26, audit T-11–T-13). |
| BR-10 | **Decided** lists the slots I approved or returned, newest decision first, with the decision, when, and the week's current status. |
| BR-11 | **Bulk approve** sends the selected rows, each with the round it showed, to `POST /timesheets/approvals/approve` after a confirmation naming how many weeks and whose. Results per row: approved, my part approved (others still to decide), or "changed since you loaded it" (row refreshes). One failure never stops the rest. At most 50 per request. |
| BR-12 | **Return is one week at a time,** from the week (`?timesheet=`), because each returned line needs a reason (37 BR-26). The inbox has no bulk return. |
| BR-13 | The waiting list reads at most 500 candidate weeks; beyond that it says "500+" (PERF-22). |

### Team timesheets
| | |
|---|---|
| BR-14 | Lists the **active** people in my scope (BR-1) **except me**, sorted by name, for one period (default: the current one; the week switcher moves by period, as on My timesheet). ‹ › step to the previous and next period starts (`previousStart` / `nextStart`), and weekend shading follows the weekday, not the column position (2026-12-26, audit T-17). |
| BR-15 | **Team picker:** a manager sees the teams they manage and their descendant teams (a team includes its descendants); a `VIEW_TIME_REPORTS` holder sees every team plus "Everyone" and "No team". |
| BR-16 | **Status per person:** Not started (no timesheet) · Draft · Submitted · Returned · Approved (or "Approved automatically"), plus Locked and Late markers. **Overdue** = the deadline (37 BR-3) has passed and the week is Not started, Draft or Returned. The Not submitted tile's "N overdue" counts exactly the rows that carry an Overdue marker, Returned ones included (2026-12-26, audit T-14). |
| BR-17 | **Hours:** minutes per day (seven columns), logged / expected for the week (expected from the same plan as Home's panel, 37 BR-13/14: holidays and leave count only when HR is connected). Over 24h a day cannot exist (37 BR-24). No money anywhere (37 BR-12). Once a week is submitted its expected is the frozen figure (37 BR-16, audit T-16). A day turns coral above the policy's overtime threshold (37 BR-15; the working day when none is set), not above the working day (audit T-15). |
| BR-18 | **Summary tiles** count the whole scope for the week, not the page: People · Not submitted (Not started + Draft, with how many of them are overdue) · Waiting for approval · Returned · Approved. Not submitted + Waiting + Returned + Approved = People. Each tile filters the table; People clears it. A Returned row past the deadline carries its own Overdue marker. |
| BR-19 | Opening a person goes to `/timesheets?timesheet=<id>` (read-only unless I hold a slot). A Not started row has nothing to open and says "No timesheet yet". The week view's breadcrumb (Timesheets / Approvals or Team / Review) returns to the list it was opened from, with that list's filters (`back=`, accepted only for those two lists). From a notification it offers Approvals to an approver, else Team (2026-12-26, audit T-9). |
| BR-20 | **No reminders** (TS-8). **Export CSV** of the week on screen is specified by ADR-0085 §5 / 36_time_reports BR-16–BR-21 (TS-21): same scope and filters, streamed, audited `TIME_EXPORTED`. |

### Navigation
| | |
|---|---|
| BR-21 | `/timesheets` shows a tab row **My timesheet · Approvals · Team**. Approvals: anyone who holds or held an approval slot, and org admins; badge = waiting count. Team: team managers and `VIEW_TIME_REPORTS` holders. A hidden tab is presentation only (BR-3). |
| BR-22 | Home's "Timesheet approvals" card and "Team timesheets" panel each gain "View all →" to these pages. |

## 3. Database

ADR-0083 §6; field list in `docs/03_Database/01_Database_Design.md` §2.33.

- **New table:** `UserCapabilityGrant` (`user_capability_grants`) — `id`,
  `organizationId`, `userId`, `capability` (string, allow-listed in the
  service), audit fields (`createdBy` = granter, `updatedBy` = revoker,
  `deletedAt` = revoked). Partial unique `(organizationId, userId, capability)
  WHERE deletedAt IS NULL`; indexes `(userId, deletedAt)` and `(organizationId,
  capability, deletedAt)`.
- **New index:** `timesheet_approvals (approverId, decidedAt DESC, id)` for the
  Decided list.
- No change to existing columns. No backfill.

## 4. API

Contract in `docs/04_API/openapi.yaml`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/timesheets/approvals` | **Extended.** `view=waiting\|decided` (default waiting), `periodStart?`, `userId?`, `cursor?`, `limit` 1–50 (default 5, Home's call unchanged). Rows gain `visibleBillableMinutes`, `expectedMinutes`, `submittedLate`, `resubmitted`, `slots[]`, `status`, and for decided rows `decision`, `decidedAt`. Response gains `nextCursor`, `totalCapped`. |
| POST | `/timesheets/approvals/approve` | Unchanged (bulk approve, ADR-0067 §5). |
| GET | `/timesheets/team` | **New.** `periodStart?`, `teamId?` (with descendants; `none` = no team), `status?` (`all\|not_submitted\|waiting\|returned\|approved`), `q?`, `cursor?`, `limit` 1–100 (default 25). Returns `period`, `teams` (the picker), `summary` (BR-18), `items[]`, `nextCursor`. 404 when the scope is empty. |
| GET | `/timesheets/{timesheetId}/history` and the `?timesheet=` read | **Widened** to BR-1's scope (managers, holders), read-only. |
| PUT | `/admin/users/{userId}/capabilities/{capability}` | **New.** Grant (MANAGE_USERS). 200 with the user; 409/422 per BR-5/BR-6. |
| DELETE | `/admin/users/{userId}/capabilities/{capability}` | **New.** Revoke (MANAGE_USERS). 200 with the user. |
| GET | `/admin/users` | **Extended.** `capability=VIEW_TIME_REPORTS` filter; each user gains `grantedCapabilities: string[]`. |

## 5. UI

Stitch 29 group (`docs/05_UI/stitch/29-timesheet-approvals/brief.md`). Where the
text and Stitch differ in look, Stitch wins; behaviour is as written here.

- **Tabs** under the Timesheets page title (29, 29d): My timesheet · Approvals
  (badge) · Team.
- **29 Approvals — Waiting:** KPI strip (Waiting for me · Late · Resubmitted);
  a Waiting | Decided switch;
  filter pills (Week, Person); groups by week ("Week of 9 Nov · 3 waiting"),
  each a bounded table (25 rows, pager) with a checkbox column, PERSON, TEAM,
  LOGGED / EXPECTED, BILLABLE, MY PART, SUBMITTED, badges; a selection bar
  "3 selected · Approve selected"; row click opens 21h.
- **29b Approve confirmation:** "Approve 3 timesheets?" naming the people and
  weeks; Cancel / Approve 3.
- **29c Return lines dialog** (opened from 21h): one reason field per selected
  line, each naming the line and its hours; Cancel / Return 2 lines.
- **29d Team:** team picker, week switcher, search; five summary tiles that
  filter; table PERSON · TEAM · STATUS · MON…SUN · LOGGED / EXPECTED; overdue
  rows flagged; bounded (25 per page).
- **29e Empty state:** nothing waiting ("You're all caught up", with a link to
  Decided). A Team page whose filters match nobody reuses the same block.
- **29f Decided:** the Decided view of Approvals.
- **29g Admin → Users:** a teal "Time reports" chip beside the role of people
  who hold the grant; the ⋯ menu's "Can view time reports" check item on MEMBER
  rows; the Role filter gains "Time reports".
- **29h Team, org-wide:** the same page for a `VIEW_TIME_REPORTS` holder: the
  team picker reads "Everyone" and offers every team and "No team".

## 6. Acceptance Criteria

| Criterion | Test |
|---|---|
| A member granted `VIEW_TIME_REPORTS` sees every active person on Team; after a revoke, Team answers 404 on their next request. | I, E |
| A manager sees their teams and descendant teams only; a person outside → their week answers 404. | I |
| A manager without a slot opens a person's week read-only; Approve/Return are absent and the API refuses with 404. | I, E |
| Granting to an admin, to yourself, or to a deactivated person → 409; any capability other than `VIEW_TIME_REPORTS` → 422; non-admin caller → 403. | U, I |
| Grant and revoke write `CAPABILITY_GRANTED` / `CAPABILITY_REVOKED`; a re-grant writes a new row. | I |
| Waiting lists exactly the weeks the approve endpoint would accept; a PROJECT-only approver's hours cover their projects' lines only. | U, I |
| Decided lists my decisions newest first, including those I made as an admin stand-in. | I |
| Bulk approve of a row whose week was resubmitted since loading reports "changed" and does not approve it. | I, E |
| Team summary counts cover the whole scope, not the page; Overdue follows the deadline. | U, I |
| Home's two panels link to the full pages. | E |
| Lists are keyset-paginated and no read runs per person. | I (query count) |

## 7. Validation (Zod, shared client ↔ server)

- `approvalsQuery`: `view` enum, `periodStart` ISO date, `userId` cuid,
  `cursor` opaque string ≤ 200, `limit` int 1–50.
- `teamQuery`: `periodStart` ISO date, `teamId` cuid or `"none"`, `status`
  enum, `q` trimmed 0–100, `cursor` ≤ 200, `limit` int 1–100.
- `capabilityParam`: enum of `GRANTABLE_CAPABILITIES`.
- Bulk approve and return: unchanged (37 §7, ADR-0067 §5).

## 8. Future Scope

- Tell the person when they are granted access (TS-20).
- ~~CSV export of a team week (TS-21)~~ — specified in ADR-0085 / 36_time_reports v2.0.
- Lift the 500-candidate bound on the waiting list (PERF-22).
- Reminders and overdue nudges (TS-8, needs GL-10).
- Time reports (36) on BR-1's rule (TS-13).
- More grantable capabilities, when a real need names one.
