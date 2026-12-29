# Database Design — EAGLES V1

**Status:** Draft v1.0 · **Owner:** Founding CTO · **Last Updated:** 2026-07-10

This is the canonical schema. `prisma/schema.prisma` (Phase 3) must match
this document exactly — the document is authored first; the ORM schema is
generated from it, not the reverse. Per `CLAUDE.md`, no code may introduce a
table, field, or relation that isn't listed here.

Related: `02_ER_Diagram.md`, `docs/04_API/openapi.yaml`, every
`docs/02_Modules/*.md`.

---

## 1. Conventions (apply to every table unless noted as an explicit exception)

| Convention | Rule |
|---|---|
| Primary key | `id String @id @default(cuid())` — collision-resistant, sortable-enough, no DB extension required (portable across Supabase/Azure Postgres) |
| Audit fields | `createdAt DateTime`, `updatedAt DateTime`, `createdBy String? → User.id`, `updatedBy String? → User.id`, `deletedAt DateTime?` (soft delete) |
| Soft delete | No hard deletes from application code. All "active" queries filter `deletedAt IS NULL` at the repository layer. |
| Tenancy | Every tenant-scoped table carries `organizationId String → Organization.id` (V1 has exactly one `Organization` row — see ADR-0001, Vision §8 A1) |
| Enums | Modeled as Prisma/Postgres enums, not free-text strings — see §3 |
| Explicit exception | `AuditLog` (§2.13) is itself an audit trail: it has `createdAt` + `actorId` but no `updatedAt`/`updatedBy`/`deletedAt` — it is immutable by design (Security Architecture §5) |

## 2. Entities

### 2.1 Organization
Multi-tenancy anchor (Vision §8 A1). V1 has exactly one row.

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| name | String | |
| domain | String | e.g. `consint.ai` — used by ADR-0005's `ALLOWED_EMAIL_DOMAINS` config, not enforced at the DB level |
| projectCreationPolicy | Enum `ProjectCreationPolicy` | `EVERYONE` (default) \| `RESTRICTED` — who may create projects (ADR-0090, §2.34) |
| + audit fields | | `createdBy`/`updatedBy` nullable (bootstrap row has no creator) |

### 2.2 User
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | |
| email | String (unique) | |
| name | String | |
| avatarUrl | String? | |
| passwordHash | String? | null if the user only ever signs in via SSO |
| orgRole | Enum `OrgRole` | `ADMIN` \| `MEMBER` — see §3.1 |
| isActive | Boolean | default `true`; deactivation is `isActive=false`, distinct from soft delete (BR-2 in BRD: users are never hard-deleted, and deactivation must not destroy issue attribution) |
| lastLoginAt | DateTime? | |
| notificationsEnabled | Boolean | default `true`; single global in-app notification toggle for V1 — granular per-notification-type preferences are V2 scope (`docs/02_Modules/16_profile.md` Future Scope) |
| + audit fields | | |

### 2.3 AuthAccount
Links a `User` to the identity provider(s) they've authenticated with.
Deliberately minimal — V1 does not call Google/Graph APIs on the user's
behalf, so no OAuth tokens are persisted, only enough to identify the link.

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| userId | String (FK → User) | |
| provider | Enum `AuthProvider` | `GOOGLE` \| `MICROSOFT_ENTRA` \| `CREDENTIALS` |
| providerAccountId | String | subject/object-id claim from the provider, or n/a for `CREDENTIALS` |
| createdAt | DateTime | (no update/delete — a linked account is removed by deleting the row, not soft-deleting) |

Unique constraint: `(provider, providerAccountId)`.

### 2.4 Project
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | |
| key | String | short uppercase code, e.g. `ENG` (Business Rules §4.1 in `04_issues.md`); unique per organization |
| name | String | |
| description | String? | |
| status | Enum `ProjectStatus` | `ACTIVE` \| `ARCHIVED` |
| issueKeyCounter | Int | default `0`; incremented transactionally on each new Issue to generate `key-N` (e.g. `ENG-42`) — see Issue §2.7 |
| + audit fields | | |

### 2.5 ProjectMember
Join table: a user's role **within a specific project**.

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| projectId | String (FK → Project) | |
| userId | String (FK → User) | |
| role | Enum `ProjectRole` | `LEAD` \| `MEMBER` \| `VIEWER` — see §3.2 |
| + audit fields | | |

Unique constraint: `(projectId, userId)`. BR: a project must always have at
least one `LEAD` (enforced in the service layer, not the DB — see
`docs/02_Modules/03_projects.md`).

### 2.6 Sprint
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| projectId | String (FK → Project) | |
| name | String | |
| goal | String? | |
| status | Enum `SprintStatus` | `PLANNED` \| `ACTIVE` \| `COMPLETED` |
| startDate | DateTime? | required to transition to `ACTIVE` |
| endDate | DateTime? | required to transition to `ACTIVE` |
| position | Int | order of the planned queue (FUT-8) |
| scopeSnapshotAt | DateTime? | when the committed scope (§2.6a) was recorded — at start; null = started before scope tracking (ADR-0091) |
| scopeSnapshotLate | Boolean | default false; true when the 2026-12-27 migration recorded a running sprint's contents, not its start |
| completedAt | DateTime? | when it was actually completed; null for sprints completed before 2026-12-27 (velocity orders by it) |
| + audit fields | | |

BR: only one `ACTIVE` sprint per project at a time (PRD FR-4.1) — enforced
in the service layer via a transactional check.

