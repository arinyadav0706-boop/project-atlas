# Module 20 — Teams & Hierarchy

**Status:** v1.4 (V2 Epic 2; paged list and parent picker BR-12 2026-12-30; Stitch 20, module 15, 2026-12-16; Stitch 24, module 21; person picker 2026-12-27; active-only BR-11 2026-12-28) · **ADRs:** 0031 (org/team model), 0032 (manager
visibility), 0074 (My team, Stitch 20), 0080 (Admin Teams, Stitch 24), 0101 (people directory and person picker) · **Enables:** Workload (Epic 3), team reports (Epic 4).

## Overview
The **people axis** — teams, managers, and reporting lines — orthogonal to
project membership (the work axis). A person belongs to one team (V2) but works
across many projects; a manager sees their team's work across *all* projects.
Inspired by Asana (Teams) + Jira. Admin-managed; managers get a read-only
"My Team" view.

## Business Rules
- **BR-1** A `Team` has a name, an optional **manager** (a User), and an optional
  **parent team** (nesting). Org-scoped (F-1). Soft-deleted.
- **BR-2** Teams and membership are managed by holders of the **`MANAGE_TEAMS`**
  capability (org ADMIN in V1; ADR-0022). Managers do **not** self-manage teams.
- **BR-3** A user belongs to **at most one team** (V2 — unique on `userId`).
  Adding them to a second team moves them (or is rejected — see Validation).
- **BR-4** `parentTeamId` must not create a **cycle** (a team can't be its own
  ancestor); the manager/parent must be in the same org.
- **BR-5** **Manager visibility** (ADR-0032): a manager sees the users in every
  team they manage **plus all descendant teams**. Read-only, report-scoped,
  org-bound. Computed in one place, the people-visibility rule
  (`PeopleVisibility`, `src/features/authorization`, ADR-0096), which Workload,
  Timesheets, Home, the issue list and My team all ask; each surface passes its
  own org-wide capability. Person-level management reads are audited
  `MANAGEMENT_VIEW`.
- **BR-6** Deleting a team soft-deletes it and detaches its memberships;
  children are re-parented to the deleted team's parent (no orphan islands).
- **BR-7** All writes are audited (`TEAM_CREATED/UPDATED/DELETED`,
  `TEAM_MEMBER_ADDED/REMOVED`).
- **BR-8** **My team lists active people only** (ADR-0074). A deactivated or
  deleted user keeps their membership row — an admin may reactivate them — but
  is not shown as a report, the same rule Workload already applies
  (21_workload). If every member is inactive the manager sees "Your team has no
  members yet".
- **BR-9** (2026-12-26, audit S-16): in Admin → Teams, a parent's name opens the
  parent team and the member count opens the team, whose panel lists its
  members. `/admin/teams?team=<id>` opens that team on arrival (the audit log
  links here); an unknown id opens nothing.
- **BR-10** (ADR-0101, 2026-12-27): the panel's **Manager** and **Add member**
  fields pick from the organization's people directory (`GET /people`), which
  lists active people as soon as the picker opens and searches on the server in
  pages of 20. The Teams page no longer loads every user with it. Someone
  already in the team is shown disabled ("Already in this team"); someone in
  another team shows it beside their email ("priya@… · Beta"), and the picker
  says "Someone in another team moves here when added". The server checks are
  unchanged (same org, active, one team per person).
