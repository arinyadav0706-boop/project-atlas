# ADR-0103: Index epic lookups — a project's epics, and an epic's children

**Status:** Accepted
**Date:** 2026-12-29
**Deciders:** Arin (founder), Claude (implementation)

## Context

Two epic reads walk more of `issues` than they return (PERF-34, PERF-35):

- **A project's epics.** `IssueRepository.listEpics` / `epicsByIds` (the
  epic pickers and filters, PERF-30) filter `projectId`, `type = EPIC`,
  `deletedAt IS NULL` and sort `createdAt DESC, id DESC`. Only
  `projectId`-prefixed indexes for other orders exist, so each picker open or
  search reads every issue of the project to find its epics.
- **An epic's children.** The Timeline's undated-epic roll-up (PERF-31), an
  epic's child list (`listChildren`, PERF-17) and the epic progress counts
  find children by `epicId`, which has no index, so Postgres scans every issue
  in the database. Measured on 500k issues (one project with 3,000 epics and
  40k children): the Timeline read took ~145 ms median, ~80 ms with an
  `issues(epicId)` index.

The founder approved both indexes on 2026-12-29.

## Decision

Add two indexes to `issues` in migration
`20261229100000_epic_lookup_indexes`: `(epicId)` for children, and
`(projectId, type, createdAt DESC, id DESC)` for a project's epics in picker
order.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| A partial index `(projectId, createdAt DESC, id DESC) WHERE type = 'EPIC' AND deletedAt IS NULL` (PERF-34's sketch) | Smaller, but Prisma 5 can't declare a partial index: created in raw SQL, `prisma migrate diff` sees it as an index the schema lacks, so every drift check would fail. The composite index serves the same query (equality on the first two columns, then the sort), at the cost of indexing every row rather than only epics. Revisit with Prisma's partial-index support. |
| Narrow children reads to the epic's project, using existing indexes | Relies on 04_issues BR-4 (an epic's children share its project) holding for every stored row; not done silently (PERF-35). |
| Leave both for later | Both reads grow with the whole table, not with what they return. |

## Consequences

- Positive: a picker's first page is a short index range read; children
  lookups read only that epic's children, organization-wide.
- Negative / trade-offs accepted: two more indexes maintained on every issue
  write. The composite index covers all issue types, so it is larger than a
  partial one would be. `deletedAt` is still checked on the row, which is
  cheap because soft-deleted issues are rare.
- Follow-up actions: none required. If Prisma gains partial indexes, the
  epic index can shrink to epics only.
