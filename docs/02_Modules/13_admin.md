# Module: Admin (Platform Control Plane)

**Status:** Accepted v2.4 · **Owner:** Founding CTO · **Last Updated:** 2026-12-27 (Project creation card, ADR-0090)

## Overview

Admin is the **central control plane** for EAGLES: org-wide configuration,
platform oversight, and feature rollout, all in one capability-gated console.
It is designed as a platform capability, not a single screen — new admin areas
(Users, Roles, Policy, Billing) plug in as **registry entries** without
touching the console or the authorization core (**ADR-0022**, **ADR-0023**).

Capabilities delivered here are separated into three tiers:

| Tier | What | Where |
|---|---|---|
| **MVP** | Admin console shell, Organization settings, **Feature Flags**, Audit Log viewer | this module, now |
| **Foundation** | Capability-gated authz seam, pluggable section registry, typed audit-action taxonomy, feature-flag platform (typed registry + per-org overrides + server-evaluated seam) | this module, now — the extensibility spine |
| **Future** | Delegated/custom admin scopes, org-policy config, billing, multi-org switch, impersonation, system-health, flag targeting/rollout | logged, additive behind the seams |

User Management (`14_user_management.md`), Roles (`15_roles.md`), and Profile
(`16_profile.md`) are **separate modules** that mount into this console via the
section registry + `AdminCapability.MANAGE_USERS` — no breaking change when they
land.

## Business Rules

- BR-1: Every admin endpoint is authorized server-side in the service layer via
  `requireCapability(actor, <capability>)` — never a client flag, never an
  inline `orgRole` check at the call site (ADR-0022 §1, Coding Standards §7). An
  org ADMIN holds every capability. **Since ADR-0083** a MEMBER also holds the
  capabilities granted to them that are on the allow-list
  (`GRANTABLE_CAPABILITIES`: `VIEW_TIME_REPORTS`, and `CREATE_PROJECTS` since
  ADR-0090); the admin-console
  capabilities are never grantable. `resolveCapabilities` stays the only place
  that decides, reading the grants loaded with the actor.
- BR-2: `AuditLog` is **append-only** — this module exposes read (`list`, with
  filters) and the shared write (`record`), never update or delete (Security §5).
- BR-2a (2026-12-26, audit S-9, S-10): each row's subject links to where it lives
  (`entity.href`): an issue, project, project members, a sprint's backlog, a
  project's components, a label's issues, a person (Users, searched by name),
  a team (`/admin/teams?team=<id>`, which opens it), Custom fields, a timesheet
  week, or the admin page of an org setting; a comment or work log links to the
  issue it names. **Only live things get a link** — names still resolve for
  deleted rows, but a link to a deleted issue (or anything in a deleted project)
  would open a 404. The actor's name filters the trail to that actor
  (`actorId`, shown as a removable "Who:" chip), served by the
  `(organizationId, actorId, createdAt)` index (PERF-24).
- BR-2b (2026-12-27, ADR-0096 §4): **management reads are on the trail.**
  `MANAGEMENT_VIEW` ("Someone's work viewed") is written when a manager or
  org-wide viewer opens another person's Workload drill-in, timesheet week,
  person time report, or issue list filtered to them — at most once per
  viewer, person, surface and UTC day. It reads "viewed Priya Sharma's
  timesheet for the week of 21 Dec 2026" and links to the timesheet, the
  person's time report or their issues (a Workload drill-in links to the
  person).
- BR-3: Sensitive admin actions are themselves audited: organization settings
  changes (`ORG_SETTINGS_CHANGED`) and feature-flag changes
  (`FEATURE_FLAG_CHANGED`), each with before/after (ADR-0022 §2).
- BR-4: `Organization.domain` is informational config metadata for
  `ALLOWED_EMAIL_DOMAINS` (ADR-0005) — editing it here does **not** flip the
  sign-in restriction; that stays an environment variable so a UI change can't
  lock everyone out.
