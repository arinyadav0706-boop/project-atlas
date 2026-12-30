# ADR-0099: The cross-project Issues workspace groups by assignee or priority, and a saved view remembers it

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Arin (approved the schema change, 2026-12-27), Claude (design)
**Amends:** 22_saved_views (BR-6, §3, §4, §5), 04_issues BR-19 (shared
grouping code), 02_home BR-16. Closes FILT-12.

## Context

"What's due today, and by whom?" is one click on each project's Issues page
(04_issues BR-19, FILT-10): Due today, grouped by assignee. A manager across
projects had no such view: the cross-project workspace (`/issues`) has the Due
today toggle but no grouping, a saved view has nowhere to keep one, and Home
had no entry point (FILT-12). Arin approved adding the grouping to saved views
(a schema change) on 2026-12-27.

## Decision

### 1. `saved_views.group`: a nullable enum, two values

`SavedViewGroup { ASSIGNEE, PRIORITY }`, column `group` nullable with no
default and no backfill (migration `20261227180000_saved_view_grouping`).
**Null is the flat list**, which is what every existing view shows, so nothing
changes for them.

Why no `NONE` value: the project page's groupings are status · assignee ·
priority · none, and status means nothing across workflows, so the workspace
has three states: none, assignee, priority. With a `NONE` value, "ungrouped"
would have two spellings (null and `NONE`) that compare unequal in "Unsaved
changes" and in tests, for no behaviour either can express that the other
can't. The DTO and the URL use the project page's lower-case words
(`assignee`, `priority`); `null`/absent is none.

Validated with Zod (`savedViewGroup`): create defaults to null, update may set
or clear it; anything else is a 422.

### 2. One grouping, shared with the project page

The order, cap and narrowing of groups live in `issues/lib/issue-grouping.ts`
and both pages call them: assignee groups most-loaded first, Unassigned last;
priority groups most urgent first; at most `MAX_KEYED_GROUPS` (30) read per
page, the rest counted and named (FILT-14); a group's rows are the filter
narrowed to its person (or Unassigned) or priority. The header (`groupHeading`:
avatar and name, the dashed Unassigned circle, the priority mark) is one
component. The workspace draws its own table, because its columns differ
(Project), with the project page's group bar above each group's rows.

### 3. The grouped read

