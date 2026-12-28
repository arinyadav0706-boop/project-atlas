# Module: Projects

**Status:** v1.6 · **Owner:** Founding CTO · **Last Updated:** 2026-12-27 (Add a member picks from the people directory, BR-6a, ADR-0101)

## Overview

A `Project` is the top-level container for issues, sprints, and
membership. Every other module operates inside a project's scope.

## Business Rules

- BR-1: Creating a project requires a unique `key` (per organization) and
  a `name`; the creator is automatically added as a `ProjectMember` with
  `role = LEAD` (an approved request makes the **requester** the LEAD instead,
  BR-19). Who may create at all is BR-14.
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
- BR-6a (ADR-0101, 2026-12-27): **Add a member picks people, not addresses.**
  The dialog lists the organization's active people as soon as it opens
  (`GET /people`, any active member may read it), searchable by name or email.
  Someone already in the project stays in the list, disabled, with "Already a
  member · <role>". A lead may pick several people and one role for all of
  them; each is added through `POST /projects/{id}/members` exactly as before
  (by their email), so every BR-6 check still runs on the server. A search that
  is a full email matching no one shows the account guidance, and an org admin
  is pointed to Admin → Users to invite them.
  (2026-12-28) While "Adding…" runs the picker is disabled and the dialog
  can't be closed, so a pick made mid-submit can't be lost. Two leads adding
  the same person at the same moment: one wins, the other gets the usual `409`
  "That user is already a member of this project." (was a 500).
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

### Who can create projects (ADR-0090, 2026-12-27)

