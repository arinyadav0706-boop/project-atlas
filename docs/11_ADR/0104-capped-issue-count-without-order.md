# ADR-0104: The capped issue count runs as SQL translated from the list's own where, without an order

**Status:** Accepted
**Date:** 2026-12-30
**Deciders:** Arin (founder), Claude (implementation)

## Context

Every cross-project list result carries a count capped at 10,000
(22_saved_views BR-9a), and the view panel shows up to 14 such counts
(BR-16, ADR-0069 §2). The count was `prisma.issue.count({ where, take:
10_001 })` over `issueFilterWhere`. Prisma compiles that to

```sql
SELECT COUNT(*) FROM (SELECT id FROM issues LEFT JOIN projects j1 … WHERE …
  ORDER BY id ASC LIMIT 10001 OFFSET 0) AS sub
```

and `findMany({ select: { id: true }, take })` and `aggregate({ take })`
get the same implicit `ORDER BY id` (checked in Prisma 5.22's query log;
an explicit `orderBy` only swaps the column). There is no Prisma call that
bounds a count without ordering it.

PERF-36 measured the cost on 500,000 issues in 200 projects (the scale
fixture of ADR-0099's FILT-23 amendment), under the title search "module 1"
(56,705 matches). `EXPLAIN (ANALYZE, BUFFERS)` of the four shapes:

| Shape | Plan | Buffers | Time |
|---|---|---|---|
| Prisma's: `LEFT JOIN` + `ORDER BY id` | index scan on `issues_pkey`, filter on the title; 78,080 rows read and dropped to find 10,001 | 19,170 | 74–244 ms |
| `INNER JOIN` + `ORDER BY id` | the same | 19,170 | 74 ms |
| `LEFT JOIN`, no order | bitmap scan on the trigram index (ADR-0102), stops at 10,001 | 1,975 | 45–85 ms |
| `INNER JOIN` or `EXISTS`, no order | the same | 1,975 | 45–54 ms |

So the join form is irrelevant and the order is the whole difference — but
not by sorting: with `ORDER BY id LIMIT` the planner walks the primary key in
order and filters every row it passes, ten times the pages of reading the
matches off the trigram index and stopping at the cap. A search matching
every row ("thing") was worse: 0.5–3.2 s.

## Decision

`SavedViewRepository.countIssues` counts through `countIssuesUpTo(where,
limit)` (`issues/repositories/issue-where-sql.repository.ts`):
`SELECT COUNT(*) FROM (SELECT 1 FROM issues WHERE <where> LIMIT $limit)`,
with no order. `<where>` is **`issueFilterWhere`'s output translated**, not
a second filter builder: `issueWhereSql` reads the Prisma where object and
spells Prisma's own operators (`equals`, `not`, `in`, `lt`…`gte`,
`contains`/`startsWith`/`endsWith` with `mode: "insensitive"` as `ILIKE`,
`AND`, `OR`) over the `issues` columns the builder uses, and the scope's
`project` relation as an `EXISTS` on `projects`. Enums are cast as Prisma
casts them; dates go through `utc()` (RP-26). Anything else — a relation
filter (team, no team, mentioned, blocked, labels, components), a custom
field, an operator or column it doesn't know, `not` with a value on a
nullable column — makes it return null, and the count falls back to
Prisma's `count({ take })`. A gap costs speed, never a different number.

What a filter means stays in `issueFilterWhere` alone; a new filter built
from the same operators is translated without a change here, and one that
isn't falls back. The unit test types its samples over `keyof IssueFilter`,
so a new filter key doesn't compile until someone records which side it
falls on.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| `findMany({ select: { id }, take })` and count the array | Prisma adds the same `ORDER BY id`, and it moves up to 10,001 ids to learn one number. |
| `count({ orderBy: { updatedAt: "desc" }, take })` | Still ordered; under a sparse search the planner would walk the whole `(updatedAt, id)` index. |
| An exact `count({ where })` without `take` | Unbounded: an unfiltered count reads every issue in the organization. |
| A hand-written SQL where-builder from `IssueFilter` | A second place deciding what a filter means — what FILT-30 (ADR-0099 amendment) rejected for the top-N-per-group read. |
| An index | None helps: the plan that is slow is chosen because of the order, not for want of an index. |

## Consequences

- Positive: measured on the scale fixture, service calls timed directly,
  median of 9 alternating old and new, three rounds (load average 5–9):
  the capped count under "module 1" 172–203 → 32–49 ms over every active
  project and 379–434 → 63–66 ms over a 200-id project list; under "thing"
  (every row) 463–614 → 34–38 ms and 2,823–3,236 → 62–83 ms; the flat
  searched list (`queryIssues`) 51–175 → 34–36 ms. Unfiltered and
  narrow counts are unchanged (1–9 ms). The view panel's 14 counts
  (SV-2): 132–173 → 76–94 ms.
- Counts are exactly the old counts: an oracle integration test compares
  `countIssuesUpTo` with the Prisma count over the same where for every
  single filter term, every pair across terms and 120 fixed triples (760
  combinations), four scopes and two limits; the date filters again under
  three session zones; the relation filters through the fallback.
- Negative / trade-offs accepted: a small translator of Prisma's where
  vocabulary to maintain (about 200 lines with its count). Prisma's semantics for an
  operator could change in a major upgrade; the oracle test is what would
  notice, and it runs against the real database.
- A search combined with another dense filter still reads more than the
  cap (search + open: 146–229 → 79–116 ms); under budget, not pursued.
- Other `count({ take })` sites (calendar, timeline, people search) carry
  the same implicit order; logged as PERF-37 rather than changed here.

## Amendment (2026-12-31): the calendar and Timeline counts too (PERF-37)

The same implicit order sat under three per-project counts. Measured on
80,000 issues (one project of 50,000, twenty of 1,500), Prisma's plan there
was not a primary-key walk but a sort of every match by `id` before the
`LIMIT`: on the 50,000-issue project the calendar panel's true size went
48–52 → 6 ms, the Timeline's dated total 110–112 → 3–4 ms and its undated
total 47 → 6 ms (median of 9 alternating runs, two rounds); with Open, 35 →
11, 91 → 5 and 33 → 8 ms. A 1,500-issue project was already 2–4 ms.

`CalendarRepository.countUnscheduled` and
`TimelineRepository.countByScheduled` now call `countIssuesUpTo` with the
where they already built: `issueFilterWhere` plus a `dueDate` term the
translation knows (`null`, `{ not: null }`). Same fallback, so a relation or
custom-field filter keeps Prisma's count. The oracle test runs both against
the old Prisma count for the 760 filter combinations, five projects and two
caps.

Left on Prisma, by decision rather than gap:

- `TimelineRepository.countRolledUpEpics` filters on the `children`
  relation. Teaching the translation `some` on a self-relation is a larger
  surface for 6–12 ms over 1,000 undated epics (its sort covers the epics,
  not the project).
- `SearchRepository.countPeople` counts `users` through a
  `projectMemberships` relation. It does walk `users_pkey`, but 1–6 ms at
  5,000 people, ten times the organization.
- Capped `findMany` reads with an explicit order (Timeline, calendar) keep
  it: the order decides which rows show. The ones without (Home's sparkline
  points, two timesheet reads) are over one person's or one queue's rows.

The Timeline's epic roll-up `groupBy` (about 100 ms on the same fixture)
is a different shape: it scans every dated issue in the table. PERF-38.
