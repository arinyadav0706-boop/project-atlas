# Module 39 — Timesheet admin: activities, clients, policy

**Status:** v1.0 spec (2026-12-18) · **ADR:** 0084 (Accepted) · **Backlog:** TS-5, TS-6, TS-15
**Stitch:** 30 group, `docs/05_UI/stitch/30-timesheet-admin/` (plan row 26)
**Depends on:** Timesheets (37, ADR-0059), Timesheet approvals (38, ADR-0083),
Admin console (13, ADR-0022, ADR-0080), Teams (20, ADR-0032), Projects (03,
Stitch 22).
**Enables:** "Client required" on timesheet rows; project-lead and functional
approval; time reports by client (TS-13).

## 1. Overview

Timesheets shipped with a seeded activity list, no clients and one policy with
the defaults, all editable only in the database. This module gives org admins
three tabs under **Admin → Timesheets**:

- **Activities** (`/admin/timesheets/activities`): the non-issue work people
  log time on, grouped by category, with their billable default, required
  notes/project/client, and which teams see them.
- **Clients** (`/admin/timesheets/clients`): who the work is for, used to
  resolve billable and to tag activity rows.
- **Policy** (`/admin/timesheets/policy`): week start, deadline, time zone,
  locking, overtime, notes, billable and approvers — changed only from the
  next period, with its history.

It also adds a project's **Client** and **Billable by default** to Project
settings → General, and a **Client** picker when tagging an activity row in My
timesheet.

## 2. Business Rules

### Access
| | |
|---|---|
| BR-1 | Every endpoint in this module requires the admin-console capability **`MANAGE_TIMESHEETS`** (`requireCapability`, 13 BR-1). Org ADMINs hold it; it is **not grantable** (ADR-0083 §1). Anyone else → 403 on the API and 404 on the pages (13 UI). |
| BR-2 | A project's client and billable default are edited in Project settings → General by its LEADs and org admins (03_projects), not here. The client picker for timesheet rows is open to every member and lists active clients only. |

### Activities and categories
| | |
|---|---|
| BR-3 | A **category** has a name (1–60, unique per organization) and a position. At most **50** per organization. Created, renamed, reordered, archived and restored in the Manage categories dialog. |
| BR-4 | A category can be archived only when it has **no active activity** → otherwise 409 "Move or archive its N activities first." |
| BR-5 | An **activity** has: name (1–100, unique within its category), category, description (≤ 500), billable (**Inherit** = null, **Billable**, **Non-billable**), *notes required*, *project required*, *client required*, visibility (**All teams**, or **Selected teams**, ≥ 1 team). At most **500** per organization, archived included → 422 at the cap. |
| BR-6 | **Selected teams include their sub-teams** (the ADR-0032 descendant set). The Add-row picker (37 BR-22) applies it. |
| BR-7 | **Archive, never delete.** An archived activity leaves the Add-row picker; existing rows, logs and approved weeks keep showing it; a pinned row for it is no longer added to new weeks and shows "Archived" in Manage recurring. **Restore** reverses this. The same holds for categories (their activities leave the picker with them). |
| BR-8 | Creating a name an **archived** item already holds → 409 naming it; the UI offers **Restore** instead (the unique indexes cover archived rows). |
| BR-9 | **Edits apply going forward.** Billable is stored when a log is written (37 BR-10), so a changed default never rewrites logged time. Required notes, project and client are judged at submit (37 BR-24): they apply to weeks not yet submitted, never to submitted or approved weeks. |
| BR-10 | The Activities list shows **hours logged in the last 30 days** per activity (one grouped query), and how many people have it pinned when archiving. |
| BR-11 | Order: activities move up/down within their category (`position`); moving to another category puts the activity last there. |

