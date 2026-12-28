# ADR-0095: "Today" is the organization's day, everywhere

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Arin (product owner), Claude (implementation)

## Context

An audit found that "today" meant three different things:

- **The server used UTC.** Due filters (`due=OVERDUE`, `due=THIS_WEEK`),
  the overdue flag on every card, Home's periods and Upcoming, Workload's
  week columns (`scheduling/lib/weeks.ts`), and the work-log schema, which
  refused any date after the UTC date (`work-log.schemas.ts`).
- **Some screens used UTC in the browser.** The Time tab defaulted its date
  to the UTC date, and so did the due-range picker.
- **Calendar and Timeline used the browser's local day** (29 BR-11,
  28 BR-24, audit P-20).
- **Timesheets used the policy's time zone** (37 BR-6).

In India (UTC+05:30) the three disagreed between 00:00 and 05:30 every
night. In that window an issue work log defaulted to yesterday, logging
today was refused as "in the future", and the timesheet accepted the same
day. Early on a Monday a log could land in last week, which may already
have been submitted.

The organization's time zone already exists: the timesheet policy stores
one (`timesheet_policies.timezone`, effective-dated, ADR-0084). There is no
`Organization.timeZone` column.

## Decision

**"Today" is the date on the organization's clock: the time zone of the
timesheet policy in force, or UTC when the organization has no policy.**
Every surface uses this rule: due dates, "due today", overdue, work logs,
Home, Workload weeks, Calendar and Timeline's today, recurring due dates
and timesheets.