- BR-5: A **feature flag** gates behavior/visibility only, never tenant
  isolation or role enforcement (ADR-0023 §2). Flags are org-scoped (F-1),
  evaluated server-side, and default to the code registry's `defaultEnabled`
  when no override row exists.
- BR-6: The flag **catalog** is code (typed registry); the DB stores only
  explicit per-org overrides. "Reset to default" deletes the override row
  (ADR-0023 §1).
- BR-7 (ADR-0090): **Who can create projects** is an org setting,
  `Organization.projectCreationPolicy`: `EVERYONE` (the default, every member)
  or `RESTRICTED` (admins and members granted `CREATE_PROJECTS`). It is part of
  the org settings (`MANAGE_ORGANIZATION`) and changing it is audited as
  `ORG_SETTINGS_CHANGED` with `projectCreationPolicy` before/after (BR-3).
  Enforcement and project requests are `03_projects.md` BR-14–BR-22.

## Database

- `Organization`, `AuditLog` (append-only) — `docs/03_Database/01_Database_Design.md §2`.
  `Organization.projectCreationPolicy` (enum `ProjectCreationPolicy`, default
  `EVERYONE`) since `20261227130000_project_creation_policy_and_requests`.
- `FeatureFlag` (new, `20260723140000_feature_flags`): per-org override rows,
  `@@unique([organizationId, key])` — §2 + §5.

## API (`docs/04_API/openapi.yaml`)

- `GET/PATCH /admin/organization` — org settings (audited), including
  `projectCreationPolicy` (ADR-0090).
- `GET /admin/feature-flags` — catalog + effective state per flag.
- `PATCH /admin/feature-flags/{key}` — set/reset an override (audited).
- `GET /admin/audit-log` — paginated, filterable (action/entityType/date), newest first.
  Each entry carries the resolved `actor` (user, automation rule, code
  connection or system), the `entity` (type, label, name) and a `summary`
  sentence (ADR-0081). `from`/`to` take days (`YYYY-MM-DD`) read in `tz`, and
  `to` covers its whole day.

- `/admin/timesheets/*` — activities, categories, clients and the policy
  (`MANAGE_TIMESHEETS`); see `39_timesheet_admin.md` §4.

All require the matching `AdminCapability`; non-holders get `403`.

## UI

`/admin` redirects to the first section the actor's capabilities allow. Each
section has its own URL (`/admin/organization`, `/admin/users`, `/admin/teams`,
`/admin/timesheets/{activities,clients,policy}`, `/admin/custom-fields`,
`/admin/code`, `/admin/feature-flags`, `/admin/audit-log`). Non-admins get a
404, not a "denied" page.

**Frame (Stitch 24, ADR-0080):** the header "Admin" with the lavender
verified_user tile and "Organization control plane — settings, feature flags,
and audit trail." To the left is a 240px pill nav built from the section
registry, in registry order: Organization · Users · Teams · Timesheets ·
Custom fields · Code · Feature flags · Audit log (Timesheets since ADR-0084,
capability `MANAGE_TIMESHEETS`, admin-only and not grantable). Each entry
has a Material Symbol; the open one is a blue pill with its icon filled.

