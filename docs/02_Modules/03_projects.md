# Module: Projects

**Status:** v1.4 · **Owner:** Founding CTO · **Last Updated:** 2026-12-25 (BR-6 add-by-email scoped to the org, GL-14)

## Overview

A `Project` is the top-level container for issues, sprints, and
membership. Every other module operates inside a project's scope.

## Business Rules

- BR-1: Creating a project requires a unique `key` (per organization) and
  a `name`; the creator is automatically added as a `ProjectMember` with
  `role = LEAD`.
- BR-2: `key` is immutable after creation — issue keys (`<key>-<n>`) are
  generated from it, and changing it after issues exist would break
  existing issue keys/links.
- BR-3: A project must always have at least one `LEAD`. The service layer
  rejects removing or demoting the last remaining `LEAD` (enforced
  transactionally, not just a UI guard — see `PATCH/DELETE
  /projects/{id}/members/{memberId}` in the API spec).
- BR-4: Setting `status = ARCHIVED` makes the project read-only: no new
  issues, sprints, or membership changes; existing data remains visible.
- BR-5: Deleting a project is a soft delete (`deletedAt` set); issues and
  history are retained for audit/compliance (BRD BR-5) and excluded from
  active views/search.
- BR-6: Only org employees can be added as project members in V1 — no
  external/guest collaborators (Vision §8 A4). "Add by email" looks only in
  the lead's own organization (an address from another organization reads
  as "No active user exists with that email"), matches case-insensitively,
  and refuses two active accounts that differ only by case
  (01_authentication BR-1a).
- BR-7: By default, all authenticated employees can view all `ACTIVE`
  projects (internal-tool default, Vision §8 A4); membership governs
  *edit* rights, not *visibility*, in V1.
- BR-8: Membership changes are audited: `PROJECT_MEMBER_ADDED` and
  `PROJECT_MEMBER_REMOVED` (since 2026-12-14) and `ROLE_CHANGED`, each naming
  the person and role.
- BR-9: The Projects page lists starred projects first, then the ones the
  reader opened last, then the newest. "Opened" is the same per-person record
  that Home uses (`02_home.md` BR-5). The order is worked out in the database and
  paged by cursor (25 rows, 50 or 100 on request), because an organization can
  have thousands of projects.
- BR-10: A key stays taken after its project is deleted: the old issue keys
  still appear in history and in the audit log. Both cases are refused with
  `409` and a message that says which one it is.