### 2.6a SprintScopeIssue (`sprint_scope_issues`, ADR-0091)
A sprint's scope as recorded by its lifecycle: one row per issue committed at
start, plus, at completion, one per issue that joined mid-sprint and was still
in. Read by velocity and burndown (11_reports BR-1, BR-4); written only by
sprint start and complete (07_sprint BR-3a).

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | cuid (random UUID text for rows written by the backfill) |
| sprintId | String (FK → Sprint) | |
| issueId | String (FK → Issue) | never a subtask (26_subtasks BR-5) |
| committed | Boolean | true = in the sprint when its scope was recorded |
| storyPoints | Int? | frozen when the row is written: at start (committed), at close (added) |
| estimateMinutes | Int? | frozen likewise |
| outcome | Enum `SprintScopeOutcome`? | `DONE` \| `CARRIED_OVER` \| `REMOVED`; null until the sprint completes |
| + audit fields | | |

Unique `(sprintId, issueId)`. No hard deletes; the rows are history.

### 2.7 Issue
The core entity.

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| projectId | String (FK → Project) | |
| key | String | `<Project.key>-<n>`, generated from `Project.issueKeyCounter`, immutable once set |
| type | Enum `IssueType` | `EPIC` \| `STORY` \| `TASK` \| `BUG` |
| title | String | |
| description | String? | rich text stored as sanitized HTML or Markdown — decided in `docs/02_Modules/04_issues.md` |
| status | Enum `IssueStatus` | `TODO` \| `IN_PROGRESS` \| `IN_REVIEW` \| `DONE` — the one fixed V1 workflow (PRD FR-3.2, non-goal: configurable workflows) |
| priority | Enum `IssuePriority` | `LOWEST` \| `LOW` \| `MEDIUM` \| `HIGH` \| `HIGHEST` |
| assigneeId | String? (FK → User) | nullable — unassigned is valid |
| reporterId | String (FK → User) | who filed it; distinct from `createdBy` conceptually but same value in V1 (no "filed on behalf of") |
| sprintId | String? (FK → Sprint) | null = in the backlog, not yet scheduled |
| epicId | String? (FK → Issue, self-relation) | only meaningful when `type != EPIC` |
| storyPoints | Int? | |
| rank | String | LexoRank-style string fractional key ordering the card within its status column / backlog (ADR-0009; generated by `fractional-indexing`) |
| dueDate | DateTime? | |
| resolvedAt | DateTime? | when the issue entered a `DONE`-category status; kept on a Done → Done move, `null` once it leaves Done. Non-null exactly when `status = DONE`. Written with the status by every writer through one rule (ADR-0088, 04_issues BR-17). Index `(projectId, resolvedAt)` for the `completedFrom/To` filter |
| + audit fields | | |

### 2.8 Label
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | labels are org-wide, not per-project (ADR-0018) |
| name | String | **case-insensitive** unique per org over live rows — a functional partial unique index `(organizationId, lower(name)) WHERE deletedAt IS NULL` (migration `20260723120000_labels_components`), not the exact `@@unique` (dropped). Lets `Bug`==`bug` and a soft-deleted name be reused (BR-3) |
| color | String | `#RRGGBB` hex, validated server-side |
| + audit fields | | soft-delete detaches from issues (ADR-0018 BR-6) |

### 2.9 IssueLabel
Join table, `(issueId, labelId)` unique. No audit fields beyond
`createdAt`/`createdBy` — it's a pure association with no independent
lifecycle to update.

### 2.9a Component
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| projectId | String (FK → Project) | components are **project-scoped** (ADR-0018) |
| name | String | case-insensitive unique per project over live rows — functional partial unique index `(projectId, lower(name)) WHERE deletedAt IS NULL` |
| description | String? | ≤ 500 chars |
| leadId | String? (FK → User, `ON DELETE SET NULL`) | default owner; adding the component to an **unassigned** issue routes it here (BR-3), never overwriting an existing assignee |
| + audit fields | | soft-delete detaches from issues |

### 2.9b IssueComponent
Join table, `(issueId, componentId)` unique. Pure association
(`createdAt`/`createdBy` only), mirroring IssueLabel — an issue may carry
several components (Jira parity, ADR-0018).

### 2.10 Comment
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| issueId | String (FK → Issue) | |
| authorId | String (FK → User) | |
| parentCommentId | String? (FK → Comment, self-relation) | supports one level of threading (a reply); a reply's own `parentCommentId` must point to a top-level comment, not another reply — no deeply nested chains in V1 (`docs/02_Modules/08_comments.md`) |
| body | String | sanitized rich text/Markdown; `@mentions` parsed at write-time to trigger notifications (no separate `Mention` table in V1 — see `docs/02_Modules/08_comments.md`) |
| + audit fields | | |

### 2.11 Attachment
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| issueId | String (FK → Issue) | |
| uploadedById | String (FK → User) | |
| fileName | String | original file name, shown in UI |
| storageKey | String | opaque key passed to `StorageAdapter`; never a raw public URL stored (signed URLs generated on read) |
| mimeType | String | validated server-side against an allow-list (Security Architecture §4) |
| sizeBytes | Int | validated server-side against a max size (Coding Standards / module doc) |
| commentId | String? (FK → Comment) | set when the file is on a comment (ADR-0062, 08_comments BR-10); indexed. The file is still the issue's |
| + audit fields | | |

