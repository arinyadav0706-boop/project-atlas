# ADR-0083: Timesheet approvals inbox, team timesheets, and per-person capability grants

**Status:** Accepted (2026-12-17, founder: per-person grant; grants revoked on promotion). Docs and Stitch design first; the build follows
once these are reviewed (plan row 25).
**Date:** 2026-12-17
**Deciders:** Founders (Arin, 2026-12-17: TS-9 next; `VIEW_TIME_REPORTS` reaches
non-admins by a per-person grant; design in Stitch first)
**Amends:** ADR-0059 §6.4 and closes its Q6; ADR-0022 §1 (`resolveCapabilities`);
37_timesheets (approver read access, the `?timesheet=` view); 14_user_management;
13_admin; 02_home (the two timesheet panels gain "View all").
**Implements:** TS-9. New module doc `docs/02_Modules/38_timesheet_approvals.md`.

## Context

Screen 1 (My timesheet, module 37) shipped the whole approval lifecycle, but
only in the API. An approver can act on a week only from a notification link
(`/timesheets?timesheet=<id>`, Stitch 21h) or from Home's "Timesheet approvals"
card, which shows five rows. A manager sees their people's logged hours for the
current week on Home, and nothing for any other week. Nobody can answer "who in
my team hasn't submitted last week?" in the app.

ADR-0059 §6.4 settled who may see whose hours: everyone sees their own,
managers see their teams and descendant teams (ADR-0032), and anyone else needs
the capability `VIEW_TIME_REPORTS`. It left open how a non-admin gets that
capability (Q6) until this screen. Today `resolveCapabilities` gives an org
ADMIN every capability and everyone else none, so HR, who are usually not org
admins, have no way in.

## Decision

### 1. Per-person capability grants (closes ADR-0059 Q6)

- A new table **`user_capability_grants`** (`UserCapabilityGrant`) records that
  one person holds one capability (schema in §6).
- **Only allow-listed capabilities are grantable.** The allow-list is a constant
  next to `AdminCapability`: `GRANTABLE_CAPABILITIES = [VIEW_TIME_REPORTS]`. The
  admin console capabilities (`MANAGE_USERS`, `MANAGE_TEAMS`, …) are never
  grantable: they stay with the org ADMIN role. The service refuses any other
  value with 422, and the database stores a plain string so the allow-list can
  grow without a migration.
- **`VIEW_TIME_REPORTS` joins the capability set.** It is not an admin-console
  capability, but `resolveCapabilities` stays the one place where people become
  capabilities (ADR-0022 §1):
  - an org ADMIN holds every capability, `VIEW_TIME_REPORTS` included;
  - a MEMBER holds the capabilities granted to them that are on the allow-list
    (a value that later leaves the allow-list stops working at once).
- **How a grant reaches a request.** `Actor` gains `grants: readonly string[]`.
  `getActor` already re-reads the user's live state on every request (ADR-0029
  F2); the grants come back in the same read (one relation on the same primary
  key lookup), and `getActor` is `cache()`-wrapped, so a render still resolves
  it once. A grant or a revoke takes effect on the person's next request.
  Synthetic actors (automations, API tokens) carry the grants of the person they
  act for; the automation actor carries none.
- **Who grants.** An org admin holding `MANAGE_USERS`, from Admin → Users. Rules:
  - The person must be an **active MEMBER** of the same organization. Granting to
    an ADMIN is refused with 409 ("Admins already see everyone's time"), which
    also covers granting to yourself, since only admins grant.
  - Granting to a deactivated person is refused with 409; revoking from one is
    allowed.
  - Granting twice is idempotent (200, nothing written). Revoking a capability
    the person doesn't hold is idempotent too.
  - **Promotion to ADMIN revokes every grant** the person holds, in the same
    transaction as the role change, each audited as `CAPABILITY_REVOKED` with
    reason "promoted to admin" (founder decision, 2026-12-17). An admin already
    holds every capability, and a later demotion must not bring access back
    silently: after a demotion they hold nothing extra until granted again.
  - Deactivation keeps the grant, inert, because a deactivated person has no
    session at all; reactivation brings it back, and the Users table shows it
    throughout.
- **Revoke = soft delete** (`deletedAt`), per CLAUDE.md rule 9. A later grant
  writes a new row, so the history of who held what, and when, stays readable.
- **Audit:** `CAPABILITY_GRANTED` and `CAPABILITY_REVOKED`, entity `USER`, the
  person's id, `afterData: { capability }`. The audit log (Stitch 25d) labels them
  "gave {name} access to time reports" / "removed {name}'s access to time
  reports". No notification to the person in V1 (logged as TS-20).

### 2. Who sees whose timesheets (restates ADR-0059 §6.4 as one rule)

