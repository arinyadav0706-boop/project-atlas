# ADR-0084: Timesheet admin: activities, categories, clients, and the timesheet policy

**Status:** Accepted (2026-12-18). Founder decisions: the §6 migration
(cancel or replace a scheduled policy change), enforcing "client required"
once an active client exists (§4.4), and the Client field in Project
settings plus the client picker on rows are in scope.
**Date:** 2026-12-18
**Deciders:** Founders (Arin, 2026-12-18: "Timesheet admin" next; design in
Stitch first)
**Amends:** ADR-0059 §3.1, §3.5 and Q14 ("client required" becomes enforceable);
ADR-0080 (the admin section registry gains **Timesheets**); 37_timesheets
(BR-2, BR-22, BR-24); 13_admin; 03_projects / Stitch 22 General (a project's
client and billable default).
**Implements:** TS-5, TS-6, and resolves TS-15. New module doc
`docs/02_Modules/39_timesheet_admin.md`.

## Context

Timesheets (module 37) shipped with the catalogue and the policy as data
nobody can edit in the app:

- **Activities and categories** are seeded on an organization's first use
  (`DEFAULT_CATALOGUE`, 4 categories, 15 activities). Marking "Hiring &
  interviews" note-required, hiding "Support & on-call" from non-engineers or
  adding "Town hall" means a database edit.
- **Clients** exist as a table and as a resolution step for billable (37
  BR-10), but no screen creates one, no project can be linked to one, and no
  timesheet row can be tagged with one. So "client required" is not enforced
  (ADR-0059 Q14, 37 BR-24).
- **The policy** (week start, deadline, time zone, locking, overtime, notes,
  billable, approvers) is one row created with the defaults. Its time zone is
  UTC (TS-15), so "Monday 11:00" is 16:30 in India. Turning on project-lead
  approval, which ADR-0059 Q4 says is "switchable in the policy", is not
  switchable anywhere.

Every field the screens need already exists in the schema (§6 lists the one
gap). This ADR settles where the screens live, who may use them, and the rules
for changing data that submitted weeks depend on.

## Decision

### 1. Where it lives, and who may use it

- **One admin section, "Timesheets"**, in the ADR-0080 registry between Teams
  and Custom fields, icon `schedule`. It has three tabs, each with its own URL:
  **Activities** (`/admin/timesheets/activities`), **Clients**
  (`/admin/timesheets/clients`) and **Policy** (`/admin/timesheets/policy`).
  `/admin/timesheets` opens Activities. One registry entry with tabs, rather
  than three entries, keeps the left nav at eight items and groups what an
  admin configures together.
- **A new admin-console capability `MANAGE_TIMESHEETS`** gates all three tabs
  and their endpoints (`requireCapability`, 13 BR-1). Like every console
  capability it belongs to the org ADMIN role and is **not grantable**:
  `GRANTABLE_CAPABILITIES` stays `[VIEW_TIME_REPORTS]` (ADR-0083 §1).
- **A project's client and billable default** are project settings, so they
  are edited in Project settings → General (Stitch 22) under that module's
  rule: project LEADs and org admins (03_projects). The Clients tab lists which
  projects use a client but does not edit projects.

### 2. Activities and categories

- **Categories** are named, ordered groups (≤ 50 per organization). Create,
  rename, reorder, archive and restore happen in one "Manage categories"
  dialog, because group headers carry no actions (locked rule). A category can
  be archived only when it holds no active activity (409 otherwise, naming
  the count).
- **An activity** has: name (1–100), category, description (≤ 500), billable
  (**Inherit**, **Billable**, **Non-billable**; `billable` null/true/false),
  *notes required*, *project required*, *client required*, and visibility
  (**All teams**, or **Selected teams**, stored in `ActivityTeam`). An
  organization holds at most **500** activities, archived included, so the
  list read stays bounded (05_Performance §Engineering standards 1).
- **Team visibility includes sub-teams.** An activity visible to Engineering
  is visible to Platform, Mobile App and Billing API (the ADR-0032 descendant
  set), so a new sub-team never silently loses activities.
- **Nothing is ever deleted; activities and categories are archived.** Work
  logs, rows and pinned rows reference them, and an approved week must keep
  showing "Hiring & interviews". Archiving removes the item from the Add-row
  picker (37 BR-22). Existing rows keep it, and so does this week's draft. A
  pinned row for an archived activity is **not** added to new weeks; Manage
  recurring shows it as "Archived" with Remove. Restore reverses all of it.
- **Names are unique** per category (activities) and per organization
  (categories, clients), archived items included, because the existing unique
  indexes cover every row. Creating a name an archived item holds is refused
  with 409, and the response names the archived item so the UI offers
  **Restore** instead. No schema change.
