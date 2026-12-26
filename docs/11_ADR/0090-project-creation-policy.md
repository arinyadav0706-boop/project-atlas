# ADR-0090: Who can create projects — a per-organization policy, a grantable capability, and project requests

**Status:** Accepted (2026-12-27)
**Date:** 2026-12-27
**Deciders:** Founders (Arin, 2026-12-27: the CEO asked for it; two values,
"Everyone" and "Admins and people granted Create projects"; ships set to
Everyone; people who can't create see "Request a project"; the schema below
approved)
**Amends:** ADR-0083 §1 (a second grantable capability); ADR-0022 §1 (the
capability set); 03_projects (BR-1, new BR-14–BR-22); 13_admin (Organization
gains a Projects card); 14_user_management and 15_roles (the new grant);
10_notifications (three new types).
**Closes:** ADR-0057 follow-up 4 ("add the missing permission check on project
creation"); handover item 3.

## Context

`ProjectService.create` has no permission check: anyone signed in can create a
project, which is right for a small team and wrong for an organization where
one office manages the project list. The CEO asked that an admin can make
project creation theirs alone: "everyone who wants a project goes to them, and
they make the project". The handover recorded this as "one codebase with a
per-organisation setting", because EAGLES is sold to both kinds of company.

## Decision

### 1. The setting

`Organization.projectCreationPolicy`, a new enum `ProjectCreationPolicy`:

| Value | Who can create projects | Shown in Admin as |
|---|---|---|
| `EVERYONE` (default) | every org member (today's behaviour) | Everyone |
| `RESTRICTED` | org admins, and members granted `CREATE_PROJECTS` | Admins and people granted "Create projects" |

It defaults to `EVERYONE`, so the migration changes nothing for any existing
organization; an admin flips it on Admin → Organization. It travels on the
existing `GET/PATCH /admin/organization` (`MANAGE_ORGANIZATION`) and a change is
audited as `ORG_SETTINGS_CHANGED` with `projectCreationPolicy` in before/after,
like every other org setting (13_admin BR-3).

### 2. The capability

`CREATE_PROJECTS` joins `AdminCapability` and `GRANTABLE_CAPABILITIES`, and so
reuses ADR-0083 whole: the `user_capability_grants` table, the Users page grant
menu, `PUT/DELETE /admin/users/{id}/capabilities/{capability}`, the
`CAPABILITY_GRANTED/REVOKED` audit rows, revoke-on-promotion, and the grants
loaded with the actor. Admins hold it, as they hold every capability. No
migration is needed for it (the column is a string, ADR-0083 §1).

It is **not** an admin-console capability: no admin section is gated on it, so a
grantee does not get an Admin gear. Like `VIEW_TIME_REPORTS`, it surfaces in its
own feature (Projects).

### 3. Enforcement

One pure function, `canCreateProjects(actor, policy)` in
`src/features/projects/lib/project-creation.ts`: true when the policy is
`EVERYONE`, else `hasCapability(actor, CREATE_PROJECTS)`. `ProjectService.create`
reads the policy (through `OrganizationService.projectCreationPolicy`, the
cross-feature seam) and refuses with **403** "Your organization limits who can
create projects. Use Request a project to ask for one." The check sits in the
service, so `POST /api/projects` and anything later that calls the service get it.
The public API (`/api/v1`) has no project-creating endpoint (it is read-only for
projects), so there is nothing else to guard.

### 4. Project requests

A new table `project_requests` (`ProjectRequest`, schema in §6) and a page
**`/projects/requests`**.

- **Who can ask:** any active member who can't create projects, only while the
  policy is `RESTRICTED`. Under `EVERYONE` (or for someone who can create) a new
  request is refused with 409 and the UI never offers it. A person may have at
  most **5** pending requests; each one notifies every reviewer, so the cap stops
  one person flooding every admin's Inbox.
- **What they give:** name (1–100), suggested key (optional, the project-key
  rule, refused with 409 if a project already uses it), and why (required, at
  most 500 characters). One Zod schema, shared by the form and the route.
- **Who reviews:** everyone holding `CREATE_PROJECTS` — admins and grantees —
  whatever the policy, so requests made before an admin flips the setting back
  to Everyone can still be answered.
- **Notifications:** a new request notifies every active reviewer
  (`PROJECT_REQUESTED`); the decision notifies the requester
  (`PROJECT_REQUEST_APPROVED` or `PROJECT_REQUEST_DECLINED`). Entity type is the
  new `PROJECT_REQUEST`.
- **Approve** opens the Create project form, prefilled with the requested name
  and key (or the key suggested from the name), so the reviewer can fix either.
  Submitting goes through the **same create path** as Create project
  (`ProjectService.createForRequest`): the same Zod schema, the same
  key-uniqueness rule and messages (03_projects BR-10), the same transaction that
  seeds the workflow. The difference is that the **requester** becomes the LEAD;
  the reviewer is `createdBy`. The request is marked `APPROVED`, with
  `decidedBy`, `decidedAt` and `projectId`, **inside that transaction**, by a
  conditional update on `status = PENDING`: two reviewers approving at once give
  one project, and the second gets 409. A key conflict leaves the request
  pending. A request from someone deactivated since is refused with 409.
- **Decline** takes an optional reason (at most 500) that the requester sees.
- **Cancel:** the requester can cancel their own pending request. No one else
  can.
- **Statuses:** `PENDING → APPROVED | DECLINED | CANCELLED`, final once left.
  Audit fields and `deletedAt` per CLAUDE.md rule 9; no code path deletes a row.
- **Audit:** `PROJECT_REQUESTED`, `PROJECT_REQUEST_APPROVED`,
  `PROJECT_REQUEST_DECLINED`, `PROJECT_REQUEST_CANCELLED`, entity
  `ProjectRequest`, each with the name and key; approved also names the project.
- **Org scope (F-1):** every read and write is by the actor's organization; a
  request in another organization is a 404.

### 5. Where the UI lives

- **Projects page:** where "New project" was, a person who can't create sees
  **Request a project** (header button, the C key, and the empty state). Their own
  pending requests show above the list: "Your request for *X* is waiting for an
  admin", with View and Cancel. A reviewer sees a **Requests** link with the
  pending count.
- **`/projects/requests`:** two views, **To review** (reviewers only: Pending,
  Approved, Declined, Cancelled, with counts) and **Your requests**. Under
  Projects rather than Admin because reviewers include grantees, who have no Admin
  gear (ADR-0083: grantable capabilities surface in their own feature).
- **Admin → Organization:** a third card, **Project creation**, with the two
  choices, a link to grant "Create projects" on Users and a link to the requests.
- **Admin → Users:** the grant menu gains "Can create projects"; a member who
  holds it shows a "Creates projects" pill, and the Role filter gains it.
- The command palette has no Create project action today, so it needs no change.

### 6. Schema (migration `20261227130000_project_creation_policy_and_requests`)

- `enum ProjectCreationPolicy { EVERYONE, RESTRICTED }`;
  `organizations.projectCreationPolicy` NOT NULL DEFAULT `EVERYONE`.
- `enum ProjectRequestStatus { PENDING, APPROVED, DECLINED, CANCELLED }`.
- `project_requests`: `id`, `organizationId` FK, `requesterId` FK users,
  `name`, `key?`, `reason`, `status` default PENDING, `decidedById?` FK users,
  `decidedAt?`, `declineReason?`, `projectId?` FK projects **unique** (one
  request makes at most one project), `createdAt`, `updatedAt`, `createdBy?`,
  `updatedBy?`, `deletedAt?`.
  Indexes: `(organizationId, status, createdAt)` for the review list and its
  counts, `(requesterId, status, createdAt)` for "your requests" and the
  pending cap.
- `NotificationType` + `PROJECT_REQUESTED`, `PROJECT_REQUEST_APPROVED`,
  `PROJECT_REQUEST_DECLINED`; `NotificationEntityType` + `PROJECT_REQUEST`.

Purely additive. Safe on production at any time: with the default, the app
behaves exactly as before.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| A boolean `restrictProjectCreation` | An enum names both states in the audit trail and leaves room for a third ("project leads too", which the handover mentioned) without another column. |
| Gate on `orgRole === ADMIN` only | The founder chose "admins and granted people": an office manager who isn't an admin must be able to own the project list. |
| A new admin-console section "Project requests" | Grantees review requests and have no Admin gear; a console section a reviewer can't reach is the wrong home. Admin → Organization links to the page instead. |
| Approve creates the project as requested, no form | Requested keys collide and names need tidying; the founder asked for a prefilled form the reviewer can fix. |
| Keep requests in notifications only (no table) | No status, no "your request is waiting", no audit of the decision, no race guard. |
| A generic `OrgSetting` key/value store | 13_admin lists it as future scope; one typed column is what this needs now (CLAUDE.md rule 10). |

## Consequences

- Positive: the CEO's setting exists and defaults to today's behaviour; the
  permission check ADR-0057 asked for is in the service; the grant reuses
  ADR-0083 with no new machinery; requests are auditable and race-safe.
- Negative / trade-offs accepted: project creation itself (outside requests) is
  still not audited, as before (PROJ-REQ-2); requests have no email (V1 has no
  email channel); no "notify reviewers again" or expiry for stale requests
  (PROJ-REQ-1).
- Follow-up actions required: none blocking. Backlog PROJ-REQ-1, PROJ-REQ-2.