One function in the timesheets service, `timeScope(actor)`, used by every read
on this screen and by the `?timesheet=` view:

| Viewer | Sees |
|---|---|
| Anyone | Their own weeks (unchanged). |
| An approver | The weeks they are, or were, asked to approve; a PROJECT-only approver sees only their project's lines (37 BR-31, unchanged). |
| A team manager | Everyone in the teams they manage and their descendant teams — `TeamService.getManagedUserIds` (ADR-0032). Read-only. |
| A `VIEW_TIME_REPORTS` holder (every org ADMIN, and MEMBERs granted it) | Everyone in the organization. Read-only. |

- Out-of-scope or cross-org → **404, never 403** (37 BR-32).
- **Seeing is not deciding.** Approve, return and unlock are unchanged: only a
  slot holder (or an admin stand-in, ADR-0059 §6.3) decides, and only an org
  admin unlocks.
- `VIEW_TIME_REPORTS` gives **nothing else**: not Workload, not My team, not
  Reports. Workload keeps its own rule (21 BR-8: managers, and admins holding
  `MANAGE_TEAMS`).
- Time reports (module 36) is still a spec. When it is built (TS-13), its BR-6
  uses this rule instead of `MANAGE_TEAMS`.

### 3. The approvals inbox — `/timesheets/approvals` (Stitch 29)

- Extends the existing **`GET /timesheets/approvals`** (ADR-0067 §5) instead of
  adding a second endpoint. New query: `view=waiting|decided` (default
  `waiting`), `periodStart`, `userId`, `cursor`, `limit` (1–50). Home keeps
  calling it with `limit=5` and no other parameter, and gets what it gets today.
- **Waiting** keeps ADR-0067's two reads and the shared `actionableSlots`
  predicate. It still reads at most 500 candidate sheets (`QUEUE_CANDIDATES`);
  the inbox shows the true total of actionable weeks up to that bound, and says
  "500+" beyond it (PERF-22). Rows come newest submission first, grouped on the
  page by week.
- **Decided** lists the slots I decided — `TimesheetApproval` rows with
  `approverId = me` and status APPROVED or RETURNED (the decide path writes the
  decider into `approverId`, so an admin stand-in finds their own decisions too)
  — newest `decidedAt` first, keyset-paginated. It needs one new index (§6).
- Each row adds to today's DTO: `visibleBillableMinutes`, `expectedMinutes`
  (`expectedMinutesAtSubmit`), `submittedLate`, `resubmitted` (round > 1),
  `relations` (the relation names of my slots, and the project name for a
  PROJECT slot), `status` and, for decided rows, `decision` and `decidedAt`.
  Minutes follow BR-31: a PROJECT-only approver sees only their projects' lines.
- **Bulk approve** reuses `POST /timesheets/approvals/approve` unchanged: rows
  are selected on the page (each carries its round), and a confirmation names
  how many weeks and whose before anything is sent. Return stays one week at a
  time, from the week itself (Stitch 21h), because each returned line needs its
  own reason.
- Opening a row goes to the existing approver view, `/timesheets?timesheet=<id>`
  (Stitch 21h). Its Return dialog, built without a Stitch design in module 16,
  gets one now (Stitch 29c).

### 4. Team timesheets — `/timesheets/team` (Stitch 29d)

- **New endpoint `GET /timesheets/team`**: `periodStart` (default: the current
  period), `teamId` (includes its descendant teams), `status`
  (`all|not_submitted|waiting|returned|approved`), `q` (name), `cursor`,
  `limit` (1–100, default 25).
- **Who is listed:** the active people in the viewer's scope (§2), minus the
  viewer (their own week is My timesheet), sorted by name. A manager's team
  picker lists the teams they manage and their descendants; a
  `VIEW_TIME_REPORTS` holder's lists every team plus "Everyone" and "No team".
- **Per person:** name, avatar, team, the week's status (`NOT_STARTED` when no
  timesheet exists, otherwise DRAFT · SUBMITTED · RETURNED · APPROVED, plus
  `autoApproved`, `locked`, `submittedLate`), `overdue` (the deadline, BR-3, has
  passed and the week is not SUBMITTED or APPROVED), minutes per day (seven
  values), logged and expected minutes (the same `planDays` as Home's Team
  timesheets panel), and the `timesheetId` when one exists.
- **Summary:** counts for the whole scope and week, not just the page: people,
  not submitted (of which overdue), waiting for approval, returned, approved.
  The tiles on the page are filters, like Admin → Users (ADR-0080).
- **Opening a person** goes to `/timesheets?timesheet=<id>`, read-only for a
  manager or holder who has no slot; a person whose week is NOT_STARTED has
  nothing to open, and their row says so.