- **Edits apply going forward.** Billable is resolved and stored when a log is
  written (37 BR-10), so a changed default never rewrites logged time. Notes,
  project and client requirements are judged at submit (37 BR-24), so they
  apply to weeks not yet submitted and never to submitted or approved weeks.
- **Usage** on the list is the hours logged against each activity in the last
  30 days, from one grouped query. It is shown so an admin can see what an
  archive affects; it is not a report.

### 3. Clients

- A client has a name (1–100), a currency (ISO 4217, from a fixed list) and
  *billable by default*. Currency is stored for later invoicing (TS-11) and
  shown only as its code: EAGLES shows no rates or amounts anywhere (37 BR-12).
- Clients are archived, never deleted. An archived client leaves the client
  pickers; projects linked to it keep the link and show it as archived.
- The list is keyset-paginated (25 per page), searchable by name, filterable
  Active / Archived, and shows how many projects use each client.

### 4. Where clients are used

1. **Project settings → General** gains **Client** (an active client or None)
   and **Billable by default** (Inherit from client / Billable / Non-billable;
   `Project.defaultBillable` null/true/false). `Project.currency` is not
   exposed; it stays null, meaning the client's.
2. **Tagging an activity row** in My timesheet (Stitch 21g2) gains a **Client**
   picker beside Project. It appears once the organization has an active
   client, and is marked required when the activity says *client required*.
   The API already accepts `clientId` (`TimesheetRowInput`).
3. **A client picker endpoint** for members, returning at most 20 active
   clients matching a search.