`GET /api/issues/groups?<IssueFilter>&by=assignee|priority&sort=&take=` →
`SavedViewService.queryGroups`. Same scope as the flat list (BR-2, BR-2a and
ADR-0098's `scope=all`), resolved once; then the list's capped count and
matched-project count (so the count line reads the same grouped or not); then
one `groupBy` and one bounded page per group.

The `groupBy` runs only when **at most 10,000 issues match** (`COUNT_CAP`,
BR-9a). The capped count costs at most cap+1 index reads, so a grouped read is
never an unbounded aggregate; past the cap the response says `tooMany` and the
page shows the flat list with a notice: "Too many issues to group" (FILT-23).
"Due today" is always far below it.

`GET /api/issues/groups/page?…&by=&key=&cursor=` reads the next page of one
group (`key` = user id, priority, or `none` for Unassigned). It resolves the
scope from the **unnarrowed** filter: narrowing first would name a person, and
for a manager naming a report adds that person's projects (BR-2a), so a group
would page past the total its count reported.

Rows the caller can't edit are marked `readOnly` here too (ADR-0098 §4).

### 4. The URL round-trips it; a view saves and restores it

`/issues?group=assignee|priority` (anything else, `none` included, is flat).
The workspace writes it into the address with the filter, reads it on load,
and a `group` in a link counts as the link's own question (like a filter key),
so it beats the named view's. Save and Save as new send it; opening a view
restores it; changing it shows "Unsaved changes"; Discard returns to the
view's. The save dialog lists it ("Grouped by assignee").

### 5. Home: "Due today by assignee" in Upcoming's header

Upcoming · 14 days (BR-16) is the panel about due dates, and its header had
no link, so it gets one: **"Due today by assignee"** →
`/issues?due=TODAY&openOnly=true&group=assignee`. Summary's cards and My work
count my own issues (BR-10, BR-1) and each opens its own list; this link is
about everyone's work in my projects, so it doesn't belong on a "mine" card.
`openOnly` matches the project page's one-click view (BR-19: what is still due
today), since `due=TODAY` alone includes what was finished today. No Home
number counts it, so it carries no project list (02_home BR-9 doesn't apply).

## Alternatives Considered

| Option | Rejected because |
|---|---|
| A `NONE` enum value as well as null | Two spellings of "ungrouped" that compare unequal; nothing it can say that null can't. |
| Keep the grouping in the filter JSON (no migration) | A grouping is not a filter: the count, the panel's counts and every filter consumer (dashboards, Timeline) would carry a key that changes no row. Arin approved the column. |
| Group in the browser from the flat page | Groups would be the first 50 rows' people, with wrong totals: not "by whom". |
| Page a group through `/api/issues` narrowed to the person | A manager's report filter widens the scope (BR-2a), so pages could exceed the group's count. |
| Status groups on the workspace | Statuses are per project (30_workflow BR-1); "In Review" in one project and another are different columns. |
| The Home link on the Summary "Due today" card | That card counts my own issues and opens them; a second meaning on one card confuses what its number is. |

## Consequences

- Positive: "due today, by whom" across projects is one click from Home and
  can be saved and shared; the project page and the workspace group the same
  way from one module; the grouped read is bounded.
- Negative / trade-offs accepted: no grouping past 10,000 matches (FILT-23);
  at most 30 groups a page (FILT-14); a view-backed dashboard widget shows a
  grouped view flat.
- Follow-up: FILT-23.

## Amendment 2026-12-28 (bug hunt)

A group page (`queryGroupPage`) whose key the filter's own assignee,
unassigned or priority term excludes is an empty group — answered before any
read, like an unknown priority — instead of a page of rows outside the filter
(and, for a manager, outside the person their extended scope was computed
for, ADR-0096 amendment). A group page of a report's work is audited as a
management read like the first page.

## Amendment 2026-12-28 (previous/next follow the groups, FILT-11)

The issue page's arrows (04_issues BR-14) now walk assignee and priority
groups in the page's order on the project Issues page: the groups come from
the same grouped count and `orderKeyedGroups` as the list (`keyedCounts`
in `issue.service.ts` serves both), the issue's own group is read with
`narrowToGroup`, and at a group's edge the arrow steps to the next group's
first (or the previous group's last) row. Ordering by load costs the one
`groupBy` the page already runs — no group's rows are read to find the
order. Groups past the 30 drawn follow in the same order, so the arrows
still visit every row once.

## Amendment 2026-12-29 (show more groups, FILT-14; grouping past 10,000, FILT-23)

**Show more groups (FILT-14).** Both Issues pages still read at most 30
assignee or priority groups at once, each one bounded page query, but the
groups past them are no longer a dead end: "Show 30 more groups" under the
last asks for the next batch with `groupOffset` (the number of groups the
server has handed out). The batch is a slice of the one ordered list
(`capKeyedGroups(ordered, offset)` over `orderKeyedGroups`), so it continues
the first batch's order exactly — the order the arrows already walk (FILT-11).
The project page gets `GET /api/projects/{id}/issues/groups`, which reads the
page's own query string with the page's parser; the workspace passes
`groupOffset` to `GET /api/issues/groups`. If a group's load changes between
batches and it moves into an earlier batch, the client draws it once. The
project page's Issues count now covers every group (`total`), not only the
ones read.

**Grouping past 10,000 (FILT-23).** §3's "group only at ≤ 10,000 matches" is
withdrawn, and with it `tooMany` and the "Too many issues to group" notice. A
`LIMIT`ed aggregate would make group totals approximate, against the rule that
a number is the list it opens, so the grouped read runs the exact `groupBy`
over the whole matching set. Its output is bounded by the people (or five
priorities), not the issues, and its input by the organization's issues:
measured on a 500k-issue organization (200 projects, 500 people) it costs
56–76 ms; the whole grouped response is 104–147 ms (machine load average
20–30, shared with other runs). The count line stays the flat list's (BR-9a),
now taken from the groups' sum — they partition the list, so `min(sum,
10,000)` and `sum > 10,000` are exactly the capped count — which drops a scan.
A title search over ~57k matches measured 342 ms median (297 min), 220 ms of
it the 30 group pages; that remainder is FILT-30.

## Amendment 2026-12-29 (a grouped search reads ten groups at a time, FILT-30; the project count only under the cap, PERF-28)

**Ten groups per batch while a search is on (FILT-30).** The grouped read's
cost past the aggregate is its group pages: each is one bounded query, but
under a title search each filters the whole match set again. The workspace
now reads `SEARCH_GROUP_BATCH` (10) groups per request when the filter has a
search (`groupBatchSize` in `issue-grouping.ts`), and "Show 10 more groups"
reads the next ten; without a search it is 30, as before. The batches are
slices of the one ordered list, so together they are exactly the groups,
order, pages and totals the 30-group read gave (an oracle integration test
checks this). The client's `groupOffset` is already "groups handed out", so
the batch size needs no new parameter: both sides derive it from the filter.

A top-N-per-group read (`LATERAL` / `ROW_NUMBER`, one query for every group's
first page) was the alternative. It would need the list's where rewritten as
SQL beside `issueFilterWhere` — a second where-builder for the same list,
which BR-9a exists to prevent — and its sort keys and cursors redone in SQL
for all ten sorts. Not worth it while ten pages fit the budget. The project
Issues page keeps 30: its search covers one project's issues.

**The project count only under the cap (PERF-28).** `matchedProjectCount`
groups every match by project for the "· 5 projects" chip — at 500k issues
49–160 ms unfiltered and 103–193 ms under a dense search, the largest single
read of an unfiltered page. It now runs only when the capped count (flat) or
the groups' sum (grouped) is at most `COUNT_CAP`; past it `projectsMatched`
is `null` and the count line reads "10,000+ issues · up to N projects", N
being the projects in scope (a true bound, 12_Metrics §16). No matches is 0
and one project in scope is 1, with no read. Grouped, the count waits for the
groups' sum and runs beside the group pages, so it adds no step.

**Measured** on 500,000 issues in 200 projects with 500 people (the
FILT-23 fixture), service calls timed directly, median of 9 per round, three
rounds alternating old and new code, machine load average 14–31:

| Read | Before (round medians) | After |
|---|---|---|
| Grouped by assignee, search "module 1" (~57k matches, 500 groups) | 1,043 · 756 · 355 ms | 170 · 198 · 244 ms |
| Grouped by priority, same search | 255 · 219 · 120 ms | 111 · 118 · 137 ms |
| Flat `scope=all`, no filter | 57 · 373 · 73 ms | 9 · 12 · 6 ms |
| Grouped by assignee, no filter | 110 · 274 · 127 ms | 112 · 98 · 108 ms |
| Flat, search "module 1" | 179 · 751 · 219 ms | 191 · 304 · 217 ms |

The flat search is unchanged: its ~200 ms is the capped count itself, which
Prisma compiles with an `ORDER BY id` inside the `LIMIT`ed subquery; a
hand-written count without it measured 54 ms (PERF-36). Done 2026-12-30: the count runs without the order, its where translated from
`issueFilterWhere`'s (ADR-0104); the flat search's count is 32–49 ms.