- **No reminders, no export, no money.** Reminders need the scheduler (TS-8,
  GL-10); export is TS-21; rates are TS-11. *(Amended by ADR-0085 §5,
  2026-12-25: the Team tab gains Export CSV.)*
- Reads are bounded: one page of people (keyset on name, id); their timesheets
  in one read by `(userId, periodStart)` (existing unique index); their minutes
  per day in one grouped read over `work_logs (userId, workDate)` (existing
  index); the summary counts in one grouped read. No per-person query.

### 5. Navigation

- `/timesheets` gains a tab row: **My timesheet · Approvals · Team**.
  - Approvals shows to anyone who holds or has held an approval slot, and to org
    admins; its badge is the waiting count.
  - Team shows to team managers (`TeamService.managesAnyTeam`) and to
    `VIEW_TIME_REPORTS` holders.
  - Hiding a tab is presentation only. The services decide: `/timesheets/team`
    answers 404 for anyone with an empty scope, and `/timesheets/approvals`
    only ever lists the caller's own slots.
- Home's "Timesheet approvals" card and "Team timesheets" panel each gain
  "View all →" to these pages (the lists rule: top-N plus a full page).

### 6. Schema (one migration, additive)

```prisma
model UserCapabilityGrant {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id])
  userId         String
  user           User         @relation("CapabilityGrantUser", fields: [userId], references: [id])
  /// An allow-listed capability (GRANTABLE_CAPABILITIES); today only VIEW_TIME_REPORTS.
  capability     String

  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  createdBy String?   // the admin who granted it
  updatedBy String?   // the admin who revoked it
  deletedAt DateTime? // revoked

  @@index([userId, deletedAt])
  @@index([organizationId, capability, deletedAt])
  @@map("user_capability_grants")
}
```

- A **partial unique index** in the migration SQL: `(organizationId, userId,
  capability) WHERE "deletedAt" IS NULL`, so a person holds a capability at most
  once at a time while revoked rows stay as history (the labels/components
  pattern, `20260723120000_labels_components`).
- `@@index([userId, deletedAt])` loads an actor's live grants with the actor;
  `@@index([organizationId, capability, deletedAt])` serves the Users filter
  "Time reports".
- **`timesheet_approvals`: new index `(approverId, decidedAt DESC, id)`** for the
  Decided list. The existing `(approverId, status)` stays for the waiting read.
- `User` gains the back-relation `capabilityGrants UserCapabilityGrant[]`;
  `Organization` gains `capabilityGrants`.
- `AuditAction` values are strings today; `CAPABILITY_GRANTED` and
  `CAPABILITY_REVOKED` are added to the audit labels (`audit-actions.ts`).

## Alternatives considered

| Option | Rejected because |
|---|---|
| **A new org role (e.g. HR)** beside ADMIN and MEMBER | Every future need becomes a role, and roles multiply (HR, Finance, HR-and-Finance). It changes the `OrgRole` enum that the whole RBAC model, sessions and 15_roles key on. A grant is narrower and reversible per person. |
| **Not yet**: approvals and the team view for approvers, managers and admins only | Leaves HR, the people the capability exists for (ADR-0059 §6.4), with no way in, and the decision was already deferred once. |
| A boolean `User.canViewTimeReports` | One column per capability; no history of who granted it and when beyond the audit log; the next grantable capability is another migration. |
| Grants as a JSON array on `User` | No partial unique, no per-grant audit fields, and the Users filter can't use an index. |
| A second "approvals inbox" endpoint | Two lists of the same slots would drift from the one predicate ADR-0067 §5 made shared. Extending the existing endpoint keeps one rule. |
| Bulk **return** from the inbox | Each returned line needs its own reason (BR-26); returning many weeks at once would push people into one meaningless reason. |
| Showing `VIEW_TIME_REPORTS` holders Workload too | Workload is about assigned work, not hours, and has its own rule. Widening it is a separate decision. |

## Consequences

- **Positive:** approvers have a real inbox and history; managers can see any
  week, not only the current one; HR gets in without being made admins; the
  capability model gains its first non-admin path while `resolveCapabilities`
  stays the single seam; Home's two panels get the "View all" they lacked.
- **Negative / accepted:**
  - one new table and two new indexes (one migration, additive, no backfill);
  - `Actor` grows a field. Built as optional (`grants?`), absent meaning no
    grants, so it fails closed and the ~210 hand-built test actors stay as they
    are; every real actor (session, API token) sets it;
  - the waiting list stays bounded at 500 candidate sheets (PERF-22);
  - promotion to ADMIN revokes grants, so a demoted person must be granted
    again (deliberate: no access returns silently).
- **Follow-up (backlog):** TS-20 tell the person when they are granted access;
  TS-21 CSV export of a team week; PERF-22 the 500-candidate bound; TS-8
  reminders (unchanged, needs GL-10); TS-13 Time reports on this rule.
