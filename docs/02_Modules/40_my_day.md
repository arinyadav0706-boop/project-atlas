# Module 40 — My Day

**Status:** v1.0 (2026-12-27) · **Owner:** Founding CTO · **Last Updated:** 2026-12-27
· **Decisions:** ADR-0093 (My Day; amends ADR-0067's panel set and ADR-0068's rows)
· **Depends on:** Home (02), Issues (04), Workflow (30), Timesheet policy's time zone (37, ADR-0095)
· **Backlog:** HOME-20 to HOME-26

## Overview

My Day is a person's **plan for today**: a short, ordered list of issues they
chose, ticked off as the day goes. It closes the V2 plan's Epic 5 promise
("My Day: personal due/started today list + quick plan") and its §7 test: *a
developer plans their day in EAGLES instead of a notebook*
(`docs/00_Product/05_V2_Management_Visibility_Layer.md`).

It lives on **Home**, as the row under the Summary cards (ADR-0093 §6). Home's
My work answers "what is assigned to me", in an order the system chooses. My
Day answers "what did I decide to do today, in what order, and how far am I".
It is **private**: nobody else sees it, managers and admins included.

Suggestions (due today or overdue, started yesterday, unfinished from the
last plan) are offered beside the plan and never added on their own, as in
Microsoft To Do. Jira's "Your work" has no plan; Asana's auto-promotion into
"Today" is the part we leave out (ADR-0093, Context).

## Business Rules

- **BR-1 (A plan):** a plan is the person's live `DayPlanItem` rows for one
  day, ordered by `position`, then `createdAt`, then `id`. An issue appears at
  most once per person per day (unique `(userId, date, issueId)`). A plan
  holds up to **50** live items; adding a 51st is refused with 409. Every
  write that depends on the day's shape (add, carry-over, reorder) runs in
  one transaction under a per-person, per-day lock (a Postgres advisory
  lock), so parallel requests can't pass the cap, share a position or
  deadlock (HOME-24, done 2026-12-28).
