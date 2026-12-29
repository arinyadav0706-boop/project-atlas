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
- **Keep zod out of client bundles where a page only reads.** A constant a
  component needs goes in the feature's `types/` module, not its schema; a
  URL reader that parses with a schema lives apart from the client's URL
  writer; a form open on load uses `lazyResolver` and a schema read by hand
  uses `lazyModule` (PERF-26). zod costs about 32 kB gzip.
- **Anything that opens on a click loads apart from the page** — when idle,
  or when the pointer or focus reaches its button (`preloadWhenIdle`,
  `useOpenedOnce`, `LazyCreateIssueDialog`). A Radix trigger itself can wait
  too, behind a plain button that looks and reads the same
  (`useDeferredTrigger`, PERF-19); keep its focus and early-press handling. Measure First Load JS on a
  webpack build after any feature that adds client code (05 §Performance
  budgets); a page over budget is a bug, not a reason to raise it.
- **Name icons as `ms.<icon>`** (`import * as ms from
  "@/shared/components/icons/material-symbols.generated"`). Each icon is a
  module of its own, so a page ships only the icons its code names. Never
  index the namespace (`ms[name]`) or pass `ms` around: that ships all 231.
  A set picked at run time is a map of `ms.` members (`VIEW_ICON`), and
  `material-symbol.test.ts` fails on anything else (PERF-18).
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

**Re-measured 2026-12-27 after round 2 (PERF-26):** fifteen pages had gone
over without anyone measuring — Home 287.2, Timesheets 272.0, Time reports
292.6, Profile 286.5, Developer 270.3, admin Organization 295.3, Timesheet
clients and policy 285.3 / 287.4 (all <270); Projects 325.3, Project requests
312.3, Issues workspace 325.0, Dashboards 335.5, admin Users 317.1 (<310);
Backlog 351.4 and the issue page 360.1 (<335). Most of it was already there
on the previous release (c83e29a); round 2 added My Day's @dnd-kit, the
checklist panel and the delivery cards on top. After the fix every page is
under its budget again with **no budget raised** (§Round 2 re-measure below);
the tightest are Developer 269.5 and Time reports 268.0 against 270.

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

### Round 2 re-measure (2026-12-27)

PERF-26. Measured on `next build --webpack` + `next start` against a freshly
seeded database (`prisma:seed`), First Load JS as defined under the budgets,
signed in as Kavya Iyer (org member, demo project lead); admin pages as Aditi
Sharma (org admin). "Before" is the coordinator branch at 8f4e9a9, "after" is
this change merged with b1a3e6c. The previous release (c83e29a) was built
alongside to find what grew.

What was in the way, and what moved out of the first load:

- **zod (about 32 kB gzip) on pages that only read a constant from a schema
  module.** A schema module runs `z.object(…)` at import, so webpack keeps it
  and zod even when the page uses only `MAX_WIDGETS`. The limits now live in
  each feature's types module and the schema re-exports them (dashboards,
  projects, project requests, saved views, issues, checklists, timesheet
  admin).
- **zod on every project page through the URL helpers.** `issue-list-url`,
  `board-url` and `backlog-url` held both the client's URL writers and the
  server's readers (`parseIssueFilter`). The readers moved to
  `issue-list-query.ts`, `board-query.ts` and `backlog-query.ts`, which only
  pages and routes import.
- **Forms open on load** (Organization settings, the Profile name, Invite
  user, Request a project, Decline request) keep react-hook-form but load
  their schema when the page is idle: `lazyResolver` (`shared/lib/
  lazy-resolver.ts`) is a resolver that imports the zod schema on first use;
  `lazyModule` does the same for a schema read by hand (checklist text,
  Profile name). The schema is still the route's (CLAUDE.md rule 7).
- **Dialogs that open on a click** now load when the page is idle or the
  pointer or focus reaches their button (the PERF-16 pattern): Create
  project's form (`create-project-form.tsx`), Customize Home
  (`customize-home-panel.tsx`), Home's Approve all, My timesheet's Add row,
  Edit row, Recurring and Approval history, the review's Unlock week, and
  Developer's New token, New/Edit webhook and Deliveries.
- **My Day's drag and drop (@dnd-kit, about 19 kB gzip)** loads right after
  the first paint, and only once the plan has two items
  (`my-day-sortable-list.tsx`). Until then the same rows are drawn with the
  grip but no "Reorder" button, so a key press can't land on a handle that
  does nothing; keyboard reorder and its announcements are unchanged once it
  arrives, and focus on a row's control is put back on the same control when
  the sortable list takes over.