### Clients
| | |
|---|---|
| BR-12 | A **client** has a name (1–100, unique per organization), a currency (ISO 4217, from a fixed list) and *billable by default* (default on). Currency is shown only as its code; **no rates or amounts anywhere** (37 BR-12, TS-11). |
| BR-13 | Clients are **archived, never deleted**. An archived client leaves every client picker; projects keep the link and show "(archived)"; existing rows and logs keep their client. Restore reverses it. Name clash with an archived client → BR-8. |
| BR-14 | The client list is keyset-paginated (25 per page, fixed: no size picker, since one choice would do nothing; audit T-23), searchable by name, filtered Active / Archived, and shows each client's project count. |
| BR-15 | **Project settings → General** gains *Client* (an active client or None) and *Billable by default* (Inherit from client / Billable / Non-billable). `Project.currency` is not exposed. |
| BR-16 | **Tagging an activity row** (37 BR-18 Edit, 21g2) shows a *Client* picker once the organization has an active client; it is marked required when the activity requires a client. Search, ≤ 20 results. |
| BR-17 | **"Client required" is enforced once the organization has at least one active client** (amends 37 BR-24, ADR-0059 Q14). Before that it cannot be met and stays unenforced. Submitted and approved weeks are never re-judged; a returned week is judged on its returned rows only. *(Confirmed by Arin 2026-12-18, ADR-0084 §4.4.)* |

### Policy
| | |
|---|---|
| BR-18 | The Policy tab shows the **policy in force** (the latest row with `effectiveFrom` ≤ today in its time zone) as sentences in four cards — Week and deadline, Locking, Hours and notes, Approvers — and a **scheduled change** banner (each changed value from → to, and the date) when one exists. |
| BR-19 | **A change never edits the policy in force.** Saving inserts a row effective from the **next period start** under the policy in force, computed by the server in that policy's time zone (37 BR-2). There is at most **one** scheduled change; saving while one exists **replaces** it, and it can be **cancelled** until it takes effect (ADR-0084 §6, migration `20261218120000_timesheet_policy_soft_delete`). Cancelling offers Undo (re-schedules the same values); an Undo that fails says so in a toast (2026-12-26, audit T-24). |
| BR-20 | **Editable:** time zone (IANA); week start (0–6); deadline weekday (0–6) and time (`HH:MM`); lock on approval; lock weeks older than N days (off or 1–365); overtime above the working day or a custom per-day duration (1 min – 24 h, hours + minutes inputs); notes required (none / billable / all); default billable; people may change billable; approver relations (reporting, functional, project; **at least one**); approval order (all at once / one after another — shown only when two or more relations are on). |
| BR-21 | `reminderHoursBeforeDue` is **not editable** and not shown: nothing sends reminders yet (TS-8). Each new row copies the value in force. |
| BR-22 | The form shows live counts so a choice is never blind: active people with a functional manager ("0 of 497 … their weeks would go to an org admin instead", 37 BR-30), and projects with at least one LEAD. |
| BR-23 | A **new week start** gives one transition period of a different length (ADR-0059 Q16); the confirm dialog names its dates. |
| BR-24 | **Weeks opened early:** when a change is scheduled, replaced or cancelled, DRAFT weeks with no hours that start on or after its date move onto the policy that will govern them (dates recalculated if the week start changed). A week that is submitted, approved or locked is never moved; if one references the scheduled change, replacing or cancelling it → 409. |
| BR-25 | **History** lists every row, newest effective date first: effective date, state (Scheduled / In force / Ended / Cancelled), who saved it and when, and the values that differ from the previous row. Keyset-paginated, 25 per page. No size picker (audit T-23). |

### Audit
| | |
|---|---|
| BR-26 | Every write is audited with before and after: `ACTIVITY_CREATED/UPDATED/ARCHIVED/RESTORED`, `ACTIVITY_CATEGORY_CREATED/UPDATED/ARCHIVED/RESTORED`, `CLIENT_CREATED/UPDATED/ARCHIVED/RESTORED`, `TIMESHEET_POLICY_CREATED/UPDATED/CANCELLED`. Each is listed in `AUDIT_ACTION_LABELS` (ADR-0081 §3). |

## 3. Database

No new table. Uses `ActivityCategory`, `Activity`, `ActivityTeam`, `Client`,
`Project.clientId` / `defaultBillable`, `TimesheetPolicy`, `Timesheet.policyId`
(`docs/03_Database/01_Database_Design.md` §2.22, §2.23, §2.27).