- **Organization (24)** — two setting cards:
  - **Identity:** name, and the one email domain with the helper "Metadata
    only. Sign-in restriction is controlled by the deployment's
    ALLOWED_EMAIL_DOMAINS environment variable."
  - **Working week:** Hours per day × Days per week = a live "40h week".
  - **Project creation** (ADR-0090): "Who can create projects", two choice
    cards — **Everyone** ("Anyone in the organization can create a project.")
    and **Admins and people granted "Create projects"** ("Everyone else sees
    Request a project, and you approve or decline."). Under them: "Grant Create
    projects on the Users page" and "Review project requests" links.
  - Save changes sits under the cards, right-aligned, disabled until
    something changes.
- **Users (24b–24d)** — see `14_user_management.md` UI.
- **Teams (24e–24g)** — see `20_teams.md` UI.
- **Timesheets (30–30i)** — tabs Activities · Clients · Policy; see
  `39_timesheet_admin.md` UI. `/admin/timesheets` opens Activities.
- **Custom fields (25, 25b)** — see `24_custom_fields.md` UI.
- **Code (25f–25h)** — see `34_code_integration.md` and `35_code_backfill.md` UI.
- **Feature flags (25c)** — a search pill and "N overridden of M"; a table of
  FLAG (key in mono over its description) · OWNER (chip) · STATE
  ("Overridden" in blue with a Reset text button, or "Default (on/off)") and
  the switch, which shows the effective state. Only the registry's flags
  appear (BR-6). Under the table: "A flag applies to the whole organization.
  Reset returns it to its default."
- **Audit log (25d, 25e)** — Action, Entity and From–To filter pills (a pill
  in force turns blue with a clear ×), "N entries" and "Read-only". Each row:
  WHEN ("Today 10:24", "Mon 14:05", then a date) · WHO (avatar and name;
  "Automation" over the rule's name; the connection's name; "System") · WHAT
  HAPPENED (a sentence, with from → to chips where a value changed) · ENTITY
  (a grey chip). A row opens to its before/after diff, one changed key per
  line. Paged 10/25/50/100, newest first (ADR-0081).

Screen #14 in `docs/05_UI/02_Screens_and_Information_Architecture.md`.

## Acceptance Criteria

- Given a non-ADMIN, when they load `/admin` or call any admin endpoint, they
  are redirected / receive `403`.
- Given an ADMIN edits the org name, an `AuditLog` entry records before/after.
- Given an ADMIN switches "Who can create projects" to the restricted choice and
  saves, an `ORG_SETTINGS_CHANGED` entry records `projectCreationPolicy`
  `EVERYONE` → `RESTRICTED`, and the audit sentence says "changed the
  organization's who can create projects".
- Given an ADMIN toggles a feature flag, the override persists, an `AuditLog`
  entry records before/after, and `FeatureFlagService.isEnabled` reflects it for
  that org only.
- Given a flag with no override row, `isEnabled` returns the registry default.
- Given a flag key removed from the registry, any stale override row is inert
  (never returned by the catalog endpoint or evaluated).
- Given 200 audit entries, the viewer paginates (never loads all at once).
- Given an entry written by an automation rule, the log names the rule, not
  the person who tripped it (ADR-0050 §4).
- Given `to=2026-11-17`, an entry at 23:30 on the 17th in the viewer's zone
  is included.
- Given any action a service writes, the Action filter offers it (a unit test
  checks the source).

## Validation

- `UpdateOrganizationInput`: `name` (1–200), `domain` (valid domain, optional,
  informational per BR-4), `workingHoursPerDay`, `workingDaysPerWeek`,
  `projectCreationPolicy` (`EVERYONE` | `RESTRICTED`, optional; omitted keeps
  the current value).
- `SetFeatureFlagInput`: `enabled` (boolean) **or** `reset: true`; `key` must be
  a registered flag (unknown keys → `422`/`404`).
- `AuditLogQuery`: `page`/`pageSize` (bounded), optional `action`,
  `entityType`, `from`/`to` (a day `YYYY-MM-DD` or a date-time) and `tz` (an
  IANA zone; default UTC). A day `to` includes that whole day in `tz`.

## Future Scope

- Delegated/custom admin scopes & roles (`15_roles.md`) — `resolveCapabilities`
  is the only change point.
- Dynamic `OrgSetting` store for policy config (session timeout, allow-list mgmt).
- Feature-flag targeting: percentage rollout, per-user/project, scheduling
  (ADR-0023 §4).
- Billing/subscription, multi-org switcher (V2 SaaS, ADR-0001), admin
  impersonation, system-health/metrics section, audit-log export.