4. **"Client required" is enforced once the organization has at least one
   active client** (amends ADR-0059 Q14 and 37 BR-24). Until then it can't be
   satisfied, so it stays unenforced, as today. From then on, submitting a
   week whose activity row requires a client and has none is blocked with the
   existing `CLIENT_REQUIRED` problem ("Client meeting needs a client · Choose
   client"). As with every submit rule, submitted and approved weeks are never
   re-judged. A returned week is judged only on its returned rows, the ones
   the owner can change. **This changes behaviour for existing users** (a
   draft that could be submitted yesterday may be blocked today), so it is
   flagged for the founder (Consequences).

### 5. The policy

- **The Policy tab shows the policy in force** ("In force since Mon 2 Nov
  2026") as plain sentences grouped in four cards: **Week and deadline**,
  **Locking**, **Hours and notes**, and **Approvers**. A **scheduled change**,
  if there is one, sits above them as a banner listing each changed value
  (from → to) and the date it takes effect.
- **A change never touches the policy in force.** "Change policy" opens a form
  prefilled with the latest values (the scheduled change's, if one exists).
  Saving inserts a policy row effective from the **next period start**, which
  the server computes in the current policy's time zone (37 BR-2). There is at
  most **one** scheduled change; saving again while one exists replaces it
  (§6). The confirm dialog states the date and, for a new week start, the
  one transition period of a different length (ADR-0059 Q16).
- **Editable fields** (ADR-0059 §3.5):
  - **Time zone** (IANA, searchable). Resolves TS-15.
  - **Week starts on** (Monday … Sunday).
  - **Deadline**: weekday and time after the week ends.
  - **Lock a week when it's approved** (`autoLockOnApproval`), and **lock weeks
    older than N days** (`lockAfterDays`, off or 1–365).
  - **Overtime above**: the working day (`overtimeDailyMinutes` null), or a
    custom hours + minutes per day (separate inputs, locked rule).
  - **Notes required**: none, billable lines, or all lines (activities may still
    require notes on their own).
  - **Billable**: the default when nothing else decides it, and whether people
    may change a line's billable marker.
  - **Approvers**: reporting manager, functional manager, project lead (their
    project's lines only), at least one; and, when two or more are on, **all at
    once** or **one after another** (`approvalMode`).
- **Honest approver choices.** Functional managers are set only by the HR
  integration (TS-7), so the form shows "0 of 497 active people have a
  functional manager; their weeks would go to an org admin instead (BR-30)"
  from a live count. Turning on project-lead approval shows how many projects
  have a LEAD.
- **Reminders are not shown.** `reminderHoursBeforeDue` is stored and carried
  into each new row unchanged, but nothing sends reminders yet (TS-8, needs the
  production scheduler, GL-10). A form field for it would promise a feature
  that doesn't exist.
- **History** lists every policy row, newest first: the effective date, "In
  force", "Scheduled" or "Ended", who saved it and when, and what changed
  against the row before it. Keyset-paginated, 25 per page.
- **Weeks opened early.** A week is created on its first write (37 §3) and
  records the policy covering its start. Hours can't be logged on future days,
  but a person can add rows to next week. When a change is scheduled, or
  replaced, any such week that starts on or after the effective date and is
  still a DRAFT with no hours is moved onto the new policy in the same
  transaction. If the week start changed, its dates are recalculated. Such a
  week can't hold hours, because future days are refused (BR-6).

### 6. Schema: one gap, flagged

Every field above exists except what §5's "replace the scheduled change" and
"cancel it" need. `timesheet_policies` is insert-only by ADR-0059 and has only
`createdAt` and `createdBy`, with a full unique index on
`(organizationId, effectiveFrom)`. So a mistaken scheduled change (the wrong
time zone, say) can be neither corrected nor withdrawn before it takes effect.

**Proposed migration (additive, one table):**

```
timesheet_policies
  + updatedAt  DateTime  @updatedAt   (backfilled to createdAt)
  + updatedBy  String?                (who replaced it)
  + deletedAt  DateTime?              (who cancelled it is updatedBy)
  - @@unique([organizationId, effectiveFrom])
  + unique (organizationId, effectiveFrom) WHERE "deletedAt" IS NULL   -- raw SQL
```

Rules that keep ADR-0059's guarantee:

- **A row in force or in the past is never changed or cancelled.** Only the
  one scheduled row (`effectiveFrom` after today, in the policy's time zone)
  may be replaced in place or cancelled (soft delete), and only while no
  submitted, approved or locked week references it. A DRAFT week opened early
  is moved back onto the policy in force when the change is cancelled.
- Every read of policies filters `deletedAt IS NULL` (repository).
- Audit: `TIMESHEET_POLICY_CREATED` (exists), `TIMESHEET_POLICY_UPDATED` and
  `TIMESHEET_POLICY_CANCELLED`, each with before and after.

**Without the migration** the build would replace a scheduled row in place
(it has governed no submitted week, and the audit log keeps before and after)
and offer no Cancel. An admin who wants to withdraw a change would have to
schedule the current values again, and the history would show a change that
changes nothing. The migration is recommended.

### 7. Audit

New actions, all written by the service (13 BR-3) with before and after, and
listed in `AUDIT_ACTION_LABELS` so the Audit log filter shows them (ADR-0081
§3): `ACTIVITY_CREATED`, `ACTIVITY_UPDATED`, `ACTIVITY_ARCHIVED`,
`ACTIVITY_RESTORED`, `ACTIVITY_CATEGORY_CREATED`, `ACTIVITY_CATEGORY_UPDATED`
(rename and reorder), `ACTIVITY_CATEGORY_ARCHIVED`,
`ACTIVITY_CATEGORY_RESTORED`, `CLIENT_CREATED`, `CLIENT_UPDATED`,
`CLIENT_ARCHIVED`, `CLIENT_RESTORED`, `TIMESHEET_POLICY_UPDATED`,
`TIMESHEET_POLICY_CANCELLED`. `TIMESHEET_POLICY_CREATED` already exists. A
project's client change is part of the existing project update audit.

## Alternatives considered

| Option | Rejected because |
|---|---|
| Three admin sections (Activities, Clients, Timesheet policy) | Ten items in the left nav for one module's settings; the tabs keep them together and still give each its own URL. |
| Reuse `MANAGE_ORGANIZATION` | Timesheet configuration would ride on the identity settings' permission; a separate capability costs one constant and keeps a future delegated "timesheet admin" a registry change (ADR-0022 §1). |
| Make `MANAGE_TIMESHEETS` grantable now | Nobody asked; ADR-0083 keeps console capabilities with the ADMIN role. It can join the allow-list later without a migration. |
| Hard-delete unused activities | Rule 9 (no hard deletes); and "unused" changes the moment someone pins it. |
| Partial unique indexes so an archived name can be reused | A migration for an edge case; "Restore" is the clearer answer when the name already exists. |
| Let the admin pick any future effective date | ADR-0059 BR-2 fixes it to the next period start; one rule is easier to explain and to test. |
| Enforce "client required" from the day the screen ships | With no clients yet it can't be satisfied, and every "Client meeting" draft would be blocked. |
| Show reminder settings | Nothing sends them (TS-8). |
| Edit `Project.currency` | No screen shows money; null (the client's) is the only value needed until invoicing (TS-11). |

## Consequences

- **Positive:** the module is usable without database edits; TS-15 is fixed
  from the screen; project-lead and functional approval become the switches
  ADR-0059 promised; clients become real, so billable resolves through them
  and "client required" can finally hold.
- **Negative / accepted:**
  - one new capability and fourteen new audit actions;
  - the 500-activity and 50-category caps (generous; raised in a constant);
  - one migration on `timesheet_policies` (§6), approved 2026-12-18;
  - "client required" starts blocking submits once a client exists (§4.4),
    approved 2026-12-18; existing drafts with such rows need a client.
- **Follow-up (backlog):**
  - TS-22: tell people when a policy change takes effect.
  - TS-23: an issue's billable default (`Issue.defaultBillable`) has no screen.
  - TS-24: set a person's functional manager by hand before the HR
    integration (TS-7).
  - TS-8: reminders (unchanged).
  - TS-11: rates and invoicing (unchanged).
