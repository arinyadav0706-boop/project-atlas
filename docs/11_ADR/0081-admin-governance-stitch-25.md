# ADR-0081: The Stitch 25 Admin — Custom fields, Code, Feature flags and a readable Audit log

**Status:** Accepted (2026-12-16, under the approved plan: module 22)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 25, 25b–25h approved 2026-12-13; plan row 22)
**Amends:** 13_admin (API, UI, Validation), 24_custom_fields (UI), 34_code_integration (API, UI), 35_code_backfill (API, UI)

## Context

ADR-0080 put the admin console in Stitch 24's frame and left four sections
with their old content: Custom fields, Code, Feature flags and Audit log.
Stitch 25 redraws them:

- **25 / 25b:** Custom fields as KPI tiles (fields, required, not enabled
  anywhere) over a table of name, type (with a coloured type icon), the first
  three options and "+N", Required, and "N projects". The Edit dialog shows
  the type locked with its reason, the create-only note under Required,
  options with grips, and Delete field on the left of the footer.
- **25c:** Feature flags as a table: key (mono) with its description, the
  owner chip, the state ("Overridden" + Reset, or "Default (on/off)") and the
  switch. "1 overridden of 2" beside a search.
- **25d / 25e:** the Audit log as a sentence per row: when, who (avatar and
  name; "Automation" and the rule's name for a rule), what happened ("changed
  Rahul Mehta's role Member → Admin") and the entity type. Action, Entity and
  From–To filters; a row opens to a before/after diff.
- **25f / 25g / 25h:** Code as one card per connection: provider tile, name,
  host, last event dot, the active switch, the webhook URL with Copy, the
  events to tick as chips, the on-merge behaviour and, once connected, the
  backfill panel (window in days, Backfill now, a repository table with each
  one's last run, and a "Last run:" total). Creating a connection opens a
  one-time dialog with the webhook URL and the secret on a dark field.

What the data can't do today:

1. **The audit log has ids, not people.** `AuditLogEntryDto` carries
   `actorId`, `entityId` and raw JSON. A rule's writes carry the rule's id
   (ADR-0050 §4) and a merge transition carries the connection's id
   (34/BR-7); nothing turns either into a name.
2. **There is no list of actions.** `AuditAction` names 18 of the ~60 action
   strings the services write; the rest are free strings. The old filter was
   a text box.
3. **The date filter drops its last day.** `to=2026-11-17` parses to midnight
   UTC at the start of the 17th and is applied with `lte`, so nothing from
   the 17th matches. Midnight UTC is also not the viewer's midnight.
4. **The backfill window can't be edited.** `CodeConnection.backfillDays`
   exists (35/BR-9 "admin-settable") and `backfillWindowSchema` exists, but no
   endpoint accepts it.
5. **"Last run per repository" is a guess.** `BackfillService.status` returns
   the newest 20 runs across all repositories, so a connection with many
   repositories shows some with no run at all.

## Decision

1. **The four sections take Stitch 25's layout** inside the ADR-0080 frame,
   with Stitch 24's tokens (`admin-parts.tsx`) and Inter, as Stitch's head
   specifies. Colours are Stitch's; where its words fall under 4.5:1 the
   nearest passing shade of the same hue stands in (UI-74).
2. **Audit entries are resolved on the server** (`AuditLogService.list`). Each
   `AuditLogEntryDto` gains, additively:
   - `actor: { kind: "USER" | "AUTOMATION" | "CONNECTION" | "SYSTEM", id, name, avatarUrl }`.
     Null `actorId` is `SYSTEM` ("System"). An id that is an automation rule
     is `AUTOMATION` with the rule's name, deleted rules included. An id that
     is a code connection is `CONNECTION` with its name. Anything else is a
     user ("a removed user" if the row is gone).
   - `entity: { type, label, name }`: the raw type, a readable label ("Project
     member", "Custom field") and the item's name where it has one (issue key,
     project, team, user, label, component, field, flag key, sprint,
     organization). Deleted items keep their names; the trail outlives what it
     describes.
   - `summary: { parts: { text, mono? }[], from, to, toTone }`: the plain
     sentence, built from the action and before/after by
     `lib/audit-sentence.ts` ("changed status of `PL-163` To do → In
     progress", "invited Neha Kapoor as Member", "turned off
     `platform.commandPalette`"). An action with no rule gets its label
     ("Timesheet row added").

   Names come from one batched lookup per kind for the page (no N+1), scoped
   to the organization. `actorId`, `entityId` and the JSON stay on the DTO for
   the diff and for existing clients.
3. **The action list is code.** `AUDIT_ACTION_LABELS` in
   `audit/audit-actions.ts` names every action the services write, with its
   label. A unit test reads the source of every audit writer and fails when an
   action is missing, so the filter can't silently fall behind. Entity types
   have the same kind of list (`AUDIT_ENTITY_LABELS`). An action in the URL
   that isn't on the list still filters, which is how older rows stay
   reachable.
4. **Dates are days, read in the viewer's time zone.** `from` and `to` accept
   `YYYY-MM-DD` and the query gains `tz` (an IANA zone, checked with `Intl`,
   default UTC). `from` is the start of that day in `tz`; `to` covers the
   whole day (`< start of the next day`). A full date-time still works, as
   before (`gte` / `lte`), for existing callers.
5. **The backfill window is editable.** `PATCH
   /api/admin/code-connections/{id}` accepts `backfillDays` (1–1825, the
   existing bounds of `backfillWindowSchema`). It applies to the next run;
   a run already queued keeps its `since`.
6. **Last run per repository is exact.** The backfill status returns the
   newest run of **each** repository (`DISTINCT ON`), not the newest 20
   overall. The "Last run:" line sums the latest finished runs and uses the
   newest finish time.
7. **Custom fields:** the type icon and tint come from a per-type map. The
   tiles are computed from the list already loaded. The delete confirmation
   uses the doc's wording (values are kept, BR-12), not "will drop its
   values". Options reorder by dragging the grip or with Alt+↑/↓, and the
   order is the array order the API already stores as `position`. There is
   no search: the brief says "no filtering, sorting or reporting here", and
   nine to thirty fields don't need one.
8. **Feature flags:** only the registry's flags, as before. The state column
   says "Overridden" with a Reset text button, or "Default (on/off)".
9. **Code:** the provider's tile (icon and tint) comes from the provider
   catalog, so the component still names no provider (34/BR-4). "On merge"
   is read-only: "Do nothing (default)", or "Moves the issue to a set status"
   when the API has set one. An org-level target status against per-project
   workflows (ADR-0049) is still an open question, so there is no picker.

**No migration.** Every field used already exists.

## Left out

- The prompt pack's Actor filter and IP column (no actor filter in the API, no
  IP stored), flag targeting and percentage rollout, the per-team custom-field
  reporting.
- An `(organizationId, action)` index. Filtering by action reads the
  `(organizationId, createdAt)` index today, which is fine at our size; it
  goes in the backlog as a scale item rather than a migration now.

## Consequences

- One audit page costs one list query, one count and up to eleven small
  batched lookups, in parallel.
- A new audit action needs a label, or the unit test fails.
- The audit log can be read by someone who doesn't know the ids.
- Departures from the Stitch screens are UI-74 in the backlog.