- **BR-11** (2026-12-28, bug hunt): the server refuses a deactivated or
  soft-deleted person as a new member or a new manager (`422` "That user/manager
  isn't an active person in this organization."), as project membership does
  (03_projects BR-6). Saving a team whose existing manager was deactivated later
  still works: the manager is only checked when it changes. Existing membership
  rows of people deactivated later are kept (BR-8).
- **BR-12** (FILT-31, 2026-12-30): **Admin Teams reads a page, not every
  team.** The server draws the tree from the lean hierarchy rows (id, name,
  parent) and returns only the page's rows, each with its depth and whether it
  has sub-teams; manager, member count and parent name are read for those
  rows alone. A page counts tree rows, so a sub-team always sits under its
  parent (on the page before it if the page breaks there) and nothing is
  orphaned; a collapsed team's descendants are left out of the count, so
  collapsing a parent pulls the next rows up. A search reads matching teams
  flat, by name or manager's name, `%` and `_` literal (SEC-7), with how many
  match. The **Parent team** field is a searchable picker over
  `GET /admin/teams/parent-options`: a first page of 50 by name, searched on
  the server past it, the current parent named after it; the server leaves
  out the team and everything under it (BR-4), so a cut list can't offer
  them. The delete sentence (BR-6) comes with the row: its sub-teams' first
  10 names and how many there are. `?team=<id>` (BR-9) reads that team by id,
  whichever page it is on.

## Database (ADR-0031, DB design §2.19)
- `Team { id, organizationId, name, managerId?, parentTeamId?, +audit, deletedAt }`
- `TeamMembership { id, teamId, userId, +audit }` — `unique(userId)`.

## API
- `GET  /api/admin/teams?q=&page=&pageSize=&collapsed=` — a page of the
  tree (or of a search's matches): `{ rows, total, page, pageSize, teamCount }`,
  each row `{ team, depth, hasChildren }`; a team carries its manager (id,
  name, `avatarUrl`), parent name, member count and sub-team names (BR-12;
  MANAGE_TEAMS).
- `GET  /api/admin/teams/parent-options?teamId=&q=&take=&ids=` — the Parent
  team picker's page `{ items, hasMore }`, without `teamId`'s subtree (BR-4,
  BR-12; MANAGE_TEAMS).
- `POST /api/admin/teams` — create.
- `GET/PATCH/DELETE /api/admin/teams/{teamId}` — detail (the list row's fields
  and the members) / rename+manager+parent / soft-delete.
- `POST /api/admin/teams/{teamId}/members` — add a user (moves if already teamed).
- `DELETE /api/admin/teams/{teamId}/members/{userId}` — remove.
- `GET /api/teams/my` — the caller's reports (managed users), for "My Team".
- `GET /api/people` — the people directory the panel's pickers read (ADR-0101).

## UI
- **Admin console → Teams** (`/admin/teams`, Stitch 24e–24g, ADR-0080):
  - **The toolbar:** a "Search teams…" pill (name or manager), an "8 teams"
    count pill, and **+ New team**.
  - **The list:** a tree drawn from `parentTeamId`, sub-teams indented under
    their parent with a connector, siblings by name. A parent row's chevron
    collapses its sub-teams. A search shows the matches flat.
    - Columns: TEAM (an initials tile on the team's stable tint, the name) ·
      MANAGER (24px avatar and name, or "No manager") · PARENT TEAM (or "—")
      · MEMBERS (direct members) · ⋯ (Edit team, Delete team).
    - Under it: "Showing 1–8 of 8", round page buttons, 10/25/50 per page,
      and "A person belongs to at most one team. Adding them to another team
      moves them." Each page, search and collapse is read from the server
      (BR-12); the list dims while the next answer is on its way.
  - **The side panel (24f), for both Edit team and + New team:**
    - Name.
    - Manager: the chosen person (avatar, name, ×) or "No manager"; a click
      opens the person picker (ADR-0101) in a popover, people listed at once.
    - Parent team: the chosen team (or "No parent team"); a click opens a
      popover with "Search teams" and the list ("No parent team" first), "Type
      to find more" under a cut list. It hides the team itself and everything
      under it — "Platform and the teams under it can't be picked." (BR-12)
    - Members (edit only):
      - a count pill;
      - an "Add member" button that opens the person picker in a popover,
        people listed at once, each with their current team beside their
        email, members of this team disabled ("Already in this team"), and
        "Someone in another team moves here when added"; picking adds them;
      - the first 10 members by name, each with a ×, then "View all 24".
      - Adding and removing a member happen at once; name, manager and
        parent wait for Save changes.
    - Delete team in coral at the foot.
  - **Delete team (24g):** "Delete Engineering?" and what happens: "Billing
    API, Mobile App and Platform move to the top level" (or "move under
    {parent}"), and "Its 6 members leave the team but stay in the
    organization." Cancel and a coral Delete team.
- **My team** (`/my-team`, sidebar, shown when the caller manages ≥1 team;
  Stitch 20): read-only. Header: network tile, "My team", "People who report
  to you, across every team you manage." A search pill ("Search reports by
  name or email…"); team chips "All teams (N) · <team> (n)" only when the
  reports span more than one team. One table, **NAME · EMAIL · TEAM**: a
  36px avatar and the name, the email, the team as a grey pill; sorted by
  name. Footer "Showing 1–5 of 5", page buttons, 25/50/100 per page.
  States: search with no match ("No team members match "zoe"."), not a
  manager ("You don't manage a team yet", 20c), and a managed team with no
  active members ("Your team has no members yet", not drawn — same card).
  No metrics here: load lives on Workload.

## Acceptance Criteria
- Admin creates a team, assigns a manager + parent, adds members → appears with
  counts. Non-admin → 403. Cross-org manager/parent/member → rejected.
- Setting a parent that would cycle → 422. Adding an already-teamed user → moves
  them (single-team invariant holds).
- A manager's `GET /teams/my` returns their team's members + descendants'
  members; a non-manager gets an empty set (org admins excepted).
- A deactivated member is not in `GET /teams/my` (BR-8).
- My team shows name, email and team per report; search narrows by name or
  email; the team chips appear only when reports span two or more teams.
- Deleting a team re-parents its children and detaches members; audit recorded.
- Given more teams than a page, the tree shows each sub-team under its parent
  and "Showing 1–25 of N"; a search finds a team on any page; the Parent team
  picker finds a team past its first 50 by typing and never lists the team
  being edited or one under it (BR-12).
- In the panel, opening Manager or + Add member lists people without typing;
  typing narrows by name or email; a member of this team is disabled; picking a
  person in another team adds them with "<name> moved from <team>" (BR-10).

## Validation
- `name`: 1…80, trimmed. `managerId`/`parentTeamId`: cuid or null, same org.
  `userId` (membership): cuid, same org. Parent cycle rejected server-side.
- `TeamListQuery` (`GET /admin/teams`, BR-12): `q` (optional, trimmed, at most
  80, no NUL), `page` (≥ 1, default 1; past the last page reads the last),
  `pageSize` (1–100, default 25), `collapsed` (optional, comma-separated team
  ids, at most 200). `TeamParentOptionsQuery`: `teamId` (optional, the team
  being edited), `q` as above, `take` (1–100, default 50), `ids` (optional,
  comma-separated, at most 20). Anything else is a 422.

## Future Scope
Multi-team membership (drop the unique), team-scoped project defaults, capacity
per team (hours/week) feeding Workload, delegated `MANAGE_TEAMS` to managers.