- BR-14: The organization's **project creation policy**
  (`Organization.projectCreationPolicy`, set on Admin → Organization, 13_admin)
  decides who may create a project. **Everyone** (`EVERYONE`, the default):
  every member, as before. **Admins and people granted "Create projects"**
  (`RESTRICTED`): org admins and members holding the `CREATE_PROJECTS` grant
  (14_user_management BR-10). `ProjectService.create` checks it on every create
  and refuses anyone else with `403` ("Your organization limits who can create
  projects. Use Request a project to ask for one."). The check is
  `canCreateProjects(actor, policy)`, the one place this is decided.
- BR-15: While the policy is `RESTRICTED`, a member who can't create sees
  **Request a project** wherever Create project would be (the Projects header
  button and its C key, the empty state). Under `EVERYONE` the request UI is
  hidden and `POST /project-requests` answers `409`; so does a request from
  someone who can create.
- BR-16: A request carries a **name**, an optional **suggested key** and a
  required **why** (≤ 500 characters). A suggested key already used by a project
  (live or deleted, BR-10) is refused with `409` under Key. A person may have at
  most **5** pending requests (`409` beyond that).
- BR-17: **Reviewers** are everyone holding `CREATE_PROJECTS` (admins and
  grantees), whatever the policy, so requests made before the policy went back
  to Everyone can still be answered. A new request notifies every active
  reviewer (`PROJECT_REQUESTED`, 10_notifications).
- BR-18: A request is `PENDING` until it is **approved**, **declined** (by a
  reviewer, optional reason ≤ 500 that the requester sees) or **cancelled** (by
  the requester only). Each of those is final, and a second decision gets `409`.
  Approve and decline notify the requester (`PROJECT_REQUEST_APPROVED` /
  `PROJECT_REQUEST_DECLINED`); cancel notifies nobody.
- BR-19: **Approve** opens the Create project form prefilled with the requested
  name and key (or the key suggested from the name). Submitting creates the
  project through the same path as Create project — same validation, same key
  rules (BR-10), same transaction — with the **requester as LEAD** and the
  reviewer as `createdBy`. The request becomes `APPROVED` (with `decidedBy`,
  `decidedAt`, `projectId`) in that transaction, only if it is still `PENDING`,
  so two reviewers approving at once make one project. A taken key leaves the
  request pending and shows under Key. A requester deactivated since can't be
  made a lead (`409`; decline instead).
- BR-20: Every request read and write is scoped to the caller's organization
  (F-1): another organization's request is a `404`. A requester sees only their
  own requests; reviewers see all of the organization's.
- BR-21: Requests are audited: `PROJECT_REQUESTED`, `PROJECT_REQUEST_APPROVED`
  (with the project), `PROJECT_REQUEST_DECLINED`, `PROJECT_REQUEST_CANCELLED`,
  entity `ProjectRequest`. Rows are never deleted (`deletedAt` exists, as on every
  entity).
- BR-22: A requester's own pending requests show on the Projects page
  ("Your request for *X* is waiting for an admin", with View and Cancel), whatever
  the policy, until they are decided.

## Database

`Project`, `ProjectMember` — `docs/03_Database/01_Database_Design.md §2.4-2.5`.
`ProjectRequest` and `Organization.projectCreationPolicy` — §2.34 (ADR-0090).

## API

`GET/POST /projects`, `GET/PATCH/DELETE /projects/{projectId}`,
`GET/POST /projects/{projectId}/members`,
`PATCH/DELETE /projects/{projectId}/members/{memberId}` — `docs/04_API/openapi.yaml`.
The Add a member picker reads `GET /people?projectId=` (ADR-0101): active
people of the caller's organization in name order, keyset pages of 20, each with
their role in this project.

**Project requests (ADR-0090).** `GET/POST /project-requests`,
`POST /project-requests/{requestId}/approve` (body: `CreateProjectInput`;
returns the new project, `201`), `POST /project-requests/{requestId}/decline`
(body: `{ reason? }`), `POST /project-requests/{requestId}/cancel`.
`GET` takes `view=mine|review` (review is reviewers only, else `403`), `status`
and `page`/`pageSize`, and returns the page with a count per status.
`POST /projects` answers `403` when BR-14 refuses.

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

**Update 2026-12-27 (ADR-0101):** the org-wide search now exists for everyone
(`GET /people`), so the dialog picks people instead of asking for an address.
The add contract is unchanged: the picker sends the picked person's email.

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
  Since ADR-0090: "Request a project" instead of "New project" for someone who
  can't create (BR-15); a **Requests** button with the pending count for a
  reviewer while creation is restricted or requests wait (BR-17); and under the
  header, the reader's own pending requests (BR-22).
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

### Request a project (ADR-0090)

Shown instead of Create project to someone BR-15 applies to. The same Stitch
05b dialog frame: **Name**, **Suggested key (optional)** in the key's mono
capitals, and **Why do you need it?** (a textarea with a live "0/500"). The note
box says "An admin reviews your request. When it's approved you'll be the
project lead." Send request → toast "Request sent", and the request appears in
the Projects page's waiting strip (BR-22). A taken key shows under Key.

### Project requests (`/projects/requests`)

Two views, in the address bar as `?view=`:

- **To review** (reviewers only, the default for them): status tabs Pending ·
  Approved · Declined · Cancelled with counts, then a table — requester (avatar,
  name), project (name over the key chip), why (two lines), asked (date), and on
  a pending row **Decline** (a dialog with an optional reason) and **Approve**
  (the Create project dialog titled "Approve request", prefilled, with the
  requester and their reason above the form; the note says the requester will be
  the lead; button "Approve and create"). Decided rows say who decided, when, and
  link the project.
- **Your requests**: the same table without the requester column; a pending row
  has **Cancel request** (confirmed); a declined one shows the reason.

Paged 25 (50/100). Admin → Organization links here, and so does every
`PROJECT_REQUESTED` notification.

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
| Members | `/settings/members` | Name / Email / Role table, pages of 25 (25/50/100), search above 5 members; a lead changes roles in place, removes a member (confirmed) and adds people with Stitch 22h's dialog: the person picker (ADR-0101; people listed on open, search, several at once, current members disabled with their role) + Member/Lead/Viewer cards, "Add N people". |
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
write. The header reads just that — the first five members, the count and the
first lead — not the member list, which grows with the team (PERF-17). Under it, text-only tabs: Issues, Board, Backlog, Timeline, Calendar,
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
- Given a lead opens Add a member, when the dialog opens, then active people of
  the organization are listed without typing; a deactivated person and anyone
  from another organization never appear; a current member is shown disabled
  with "Already a member · Lead" (or Member, Viewer).
- Given a lead types part of a name, when the search settles, then only people
  whose name or email contains it are listed, and a screen reader hears how
  many; with more than a page, "Show more people" reads the next page.
- Given a lead picks two people and Viewer, when they press "Add 2 people", then
  both are members with role Viewer, each audited `PROJECT_MEMBER_ADDED`.
- Given a lead types a full email that matches no one, then the dialog says they
  must already have an EAGLES account; an org admin also sees a link to
  Admin → Users.
- Given a key belonged to a deleted project, when someone creates a project with
  it, then the request is rejected with `409` and the reason shows under Key.
- Given a person has starred project A and last opened project B, when they open
  Projects, then A comes first, B second, and every other project after them.
- Given more projects than fit on a page, when someone pages through them, then
  each project appears exactly once.
- Given a Member of a project, when they open its row menu, then there is no
  Archive, and the API refuses the request if they send it themselves.
- Given the policy is Everyone, when any member creates a project, then it is
  created and no request UI appears anywhere.
- Given the policy is Restricted, when a member without the grant calls
  `POST /projects`, then it is refused with `403`; an admin and a member granted
  `CREATE_PROJECTS` both succeed.
- Given the policy is Restricted, when a member opens Projects, then the header
  and the empty state say Request a project, and the C key opens that form.
- Given a pending request, when a reviewer approves it (changing the key), then
  the project exists with that key, the requester is its only LEAD, the request
  is `APPROVED` with the project's id, the requester is notified, and the audit
  log has `PROJECT_REQUEST_APPROVED`.
- Given a request whose key is taken, when a reviewer approves it unchanged,
  then `409` shows under Key and the request stays pending.
- Given a pending request, when the reviewer declines it with a reason, then the
  requester is notified with the reason; when the requester cancels it instead,
  then nobody can approve it afterwards (`409`).
- Given a member without the grant, when they call approve or decline, then
  `403`; given a request in another organization, then `404`.

## Validation

`CreateProjectInput`: `key` — 2–10 chars, uppercase letters/digits,
starting with a letter (`^[A-Z][A-Z0-9]{1,9}$`); `name` — 1–100 chars,
required. `UpdateProjectInput`: `name`/`description` optional,
`status` enum, `clientId` (cuid of an active client, or null) and
`defaultBillable` (boolean or null) since ADR-0084. Same Zod schema drives
both the create form and the server-side check (Coding Standards §3).

Project requests (`project-request.schemas.ts`): `CreateProjectRequestInput` —
`name` 1–100 (trimmed), `key` optional (empty, or the project-key rule above),
`reason` 1–500 (trimmed). `ApproveProjectRequestInput` is `CreateProjectInput`
(the approve form is the create form). `DeclineProjectRequestInput` — `reason`
optional, ≤ 500. `ProjectRequestListQuery` — `view` (`mine` | `review`, default
`mine`), `status` (optional), `page` ≥ 1, `pageSize` 1–100 (default 25).

## Future Scope

- Project templates (pre-populated labels/workflow for common project
  types).
- Restricting project *visibility* (not just edit rights) to specific
  members — currently a V1 non-goal (Vision §8 A4).
- Configurable per-project workflows (currently one fixed workflow,
  PRD non-goals).
- Archival retention policy automation.
- A third creation policy, "project leads too" (the enum leaves room).
- Reminders for stale requests, and requests by email (PROJ-REQ-1).
