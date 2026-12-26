# 05 — Performance & Scalability

This document is the standing engineering contract for keeping EAGLES fast
and scalable as it grows from a demo to real enterprise use. It records the
scale targets, a codebase-specific review, the standards every future
feature must follow, and a prioritized action plan. It is meant to be
re-read before each new module.

## Scale targets

| Dimension | Today | Near-term target | Long-term target |
|---|---|---|---|
| Employees per customer | tens | 1,000 | 10,000 |
| Concurrency | ~1 | 45–60% (≈600 concurrent) | 60% (≈6,000 concurrent) |
| Organizations (tenants) | 1 | hundreds | 10,000 |
| Issues | tens | hundreds of thousands | millions |
| Projects | tens | thousands | tens of thousands |

**Design rule:** we optimize for the long-term target's *shape*, not its
data volume today. Every decision is judged by "if EAGLES were 100× larger,
is this still the right approach?"

At ~6,000 concurrent users the app tier (stateless Next.js on serverless)
scales horizontally without effort. **The bottleneck is always the
database** — connections, unbounded queries, and missing indexes. This
document is mostly about protecting the database.

## Architecture verdict (2026-07-15 review)

The foundation is sound and does **not** need a rewrite. Feature-first
layering (UI → service → repository → Prisma), DTO projections, and the
Server-Component-fetches / Client-Component-mutates split are exactly the
patterns that scale. Because Prisma is isolated to `*.repository.ts`, every
performance fix below is a contained edit in one layer — that discipline is
what makes this cheap now.

## Connections (the #1 outage risk)

Serverless functions each hold their own Prisma connection pool, so raw
Postgres connections are exhausted fast under concurrency. The database
**must** sit behind a transaction pooler (Supabase PgBouncer, port 6543),
and `DATABASE_URL` must tell Prisma so:

```
DATABASE_URL="postgresql://…:6543/postgres?pgbouncer=true&connection_limit=1"
DIRECT_URL="postgresql://…:5432/postgres"   # migrations only
```

`src/shared/lib/db.ts` logs a warning in production if the URL looks pooled
but is missing `pgbouncer=true`. **Verifying this env var in Vercel is a
release-blocking checklist item.**

## Pagination (never return an unbounded set)

Every list query is bounded by a keyset cursor. Offset pagination is banned
— it degrades linearly with depth. The reference implementation is the
issue list:

- `IssueRepository.listByProject(projectId, filters, { cursor, take })`
  fetches `take + 1` rows to detect a further page; `id` is the final
  `orderBy` tiebreaker so the ordering is total and the cursor is stable.
- `IssueRepository.countByStatus` returns per-status totals via `groupBy`,
  so the filter chips stay accurate independent of what's been paged in.
- `IssueService.list` returns `{ items, nextCursor, counts }`
  (`IssueListPageDto`).
- The UI (`issues-view.tsx`) is server-driven: changing a status filter
  refetches page 1 for that filter; Next fetches the following cursor and
  Previous replays the one before it from a client-side cursor stack
  (ADR-0058, UI-22). Each page is still one keyset read.
- Small lists that are already fully loaded (labels, teams, users…) may page
  in the browser with `usePagination`; that is not a substitute for a bounded
  query once the list can grow (UI-21).

`DEFAULT_PAGE_SIZE = 50`, `MAX_PAGE_SIZE = 100` (`issue.repository.ts`).

## Indexes (every query ships with its covering index)

An index must cover a query's `WHERE` **and** its `ORDER BY`, or Postgres
sorts in memory. Current composites (`prisma/schema.prisma`,
migration `20260715000000_perf_indexes`):

| Query | Index |
|---|---|
| Issue list/board: `WHERE projectId,status ORDER BY rank` | `issues(projectId, status, rank)` (ADR-0009; renamed from `boardOrder` in the Board migration) |
| "My open issues" (dashboard): `WHERE assigneeId, status` | `issues(assigneeId, status)` |
| Per-entity activity timeline: `WHERE entityType,entityId ORDER BY createdAt` | `audit_logs(entityType, entityId, createdAt)` |
| Org activity feed | `audit_logs(organizationId, createdAt)` |
| Audit log filtered by actor (13_admin BR-2a) | `audit_logs(organizationId, actorId, createdAt)` (PERF-24) |
| Finished in a window — Completed filter, cycle time, Delivery throughput: `WHERE projectId, resolvedAt ≥ … < …` | `issues(projectId, resolvedAt)` (ADR-0088). Delivery joins active projects first, so it is one range per project; each finished issue's start is one probe into `audit_logs(entityType, entityId, createdAt)` (ADR-0092, RP-24) |

