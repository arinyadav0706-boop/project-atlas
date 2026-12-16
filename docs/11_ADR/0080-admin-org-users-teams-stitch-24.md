# ADR-0080: The Stitch 24 Admin — Organization, Users and Teams; your own row is locked on the server

**Status:** Accepted (2026-12-16, under the approved plan: module 21)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 24, 24b–24g approved 2026-12-13; plan row 21)
**Amends:** 13_admin (UI), 14_user_management (BR-9, API, UI), 20_teams (API, UI)

## Context

The admin console already lives at one URL per section (`/admin/organization`,
`/admin/users`, `/admin/teams`, `/admin/custom-fields`, `/admin/code`,
`/admin/feature-flags`, `/admin/audit-log`), and `/admin` already redirects
to the first section the actor may open (ADR-0022 §3). The sections sit under
a row of top tabs. Stitch 24 redraws the first three:

- **24:** Organization as two setting cards, Identity (name, the one
  informational domain) and Working week (hours × days with a live "= 40h
  week"). Save sits under them, disabled until something changes.
- **24b:** Users with four KPI tiles that act as filters (All, Active,
  Deactivated, Admins), a search pill, Role and Status pills, the table and a
  pager of 10/25/50/100.
- **24c:** the Invite user dialog, with the out-of-domain refusal under Email.
- **24d:** your own row: a lock on your role pill, a tooltip, no ⋯.
- **24e:** Teams as an indented tree: a tile, the manager's avatar, the parent
  team and the member count.
- **24f:** the Edit team side panel, with a manager picker, a parent picker
  that hides the team and its descendants, members (the first 10 by name, then
  "View all"), and an add-member search that says where a person is now.
- **24g:** the Delete team confirmation that names the sub-teams that move up
  and the members that leave.

Four things in the design aren't true of the data today:

1. The tiles need counts that ignore the table's filters. The list query
   returns only the total for the filter in force.
2. The team list's manager has no avatar (`TeamListItemDto.manager` is id and
   name).
3. The member picker knows only id, name and email, so it can't show an
   avatar or say "Currently in Product & Design — adding moves them".
4. 24d's tooltip says "You can't change your own role or deactivate
   yourself." The UI already hides those controls on your own row, but the
   service only refuses the change when you are the **last** active admin
   (BR-5/BR-9). Another admin's session, or a hand-made `PATCH`, can demote
   yourself today.

## Decision

1. **The section list becomes Stitch's 240px pill nav**, in registry order:
   Organization · Users · Teams · Custom fields · Code · Feature flags ·
   Audit log. The registry keeps the order, the capability and the URL; its
   icon becomes a Material Symbol name (corporate_fare, group, groups, tune,
   code, flag, history). Every existing URL and query string still works, and
   `/admin` still lands on the first section allowed. Custom fields, Code,
   Feature flags and Audit log keep their content in the new frame; module 22
   (Stitch 25) restyles them.
2. **Tile counts are list totals.** `UserManagementService.totals(actor)`
   counts with the list query's own `where`, once per tile (no filter,
   `status=active`, `status=inactive`, `role=ADMIN`). The page reads them on
   the server. There is no new endpoint. The counts ignore the search and the
   filters in force, as 24d draws. A tile click sets exactly its filter and
   clears the other one; All clears both.
3. **The team list's manager gains `avatarUrl`** (`TeamListItemDto.manager`,
   `GET /admin/teams`). Additive, so existing clients are unaffected.
4. **The member and manager pickers get each person's avatar and current
   team.** `TeamService.listAssignableUsers` returns `avatarUrl` and
   `team: { id, name } | null`. It is read on the server for the Teams page,
   so no API changes. Members in the panel are ordered by name.
5. **Team icons are the team's initials** on its stable tint
   (`stableTinted`, the project tiles' colours). Stitch's per-team pictures
   (support_agent, terminal…) would need a stored icon per team; initials
   need nothing stored, so **no migration**.
6. **Your own row is locked on the server too (BR-9 amended).**
   `UserManagementService.update` refuses any change to your own `orgRole` or
   `isActive` with `409` "You can't change your own role or deactivate
   yourself." That matches the UI and the tooltip. BR-5 still guards the last
   active admin when another admin makes the change. Reason: someone who
   demotes themselves loses the console mid-action and has to ask another
   admin to undo it. The UI never offered it; the API shouldn't either.
7. **The invite dialog shows the server's refusal where it belongs:** an
   out-of-domain email (BR-3) or an email already in use appears under
   Email, and Send invite stays disabled until the email changes. Other
   failures are a toast.
8. **Deleting a team names its consequences** from the list already on the
   page: its sub-teams move to its parent ("to the top level" when it has
   none) and its direct members leave the team (BR-6). Rules don't change.
9. **Motion:**
   - cards and tiles fade and rise 8px;
   - the side panel slides in from the right over 240ms;
   - a refused role or status change (409) shakes its row 4px once beside the
     toast;
   - all of it CSS, off under `prefers-reduced-motion`.

## Left out

- **Stitch's prompt-pack extras the brief already dropped:** multi-domain
  chips, weekday pills, an org time zone, sign-in method switches, bulk
  invite and "projects to add".
- **An "Invited" tile:** there is no invited filter; the pill shows in the
  table.
- **KPI numbers counting up:** they are server-rendered and change on a
  reload, so there is nothing to count from.
- Everything else that differs is in backlog UI-73.

## Consequences

- An admin can no longer demote or deactivate themselves through the API.
  Integration tests that relied on it now ask a second admin.
- `GET /admin/teams` carries the manager's `avatarUrl`; the Teams page's
  picker carries avatars and current teams.
- The Users page makes four extra `count` queries on the users index
  (organizationId, deletedAt, orgRole/isActive). That is cheap at 500 people.
- No migration.