- BR-11 (ADR-0084, `39_timesheet_admin.md` BR-15): a project may name its
  **client** (an active client, or none) and its **billable default** (inherit
  from the client, billable, non-billable; `Project.defaultBillable`
  null/true/false). Same edit rule as the rest of General (LEAD or org admin).
  Timesheets resolve billable through them (37 BR-10). An archived client
  stays linked and shows "(archived)"; it can be replaced but not chosen anew.
  `Project.currency` is not exposed (null = the client's).
- BR-12 (audit P-22): the project header's member faces link to Settings ›
  Members, which every member can read and only a lead changes (ADR-0078).
- BR-13 (2026-12-26, audit S-8): in the Projects table, the Open issues number opens
  that project's open issues (`/issues?openOnly=true&group=none`) and the
  active sprint's name opens the Board on that sprint (`/board?sprintId=`).

## Database

`Project`, `ProjectMember` — `docs/03_Database/01_Database_Design.md §2.4-2.5`.

## API

`GET/POST /projects`, `GET/PATCH/DELETE /projects/{projectId}`,
`GET/POST /projects/{projectId}/members`,
`PATCH/DELETE /projects/{projectId}/members/{memberId}` — `docs/04_API/openapi.yaml`.

**`GET /projects` (changed 2026-12-14).** It returned every project in one
array. It now returns one page with what the Projects page shows: lead, members,
issue counts by status, active sprint, the reader's role and their star. Filters:
`status`, `q` (name, key or description) and `starred`. The figures come from a
fixed number of grouped queries however many rows the page has. Nothing else in
the app read the old form; the public `GET /api/v1/projects` is unchanged.

**Spec change during implementation (2026-07-13):** `AddProjectMemberInput`
takes `email` (of an existing, active org user) rather than `userId` — a
LEAD has no org-wide user-search endpoint (that's ADMIN-only in
`14_user_management.md`), so email is the identifier a LEAD actually
knows. The service resolves email → user and rejects unknown/inactive
users. Re-adding a previously removed member restores their original
membership row (the `(projectId, userId)` unique constraint spans
soft-deleted rows).

## UI

### Projects page (`/projects`)

The approved design is `docs/05_UI/stitch/05-projects/`. The page is built from
Stitch's own code (`code/05.html`, `05b.html`, `05c.html`), class for class: its
spacing, sizes, colours and font (Google Sans Flex). Where the code and the
rules below disagree, the code decides the look and these rules decide the
behaviour.

- **Header:** "9 projects · 4 starred", a filter field, Active and Archived with
  their counts, a list or grid switch, and "New project" (or the C key). All of
  it is kept in the address bar, so a link or the Back button shows the same list.
- **Starred:** a card holding up to 4 project cards, most recently opened first.
  Each card has its star and no menu (the row below has it). Its ⋯ menu narrows
  the list below to starred projects ("View all 6 starred" when there are more
  than 4). The section is hidden while filtering, in Archived, and in the grid,
  where starred projects already come first.
- **Project card:** key, name (it takes the key's colour on hover), your role,
  two lines of description, "24 to do · 9 in progress · 61 done" over a bar of
  the same three parts, the active sprint with its progress, and the team. Stitch
  draws three parts, so in review counts as in progress there; the bar's spoken
  label and tooltip give all four.
- **All projects:** a card with one row per project: lead, members, open issues,
  active sprint with its progress, your role, status, star and a menu. Its ⋯
  menu switches to the grid or to the other tab. The grid shows the same
  projects as cards. The footer says "Showing 9 of 9 · Sorted by Starred &
  recently opened", or pages when there are more than 25.
- **Your role** is the person's own membership. An organization admin who isn't a
  member sees "Admin": they can manage the project (ADR-0024) but are not its lead.
- **Row menu:** Settings for everyone (read-only for people who aren't a lead),
  Archive or Restore for leads and admins. Both can be undone from the toast.
- **No projects yet:** Stitch 05c's block (a large folder tile, a line, and the
  solid blue "New project"). 05c also redraws the header in other greys; the
  header stays 05's so the page doesn't change when its first project arrives.
- **Nothing found:** the same block, smaller. It says so, offers to clear the
  filter, and says when the other tab has matches.
- What each number means: `docs/12_Metrics/01_Metric_Definitions.md` §8.

### Create project

Stitch 05b's dialog. Name, Key and an optional Description. The key is suggested
from the name ("Design System" gives DS) until the person types their own. A
problem shows under its field, including a key that is already taken. After
creating, the new project opens.

### Project settings

Screen #4 in `docs/05_UI/02_Screens_and_Information_Architecture.md`, drawn as
Stitch 22–22i (ADR-0078). A 240px section list on the left — links, each with
a grey count where it has one — and one section on the right, each at its own
URL under `/projects/{id}/settings/`:

| Section | URL | What it holds |
|---|---|---|
| General | `/settings` or `/settings/general` | Name, the locked key ("Issue keys are built from it, so it can't change."), description, **Client** and **Billable by default** (BR-11, Stitch 30j; shown once the organization has a client or the project already has one), Save changes; then the Danger zone for a lead: Archive/Restore (toast + Undo, Design Principles §5) and Delete, behind Stitch 22i's "Delete {KEY}?" confirmation. |
| Members | `/settings/members` | Name / Email / Role table, pages of 25 (25/50/100), search above 5 members; a lead changes roles in place, removes a member (confirmed) and adds one with Stitch 22h's dialog (email + Member/Lead/Viewer cards). |
| Statuses & workflow | `/settings/statuses` | 30_workflow §5. |
| Labels | `/settings/labels` | 17_labels UI. |
| Components | `/settings/components` | 18_components UI. |
| Custom fields | `/settings/fields` | 24_custom_fields §5. |
| Automations → | `/settings/automations` | The rule list, unchanged until module 20. |
| Recurring work → | `/settings/recurring` | The schedule list, unchanged until module 20. |

`/settings` keeps working and shows General, so old links still land. An
unknown section is a 404. Everyone who can see the project sees Settings
(BR-7); anyone who isn't a lead sees Stitch 22g: a lock banner ("You're
viewing this project's settings as a member. Only a project lead can make
changes here."), role pills instead of selectors, no Add member or remove, no
Save or Danger zone — except on Labels, which are the org's (17_labels BR-1).


### Project header (every page under `/projects/{id}`)

Drawn from Stitch 06 (`docs/05_UI/stitch/06-project-issues/code/06.html`): the
project's key in a 36px round tile on its own colour, the name with its star,
then "description · Lead: name" (either part left out when missing). On the
right, up to five member faces and "+N", and "Create issue" for anyone who can
write. Under it, text-only tabs: Issues, Board, Backlog, Timeline, Calendar,
Reports, Settings, the current one bold over a blue line. The breadcrumb is in
the shell's top bar. Archived and view-only badges sit beside the name.

## Acceptance Criteria

- Given a user creates a project with key `ENG`, when the project is
  created, then the creator has `ProjectMember.role = LEAD` and the
  project's `issueKeyCounter` starts at `0`.
- Given a project has exactly one `LEAD`, when someone attempts to remove
  or demote that member, then the request is rejected with `409` (per the
  API spec) and a clear UI message.
- Given a project is `ARCHIVED`, when a member attempts to create an
  issue in it, then the request is rejected.
- Given a project is soft-deleted, when any user lists projects or
  searches, then it never appears.
- Given a key belonged to a deleted project, when someone creates a project with
  it, then the request is rejected with `409` and the reason shows under Key.
- Given a person has starred project A and last opened project B, when they open
  Projects, then A comes first, B second, and every other project after them.
- Given more projects than fit on a page, when someone pages through them, then
  each project appears exactly once.
- Given a Member of a project, when they open its row menu, then there is no
  Archive, and the API refuses the request if they send it themselves.

## Validation

`CreateProjectInput`: `key` — 2–10 chars, uppercase letters/digits,
starting with a letter (`^[A-Z][A-Z0-9]{1,9}$`); `name` — 1–100 chars,
required. `UpdateProjectInput`: `name`/`description` optional,
`status` enum, `clientId` (cuid of an active client, or null) and
`defaultBillable` (boolean or null) since ADR-0084. Same Zod schema drives
both the create form and the server-side check (Coding Standards §3).

## Future Scope

- Project templates (pre-populated labels/workflow for common project
  types).
- Restricting project *visibility* (not just edit rights) to specific
  members — currently a V1 non-goal (Vision §8 A4).
- Configurable per-project workflows (currently one fixed workflow,
  PRD non-goals).
- Archival retention policy automation.