**Migration (ADR-0084 §6, approved 2026-12-18, `20261218120000_timesheet_policy_soft_delete`):** `timesheet_policies`
gains `updatedAt`, `updatedBy`, `deletedAt`, and its unique
`(organizationId, effectiveFrom)` becomes partial (`WHERE "deletedAt" IS NULL`),
so a scheduled change can be replaced and cancelled. Rows in force or past are
never changed. Every policy read filters `deletedAt IS NULL`.

Bounded reads: categories ≤ 50, activities ≤ 500 (caps), clients and policy
history keyset-paginated, the 30-day usage one grouped query served by the existing
`work_logs (organizationId, workDate)` index; the client picker `take` 20. No
new index.

## 4. API

Contract in `docs/04_API/openapi.yaml`. All `/admin/timesheets/*` require
`MANAGE_TIMESHEETS` (403).

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/timesheets/activities` | Categories in order, each with its activities (archived included, flagged), `usageMinutes30d`, `pinnedCount`, `teams`; `summary` (active, clientRequired, archived). |
| POST | `/admin/timesheets/activities` | Create (BR-5). 409 name clash (BR-8), 422 cap. |
| PATCH | `/admin/timesheets/activities/{activityId}` | Edit fields, `teamIds`, `categoryId`, `move: up\|down`, `archived: boolean`. |
| POST | `/admin/timesheets/activity-categories` | Create a category. |
| PATCH | `/admin/timesheets/activity-categories/{categoryId}` | Rename, `move: up\|down`, `archived` (409 per BR-4). |
| GET | `/admin/timesheets/clients` | `status=active\|archived`, `q`, `cursor`, `limit` 1–100 (25). Items with `projectCount`. |
| POST | `/admin/timesheets/clients` | Create. |
| PATCH | `/admin/timesheets/clients/{clientId}` | Edit name, currency, `defaultBillable`, `archived`. |
| GET | `/admin/timesheets/policy` | `current`, `scheduled` (or null), `nextEffectiveFrom`, `transition` (dates, if the week start would change), `counts` (BR-22). |
| PUT | `/admin/timesheets/policy/scheduled` | Create or replace the scheduled change (BR-19). Body: the BR-20 fields. 409 per BR-24. |
| DELETE | `/admin/timesheets/policy/scheduled` | Cancel it (BR-19; needs the migration). |
| GET | `/admin/timesheets/policy/history` | `cursor`, `limit` 1–50 (25). Rows with `state` and `changes[]`. |
| GET | `/timesheets/pickers/clients` | **New, any member.** Active clients matching `q`, ≤ 20. |
| PATCH | `/projects/{projectId}` | **Extended.** `clientId` (active client or null), `defaultBillable` (boolean or null). |

## 5. UI

Stitch 30 group (`docs/05_UI/stitch/30-timesheet-admin/brief.md`). Where the
text and Stitch differ in look, Stitch wins; behaviour is as written here.

- **Frame:** the Admin shell (24/25): header, 240px left nav in registry order
  Organization · Users · Teams · **Timesheets** · Custom fields · Code ·
  Feature flags · Audit log. Under the header of the Timesheets section, a tab
  row: Activities · Clients · Policy.
- **30 Activities:** KPI tiles (Activities, Client required, Archived), a search
  pill, "Show archived", **Manage categories** and **+ New activity**; one
  table per category (group header = name and count, no actions) with ACTIVITY
  (name, description) · BILLABLE · REQUIRES (Notes / Project / Client chips) ·
  VISIBLE TO · LAST 30 DAYS · ⋯ (Edit, Move up, Move down, Archive / Restore).
- **30b Edit activity:** a right-hand panel with the BR-5 fields; team picker
  when Selected teams; "Changes apply to time logged from now on; submitted
  weeks keep their rules."
- **30c Clients:** KPI tiles (Active, Archived), search, Active/Archived
  switch, **+ New client**; table CLIENT · CURRENCY · BILLABLE BY DEFAULT ·
  PROJECTS · ⋯; pager.
- **30d Edit client:** dialog with name, currency, billable by default, and
  "Used by: Billing API" (read-only, links to its settings).
- **30e Policy:** the scheduled change banner, then the four cards, "In force
  since …", **Change policy** and **View history**.
- **30f Change policy:** the form (BR-20) with live counts (BR-22), and the
  confirm "These rules apply from Mon 23 Nov 2026. Weeks before that keep
  today's rules."
- **30g Policy history:** the history table (BR-25).
- **30h Archive activity:** confirm naming the 30-day hours and pinned count.
- **30i Manage categories:** dialog listing categories with rename, move,
  archive / restore, and + Add category.
- **30j Project settings → General** with Client and Billable by default.
- **30k My timesheet, tag a row:** the 21g2 dialog with the Client picker.

## 6. Acceptance Criteria

| Criterion | Test |
|---|---|
| A non-admin gets 403 on every `/admin/timesheets/*` endpoint and 404 on the pages. | I, E |
| An archived activity is absent from the Add-row picker but still shows on a past approved week; restoring it brings it back. | I, E |
| A pinned row for an archived activity is not added to a new week. | I |
| An activity visible to Engineering is offered to a member of Platform (sub-team) and not to Customer Success. | U, I |
| Creating "Daily stand-up" again while an archived one exists → 409 naming it. | I |
| A category with an active activity can't be archived (409). | I |
| Changing an activity's billable default leaves existing logs' `billable` unchanged. | I |
| Saving a policy change inserts a row effective from the next period start in the policy's time zone; the policy in force is unchanged. | U, I |
| Saving again replaces the scheduled change; cancelling removes it; neither is possible once a submitted week references it (409). | I |
| A week-start change produces one transition period with the dates the confirm dialog showed. | U, I |
| At least one approver relation is required (422). | U |
| Once a client exists, submitting a week with a client-required activity row and no client is blocked with `CLIENT_REQUIRED`; before, it is not. | I, E |
| Every write appears in the Audit log with its label. | I |
| Lists are bounded (caps or keyset); usage is one query. | I (query count) |

## 7. Validation (Zod, shared client ↔ server)

- `activityInput`: `name` trimmed 1–100, `categoryId` cuid, `description` ≤ 500
  or null, `billable` boolean or null, `notesRequired`/`requiresProject`/
  `requiresClient` boolean, `visibleToAllTeams` boolean, `teamIds` cuid[] 1–50
  when not visible to all.
- `activityPatch`: partial of the above, plus `move` enum, `archived` boolean;
  at least one key.
- `categoryInput`: `name` trimmed 1–60; patch adds `move`, `archived`.
- `clientInput`: `name` trimmed 1–100, `currency` one of the fixed ISO 4217
  list, `defaultBillable` boolean; patch adds `archived`.
- `clientsQuery`: `status` enum, `q` 0–100, `cursor` ≤ 200, `limit` 1–100.
- `policyChange`: `timezone` a valid IANA zone (`Intl.supportedValuesOf`),
  `weekStartDay`/`dueWeekday` int 0–6, `dueTime` `HH:MM`,
  `autoLockOnApproval` boolean, `lockAfterDays` int 1–365 or null,
  `overtimeDailyMinutes` int 1–1440 or null, `notesRequired` enum,
  `defaultBillable` boolean, `employeesMayOverrideBillable` boolean,
  `approverRelations` non-empty unique subset, `approvalMode` enum.
- `projectPatch`: `clientId` cuid or null, `defaultBillable` boolean or null.

## 8. Future Scope

- Tell people when a policy change takes effect (TS-22).
- An issue's billable default (`Issue.defaultBillable`) on the issue page (TS-23).
- Set a person's functional manager by hand before HROne (TS-24, TS-7).
- Reminders (TS-8), rates and invoicing (TS-11), time reports by client (TS-13).
- Delegate `MANAGE_TIMESHEETS` to a non-admin (add it to the allow-list).