- **BR-2 (The day):** a day is a calendar date in the **organization's time
  zone**: the zone of the timesheet policy in force today, or `UTC` when the
  organization has none (ADR-0095's rule). Today is read through one helper
  (`src/shared/lib/org-day.ts`). Yesterday is the previous calendar date in
  that zone; its instants run from local midnight to local midnight.
- **BR-3 (Only today changes):** every write names its day (`today` or a
  `YYYY-MM-DD` date). Any day other than today is refused with 409 ("It's a
  new day"), so a page left open overnight never files an item under
  yesterday. Past days are read-only. A future day is not plannable (HOME-21).
- **BR-4 (Adding):** I may add an issue only if I can open it (BR-9's
  predicate). Otherwise the answer is 404, the same as for an issue that does
  not exist. Adding an issue already in today's plan changes nothing and
  answers 200. Adding one I removed earlier today revives its row at the end,
  unticked. A new item goes to the end of the list.
- **BR-5 (Order):** a reorder sends every visible item id of today's plan,
  each once. The server rewrites positions 0..n−1 in one transaction; items
  hidden by BR-9 go after them. A list that does not match today's visible
  items (someone added or removed in another tab) is refused with 409 and the
  panel reloads. The match is checked under the day's lock (BR-1); two
  reorders at once run one after the other and the later one wins.
- **BR-6 (Ticking):** ticking an item sets `doneAt`; unticking clears it.
  Neither changes the issue. An item is **shown as done** when it is ticked
  or its issue is in a `DONE`-category status ("done elsewhere"). The tick of
  an item whose issue is done cannot be cleared while the issue is done
  (409), whether it was ticked first or not, so the panel offers no untick
  for it: the tick is disabled and labelled "EAG-12 is done in its project
  (Done)".
- **BR-7 (The Done offer):** ticking an item whose issue is open returns an
  offer to move the issue to Done when all hold: I can edit the project's
  content (`canWriteContent`, ADR-0024 elevation included), the project is
  `ACTIVE`, and a `DONE`-category status is reachable from the issue's status
  (`WorkflowService.reachableStatuses`; the first by position). The offer
  carries the status and the issue's version. Accepting it calls the existing
  `POST /api/issues/{issueId}/transition`, so the workflow's transition and
  subtask rules still apply. Never moved automatically.
- **BR-8 (Removing):** removing an item soft-deletes it (rule 9).
- **BR-9 (Visibility and access loss):** an item is shown only while its
  issue is not soft-deleted, its project is not soft-deleted, and the project
  is in my organization (the issue page's rule, 03_projects BR-7, F-1). An
  item failing it is left out of **every** read: not drawn, not counted, not
  carried over, and never named in an error. Its row stays, so a restored
  issue comes back. Archived projects still show their issues (read-only),
  but never get a Done offer (BR-7).
- **BR-10 (Progress):** "N of M done": M is the items shown, N those shown as
  done (BR-6).
- **BR-11 (Suggestions, today only):** three lists, each leaving out issues
  already in today's plan and never added automatically:
  - *Due today or overdue*: my open assigned issues due on or before today,
    in my `ACTIVE` member projects (02_home BR-7), due date then priority.
    Up to 8.
  - *Started yesterday*: issues I moved into an `IN_PROGRESS`-category status
    yesterday (an `ISSUE_STATUS_CHANGED` audit row by me with
    `afterData.category = IN_PROGRESS`), still open and visible, and not in
    the first list. Most recent first, up to 8.
  - *Carry over*: the unfinished items (not shown as done, still visible) of
    my most recent earlier plan within the last 7 days, in their order. A day
    whose items are all hidden (BR-9) is not a plan for this: the search goes
    on to the day before. Shown
    as "Carry over N from yesterday?" (or "from Friday"). One click adds them
    all to the end of today's plan.
  Dismissing a suggestion is not stored (HOME-20).
- **BR-12 (Privacy):** a plan is read and written only by its owner. No
  endpoint takes a user id; another person's item id reads as 404. Managers,
  team leads and org admins have no view of it anywhere: not on My team,
  Workload, Reports or the admin console (ADR-0093 §3). Plan changes are not
  written to `audit_logs`.
- **BR-13 (On Home):** My Day is the `myDay` panel in the `day` row, second
  by default (after Summary). It can be hidden or moved with Customize
  (02_home BR-26) and hidden from its "⋯". Hiding it does not remove the
  "Add to My Day" buttons elsewhere.

## Database

`DayPlanItem` (`day_plan_items`), canonical in
`docs/03_Database/01_Database_Design.md` §2.34 and `prisma/schema.prisma`:
`id`, `organizationId` FK → Organization, `userId` FK → User, `date Date`,
`issueId` FK → Issue, `position Int`, `doneAt?`, audit fields. Unique
`(userId, date, issueId)`, which also serves "my plan for a day" and "my most
recent earlier plan". Migration `20261227150000_my_day_plan`.

Reads, unchanged: `Issue`, `Project`, `ProjectMember`, `WorkflowStatus`,
`AuditLog` (started yesterday), `TimesheetPolicy` (the time zone).

## API

Canonical in `docs/04_API/openapi.yaml` (tag `my-day`). `{date}` is `today` or
`YYYY-MM-DD`. Every route acts on the signed-in person's own plan.

- `GET /api/my-day/{date}` → `MyDayDto`.
- `GET /api/my-day/{date}/issues/{issueId}` → `{ date, item: MyDayItemDto | null }`.
- `POST /api/my-day/{date}/items` `{ issueId }` → 201 `MyDayDto` (200 when it
  was already there). 404 issue not visible; 409 another day or 50 items.
- `PUT /api/my-day/{date}/order` `{ itemIds }` → `MyDayDto`. 409 when the
  list is not today's visible items.
- `PATCH /api/my-day/{date}/items/{itemId}` `{ done }` → `{ day: MyDayDto,
  offer: MyDayDoneOfferDto | null }`.
- `DELETE /api/my-day/{date}/items/{itemId}` → `MyDayDto`.
- `POST /api/my-day/{date}/carry-over` `{ issueIds? }` → `MyDayDto` (all of
  the carry-over suggestions when `issueIds` is left out).

```
MyDayDto {
  date, today: "YYYY-MM-DD"; timeZone: string; editable: boolean  // date === today
  items: MyDayItemDto[]; done: number; total: number               // BR-10
  suggestions: { due: MyDayIssueDto[]; started: MyDayIssueDto[];
    carryOver: { fromDate: string; issues: MyDayIssueDto[] } | null } | null  // today only
}
MyDayItemDto { id; position; doneAt: string | null; done: boolean; doneElsewhere: boolean; issue: MyDayIssueDto }
MyDayIssueDto { id; key; title; projectId; projectName; type; priority;
  statusName; statusCategory; dueDate: "YYYY-MM-DD" | null; overdue: boolean; href }
MyDayDoneOfferDto { issueId; issueKey; statusId; statusName; version }
```

Consumes `GET /api/search` (the panel's search box) and `POST
/api/issues/{issueId}/transition` (the Done offer). `/api/home`'s
`UpcomingItemDto` gains `issueId` on due-date items, for their add button.

## UI

**Home row 2 (default), `MyDaySection` → `MyDayPanel`.** One card spanning the
grid, in Stitch 02's card grammar (`HomePanel`: 15px title, quiet note, "⋯"):

- **Header:** "My Day", the date ("Sun, 27 Dec") and the progress pill
  "3 of 5 done"; the "⋯" holds Hide panel.
- **Left, two thirds: the plan.** Each row: a drag handle, a round tick box,
  the issue key and title (a link to the issue), project, due date (red when
  overdue), and a remove button. Done rows keep their place, struck through
  and muted; a row whose issue is done in its project says so in its tick's
  label and its tick is disabled (BR-6). Empty: "Plan
  your day" with one sentence pointing to the suggestions.
- **Right, one third: "Add to today".** A search box (issues, via
  `/api/search`; Enter or a click adds), then the carry-over banner
  ("Carry over 3 from yesterday?" with **Carry over**), then *Due today or
  overdue* and *Started yesterday*, each row with a + button.
- **Reordering:** drag by the handle (`@dnd-kit`, pointer and touch), or by
  keyboard: focus the handle, Space to lift, arrow keys to move, Space to
  drop, Escape to cancel, with screen-reader announcements ("Moved EAG-12 to
  position 2 of 5"). The new order is saved at once; on any failure (409,
  404 or 500) the panel re-reads, so no unsaved order stays on screen. While
  a save is in flight the handles are off, so a second move can't race it. `@dnd-kit` loads apart from Home, just after the first paint and
  only once the plan has two items (PERF-26): until then the grip is drawn
  but the "Reorder" button isn't there yet, and focus on a row's control
  stays on it when the sortable list takes over.
- **Ticking** an open issue shows a toast "Move EAG-12 to Done?" with a
  **Move to Done** action when the server offered it (BR-7).
- **Height:** from `lg` up the row is 360px and each column scrolls inside
  (Home's fixed-panel rule). Below `lg` the columns stack, plan first, at
  natural height with the list capped and scrolling, so it works on a phone.

**"Add to My Day" elsewhere** (`AddToMyDayButton`):

- Issue page header and issue drawer header, beside Watch: a sun icon button
  ("Add to My Day" / "In My Day"); pressing it again removes the item.
- Home My work rows and Upcoming due-date rows: a small sun button at the row's
  end (revealed on hover and focus from `sm` up; always visible on touch
  widths). The rows already in today's plan show it filled.
- Every add or remove announces the new day to the panel (a window event), so
  the plan updates without a reload.

## Acceptance Criteria

- Given an issue I can open, when I press "Add to My Day" on its page, then it
  is the last item of today's plan on Home, and pressing again removes it.
- Given an issue already in today's plan, when I add it again from My work,
  then the plan still lists it once.
- Given four items, when I drag the last to the top (or move it there with
  Space and the arrow keys) and reload, then it is first.
- Given a plan of five with three ticked, then the header says "3 of 5 done".
- Given I tick an issue in a project whose workflow lets it reach Done, then I
  am offered "Move to Done", and accepting moves the issue through the normal
  transition; in a project that restricts the move, or where I am a viewer,
  no offer appears.
- Given an item whose issue someone else moved to Done, then it shows as done
  without my ticking it, and counts in the progress.
- Given an item whose issue was deleted, or whose project was deleted, then it
  is not drawn, not counted, not carried over, and no response names it.
- Given yesterday's plan had three unfinished items, when I open Home today,
  then I see "Carry over 3 from yesterday?", and one click adds all three in
  their order; nothing is added before I click.
- Given an issue assigned to me due today, then it is suggested under "Due
  today or overdue" until I add it.
- Given I moved an issue to In progress yesterday and it is still open, then
  it is suggested under "Started yesterday".
- Given the organization's time zone is Asia/Kolkata, when it is 01:00 on the
  28th there (19:30 on the 27th UTC), then today's plan is the 28th's, and the
  27th's items are offered as carry-over.
- Given the page was loaded before midnight, when I add an issue after
  midnight, then the add is refused as a new day and the panel reloads today.
- Given I am a team manager, then nothing in the product shows me my reports'
  plans, and another person's item id answers 404.
- Given a plan with 50 items, when I add one more, then it is refused.
- Given 45 items, when 15 adds arrive at once, then exactly 5 succeed and the
  plan holds 50 items at 50 distinct positions.
- Given two tabs reorder the same plan at once in opposite orders, then both
  succeed and the plan ends in one of the two orders.
- Given I tick an item and accept "Move to Done", then its tick is disabled
  and says the issue is done in its project.

## Validation

Zod, shared by the client and the routes (`my-day.schemas.ts`):

- `{date}`: `today` or a real `YYYY-MM-DD` calendar date.
- Every id (here and below): 1–64 characters, no NUL character (Postgres
  text can't hold one; refused as 400, not a 500).
- Add: `{ issueId: string (1–64) }`, strict.
- Reorder: `{ itemIds: string[] }`, 1–50 ids, unique.
- Tick: `{ done: boolean }`, strict.
- Carry over: `{ issueIds?: string[] }`, up to 50, unique.

The service then checks: the day is today (writes), the issue is visible
(BR-9), the item is mine and visible (else 404), the 50 cap, and that a
reorder matches today's visible items.

## Future Scope

- Dismissing a suggestion for the day (HOME-20).
- Planning tomorrow, or any future day (HOME-21).
- A My Day page of its own, past days' plans, and My Day in the command
  palette (HOME-22).
- Personal to-dos that are not issues, as in Microsoft To Do (HOME-25).
- Purging old plan rows past a retention window (HOME-26).