1. **One rule, two helpers.**
   - `src/shared/lib/org-day.ts` holds pure helpers that run on the server
     and in the browser: `zonedToday`, `zonedDayString`, `zonedWeekStart`,
     `zonedDayStart`/`zonedDayEnd` (the instant an org day starts or ends),
     `zoneInForce` (which policy's zone applies now) and `dayFromIso`.
   - `src/shared/lib/org-day.server.ts` has `orgTimeZone(orgId)`,
     `orgToday(orgId)`, `orgClock(orgId)` (zone, now, today, ISO today,
     Monday) and `withOrgToday(orgId, filter)`. It reads the policies
     through `OrgDayRepository` (`org-day.repository.ts`).
   - In the browser, `src/shared/hooks/use-org-today.tsx` provides
     `useOrgToday()`, `useOrgTodayIso()` and `useOrgTimeZone()`. The app
     layout reads the zone on the server and passes it to
     `OrgTimeZoneProvider`. The server render and the browser therefore
     compute the same day, and hydration never disagrees.
2. **Which policy applies.** A policy counts once its first day has begun
   on its own clock. A scheduled change does not move "today" before it
   starts. Before this ADR, timesheets read the zone of the *latest*
   policy, even one still scheduled. They now use `zoneInForce` as well.
3. **Caching.** The zone is read once per request, using React `cache()`.
   The layout, the page and every section share that one read. There is no
   cache across requests: it would save one indexed read of a few rows, at
   the cost of a stale "today" for as long as it lived.
4. **Days stay calendar dates.** Due dates, start dates, work dates and
   sprint dates are stored as dates and are never shifted. A "day" keeps the
   shape `day.ts` gives it: midnight UTC of that date. Only two things
   change: the choice of *which* date is today, and the week that date
   falls in.
   Comparisons with timestamps, such as a completion or a status change,
   use `zonedDayStart`, the instant the org day began. Nothing is shifted
   twice: dates are compared with dates, and instants with instants.
5. **Weeks run Monday to Sunday on the org's clock** (12_Metrics). This
   applies to Workload, Home, the `THIS_WEEK` filter and the Timeline's
   "This week" button. Timesheet periods already followed the policy's
   zone. Their start day is the policy's `weekStartDay`, Monday by default
   (see TZ-4).
6. **The issue filter carries its `today`.** `IssueFilter.today`
   (`YYYY-MM-DD`) is set by the service with `withOrgToday`. It is never
   parsed from a request: the Zod schema has no such key, so a client can't
   move "today". It is not saved with a view either, and `appliedFilter`
   echoes the filter as the user gave it. When `today` is absent, the
   filter uses the UTC date, so a caller that forgot to set it is wrong by
   hours, never broken.
7. **Work-log "not in the future" moves to the service.** A static Zod
   schema cannot know the organization's today. The schema now checks only
   the format. `WorkLogService.create` and `update` (when the date changes)
   compare the date with the org's today using the shared
   `isFutureWorkDate`. The Time tab runs the same check against
   `useOrgTodayIso()`, and uses that date as its default and its `max`.
8. **Recurring schedules keep their own zone** (32 BR-10). A recurrence
   fires at a local time in *its* zone, and "due in N days" now counts from
   the date it fires on in that zone, not from the UTC date. A new
   schedule's zone defaults to the organization's instead of the browser's
   (this amends ADR-0051 §7). The picker still offers every zone, including
   the browser's.
9. **Labels on timestamps stay in the reader's zone.** "2 h ago",
   "Yesterday 14:05", the inbox's Today/Yesterday groups and the audit
   log's times describe when something happened, not which work day it
   belongs to (TZ-2).

### Every place changed

| Area | File | Was | Now |
|---|---|---|---|
| Shared | `shared/lib/org-day.ts`, `org-day.server.ts`, `org-day.repository.ts` | — | the helpers above |
| Shared | `shared/hooks/use-org-today.tsx` (replaces `use-today.ts`) | browser-local day (`localToday`) | org day from the layout's zone |
| Shared | `shared/lib/day.ts` | `localToday` | removed; `isOverdue` takes the org's today |
| Shell | `app/(app)/layout.tsx`, `providers.tsx` | — | reads `orgTimeZone` and passes it to `OrgTimeZoneProvider` |
| Issue filter | `issues/repositories/issue-filter.repository.ts`, `types/issue-filter.types.ts` | `due` measured from the UTC date | measured from `filter.today` (the org's) |
| Issues | `issues/services/issue.service.ts` (list, grouped, neighbours, detail) | `new Date()` | `orgClock` / filter `today` |
| Cards | `issues/services/issue-card.mapper.ts` | `now` | `today` (the org's) |
| Board | `board/services/board.service.ts` | `new Date()` | `withOrgToday`; cards on the org's today |
| Backlog | `backlog/services/backlog.service.ts` | `new Date()` | `withOrgToday` |
| Sprints | `sprints/services/sprint.service.ts` | `new Date()` | `withOrgToday` / `orgClock` |
| Saved views | `saved-views/services/saved-view.service.ts` (list, counts) | `new Date()` | `withOrgToday` / `orgClock` |
| Dashboards | `dashboards/services/dashboard.service.ts` | `new Date()` | `withOrgToday`; the widget still echoes its stored filter |
| Calendar | `calendar/services/calendar.service.ts`, `components/calendar-view.tsx` | server UTC / browser day | `withOrgToday` / `useOrgToday` |
| Timeline | `timeline/services/timeline.service.ts`, `components/timeline-view.tsx`, `unscheduled-tray.tsx` | server UTC / browser day | `withOrgToday` / `useOrgToday` |
| Filter panel | `saved-views/components/more-filters-panel.tsx` | range starts on the UTC date | starts on `useOrgTodayIso()` |
| Home | `home/lib/home-period.ts` | UTC days and instants | org days; Completed counted from the instant the org day began |
| Home | `home/services/home.service.ts` (cards, My work counts, Upcoming, Summary, burn-up day) | `startOfDay(new Date())` | `orgClock` |
| Home | `home/services/attention/overdue.source.ts` | UTC day | org day; "became overdue" is the org's midnight |
| Home | `home/components/home-header.tsx`, `sections/summary-section.tsx`, `app/(app)/home/page.tsx` | date shown in UTC, greeting by the server clock | the org's zone |
| Work logs | `time-tracking/validation/work-log.schemas.ts`, `services/work-log.service.ts`, `components/time-tab.tsx` | rejected dates after the UTC date; defaulted to the UTC date | `isFutureWorkDate` against the org's today, on the server and in the form |
| Workload | `workload/services/workload.service.ts`, `scheduling/lib/weeks.ts` (comment) | week columns and days left from the UTC date | from `orgToday` (minimal swap; the calculations are unchanged) |
| Reports | `reports/services/report.service.ts`, `report.registry.ts`, `lib/report-kpis.ts`, `components/report-charts.tsx`, `app/.../reports/page.tsx` | burndown cut and "overdue by N days" on the UTC date | the org's today (minimal swap; day sampling is still UTC, TZ-3) |
| Timesheets | `timesheet.service.ts`, `timesheet-team.service.ts`, `time-report.service.ts`, `timesheet-admin.service.ts` | zone of the latest policy, even a scheduled one | `zoneInForce` |
| Recurring | `recurrence/services/recurrence.service.ts` | "due in N days" from the UTC date | from the fire date in the recurrence's zone |
| Recurring | `recurrence/components/recurrence-builder.tsx`, `recurrence-manager.tsx`, `issues/components/detail/repeat-issue-dialog.tsx` | new schedule in the browser's zone | in the org's zone |
| Issue filter (merge) | `issue-filter.repository.ts → completedWhere`, `IssueFilter.timeZone` | `completedFrom/To` as UTC days | instants from `zonedDayStart`/`zonedDayEnd` in the org's zone; `timeZone` is server-set like `today` |
| Issues (merge) | `issue.service.ts → listGroupedBy`, `components/issue-filter-row.tsx`, `issues-view.tsx`, `lib/row-edit.ts` | no `today`; "Starts today" and the inline-edit overdue flag on the browser's day | `orgClock`; `zonedToday(useOrgTimeZone())` (FILT-13) |
| My Day (merge) | `my-day/services/my-day.service.ts`, `repositories/day-plan.repository.ts` | its own policy read and helpers | the one helper here (HOME-23); `orgTimeZone` |
| Delivery (merge) | `reports/lib/delivery.ts`, `services/delivery.service.ts`, `report.registry.ts` (cycle time) | Monday–Sunday UTC weeks; last N UTC days | the org's weeks and days (RP-25) |

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Add `Organization.timeZone` | It would be a second source for a fact the policy already holds, and the two could disagree. A schema change wasn't needed (TZ-1). |
| Each reader's own zone (the P-20 approach, extended) | Two people would see different "overdue" counts and different Workload columns for the same team, and a work log valid for one would be refused for another. |
| Keep UTC and only fix the work-log default | This leaves the 05:30 IST gap in filters, overdue, Home and Workload. In India's working hours it would still be yesterday every night. |
| Shift `now` by the zone's offset and keep the UTC helpers | This works for days but silently corrupts every comparison with a timestamp (completions, status changes). One mistake would shift a value twice. |
| A cross-request cache of the zone | It saves one indexed read. A stale "today" after a policy change is the more expensive bug. |

## Consequences

- Positive: in India before 05:30, today's work log is accepted, Monday's
  log goes into Monday's week, work due yesterday is overdue, and
  Calendar's Today, the Workload week and the timesheet all name the same
  day.
- Positive: changing the zone is a single policy change (Admin → Timesheets
  → Policy), effective from the next period like every other policy
  change.
- Negative / trade-offs accepted: someone working outside the org's zone
  sees the org's day, not their own. That is intended: one organization has
  one working day.
- Negative: an organization without a timesheet policy keeps UTC. Every
  organization gets a default UTC policy the first time anyone uses
  timesheets (37 §3); until an admin sets the zone, the behaviour is the
  old UTC one.
- Follow-up actions required: TZ-1 to TZ-4 in
  `docs/10_Roadmap/02_Backlog_and_Tech_Debt.md`.

## Amendment — 2026-12-28: a day whose midnight DST skips

Where clocks jump from 00:00 straight to 01:00 (America/Havana 8 March 2026,
America/Santiago 6 September 2026, Atlantic/Azores 29 March 2026), the day
has no local midnight, and `zonedDayStart` returned 23:00 the evening
before — an instant on the previous day. It now checks the date of its
answer and, when it falls before the day asked for, returns the first
instant that is on that day: the transition itself (found to the second).
Every zone whose midnight exists is unchanged.

## Amendment — 2026-12-28: the burndown's days are the org's days (TZ-3)

`burndown.ts` sampled each day at 23:59:59.999Z, so in Kolkata a completion
between 00:00 and 05:30 counted for the day before on the burndown and Home's
burn-up, but for its own day on Home's Completed and Delivery. Both engines
now take the org's zone (`compute(…, clock)` passes `clock.timeZone`; Home's
replay reads `orgClock`) and sample each day at `zonedDayEnd(day) − 1 ms`, the
start point at `zonedDayStart(startDate)`, and a completed sprint's last day
is the org date `completedAt` falls on. Sprint start and end dates are
calendar dates and do not shift. Tested in Asia/Kolkata, UTC and
America/New_York across 8 March 2026.

## Amendment — 2026-12-28: raw SQL never depends on the session's zone (RP-26)

Every `DateTime` column is `timestamp` (no zone) holding UTC. In raw SQL,
Prisma sends a `Date` as `timestamptz` and `now()` is one too, so Postgres
converts with the SESSION's zone wherever either meets such a column: on a
server defaulting to Asia/Kolkata a comparison moved by 5½ hours and a write
stored the shifted clock. Rule: raw SQL wraps every `Date` it compares with or
writes into a column as `utc(date)` and uses `NOW_UTC` for `now()`, both from
`src/shared/lib/sql-time.repository.ts`. Applied to Delivery's window, the
Projects page cursor, timesheet recall's `decidedAt` and the rate-limit
upsert and purge; tested in Asia/Kolkata, UTC and America/New_York
(`session-time-zone.integration.test.ts`). The ORM's own queries are already
zone-free. Pinning `timezone=UTC` on the connection would also fix it, but is
an infrastructure setting for every environment and was not chosen here.