**Future:** a partial index `WHERE deletedAt IS NULL` on issues (Prisma's
schema DSL can't express partial indexes, so add it as raw SQL in a
migration). At real table sizes, create indexes `CONCURRENTLY` in a
separate step so `CREATE INDEX` doesn't lock writes.

## Request lifecycle & redundant work

- **Session decode is request-cached.** `getSession`/`getActor`
  (`actor.service.ts`) are wrapped in React `cache()`, so a layout + its
  page verify the JWT once, not two–three times.
- **Parallelize independent awaits.** Pages `Promise.all` their fetches
  (`issues/page.tsx`); the service pages issues and counts in parallel.
- **Done:** `organizationId` is now on the session JWT (with a DB fallback for
  pre-existing tokens), so `ProjectService.list`/`create` use `actor.organizationId`
  instead of a per-request `user → organizationId` lookup. Shipped with the F-1
  tenant-isolation fix (see `docs/08_Testing/01_Testing_Strategy.md`).

## Dashboard strategy (design before it grows)

The dashboard is minimal today, which is the moment to lock the pattern for
when it gains "assigned issues" and "recent activity":

1. Each widget is its own `<Suspense>` boundary that streams independently
   (shell + fast widgets paint immediately). Extend `dashboard/loading.tsx`
   into per-widget skeletons.
2. Every widget query is bounded (`take: 5–10`) and fetched in parallel.
3. Never one mega-query for the whole page.

## Frontend

Server/Client split is correct. Watch items:

- **Never write to the database while a page or layout renders.** A route with a
  `loading.tsx` is loaded ahead of time for every link in view, so its layouts
  run for pages nobody opened. Send the write from the browser after the page
  shows (example: `RecordProjectVisit`). Adding a `loading.tsx` turns this on
  for a route that didn't have it. Put it in a `(list)` route group when pages
  below must still be able to answer 404.
- Long lists must be **paginated** (done for issues) and, once page sizes
  climb, **virtualized** (`@tanstack/react-virtual`). Until then, keep row
  entrance animations capped (the issue list caps stagger delay).
- No code-splitting concerns at current bundle size; revisit if any route's
  First Load JS exceeds the budget below.

## Engineering standards (every future feature)

1. **Bounded reads.** Every list repository method takes a keyset cursor +
   capped `take`. No method may return an unbounded set.
2. **Tenant-scoped reads.** Every repository read is scoped by
   `organizationId` or `projectId` — never a bare global id that relies
   solely on a later service check. (Defense-in-depth: Postgres RLS later.)
3. **Projections always.** `select` only the columns the DTO needs; never
   return a whole row for a list view. Never leak Prisma models — return
   DTOs.
4. **Index with the query.** A new `WHERE`/`ORDER BY` ships with a covering
   index in the same PR, verified against the actual query shape.
5. **Parallelize + cache.** Independent awaits use `Promise.all`;
   per-request context (session, actor, org) is `cache()`-wrapped.
6. **Rendering.** Server Components fetch; Client Components exist only for
   interactivity and receive server data as props.
7. **RBAC server-side** in the service layer, always (see `15_roles.md`).
8. **Audit off the hot path** once volume grows — move `AuditLogService`
   writes to a queue rather than blocking the request.

### Performance budgets

| Metric | Budget |
|---|---|
| List API P95 | < 200 ms |
| Any single query | bounded (never a full-table scan or unbounded set) |
| Route First Load JS — Sign in | < 205 kB |
| Route First Load JS — shell pages (Home, Inbox, Workload, My team, Timesheets, Profile, Developer, admin sections but Users) | < 270 kB |
| Route First Load JS — pages with filters and forms (Projects, Issues workspace, Dashboards, admin Users) | < 310 kB |
| Route First Load JS — project pages (Issues, Board, Backlog, Timeline, Calendar, Reports, Settings, the issue page) | < 335 kB |
| Chart code (ECharts), loaded as a chart draws | < 215 kB |
| Largest Contentful Paint (app pages) | < 2.0 s |