### 2.12 Notification
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| userId | String (FK → User) | recipient |
| type | Enum `NotificationType` | `ASSIGNED` \| `MENTIONED` \| `STATUS_CHANGED` \| `COMMENT_ADDED` \| `UNBLOCKED` \| `AUTOMATION`, plus the timesheet values in §2.30 |
| entityType | Enum `NotificationEntityType` | `ISSUE` \| `COMMENT` \| `SPRINT` |
| entityId | String | id of the referenced entity (not a typed FK — polymorphic by design) |
| message | String | precomputed display text (avoids re-joining source data just to render the notification list) |
| isRead | Boolean | default `false` |
| readAt | DateTime? | |
| createdBy | String? (FK → User) | the actor whose action triggered this notification (may be null for system-generated notifications) |
| issueId | String? (FK → Issue) | the issue it is about, filled at creation (ADR-0076); null for timesheets. Backfilled from `entityId` for `ISSUE` rows |
| projectId | String? (FK → Project) | that issue's project, filled at creation (ADR-0076); serves the Inbox project filter. Index `[userId, projectId, createdAt, id]` |
| commentId | String? (FK → Comment, ON DELETE SET NULL) | the comment that caused a `MENTIONED` or `COMMENT_ADDED` row, so its link is the comment permalink (ADR-0086, 10 BR-8). Null for other types; not backfilled (older rows link to the issue). No index: never queried by comment |
| createdAt | DateTime | (no `updatedBy`/`deletedAt` — a notification's only mutation is `isRead`, handled via `updatedAt`) |
| updatedAt | DateTime | |

### 2.13 AuditLog
**Explicit exception to the standard audit-field convention** (§1) — this
table **is** the audit trail; append-only, per Security Architecture §5.

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | |
| actorId | String? (FK → User) | null for system actions |
| action | String | e.g. `PROJECT_DELETED`, `ROLE_CHANGED`, `USER_DEACTIVATED` |
| entityType | String | |
| entityId | String | |
| beforeData | Json? | |
| afterData | Json? | |
| issueId | String? | the issue the event is about, so one issue's history is one indexed read (ADR-0061). Set by `AuditLogService` from `entityId` for `Issue` rows and from `afterData.issueId` otherwise; backfilled the same way. No FK, like `entityId`. Index `(issueId, createdAt)` |
| createdAt | DateTime | |

**Dual purpose:** in addition to the security/compliance events in
Security Architecture §5, `Issue` status transitions are also written here
(`action: ISSUE_STATUS_CHANGED`, `beforeData: {status}`, `afterData:
{status}`) specifically so `docs/02_Modules/11_reports.md`'s cycle-time
report can compute time-in-status without a separate history table.

No `update`/`delete` service method is ever exposed for this table
(Security Architecture §5).

### 2.14 RecentItem
**Home personalization** (ADR-0012, `docs/02_Modules/02_home.md`). Implicit
per-user engagement signal powering "Continue working" and "recent projects".
**Intentional exception to the audit-field convention** (§1) — a mutable
personal *navigation* signal, not an audited domain entity (like Notification).

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| userId | String (FK → User) | |
| entityType | Enum `RecentEntityType` | `ISSUE` \| `PROJECT` (generic — extends to future entities) |
| entityId | String | soft reference (polymorphic by `entityType`), like `Notification.entityId` |
| interactionType | Enum `InteractionType` | latest interaction; weights the ranking (BR-3) |
| lastInteractedAt | DateTime | upserted on each interaction |

Unique `(userId, entityType, entityId)`; index `(userId, lastInteractedAt DESC)`.
**Distinct from `AuditLog`**: AuditLog is the immutable compliance record of
*changes*; RecentItem is a mutable personal signal (views included) — kept
separate so views never bloat the audit trail. Upserted on interaction; may move
off the request hot path at scale.

### 2.15 Favorite
**Home personalization** (ADR-0012). Explicit per-user pin (starred projects now;
generic `entityType` extends it later). Same documented audit-field exception;
unstarring **hard-deletes** the row (a preference row, not domain data — an
allowed exception to §1's no-hard-delete rule).

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| userId | String (FK → User) | |
| entityType | Enum `FavoriteEntityType` | `PROJECT` (extensible) |
| entityId | String | soft reference (polymorphic by `entityType`) |
| createdAt | DateTime | |

Unique `(userId, entityType, entityId)`; index `(userId, entityType)`.

### 2.16 FeatureFlag
**Admin control plane** (ADR-0023, `docs/02_Modules/13_admin.md`). Stores only
explicit per-org **overrides** — the flag *catalog* is a typed code registry, so
a flag with no row here takes its registry `defaultEnabled`. Gates
behavior/visibility only, never tenant isolation or RBAC (13_admin.md BR-5).

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | F-1 scope |
| key | String | must match a registered flag key; stale keys are inert |
| enabled | Boolean | the override value |
| + audit fields | | `updatedBy` records who flipped it; changes also written to `AuditLog` (`FEATURE_FLAG_CHANGED`) |

Unique `(organizationId, key)`. "Reset to default" hard-deletes the override
row (a config override, not audited domain data — the audit trail of the change
itself lives in `AuditLog`).

### 2.17 RateLimit
**Operational, not a domain entity** (ADR-0028, security finding F1). A
DB-backed fixed-window counter that throttles credential login (per IP+email)
and search (per user), with a reusable helper for other endpoints. Portable
(plain Postgres, no Redis) and atomic under concurrency (`INSERT … ON CONFLICT
(key) DO UPDATE SET count = count + 1 RETURNING count`).

| Field | Type | Notes |
|---|---|---|
| key | String (PK) | `"bucket:identifier:windowStart"` — one row per window |
| count | Int | hits in this window |
| expiresAt | DateTime | window end; indexed for purge |

**Explicit exception to the audit-fields / soft-delete convention (CLAUDE.md
rule 9):** rows are ephemeral operational state, carry no audit fields, and are
**hard-deleted** on expiry (opportunistic `DELETE WHERE expiresAt < now()`).

### 2.18 WorkLog + `Issue.estimateMinutes`
**Time tracking** (V2 Epic 1, ADR-0030, `docs/02_Modules/19_time_tracking.md`).
Estimate lives on the issue; actual time is per-user work logs.

- `Issue.estimateMinutes Int?` — original estimate in minutes (owned by the
  time-tracking service, not the issue-edit path; not OCC-bound).

| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| issueId | String (FK → Issue) | |
| userId | String (FK → User) | who logged the time |
| minutes | Int | 1…1440 per log (BR-2) |
| workDate | Date | day the work was done (≠ createdAt) |
| note | String? | optional |
| version | Int | OCC (ADR-0011) for author edits |
| + audit fields, deletedAt | | soft delete; author or LEAD (BR-4) |

Indexes: `(issueId, deletedAt)` (issue panel), `(userId, workDate)` (V2 workload
aggregation). RBAC/BRs in `19_time_tracking.md`.

### 2.19 Team + TeamMembership
**People axis** (V2 Epic 2, ADR-0031/0032, `docs/02_Modules/20_teams.md`).
Reporting structure orthogonal to `ProjectMember`.

`Team`:
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String (FK → Organization) | F-1 scope |
| name | String | 1…80 |
| managerId | String? (FK → User) | the team's manager (sees its work) |
| parentTeamId | String? (FK → Team) | nesting; cycle-checked in service |
| + audit fields, deletedAt | | soft delete; delete re-parents children |

Indexes: `(organizationId, deletedAt)`, `(parentTeamId)`, `(managerId)`.

`TeamMembership` — a link row, one team per user in V2:
| Field | Type | Notes |
|---|---|---|
| id | String (PK) | |
| teamId | String (FK → Team) | |
| userId | String (FK → User) | **unique** (single team, V2) |
| createdAt / createdBy | | who added, when |

**Exception to soft-delete (rule 9):** membership is a pure link — removal is a
**hard delete** (audited in `AuditLog`) so `unique(userId)` stays clean on re-add.
Manager visibility walks `parentTeamId` — see ADR-0032; computed once, by the
people-visibility rule (`PeopleVisibility`, ADR-0096).

### 2.20 Organization working week (ADR-0034 amendment)

`Organization` carries the working-time basis for every capacity metric:

| Column | Type | Default | Notes |
|---|---|---|---|
| `workingMinutesPerDay` | `Int` | `480` | Minutes in a working day. Stored in minutes so a 7.5-hour day is exact; edited in hours in the admin UI. |
| `workingDaysPerWeek` | `Int` | `5` | Working days in a week (1–7). |

`weeklyCapacity = workingMinutesPerDay × workingDaysPerWeek`. Both columns are
additive with defaults (migration `20260805210000_org_working_week`), so
existing rows keep the previous 40-hour behaviour. Consumed by Workload
(module 21); see `docs/12_Metrics/01_Metric_Definitions.md`.

> **§2.21–2.30 are DESIGNED** (ADR-0059 accepted 2026-11-13, module 37) and
> not yet in `prisma/schema.prisma`. "Audit" = `createdAt`, `updatedAt`, `createdBy`, `updatedBy`,
> `deletedAt` (soft delete).

### 2.21 `WorkLog` amendments (ADR-0059 §3.2)

| Column | Change | Notes |
|---|---|---|
| `organizationId` | **new**, `String` FK → Organization, NOT NULL after backfill | Tenant scope for activity logs, which have no issue (F-1). Backfilled from `issue → project`. |
| `issueId` | **now nullable** | |
| `activityId` | **new**, `String?` FK → Activity | |
| `projectId` | **new**, `String?` FK → Project | Activity entries only; issue entries derive it from the issue. |
| `clientId` | **new**, `String?` FK → Client | Activity entries only. |
| `billable` | **new**, `Boolean` NOT NULL default `false` | Resolved and stored at write (module 37 BR-10). |
| `billableOverridden` | **new**, `Boolean` NOT NULL default `false` | |
| `timesheetId` | **new**, `String` FK → Timesheet, NOT NULL after backfill | |
| `timesheetRowId` | **new**, `String` FK → TimesheetRow, NOT NULL after backfill | |

Constraints: `CHECK (num_nonnulls("issueId", "activityId") = 1)`;
`CHECK ("projectId" IS NULL AND "clientId" IS NULL) OR "activityId" IS NOT NULL`.
New indexes: `(timesheetId, workDate)` (the grid), `(timesheetRowId, workDate)`
(a cell), `(organizationId, workDate)` (org reports), `(activityId)`.
Existing `(issueId, deletedAt)` and `(userId, workDate)` stay.

### 2.22 `ActivityCategory`, `Activity`, `ActivityTeam`

**ActivityCategory** — `id`, `organizationId`, `name` (unique per org among
non-archived, case-insensitive), `position Int`, `archivedAt?`, audit.

**Activity**

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK | |
| categoryId | String FK → ActivityCategory | |
| name | String | unique per (org, category) among non-archived |
| description | String? | |
| billable | Boolean? | null = inherit project → client → policy |
| requiresProject | Boolean, default false | |
| requiresClient | Boolean, default false | |
| notesRequired | Boolean, default false | |
| visibleToAllTeams | Boolean, default true | false = only `ActivityTeam` teams |
| position | Int | order inside its category |
| archivedAt | DateTime? | archived activities keep history but leave pickers |
| + audit | | |

Index `(organizationId, categoryId, archivedAt)`.

**Admin rules (ADR-0084, `39_timesheet_admin.md`):** at most 50 categories and
500 activities per organization (service caps, so the admin list is a bounded
read). Archive, never delete. The shipped unique indexes
(`(organizationId, name)` on categories, `(categoryId, name)` on activities,
`(organizationId, name)` on clients) cover archived rows too, so a clashing
name is answered with "Restore" rather than a second row. No schema change.

**ActivityTeam** — `activityId`, `teamId`, `createdAt`, `createdBy`;
unique `(activityId, teamId)`. A pure link: removal is a hard delete, audited
(same exception as `TeamMembership`, §2.19).

### 2.23 `Client` and `Project` / `Issue` columns

**Client** — `id`, `organizationId`, `name` (unique per org,
case-insensitive), `currency` `Char(3)` ISO 4217, `defaultBillable Boolean`
default `true`, `archivedAt?`, audit. No rates, tax or conversion (brief §1).

**Project** + `clientId String?` FK → Client · `currency Char(3)?` (null = the
client's) · `defaultBillable Boolean?` (null = the client's).

**Issue** + `defaultBillable Boolean?` (null = the project's).

### 2.24 `Timesheet`

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK | |
| userId | String FK → User | the owner |
| periodStart | Date | |
| periodEnd | Date | inclusive; usually +6 days (ADR-0059 Q16) |
| policyId | String FK → TimesheetPolicy | the rules this week is judged by |
| status | `TimesheetStatus` | DRAFT · SUBMITTED · RETURNED · APPROVED |
| round | Int, default 0 | increments on each submit |
| submittedAt | DateTime? | latest submit |
| submittedLate | Boolean, default false | after the deadline (Q12) |
| approvedAt | DateTime? | |
| autoApproved | Boolean, default false | approved because no other approver existed (ADR-0059 §6.3); always audited |
| lockedAt | DateTime? | orthogonal to status (ADR-0059 §4) |
| lockedById | String? | null = locked by a rule or the migration |
| expectedMinutesAtSubmit | Int? | snapshot, so a later holiday sync never changes an approved week |
| version | Int, default 0 | OCC |
| + audit | | |

Unique `(userId, periodStart)`. Indexes `(organizationId, status, periodStart)`,
`(userId, periodStart DESC)`.

### 2.25 `TimesheetRow` and `PinnedTimesheetRow`

**TimesheetRow**

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| timesheetId | String FK | |
| position | Int | order in the grid (move up / down) |
| issueId / activityId | String? | exactly one (CHECK) |
| projectId / clientId | String? | activity rows only (CHECK) |
| billableOverride | Boolean? | null = resolve (module 37 BR-10) |
| pinnedRowId | String? FK → PinnedTimesheetRow | set when instantiated from a pin |
| returnedAt / returnedById / returnedReason | DateTime? / String? / String? | current round's return; history in `AuditLog` |
| version | Int, default 0 | OCC |
| + audit | | |

Index `(timesheetId, position)`. Duplicate work items are allowed (the
*Duplicate* action), so there is no uniqueness on the work item.

**PinnedTimesheetRow** — `id`, `organizationId`, `userId`, `issueId?` /
`activityId?` (CHECK exactly one), `projectId?`, `clientId?`, `position`,
audit. Index `(userId, position)`.

### 2.26 `TimesheetApproval`

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| timesheetId | String FK | |
| round | Int | the submit round this decision belongs to |
| relation | `ApproverRelation` | REPORTING · FUNCTIONAL · PROJECT |
| projectId | String? | set for PROJECT; scopes the approver to that project's rows |
| approverId | String FK → User | resolved at submit; never the owner |
| fallbackFrom | `ApproverRelation`? | set when this slot was filled by a §6.3 fallback |
| sequence | Int | order, used when `approvalMode = SEQUENTIAL` |
| status | `TimesheetApprovalStatus` | PENDING · APPROVED · RETURNED · SKIPPED |
| decidedAt | DateTime? | |
| comment | String? | ≤ 1000 |
| createdAt, createdBy | | append-only per round; never soft-deleted |

Indexes `(timesheetId, round)`, `(approverId, status)` (the approvals inbox's
waiting list) and, since ADR-0083, `(approverId, decidedAt DESC, id)` (its
Decided list, §2.33).

### 2.27 `TimesheetPolicy` (effective-dated, insert-only)

| Column | Type | Default |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK | |
| effectiveFrom | Date | a period start; unique `(organizationId, effectiveFrom)` |
| timezone | String (IANA) | set at org creation (Q7) |
| weekStartDay | Int 0–6 (0 = Sunday) | 1 (Monday) |
| dueWeekday | Int 0–6 | 1 (Monday) |
| dueTime | String `HH:MM` | `11:00` |
| reminderHoursBeforeDue | Int[] | `{24, 2}` |
| autoLockOnApproval | Boolean | true |
| lockAfterDays | Int? | null (no age-based lock) |
| overtimeDailyMinutes | Int? | null = `Organization.workingMinutesPerDay` |
| notesRequired | `NotesRequirement` | NONE |
| employeesMayOverrideBillable | Boolean | true |
| defaultBillable | Boolean | false |
| approverRelations | `ApproverRelation[]` | `{REPORTING}` (Q4) |
| approvalMode | `TimesheetApprovalMode` | PARALLEL |
| createdAt, createdBy | | rows are never updated or deleted (BR-2) |

**Proposed amendment (ADR-0084 §6, pending founder approval, not migrated):**
the one *scheduled* row (effective after today in its time zone) must be
replaceable and cancellable before it takes effect. Add `updatedAt DateTime
@updatedAt` (backfilled to `createdAt`), `updatedBy String?` and `deletedAt
DateTime?`, and make the unique `(organizationId, effectiveFrom)` partial
(`WHERE "deletedAt" IS NULL`, raw SQL). A row in force or past is still never
changed; every policy read filters `deletedAt IS NULL`. Without it, the build
replaces a scheduled row in place and offers no cancel.

### 2.28 `Holiday` and `EmployeeLeave`

Written only by the HR integration (and seeds/tests until it exists).

**Holiday** — `id`, `organizationId`, `date Date`, `name`, `source`
`AvailabilitySource` (MANUAL · HRONE), `externalId?`, audit. Unique
`(organizationId, date, name)`.

**EmployeeLeave** — `id`, `organizationId`, `userId`, `date Date`, `minutes
Int` (half days are 240 on an 8h day), `type String`, `status` `LeaveStatus`
(PENDING · APPROVED · CANCELLED), `source`, `externalId?`, audit. Index
`(userId, date)`. One row per person per day, so a three-day leave is three
rows and a half day is exact.

### 2.29 `Organization` / `User` columns

- `Organization.hrConnectedAt DateTime?` — null = HR not connected; expected
  hours then ignore §2.28 (module 37 BR-13/14).
- `User.functionalManagerId String?` FK → User —.

### 2.31 `IssueWatcher` (ADR-0063)

`id`, `issueId` FK → Issue, `userId` FK → User, `watching Boolean` (`false`
records an unwatch, which outranks participation), audit. Unique
`(issueId, userId)`; index `userId`. Rows exist only for people who pressed
the eye button: participants watch without one (10_notifications BR-5).

### 2.32 `HomeLayout` (ADR-0068)

`home_layouts`: `id`, `userId` unique FK → User, `layout Json`
(`{ rows: RowId[], hidden: PanelId[] }`, 02_home BR-26), audit fields. One row
per person; reset sets `deletedAt` and a later save clears it. Read is
forgiving (unknown ids dropped, missing rows restored in default order), write
is strict (Zod). Not mirrored to `audit_logs`: a personal display preference.

### 2.33 `UserCapabilityGrant` (ADR-0083)

`user_capability_grants` — one person holding one granted capability
(14_user_management BR-10–BR-13, 38_timesheet_approvals BR-1).

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK → Organization | tenant scope (F-1) |
| userId | String FK → User | the person who holds it |
| capability | String | allow-listed in the service (`GRANTABLE_CAPABILITIES`); today only `VIEW_TIME_REPORTS`. A string, not an enum, so the list can grow without a migration |
| createdAt, updatedAt | | |
| createdBy | String? | the admin who granted it |
| updatedBy | String? | the admin who revoked it |
| deletedAt | DateTime? | revoked; a later grant writes a new row |

- **Partial unique** `(organizationId, userId, capability) WHERE "deletedAt" IS
  NULL` (raw SQL in the migration, the labels/components pattern).
- Indexes `(userId, deletedAt)` (loaded with the actor on every request) and
  `(organizationId, capability, deletedAt)` (the Users filter).
- Back-relations: `User.capabilityGrants`, `Organization.capabilityGrants`.

**Also (ADR-0083):** `timesheet_approvals` gains the index
`(approverId, decidedAt DESC, id)` for the approvals inbox's Decided list
(§2.26's `(approverId, status)` keeps serving the waiting list).

### 2.34 `ProjectRequest` and `Organization.projectCreationPolicy` (ADR-0090)

Migration `20261227130000_project_creation_policy_and_requests`, purely
additive.

`organizations.projectCreationPolicy` — enum `ProjectCreationPolicy`
(`EVERYONE` · `RESTRICTED`), NOT NULL, default `EVERYONE`, so every existing
organization keeps today's behaviour (03_projects BR-14).

`project_requests` — a member asking for a project while creation is restricted
(03_projects BR-15–BR-22).

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK → Organization | tenant scope (F-1) |
| requesterId | String FK → User | who asked; becomes the LEAD on approval |
| name | String | 1–100 |
| key | String? | suggested key, the project-key rule; the reviewer may change it |
| reason | String | why, 1–500 |
| status | Enum `ProjectRequestStatus` | `PENDING` (default) · `APPROVED` · `DECLINED` · `CANCELLED`; final once left |
| decidedById | String? FK → User | the reviewer (approve/decline); null for cancel |
| decidedAt | DateTime? | when it was approved, declined or cancelled |
| declineReason | String? | ≤ 500, shown to the requester |
| projectId | String? FK → Project, **unique** | the project an approval created |
| createdAt, updatedAt | | |
| createdBy, updatedBy | String? | requester; the last person to change it |
| deletedAt | DateTime? | soft delete (never written by the app today) |

- Indexes `(organizationId, status, createdAt)` (the review list and its
  counts) and `(requesterId, status, createdAt)` (Your requests, the Projects
  page strip, the 5-pending cap).
- Approval writes `status`, `decidedById`, `decidedAt`, `projectId` in the
  project-creating transaction, conditional on `status = 'PENDING'`.
- Back-relations: `Organization.projectRequests`, `User.projectRequests`
  (`"ProjectRequester"`), `User.decidedRequests`
  (`"ProjectRequestDecider"`), `Project.request`.

### 2.35 `DayPlanItem` (ADR-0093)

`day_plan_items` — one issue in one person's plan for one organization day
(40_my_day, My Day).

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| organizationId | String FK → Organization | tenant scope (F-1); the teardown deletes by it |
| userId | String FK → User | the owner; every read and write is scoped to it (BR-12) |
| date | Date | the calendar date in the organization's time zone (BR-2) |
| issueId | String FK → Issue | shown only while the issue and its project are live and in the org (BR-9) |
| position | Int | 0..n−1 after a reorder; new items go last |
| doneAt | DateTime? | ticked in My Day; independent of the issue's status (BR-6) |
| createdAt, updatedAt, createdBy, updatedBy | | |
| deletedAt | DateTime? | removed; adding the issue again that day revives the row |

- **Unique** `(userId, date, issueId)`: one row per issue per person per day.
  It is also the index for "my plan for a day" and "my most recent earlier
  plan" (prefix `(userId, date)`).
- Back-relations: `User.dayPlanItems`, `Organization.dayPlanItems`,
  `Issue.dayPlanItems`. All FKs RESTRICT (no hard deletes, rule 9).
- Not mirrored to `audit_logs`: a personal plan, like `home_layouts`.
- Growth: about one row per person per planned issue per day; a retention
  purge is HOME-26.

### 2.36 `IssueChecklistItem` (ADR-0094)

`issue_checklist_items` — one step inside an issue (41_checklists). One list
per issue, so there is no checklist table: items hang off the issue.

| Column | Type | Notes |
|---|---|---|
| id | String (PK) | |
| issueId | String FK → Issue | the issue; tenant reached through its project |
| text | VARCHAR(500) | plain text, one line, trimmed (BR-4); `CHECK (char_length(btrim(text)) > 0)` |
| done | Boolean | default false |
| position | Int | dense 0-based order among live items; renumbered on move (BR-7) |
| doneById | String? FK → User | who ticked it; `SET NULL` on user delete |
| doneAt | DateTime? | when; `CHECK ("done" = ("doneAt" IS NOT NULL))` (BR-6) |
| createdAt, updatedAt, createdBy, updatedBy | | |
| deletedAt | DateTime? | soft delete; Undo clears it (BR-8) |

- Indexes `(issueId, position)` (the panel, and every card's `3/7`) and
  `(doneById)` (the FK).
- At most 100 live rows per issue, enforced in the service under
  `SELECT … FOR UPDATE` on the issue row (BR-3).
- Back-relations: `Issue.checklistItems`, `User.checkedItems`.
- Migration `20261227160000_issue_checklists`.

### 2.37 `SavedView.group` (ADR-0099)

`saved_views.group` — how a saved view groups the cross-project Issues list
(22_saved_views BR-21).

| Column | Type | Notes |
|---|---|---|
| group | `SavedViewGroup?` | `ASSIGNEE` \| `PRIORITY`; **null is the flat list** — what every view saved before this shows, so no default and no backfill |

- New enum `SavedViewGroup { ASSIGNEE, PRIORITY }`. No `NONE`: "ungrouped"
  has one spelling (null). Status grouping isn't offered across projects
  (statuses are per project).
- No index: never filtered on; read with its row.
- `scope=all` (ADR-0098) is not a column: it is a filter term, kept in
  `saved_views.filter` (JSON, validated by `issueFilterSchema`).
- Migration `20261227180000_saved_view_grouping`.

### 2.30 Enum and value additions

`TimesheetStatus`, `ApproverRelation`, `TimesheetApprovalStatus`,
`TimesheetApprovalMode` (PARALLEL · SEQUENTIAL), `NotesRequirement`
(NONE · BILLABLE · ALL), `AvailabilitySource`, `LeaveStatus` — values above.
`FavoriteEntityType` + `ACTIVITY`. `NotificationType` + `TIMESHEET_SUBMITTED`,
`TIMESHEET_RETURNED`, `TIMESHEET_APPROVED`, `TIMESHEET_UNLOCKED`,
`WORKLOG_REMOVED` (a LEAD removed your time, ADR-0059 Q8), `TIMESHEET_RECALLED`
(the owner recalled a week you were asked to approve, ADR-0086).
`NotificationEntityType` + `TIMESHEET`.
ADR-0090: `NotificationType` + `PROJECT_REQUESTED`, `PROJECT_REQUEST_APPROVED`,
`PROJECT_REQUEST_DECLINED`; `NotificationEntityType` + `PROJECT_REQUEST`; new
enums `ProjectCreationPolicy` and `ProjectRequestStatus` (§2.34).
ADR-0097: `DashboardWidgetType` + `THROUGHPUT`, `CYCLE_TIME`,
`DELIVERY_ROLLUP` (delivery cards, 25_dashboards BR-15), migration
`20261227170000_dashboard_delivery_widgets` (additive `ALTER TYPE … ADD
VALUE`). No column: a delivery card's options (`weeks`, `projectId`,
`teamId`, and the rollup's `groupBy`) are stored in the existing
`dashboard_widgets.filter` JSON and validated per type by the application.
ADR-0099: new enum `SavedViewGroup` (`ASSIGNEE`, `PRIORITY`) on
`saved_views.group` (§2.37).

## 3. Enums Reference

### 3.1 `OrgRole`
`ADMIN` — full org administration (users, roles, org settings).
`MEMBER` — standard employee.

### 3.2 `ProjectRole`
`LEAD` — manages project settings, sprints, membership.
`MEMBER` — creates/edits issues, participates in sprints/board.
`VIEWER` — read-only.

> These two enums are the A5 assumption flagged in `docs/07_Security/01_Security_Architecture.md §2` — confirmed as the V1 baseline by proceeding into Phase 2; still revisit if founder feedback differs before Phase 3 generates the Prisma schema.

### 3.3 `RecentEntityType` / `FavoriteEntityType` (Home, ADR-0012)
`RecentEntityType`: `ISSUE` \| `PROJECT`. `FavoriteEntityType`: `PROJECT`. Kept
as small explicit enums (not free-text) so a new personalizable entity is a
one-line, reviewed addition.

### 3.4 `InteractionType` (Home "Continue working", BR-3)
`VIEWED` \| `ASSIGNED` \| `MENTIONED` \| `COMMENTED` \| `TRANSITIONED` \|
`EDITED` — ordered by engagement weight (active work outranks a passive view).

## 4. Relationships Overview

- `Organization` 1—* `User`, `Project`, `Label`, `AuditLog`
- `Project` 1—* `ProjectMember`, `Sprint`, `Issue`
- `User` 1—* `ProjectMember`, `Issue` (as assignee/reporter), `Comment`, `Attachment`, `Notification`
- `Sprint` 1—* `Issue` (optional — null while in backlog)
- `Sprint` 1—* `SprintScopeIssue` *—1 `Issue` (ADR-0091)
- `Issue` 1—* `Comment`, `Attachment`, `IssueLabel`; self-relation to `Epic` (an `Issue` of type `EPIC`)
- `Comment` 1—* `Comment` (self-relation via `parentCommentId`, one level of replies only)
- `Label` *—* `Issue` via `IssueLabel`

Full visual: `02_ER_Diagram.md`.

## 5. Indexing Strategy

| Table | Index | Reason |
|---|---|---|
| `User` | unique `email` | login lookup |
| `Project` | unique `(organizationId, key)` | key uniqueness + org-scoped listing |
| `ProjectMember` | unique `(projectId, userId)`; index `userId` | membership checks, "my projects" queries |
| `Issue` | unique `(projectId, key)`; unique `(projectId, status, rank)` (ADR-0010, `COLLATE "C"`); index `(projectId, sprintId, rank)` (backlog, ADR-0013); index `(sprintId)`; index `(assigneeId, status)`; index `(projectId, resolvedAt)` (ADR-0088); index `(updatedAt DESC, id)` and GIN `gin_trgm_ops` on `title` (`pg_trgm`) (ADR-0102, migration `20261228100000_issue_list_sort_and_title_trigram`); index `(epicId)` and `(projectId, type, createdAt DESC, id DESC)` (ADR-0103, migration `20261229100000_epic_lookup_indexes`) | board (per-status, rank order), backlog (unscheduled, rank order), "my issues", "completed between these days" (Home's Completed list) |; the cross-project list's default order and substring title search (PERF-27); an epic's children, and a project's epics in picker order (PERF-34/35)
| `Comment` | index `issueId` | issue detail view |
| `Notification` | index `(userId, isRead)` | notification bell query |
| `AuditLog` | index `(organizationId, createdAt)`; index `(organizationId, actorId, createdAt)` (PERF-24, migration `20261227110000_audit_log_actor_index`) | audit review, newest-first; the trail filtered by actor (13_admin BR-2a) |
| `FeatureFlag` | unique `(organizationId, key)` | per-org flag override lookup (ADR-0023) |
| `ProjectRequest` | index `(organizationId, status, createdAt)`; index `(requesterId, status, createdAt)`; unique `projectId` | review list + counts; a person's requests; one request per project (ADR-0090) |
| Full-text search | `GIN` expression indexes: `to_tsvector('english', title \|\| description)` on `Issue`, `to_tsvector('english', name \|\| key)` on `Project` (migration `20260723130000_search_fts`) | PRD FR-6.1, `docs/02_Modules/12_search.md`, ADR-0021 |

## 6. Formerly Open Items — Now Decided

- `ProjectRole`/`OrgRole` granularity (§3): **confirmed as-is**. The
  2026-07-12 decision that org `ADMIN` carries no implicit project powers was
  later **reversed by ADR-0024 (2026-07-23)**: an org `ADMIN` is now an
  *effective* `LEAD` on every project in its org (authorization-only, no
  membership rows) — see `docs/02_Modules/15_roles.md`.
- `description`/`Comment.body` storage format: **founder-confirmed
  (2026-07-12): Markdown source**, sanitized at render. (For reference:
  Jira Cloud uses its proprietary ADF JSON format, Asana a restricted
  HTML subset — both serve collaborative-editing needs V1 doesn't have;
  Markdown remains convertible to a richer format later if V2+ needs it.)
- Attachment max size / MIME allow-list: defaults in
  `docs/02_Modules/09_attachments.md` (25 MB, allow-list per BR-3) stand
  unless founders object before the Attachments module is built (Phase 5).
