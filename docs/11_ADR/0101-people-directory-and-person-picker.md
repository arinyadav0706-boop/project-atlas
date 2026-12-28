# ADR-0101: An organization people directory (`GET /people`) and one shared person picker

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Founding CTO
**Relates to:** ADR-0078 (project settings, Stitch 22h), ADR-0080 (admin Teams,
Stitch 24f), ADR-0069 §4 and ADR-0077 (the narrower people scopes of the Issues
filter and the command palette, unchanged), PERF-16/PERF-21 (lazy dialogs).
Amends `03_projects` (BR-6, API note of 2026-07-13, UI, AC) and `20_teams` (UI,
AC, the Teams page's data).

## Context

Arin, 2026-12-27: "in Add member, or anywhere in a project, there is only the
option of email. There should be a list of all employees, very beautiful, and
searchable."

An audit of every place a person is added or chosen found:

| Where | Today | Verdict |
|---|---|---|
| Project Settings → Members → **Add a member** (22h) | Email box only | **Replace** |
| Admin → Teams panel → **Add member** (24f) | Text box that lists nothing until you type; filters a list of *every* active user loaded with the page | **Replace** (and drop the unbounded read) |
| Admin → Teams panel → **Manager** (24f) | Popover over the same full list, first 50 | **Replace** |
| Admin → Users → **Invite user** (24c) | Email box | Keep — it creates an account for someone not yet in EAGLES |
| Admin → Users → capability grants (`CREATE_PROJECTS`, `VIEW_TIME_REPORTS`, `MANAGE_TIMESHEETS`) | Per-row ⋯ menu on the paged, searchable Users table | Keep — already picked from people |
| Timesheet approvers (39 policy) | Relations (manager, project lead), not people | Not a person picker |
| Project requests (review, approve) | The requester is fixed; no person field | Not a person picker |
| Automations "Assign to" / "Assignee is" / notify a user (31) | Native select of the project's members | Keep — bounded by the project; see UX-29 |
| Recurring work assignee (32) | Project members | Keep — UX-29 |
| Issue Assignee / Reporter (drawer, page, create, edit, subtask, bulk) | Menus of the project's members | Keep — the right set is the project's members |
| Issues workspace Assignee pill (22 BR-18), command palette People (12 BR-9) | Scoped to whom the viewer may see | Keep — a filter's scope, not a directory |
| Comment @mentions (08) | Project-scoped listbox | Keep |
| Profile email (16) | Own email | Not a person picker |

Only the first three add someone by typing. The project lead had no way to
browse people because there was no endpoint a non-admin could call: the
2026-07-13 note in `03_projects` chose email for exactly that reason. The Teams
panel side-stepped it by loading every active user into the page, which the
bounded-reads rule forbids (05_Performance §Bounded reads, rule 1).

## Decision

### §1 `GET /api/people` — the organization directory

`GET /people?q=&cursor=&limit=&projectId=` (openapi `PeoplePage`), feature
`src/features/people/` (service, repository, schema, types).

- **Who may call it:** any active member of the organization
  (`requireActor`, which refuses a deactivated account). No capability. Every
  employee already sees colleagues' names, emails and avatars on the projects
  they can open — and BR-7 lets everyone open every active project, its
  Settings → Members table included. A name and an email in one's own company
  are not secrets; the directory is identity, not work.
- **Never across organizations** (F-1): the repository's `where` starts with the
  caller's `organizationId`.
- **Who is listed:** `isActive = true` and `deletedAt = null`. A deactivated
  person never appears; an invited person who has not signed in yet does — they
  can already be added (BR-6).
- **What is returned:** `id`, `name`, `email`, `avatarUrl`, `team` (the one
  team they are in, 20_teams BR-3) and `projectRole`. Never `orgRole`,
  `isActive`, `lastLoginAt`, password or grant fields.
- **Search:** `q` (trimmed, ≤ 100) matches any part of name or email,
  case-insensitive. Empty `q` lists everyone.
- **Bounded:** ordered by `(name, id)`, keyset cursor on `id`, `limit` 1–50
  (default 20), one extra row read to know whether there is a next page.
- **`projectId`** annotates each person with their live role in that project
  (`projectRole`, null when not a member). The project must be in the caller's
  organization and not deleted, otherwise `404`. Membership is already readable
  by everyone who can see the project (03_projects BR-12), so this adds no
  access. It annotates rather than excludes, so the picker can say *why* a
  person can't be picked.

The Issues filter (22 BR-18) and the command palette (12 BR-9) keep their
narrower scope on purpose: they find *work*, and a person whose work you can't
see would only lead to an empty list.

### §2 One person picker, `features/people/components/person-picker.tsx`

A WAI-ARIA combobox (`role="combobox"` search field, `aria-controls`,
`aria-activedescendant`) over a `role="listbox"` that is **showing people as
soon as it opens**: avatar, name, then "email · team". Type-ahead is debounced
(200 ms) and server-side; "Show more people" (and ↓ past the last row) reads
the next page. ↑/↓ move, Home/End jump, Enter picks, Escape clears the query
(then closes, where the caller is a popover). A polite live region says how many
people are shown ("20 people · more below", "3 people match “pri”", "No one
matches “xyz”").

- **Unavailable people stay listed, disabled, with the reason** on the right —
  "Already a member · Lead", "Already in this team" — rather than vanishing,
  so a lead who can't find someone learns why. The caller passes the rule
  (`unavailable(person)`), so the picker knows nothing about projects or teams.
- **Single or multiple.** `multiple` keeps the picked people as chips above the
  search field (× or Backspace removes the last). Project Add a member is
  multiple: pick several, choose one role, "Add 3 people". The Teams manager
  and add-member fields are single.
- **States:** skeleton rows while the first page loads, a "No one matches" panel
  with a slot for the caller's guidance, and an error panel with Retry.
- **Look:** Stitch 22h/24f's language — 28 px dialog radius, pill search field
  with the Material Symbols `search` icon, `#276ECA` selection ring and
  `#F8FBFF` selected tint, `#5F6672` secondary text, the shared `UserAvatar`.
- **Code splitting:** callers import `LazyPersonPicker`, which loads the picker
  when the page is idle or the picker first renders (PERF-16's `preload`), so a
  closed dialog or popover adds almost nothing to first load. The fallback is
  the same skeleton rows.

### §3 Where it is used

- **Project Add a member** (03_projects BR-6a): the picker (multiple, with
  `projectId`) replaces the Email box. The role cards stay. Each picked person is
  sent as today's `POST /projects/{id}/members { email, role }`, one after
  another; the server's checks are unchanged. A failure leaves that person
  picked with the server's message. A query that looks like a full email and
  matches no one shows the old guidance ("They must already have an EAGLES
  account…"), plus "Invite them on Admin → Users" for an org admin.
- **Admin Teams panel** (20_teams BR-10): the Manager field opens the picker in a
  popover; "Add member" opens it in a popover and adds on pick ("moved from
  Beta" when they were in another team). `TeamService.listAssignableUsers` and
  `TeamRepository.orgUsers` — the unbounded read — are removed.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Reuse `GET /api/admin/users` | `MANAGE_USERS` only; a project lead is usually not an admin. Opening it up would expose role, status and sign-in fields. |
| Reuse `GET /api/v1/users` | Token-authenticated public API (`projects:read` scope), offset pages, returns `orgRole` and `isActive`. |
| Change `POST /projects/{id}/members` to take `userId` | Not needed: the picked person's email is exactly what the endpoint already resolves, and keeping the contract means no server or API-client change. |
| A batch add endpoint | N ≤ a handful per dialog; sequential calls keep one audited path. Logged as UX-30. |
| Hide people who can't be added | A lead looking for "Priya" who is already a Viewer would conclude she doesn't exist. Showing the reason answers the question. |
| Load the whole directory once and filter in the browser (as Teams did) | Unbounded (500 today, more later); breaks the bounded-reads rule. |
| Limit the directory to people who share a project with the caller (as BR-18) | Then a lead can never add someone new to their projects — the very case Add a member exists for. |

## Consequences

- Positive: every "add a person" flow starts from a list of people; one
  accessible component instead of three; the Teams page no longer reads every
  user on load.
- Negative / trade-offs accepted: any member can page through the org's names
  and emails (already reachable through project member lists); the search is
  `ILIKE '%q%'` on `users`, served by the `organizationId` index — fine for
  thousands of rows, a trigram index later (UX-28).
- Follow-up: UX-28 (search index), UX-29 (project-member menus to the picker),
  UX-30 (batch add), UX-31 (bundle measurement), UX-32 (invite from the picker).

## Amendment 2026-12-28 — bug-hunt fixes

- **§1 keyset:** the page after a cursor starts at `(name > cursor.name) OR
  (name = cursor.name AND id > cursor.id)`, with the cursor's name read from
  that person's row whether or not they are still active (still refused when
  they're in another organization). Prisma's `cursor`/`skip` located the cursor
  inside the filtered list, so deactivating the last person on a page made the
  next page skip someone. The cursor stays a user id; no API change.
- **§1 search:** `%`, `_` and `\` in `q` match themselves (SEC-7, via
  `insensitiveContains`). A `q` containing a NUL byte is refused with `422`
  (Postgres can't take one in text; it was a 500).
- **§2 Enter:** picks the highlighted row only when the list answers exactly
  what is typed (loaded, not waiting out the debounce). Otherwise Enter does
  nothing, so a stale list can't pick the wrong person (Teams adds on pick).
  With text in the field Enter never submits an enclosing form; an empty field
  with nothing highlighted still may. "Show more people" (and ↓ past the end)
  also waits until the list is current.
- **§2 `disabled`:** the picker takes a `disabled` prop (no picks, no removals).
  Add a member disables it, and refuses to close (×, Escape, overlay), while
  "Adding…" runs, so nothing picked mid-submit is lost.