First Load JS is gzip bytes of every chunk the page's HTML refers to (script
tags and the RSC payload's client references), as Next counts it, measured on
a `next build --webpack` production build (the Vercel build). Code loaded
later, when idle or on demand, is not in it. The single 250 kB budget was
replaced on 2026-12-17 (PERF-16): the framework alone is 126 kB (react-dom
and the Next client), so 250 kB left a signed-in page about 125 kB for the
shell and the page. Each budget is the largest value measured in its group
after the lazy-load pass below plus 3–4% (Sign in rounded up to 200), so any
growth shows up; raise one only with a reason written here.

**Re-measured 2026-12-25 after SEC-6** (Next 16.3→16.5.3, zod 3→4): Sign in
202.6 kB (**over**, PERF-23), Home 263.2, Timesheets 269.5, Issues 316.7,
Board 332.8, Reports 278.8. The framework grew 126→131.9 kB, and zod 4's
classic API is about twice zod 3's size. Sign in's schema uses `zod/mini` for
that reason. **Sign in's budget was raised 200→205 kB on 2026-12-25**
(Arin's decision, PERF-23): the growth is framework code from a forced
security upgrade, not app code, and the alternative — validating Sign in on
the server only — would lose instant field errors and the shared schema
(CLAUDE.md rule 7). Measured after GL-14: 202.9 kB.

All of these figures are from a webpack build, which is what Vercel ships
(`vercel-build` runs `next build --webpack`). Plain `next build` is Turbopack
in Next 16 and gives different chunks and sizes (Sign in measures 255.2 kB
there), so never compare across the two (TEST-8).

### Final pass results (2026-12-16)

Measured after all 28 Stitch screens shipped (module 24), on a production
build (`next build --webpack`, `next start`) against the local screenshot
database (7,302 issues, 3,602 in VERUS Web Platform, 150 users), signed in as
an org admin, Chromium at 1440×900. The database is on the same machine, so
these are the app's own cost with no network between it and Postgres; on
Vercel add the region round trips and cold starts (PERF-1, PERF-7).

**LCP — within budget everywhere.** Median of three cold loads after one
warm-up: Home 180 ms, Projects 172, Issues 52, Board 216, issue page 72,
Inbox 164, Dashboards 48, admin Users 52, Developer 500. Single loads of the
other screens were 44–372 ms.

**First Load JS — over budget on every signed-in page (PERF-16).** Gzip bytes
the browser downloads on a cold load, including the route chunks Next
prefetches for links in view (a few kB):

| Page | kB | Page | kB |
|---|---|---|---|
| Sign in | 195 | Issues (project) | 388 |
| My team | 285 | Issue page | 373 |
| Inbox | 285 | Calendar | 394 |
| Workload | 287 | Timeline | 396 |
| Admin sections | 284–308 | Settings, Automations | 398 |
| Profile | 291 | Board | 402 |
| Home | 292 | Backlog | 412 |
| Timesheets | 296 | Reports (with ECharts, lazy) | 620 |
| Developer | 297 | | |
| Issues workspace | 312 | | |
| Projects | 314 | | |
| Dashboards | 322 | | |

Sign in already needs 195 kB (react-dom and the Next client chunk are
126 kB of it); the signed-in shell adds about 85 kB and the project tabs
another 100 kB or so. No cheap change reaches 250 kB, so the budget and the
options are in PERF-16.

**List API P95 — within budget.** 30 sequential requests each after three
warm-ups: project issues 24 ms, all issues 19, notifications 9, search
(`q=login`) 97, admin users 4, audit log 7.

**Bounded reads.** 130 repository `findMany` calls have no `take`. Most are
bounded by an id list, a single issue or a capped setting; the ones that grow
with the data are listed in PERF-17.

### Lazy-load pass (2026-12-17)

PERF-16. Code a page doesn't draw on load now loads apart from it, fetched
when the browser is idle after the `load` event (`shared/lib/preload.ts`), or
the moment a person reaches for it (hover, focus, ⌘/Ctrl, the first `C`), so
it is normally there before it is wanted. What the page shows on load is
server-rendered exactly as before; screenshots of Home, Issues, Board,
Backlog, Reports, Settings and the issue page before and after differ only by
a few anti-aliased pixels.

- **Shell:** the Create issue dialog (`LazyCreateIssueDialog`; the button and
  `C` stay in the page), the open command palette (`search-palette-panel`;
  the pill and ⌘K stay), the notification popover's body, and Sonner (the
  Toaster mounts when idle or on the first toast; `shared/lib/toaster-host`).
- **Project pages:** the issue drawer's body (tabs, comments, time,
  subtasks), loaded alongside the drawer's own read when an issue opens.
