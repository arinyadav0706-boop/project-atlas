# Module: Search

**Status:** Accepted v3.0 (Stitch 03, ADR-0077) · **Owner:** Founding CTO · **Last Updated:** 2026-12-26 (BR-10 issue-page ordering)

## Overview

Global full-text search across projects and issues (PRD FR-6), backed by
PostgreSQL's built-in full-text search — no external search service in V1
(explicit non-goal, PRD §5). The query path sits behind a swappable
`SearchRepository` so a future move to an external engine
(Elastic/Typesense/Meilisearch) is a new repository implementation, not a
rewrite (**ADR-0021**).

## Business Rules

- BR-1: Search matches `Issue.title`, `Issue.description`, `Issue.key`, and
  `Project.name`, `Project.key`, ranked by Postgres `ts_rank` against the
  `GIN` expression indexes (`docs/03_Database/01_Database_Design.md §5`).
- BR-2: The query is a **prefix** match — each term is turned into a `:*`
  tsquery term — so results appear "as you type" (`log` matches `login`).
- BR-3: An issue whose **key** matches the raw query (e.g. `ENG-12`) is
  boosted above body matches: a user typing a key wants that exact issue.
- BR-4: Results are scoped to the caller's organization (F-1) and exclude
  soft-deleted rows (`deletedAt IS NULL`). Projects are org-visible
  (`03_projects.md` BR-7), so V1 needs no per-issue ACL join; a private-
  project ACL becomes a `WHERE` clause here if/when private projects land.
- BR-5: Query strings shorter than the minimum length (Validation) return an
  empty result set immediately, never a full unfiltered scan.
- BR-6: Each result group is capped (5 issues, 5 projects, 5 people) so the
  palette stays fast and legible; deeper exploration is a future results
  page (Future Scope).
- BR-7 (ADR-0077): each group also returns a count of all its matches,
  capped at 100 and shown as "99+". The All chip is the sum of the groups.
- BR-8 (ADR-0077): an issue result carries what the palette's row and
  preview draw — type, status name and category, priority, points, due,
  assignee, sprint, project name, and the description's first 240
  characters as plain text — so the preview needs no second read and
  browsing results is never recorded as viewing an issue (02_home BR-5).
- BR-9 (ADR-0077): people match on name or email, active and not deleted,
  limited to whom the caller may see — people sharing a project in the
  caller's scope, everyone for an org admin (22_saved_views BR-18). A
  person opens the Issues workspace filtered to their issues.
- BR-10 (ADR-0077): with an empty query the palette shows the caller's
  recent issues and projects (`recent_items`, newest first, at most five)
  and the quick actions. Opening an issue page also counts as opening its
  project (02_home BR-5), and the issue always comes out newer: the server
  writes both rows together, the project stamped a millisecond earlier, and
  the project layout's browser-side visit skips the issue page and its
  Development tab (it used to land after the render and put the project on
  top at random).
- BR-11 (ADR-0077): actions are matched on the client by name: Create
  issue, Go to Board (the current or most recent project), Open my
  timesheet, Switch project; with no results, Search all issues and Create
  issue with the query as its title.

## Database

Reads `Issue`, `Project` via the `GIN` full-text expression indexes defined
in `docs/03_Database/01_Database_Design.md §5` and created by migration
`20260723130000_search_fts`. **No new tables, no denormalized search table**
(ADR-0021 — no data duplication). User input is sanitized to alphanumeric
terms and parameterized before the tsquery is built, so no tsquery-syntax
injection.

## API

`GET /api/search?q=` → `SearchResponse` — `docs/04_API/openapi.yaml`.
Returns `issues`, `projects` and `people` (at most five each, BR-6) and
`counts` (BR-7), each item carrying only what the palette renders (BR-8).
`GET /api/search/recent` → `SearchRecentResponse` (BR-10). Any authenticated
org member may call them (VIEWER included); tenant scope still applies.

## UI

Stitch 03, 03b, 03c (ADR-0077): a global command palette (hand-rolled —
no palette dependency, ADR-0021 §4) opened with **⌘K / Ctrl-K** or the
top-bar search pill. An 880px panel over a blurred scrim: the input with an
Esc chip; scope chips All · Issues · Projects · People · Actions with counts
(Tab and Shift+Tab cycle them); results grouped by kind with the match
highlighted and the selected row tinted with a ↵ chip; a 360px preview of
the selected issue (key, project, title, status, assignee, priority,
sprint, due, points, two lines of description, Open ↵ and Open in new tab
⌘↵); a footer of key hints and the result count. An empty query shows
Recent and Quick actions (03b); no match shows "No matches for “q”" with
Search all issues and Create issue “q” (03c).

## Acceptance Criteria

- Given an issue titled "Fix login redirect bug," when a user searches
  "login redirect," then that issue appears in the results ranked above
  less-relevant matches.
- Given a user types a partial word ("logi"), then issues containing "login"
  still match (prefix search, BR-2).
- Given a query that is an exact issue key ("ENG-12"), then that issue is the
  top issue result (BR-3).
- Given a query of 1 character, when submitted, then the API returns an empty
  result set rather than querying the database (BR-5).
- Given a soft-deleted project matching the query text, when searched, then
  it never appears in results (BR-4).
- Given a project in another organization matching the query text, when
  searched, then it never appears in results (BR-4, F-1).
- Given a member who shares no project with a person, when they search that
  person's name, then the person is not listed; an org admin sees them
  (BR-9).
- Given a user arrows through issue results, when they close the palette,
  then none of those issues appears in their recent items (BR-8).
- Given more than five issues match, when searched, then five are listed
  and the Issues chip shows the full count, "99+" past 99 (BR-7).

## Validation

`q`: required, trimmed, 1–100 chars accepted by the schema; a trimmed query
shorter than **2** characters short-circuits to an empty result (BR-5) rather
than erroring, so the palette can bind to every keystroke without throwing.

## Future Scope

Deferred (logged per rule #13 in ADR-0021 consequences + backlog):

- Weighted ranking / `ts_rank_cd`, trigram fuzzy matching (`pg_trgm`) for
  typos.
- Searching comment bodies, attachments and labels.
- Global single-key shortcuts (C, G B, G T) drawn beside the palette's actions (UI-70).
- A full results **page** with filters + keyset pagination.
- Saved searches / filters.
- The external-engine `SearchRepository` adapter (Elastic/Typesense/etc.).