- **The (app) not-found boundary pulled My timesheet into Time reports.** Its
  `next/link` was resolved through the page's client manifest, and on a page
  that renders no server Link Next took a sibling route's chunks: Time
  reports, Approvals and Team loaded the whole /timesheets page (19 kB). The
  boundary's "Back to home" is a plain link now.

| Page | Budget | Before kB | After kB |
|---|---|---|---|
| Sign in | 205 | 202.7 | 202.9 |
| Home | 270 | 287.2 | 260.1 |
| Inbox | 270 | 251.8 | 251.9 |
| Workload / All people / Projects | 270 | 255.4 / 251.8 / 256.2 | 255.5 / 251.9 / 256.4 |
| My team | 270 | 251.7 | 251.8 |
| Timesheets | 270 | 272.0 | 260.7 |
| Timesheets Approvals / Team | 270 | 264.7 / 262.4 | 243.6 / 243.6 |
| Time reports | 270 | 292.6 | 268.0 |
| Profile | 270 | 286.5 | 257.9 |
| Developer | 270 | 270.3 | 269.5 |
| Delivery | 270 | 257.3 | 257.4 |
| Admin Organization | 270 | 295.3 | 265.0 |
| Admin Teams | 270 | 267.4 | 269.4 |
| Admin Fields, Code, Flags, Audit | 270 | 251.9–263.2 | 252.0–263.3 |
| Admin Timesheets, Activities | 270 | 244.9 / 254.9 | 245.0 / 255.1 |
| Admin Timesheet clients / policy | 270 | 285.3 / 287.4 | 255.4 / 257.6 |
| Projects | 310 | 325.3 | 293.5 |
| Project requests | 310 | 312.3 | 280.7 |
| Issues workspace | 310 | 325.0 | 293.7 |
| Dashboards | 310 | 335.5 | 304.7 |
| Admin Users | 310 | 317.1 | 286.5 |
| Issues (project) | 335 | 327.1 | 296.4 |
| Board | 335 | 333.1 | 302.4 |
| Backlog | 335 | 351.4 | 320.7 |
| Timeline / Calendar | 335 | 302.9 / 300.6 | 303.0 / 300.7 |
| Reports (project) | 335 | 281.2 | 281.5 |
| Settings General / Automations / Members | 335 | 317.3 / 311.1 / 321.2 | 317.3 / 311.1 / 279.9 |
| Issue page | 335 | 360.1 | 330.4 |

Settings → Members and admin Teams were measured after the searchable
PersonPicker merged (fd95a73). It first put admin Teams at 298.6 kB because
the picker read its page size from `people.schemas`, which pulls in zod; the
people limits now live in `people.types` (re-exported by the schema), which
brought Teams to 269.4 and Members to 279.9 (the picker loads lazily there).

Signed in as the org admin, the same pages measure within 0.1 kB of these.
The pages that didn't change move by ±0.2 kB, which is the shell's own
churn. To keep it this way, see the two Frontend rules on zod and lazy
loading above.

### Click-opened dialogs, the rest (2026-12-28, PERF-21)

The remaining dialogs that open on a click now load when the page is idle or
the pointer or focus reaches their button, and stay mounted from their first
opening (`useOpenedOnce`, the PERF-16 pattern): Dashboards' card dialog
(Radix Select, the filter bar, the delivery fields) and its dashboard
name/visibility dialog; admin Users' Invite user (react-hook-form, split into
`invite-user-button.tsx` and the dialog, which hands focus back to the
button); Settings › Members' Add a member (behaviour unchanged); admin Teams'
team panel and delete confirmation. Customize Home was already done
(PERF-26). Not measured in the agent run (no production build): re-measure
Dashboards (< 310 kB), admin Users (< 310), Settings › Members (< 335) and
admin Teams (< 270) on the next `next build --webpack` (UX-31).

### Icons, one module each (2026-12-29, PERF-18)

`MaterialSymbol` used to look a name up in one table of all 231 icon paths,
so any page drawing one icon shipped all of them (27.7 kB gzip). Now
`scripts/icons/build-material-symbols.py` writes each icon to its own module
(`icons/material-symbols/<icon>.ts`), and `material-symbols.generated.ts` only
re-exports them by name. Call sites name the icon:
`<MaterialSymbol name={ms.home} />`, `name={open ? ms.expand_less : ms.expand_more}`,
`{ icon: ms.tag }` in a config object. The `name` prop now carries the path
itself, typed `MaterialSymbolName`, a branded string only the generated
modules make, so a misspelt icon fails tsc as before.

Why this shape:

- **Nothing changes on screen.** `MaterialSymbol` draws the same `<svg>`
  with the same attributes (a unit test compares the markup), and it still
  renders on the server, so each icon's path is in the HTML on the first
  paint, cold load or not. An external SVG sprite was turned down because its
  icons arrive after the first paint on a cold load.
- **One module per icon, not one module of exports.** Tried on Next's own
  webpack: with every icon in one module, webpack drops only the icons no
  page uses and puts the module, holding every icon any page uses, in a
  chunk that every page loads. So nearly nothing is saved. With one module
  per icon and an index of re-exports only, webpack follows each `ms.home`
  to `home.ts` and skips the index, so each chunk holds just the icons its
  own code names. Like the rest of these rules, this holds for webpack
  builds (`next build --webpack`), which is what we ship.
- **Least churn.** A codemod used the type checker to rewrite every string
  typed as an icon name (670 in 159 files) to `ms.<icon>`. A dozen sets
  typed as plain string or literal unions were converted by hand. Saved
  views keep `viewIcon()` returning a name and look the icon up in
  `VIEW_ICON`, an explicit map of `ms.` members. Rendering icons only in
  server components was not an option, because 125 of the 153 files that
  draw icons are client components.
- **Rules that keep it working** (`material-symbol.test.ts`): import the
  namespace as `ms` and only read `ms.<icon>`, since indexing or passing it
  around would ship every icon again; the index holds re-exports only;
  every `ms.` name exists; one module per icons.json entry; the generator,
  run on the committed paths, writes exactly the committed files. Running
  the generator on the font reproduces every path byte for byte.

Expected First Load JS, from what each route's code imports (no production
build in the agent run): about 2.5–3 kB of icons on the lightest pages (the
shell names 23), 5–8 kB on Home, Issues, Board and Backlog (45–74 icons),
instead of 27.7 kB. That is about 24 kB less on the shell-only pages and
Sign in, and 19–22 kB less on the project tabs, minus about 20 B gzip of
webpack wrapper per icon. Re-measure on the next `next build --webpack`.

### The top bar's menu and bell, on demand (2026-12-29, PERF-19)

The avatar menu (Radix `DropdownMenu`) and the bell (`Popover`) were the
last Radix code in the shell: Menu, Popper, DismissableLayer, FocusScope,
Collection and RovingFocus loaded with every page so either could open.
Now the page draws a plain `<button>` for each, with the same face
(`AccountButton`, `NotificationBellButton`, shared by both versions), the
same accessible name (`Account, <name>`, `Notifications (3 unread)`),
`aria-haspopup` (`menu`, `dialog`) and `aria-expanded="false"`, and the
unread dot. The Radix version (`account-menu.tsx`,
`notification-bell-popover.tsx`) loads when the page is idle or the pointer
or focus reaches the button, and replaces the plain one as soon as it
arrives (`useDeferredTrigger`, `shared/hooks/use-deferred-trigger.ts`). The
bell's list still loads apart again, as before (PERF-16).

A swap mustn't cost anyone their place or their press:

- **Focus.** If the plain button had focus when the code arrived, the real
  trigger takes it, before the menu's own focus handling runs, so a menu
  opened at that moment still returns focus to it on close. The focus check
  and the swap are one synchronous step (`flushSync`).
- **A press before the code.** The plain button takes the presses the Radix
  trigger would: for the menu, pointer down and Enter, Space or ArrowDown;
  for the bell, a click or Enter/Space. Each is remembered (a second press
  takes it back, as a toggle) and the real one mounts open. Pointer down
  counts for the bell too, because if the code lands between press and
  release the click reaches no button. A menu opened by a key puts focus on
  its first item, as Radix does when it sees the key itself; an early bell
  open fetches its list as opening always has.
- **Nothing else changes.** Once swapped, it is the same Radix component as
  before. The e2e specs that open them (`sign-in.spec.ts`,
  `notifications.spec.ts`) needed no change.

Covered by component tests (React Testing Library on happy-dom,
`lazy-account-menu.test.tsx`, `notification-bell.test.tsx`), which hold
each chunk back until the test lets it arrive.

What it saves depends on the page. Every page loses the Radix Menu code
(Menu, Collection, RovingFocus) unless it draws a dropdown menu of its own.
Popper, DismissableLayer and FocusScope go only from pages that draw no
Radix menu, popover, select or tooltip themselves, the lightest being
Profile, admin Organization and admin Feature flags. Most other pages
(Home's panel menu, list pagination, filters) still load them for their own
controls, so they save less. Not measured in the agent run (no production
build); measure on the next `next build --webpack`.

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