- **Issue page:** the Activity and Time tabs, and the Edit, Convert and
  Repeat dialogs behind ⋯ (the recurrence builder among them).
- **Settings:** each section is its own route, so a page loads one section's
  code instead of all eight.
- **Charts:** ECharts registers only what is drawn (bar, line, pie); the
  heat-map and visual-map modules, and the unused legend and dataset
  components, are gone (228 → 207.5 kB).

Same method and data as the final pass; Chromium at 1440×900; First Load JS
as defined under the budgets; LCP the median of three cold loads for the
first nine pages, one load for the rest.

| Page | Before kB | After kB | LCP after ms |
|---|---|---|---|
| Sign in | 195.1 | 186.7 | 68 |
| Home | 290.1 | 251.2 | 52 |
| Inbox | 283.8 | 238.5 | 72 |
| Workload / All people | 285.7 / 282.8 | 240.3 / 237.4 | 112 / 100 |
| My team | 283.6 | 238.2 | 48 |
| Timesheets | 293.9 | 254.7 | 44 |
| Profile | 289.0 | 256.6 | 320 |
| Developer | 295.9 | 255.5 | 476 |
| Admin Organization, Teams, Fields, Code, Flags, Audit | 283.5–292.6 | 238.3–260.1 | 40–352 |
| Admin Users | 307.6 | 280.4 | 52 |
| Projects | 312.3 | 286.6 | 152 |
| Issues workspace | 310.3 | 290.4 | 184 |
| Dashboards | 320.5 | 300.0 | 44 |
| Issues (project) | 382.7 | 287.9 | 44 |
| Timeline | 391.0 | 288.8 | 44 |
| Calendar | 388.8 | 286.5 | 44 |
| Board | 397.0 | 303.6 | 196 |
| Backlog | 407.6 | 312.7 | 48 |
| Settings (General, Automations) | 395.4 | 283.8 / 282.9 | 52 / 48 |
| Issue page | 370.7 | 324.9 | 64 |
| Reports (ECharts loads as the charts draw) | 379.5 + 227.0 | 266.4 + 207.5 | 48 |

Every signed-in page is 20–113 kB lighter on first load. Including what is
fetched afterwards while idle, a cold visit downloads about the same as
before (a few kB more for the extra chunk headers), but none of it delays
the page, and a repeat visit has it cached.

Left for later, each in the backlog: the Material Symbols path table (27.7 kB
on every page, PERF-18), the shell's Radix menu and popover (about 33 kB,
PERF-19), drag and drop on Board, Backlog and Dashboards (16 kB, PERF-20),
and form dialogs that still load with their page (PERF-21).

## Future-proofing flags (plan, don't build yet)

- **Search** — no full-text index exists. The Search module needs Postgres
  `tsvector`/`pg_trgm` or a dedicated engine. Decide before building it.
- **Card ordering** — decided in ADR-0009: string fractional ranking
  (LexoRank-style, `rank` column) — no precision ceiling, no rebalance job.
  The Board build renames `boardOrder`→`rank`, fixes `createWithKey` to append,
  and bounds each board column (per-column "load more" is future — UX-5).
- **Unbounded tables** — `audit_logs` and `notifications` grow forever;
  plan retention/partitioning before they are large.
- **Read replicas** — at ~6,000 concurrent, route read-only queries to a
  replica. The repository layer makes this a one-place change.

## Action plan & status

### 🔴 Critical
- [x] Verify serverless pooling (`pgbouncer=true`) — runtime warning added;
      **env var still to be confirmed in Vercel.**
- [x] Keyset pagination on the issue list (repo → service → API → UI).
- [x] Covering indexes for issue list, "my issues", and activity timeline.

### 🟠 High
- [x] Carry `organizationId` on the session; drop the per-request user
      lookup in `ProjectService.list` (shipped with the F-1 fix).
- [ ] Extend pagination to `ProjectRepository.listActiveWithMembership` and
      `listMembers` when those lists can grow large.
- [ ] Lock the streamed, capped, parallel dashboard-widget pattern when the
      dashboard module lands.

### 🟡 Medium
- [ ] Virtualize long lists once page sizes climb.
- [ ] Structured logging + rate limiting (only `console.error` today).
- [ ] Move audit-log writes off the request hot path.

### 🟢 Nice to have
- [ ] Postgres RLS as a tenant-isolation backstop.
- [ ] `audit_logs` / `notifications` retention & partitioning.
- [ ] Read-replica routing for read-heavy endpoints.
