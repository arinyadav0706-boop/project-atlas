# ADR-0102: Index the cross-project list's default sort and its title search

**Status:** Accepted
**Date:** 2026-12-28
**Deciders:** Arin (founder), Claude (implementation)

## Context

The bug hunt of 2026-12-28 measured the `scope=all` Issues list ("All active
projects", ADR-0098) at 500,000 issues in 100 projects (PERF-27):

- The default order, `updatedAt DESC, id ASC` (22_saved_views BR-15), has no
  index that serves it, so the first page is a parallel sequential scan
  (44 ms).
- The title search is `ILIKE '%…%'` (SEC-7 escaping, ADR-0101 amendment),
  which no B-tree can serve, so every search reads every row. A search
  that matches nothing costs as much as one that matches everything
  (86–89 ms for the project count under a search).

That is inside the 300 ms API budget today, but it grows with every issue
in the organization, and the performance rules forbid a full-table scan on
a list path (01_Architecture/05 §Indexes). The founder approved the
schema change on 2026-12-28.

## Decision

Add two indexes to `issues`, in migration
`20261228100000_issue_list_sort_and_title_trigram`: a B-tree on
`(updatedAt DESC, id)` for the default order, and a GIN `gin_trgm_ops`
index on `title` for substring search, enabling the standard `pg_trgm`
extension.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Sort index only | Search would still read every row; the sort index can't help an unanchored `ILIKE`. |
| Full-text (`tsvector`) for the list search | Changes what a search finds (stemming, whole words), which BR-15 deliberately avoids for a filter over a list the reader is already looking at (ADR-0021 keeps FTS for the palette). |
| Per-sort partial indexes | Only the default order is hot; the other sorts are per-project and already served by project-led indexes. One index is enough until measured otherwise. |
| Rewrite `matchedProjectCount` as a semi-join | Measured 5 ms when matches are dense but 290–380 ms when sparse (PERF-27); no fix on its own. |

## Consequences

- Positive: the default first page reads index order instead of sorting the
  org's issues; a title search of three or more characters reads matching
  rows only. Applies to every substring title search on `issues`, not just
  `scope=all` (the project Issues page and saved views share
  `issueFilterWhere`).
- Negative / trade-offs accepted: two more indexes to maintain on every
  issue write; the trigram index is the larger of the two (roughly the size
  of the titles again). Searches of one or two characters can't use
  trigrams and still scan; that is acceptable, since such searches are
  rare and capped by the list's page size. `pg_trgm` is a Postgres
  extension: it ships with Postgres (contrib) and is available on Supabase
  and on any managed Postgres we'd move to, so ADR-0004 portability holds;
  06_Portability_Boundary records it as in use.
- The migration resolves the operator class's schema at run time, because
  a host may already have `pg_trgm` installed in a non-`public` schema
  (Supabase's convention is `extensions`).
- Follow-up actions: `matchedProjectCount` still groups every match by
  project; with these indexes it is bounded by the matches, not the org.
  The cheaper "count only under the cap" variant PERF-27 sketches stays a
  follow-up if measurements call for it (PERF-28). Done 2026-12-29: it runs
  only under the count cap (ADR-0099 amendment of that date).
- 2026-12-30: the capped count did not reach the trigram index while Prisma
  ordered it by id; it now runs unordered and does (ADR-0104, PERF-36).
