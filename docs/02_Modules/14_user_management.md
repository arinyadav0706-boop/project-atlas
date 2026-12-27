# Module: User Management

**Status:** Accepted v2.4 · **Owner:** Founding CTO · **Last Updated:** 2026-12-27 (people directory is not user management, ADR-0101)

## Overview

User Management is the **identity & access platform service** for EAGLES: the
authoritative source of *who exists*, *what org role they hold*, and *whether
they may sign in*. It mounts into the Admin console (`13_admin.md`) as the
**Users** tab, gated by `AdminCapability.MANAGE_USERS` (ADR-0022), and is
consumed by every other module through shared seams rather than each module
re-implementing user logic.

It is designed as a core platform capability with a clear MVP / Foundation /
Future split, aligned with a Jira-scale identity model but without building
tables we don't need yet (CLAUDE.md rule #10).

| Tier | Capability |
|---|---|
| **MVP (now)** | List users (paginated, searchable, role/status filters), invite a user, change org role, deactivate/reactivate — all ADMIN-gated, audited, with the last-admin guard. The people pickers read a separate, non-admin **directory** (`GET /people`, ADR-0101): active people only, name/email/avatar/team, no role, status or sign-in fields. |
| **Foundation (now)** | The `User` lifecycle model (invited→active→deactivated, soft-delete-safe), the centralized permission engine (ADR-0024) that resolves effective roles, and audit-action taxonomy for every user event — the extension points the Future items build on. |
| **Future** | Workspaces & teams, groups, custom roles, permission inheritance, bulk CSV invite, SSO auto-link, SCIM provisioning/deprovisioning. All additive — see Extensibility. |

## RBAC & authentication boundaries

- Every mutation requires `MANAGE_USERS` (ADR-0022), enforced server-side in the
  service layer (Coding Standards §7). In V1 that resolves to `orgRole = ADMIN`.
- **Org role vs. project role are separate axes** (`15_roles.md`). This module
  manages the **org** role (`ADMIN`/`MEMBER`). Project membership/roles are
  managed per-project (Project Settings → Members). Note: since **ADR-0024** an
  org `ADMIN` is an effective project `LEAD` everywhere — so promoting a user to
  `ADMIN` here grants them lead powers across all projects.
- **Deactivation is the auth boundary**: `isActive = false` blocks sign-in
  (`01_authentication.md` BR-4, already enforced in `auth-config`). This module
  flips the flag; auth reads it.

## Database

`User` (`docs/03_Database/01_Database_Design.md §2.2`). **Since ADR-0083** also
`UserCapabilityGrant` (§2.33): a person's granted capabilities,
`VIEW_TIME_REPORTS` and (since ADR-0090) `CREATE_PROJECTS` (BR-10–BR-13).
Uses `orgRole`, `isActive`, `lastLoginAt`, `passwordHash` (null for invited-but-
never-signed-in), audit fields, and `deletedAt` (soft delete). Invited users are
real `User` rows created ahead of first sign-in so SSO/credentials match by
email instead of duplicating (BR-2).

## Business Rules

- BR-1: Only holders of `MANAGE_USERS` may invite, deactivate/reactivate, or
  change a user's `orgRole`.
- BR-2: Inviting creates a `User` (`isActive = true`, `passwordHash = null`)
  before first sign-in; the first successful login matches this row by email.
- BR-3: If `ALLOWED_EMAIL_DOMAINS` (ADR-0005) is set, inviting an out-of-domain
  email is rejected at invite time (fail fast).
- BR-4: Deactivating sets `isActive = false` — **never** a hard/soft delete of
  the `User` row (preserves issue attribution, comment authorship, audit).
- BR-5: The org must always keep **≥ 1 active ADMIN** — the service refuses to
  deactivate or demote the last active admin (mirrors "last LEAD", `03_projects.md`).
- BR-6: Deactivation leaves `ProjectMember` rows intact (reactivation restores
  access with history unchanged).
- BR-7: Every lifecycle action is audited (`USER_INVITED`, `USER_ROLE_CHANGED`,
  `USER_STATUS_CHANGED`, before/after) via the shared audit taxonomy.
- BR-8: Tenant scope (F-1): admins only ever see/modify users in their own org.
- BR-9: An admin cannot change **their own** `orgRole` or `isActive` at all
  (ADR-0080; before it, only a change that broke BR-5 was refused). The service
  answers `409` "You can't change your own role or deactivate yourself.";
  another admin makes the change. BR-5 still guards the last active admin.
- BR-10 (ADR-0083): An admin with `MANAGE_USERS` may **grant or revoke an
  allow-listed capability**: `VIEW_TIME_REPORTS` (see someone else's
  timesheets, 38_timesheet_approvals BR-1) and, since ADR-0090,
  `CREATE_PROJECTS` (create projects while the organization restricts it, and
  review project requests, 03_projects BR-14/BR-17). Any other capability →
  `422`.
- BR-11: Grants go only to **active MEMBERs** of the org. An ADMIN (yourself
  included) → `409` "Admins already see everyone's time." (for
  `CREATE_PROJECTS`: "Admins can already create projects."); a deactivated person
  → `409` "Reactivate {name} first." Revoking from a deactivated person is
  allowed. Both actions are idempotent.
- BR-12: A revoke is a soft delete; a later grant writes a new row. Audited as
  `CAPABILITY_GRANTED` / `CAPABILITY_REVOKED` (entity USER, `{ capability }`).
- BR-13: Making a person ADMIN revokes their grants in the same change (each
  audited `CAPABILITY_REVOKED`, reason "promoted to admin"); a later demotion
  restores nothing. A deactivated person's grant is kept, inert, and applies
  again on reactivation; the table always shows it (ADR-0083).
- BR-14 (2026-12-26, audit S-14, S-15): changing someone's role always asks first,
  and so does deactivating (reactivating doesn't — it only restores access).
  The status filter adds **Invited**: active and never signed in, by SSO or
  password (`lastLoginAt` and `passwordHash` both null — the same test as
  `hasSignedIn`).

## API (`docs/04_API/openapi.yaml`)

- `GET /admin/users` — paginated list (`page`/`pageSize`, `q`, `role`, `status`).
- `POST /admin/users` — invite (`email`, `name`, `orgRole`).
- `PATCH /admin/users/{userId}` — change `orgRole` and/or `isActive`. `409`
  for your own row (BR-9) or the last active admin (BR-5).
- `PUT` / `DELETE /admin/users/{userId}/capabilities/{capability}` — grant /
  revoke (BR-10–BR-13), returning the user (ADR-0083).
- `GET /admin/users` also takes `capability=VIEW_TIME_REPORTS|CREATE_PROJECTS`, and each user
  carries `grantedCapabilities: string[]`.

All require `MANAGE_USERS`; non-holders get `403`; cross-org ids get `404`.

## UI

**Users** (`/admin/users`, Stitch 24b–24d, ADR-0080):

- **Four KPI tiles that act as filters:** All, Active, Deactivated, Admins.
  - Each number is the total of the list query with that one filter
    (`UserManagementService.totals`), ignoring the search and filters in
    force.
  - A click sets exactly that filter (All clears both); the tile in force has
    a 2px blue border.
- **The filter row:** a search pill ("Search name or email…", on Enter),
  "Role: All / Admin / Member" and "Status: All / Active / Deactivated" pills,
  and **Invite user** on the right. All of it lives in the URL (`q`, `role`,
  `status`, `page`, `pageSize`).
- **The table:** USER (avatar, name, email, a "You" chip) · ROLE (an Admin
  pill; Member as words) · STATUS (Active or Deactivated, plus Invited when
  they've never signed in) · LAST LOGIN ("Today", "Thu Nov 12", or "Never") ·
  ⋯.
  - Rows are newest account first, and a deactivated row is dimmed.
  - ⋯ holds Make admin / Make member and Deactivate / Reactivate, and on a
    MEMBER row a **"Can view time reports"** check item (Stitch 29g, BR-10).
  - A person holding `VIEW_TIME_REPORTS` shows a teal **Time reports** chip
    after the role (greyed while the person is deactivated, BR-13). The Role filter gains
    **Time reports**.
  - Since ADR-0090 the ⋯ menu also has **"Can create projects"** ("Create
    projects and review requests when creation is limited"); a holder shows a
    blue **Creates projects** chip, and the Role filter gains **Creates
    projects** (`capability=CREATE_PROJECTS`; Admin → Organization links here).
  - A refused change (409) shows a toast and shakes the row once.
- **The pager:** "Showing 1–25 of 512", round page buttons, 10/25/50/100 per
  page.
- **Your own row (24d):** a lock on the role pill, no ⋯, and the tooltip
  "You can't change your own role or deactivate yourself. The organization
  always keeps at least one active admin." (BR-9).
- **Invite user (24c):** Name, Email and Org role (default Member), with the
  helper "Admins can manage the whole organization and act as lead on every
  project."
  - An out-of-domain email (BR-3) or one already in use is shown under Email.
  - Send invite stays disabled until the email changes.

## Acceptance Criteria

- An ADMIN invites `x@allowed.com`; later that email signs in and matches the
  pre-created row (no duplicate).
- With `ALLOWED_EMAIL_DOMAINS=consint.ai`, inviting `x@other.com` fails
  immediately with a clear reason.
- Deactivating a user blocks their next sign-in; their issues/comments remain
  attributed; reactivating restores access with memberships intact.
- Attempting to deactivate or demote the **last active ADMIN** returns `409`.
- An admin changing their own role or status gets `409` (BR-9), even when
  another admin exists.
- The four tiles show org-wide totals whatever the table's filters are.
- A non-admin calling any `/admin/users` endpoint gets `403`; the Users tab 404s.
- Every invite/role/status change appears in the Audit Log with before/after.

## Validation

- `InviteUserInput`: `email` (valid, domain-checked per BR-3), `name` (1–100),
  `orgRole` (enum, default `MEMBER`).
- `UpdateUserAdminInput`: `orgRole` and/or `isActive`, both optional (≥1 present).
- `UserListQuery`: `page`/`pageSize` (bounded), `q`, `role`, `status` optional.

## Extensibility points (how Future lands without schema redesign)

- **Workspaces / teams / groups**: new tables (`Workspace`, `Team`,
  `Group`, `GroupMember`) referencing `User` + `Organization`; membership
  resolution plugs into the permission engine's role resolution (ADR-0024) — no
  change to consuming modules.
- **Custom roles / permission inheritance**: the engine already centralizes
  "effective role"; custom roles become a `Role`/`Permission` table the engine
  reads, and inheritance is resolved there (one place).
- **Provisioning (SSO auto-link / SCIM)**: invite already pre-creates rows keyed
  by email; SCIM is an adapter that calls the same `UserService` lifecycle
  methods (create/deactivate), so provisioning reuses this module rather than
  duplicating it.
- **Consumed as a shared service**: other modules resolve users/roles via
  `UserService` + `PermissionService`, never by touching the `User` table — so
  identity logic lives here once.

## Future Scope

Workspaces, teams, groups, custom roles, permission inheritance, bulk CSV
invite, SSO auto-provisioning, SCIM deprovisioning, per-user session/device
management. Logged in the backlog.
