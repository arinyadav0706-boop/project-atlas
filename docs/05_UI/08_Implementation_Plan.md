# 08 — Implementation plan: building the 28 approved screens

- **Status:** Decisions made 2026-12-14 (section 8). Step 0 done 2026-12-14 on the local branch `fix/step-0-data-bugs`, not pushed. Step 1 done 2026-12-14 on the local branch `feat/ui-step-1-base`, not pushed. Module 1 built 2026-12-14 on the local branch `feat/ui-module-01-signin-profile`. Module 2 built 2026-12-14 on `feat/ui-module-02-projects`. On 2026-12-15 Arin asked for the screens to match Stitch's code exactly; the shell, modules 1 and 2 and the toasts were re-ported from it on that branch, not pushed. Modules 3 (Project issues) and 4 (Create issue) built 2026-12-15 on the same branch. Next: Group B, module 5, without waiting for a go per module (report at the end of each group).
- **Date:** 2026-12-14
- **Designs:** [stitch/README.md](stitch/README.md) (28 screens, all approved) and each screen's `brief.md`
- **Replaces:** the page order in [07_Migration_Plan.md](07_Migration_Plan.md). Its finished pages (Issues, Board, Home) are redone here against the new designs.
- **How it was checked:** each screen's brief and image was compared with the current components, services and Prisma schema. This was code reading. Apart from bug 1 in section 3, nothing was run while planning.

## 1. The plan in short

1. Fix the bugs that would make the new screens show wrong numbers (step 0).
2. Build the shared base once: colours, components, sidebar and top bar, loading and error states (step 1).
3. Build 24 modules, plus two follow-on steps (5b and 9b), one at a time. Each is finished, checked against its approved image and shown to Arin before the next one starts.
4. Most screens need small API additions and no database change. Four features do need one; Arin chose all four (section 7).
5. The Sankey diagram becomes a **Work flow** card on project Reports (section 6).

## 2. Rules for every module

| Rule | What it means |
|---|---|
| Docs first | The module doc and `openapi.yaml` are updated before the code (CLAUDE.md rules 1 and 2). |
| Screen and API stay separate | An API change is its own commit with its own tests. Access checks stay in the service layer. |
| Real data only | If the design shows something we don't store, we leave it out or add it properly. No sample numbers in the app. |
| No drop in behaviour | Keyboard use, drag and drop, paging, permissions and error handling that work today must still work. |
| Nothing is pushed | Work stays on local branches. A push to `main` deploys to production and runs migrations, so it happens only when Arin says so. |
| Every deferral is logged | In `docs/10_Roadmap/02_Backlog_and_Tech_Debt.md`, in the same commit. |

### How the Stitch code is used

Stitch gives real HTML for every screen, which saves time on exact sizes, spacing and colours. It can't be pasted in: the layout is fixed at 1280px, it loads Tailwind and icons from the internet, and it has no data, permissions, keyboard support or accessibility.

For each module:

1. Download the HTML for the approved screen ids in `manifest.json`, into a temporary folder and not the repo.
2. Read off the values: widths, row heights, gaps, font sizes, colours, shadows.
3. Map colours to our tokens and Material icons to `lucide-react`. The icon map is written once in step 1.
4. Build the layout with our shared components and the real data.
5. Where the HTML, the image and the brief disagree, the order is: locked rules, then brief, then image, then HTML.

### When a module is done

- [ ] Every state in the screen folder exists: main, empty, loading, error, no access.
- [ ] Screenshots at 1280, 1440 and 1920 wide are compared with the approved image.
- [ ] Every number adds up, and matches the same number on other screens.
- [ ] Tested with long names, no data and 1,000+ rows (VERUS demo data).
- [ ] Works by keyboard, text contrast is at least 4.5:1, and reduced motion is respected.
- [ ] Dark theme is still readable. The designs are light only, so dark gets token values and a check, not its own design.
- [ ] `typecheck`, `lint`, unit, integration and the affected e2e tests pass. New behaviour has new tests.
- [ ] Docs, `openapi.yaml`, the status board and the backlog are updated.
- [ ] Arin has seen it running.

### Branches and rollout

ADR-0055 proposed a per-user on/off flag for the new UI. It was never built: the flag isn't in the registry, and `feature_flags` can only store one value per organization, so per-user switching needs a migration.

**Decided:** no flag. One short local branch per module, merged into a local integration branch. `main` stays as it is until Arin decides to release. This is simpler, and it fits because we aren't live yet. The cost is that urgent production fixes must be merged into the integration branch too. Recorded in [ADR-0060](../11_ADR/0060-ui-rollout-local-branches.md), which supersedes ADR-0055.

## 3. Step 0: fix what was wrong (done 2026-12-14)

Fixed first so the new screens start from correct data. The work is on the local branch `fix/step-0-data-bugs`; nothing is released.

| # | Bug | What changed | Status |
|---|---|---|---|
| 1 | Reports looked for the status code (`DONE`) in history, but since custom statuses shipped (`3da89a1`) history stores the name and keeps the code in `category`. Burndown stayed flat; cycle time missed newly finished issues | Every reader uses `statusCategoryOf`, which understands both row formats. Home's "Completed (30 days)" had the reverse bug (it read only the new format) and is fixed too | Fixed `1b19dc5` |
| 2 | The cycle-time query didn't filter by `entityType`, so it couldn't use the history index | Filter added. On a 500,000-row test table: about 1.8 s to 0.3 s. No difference at today's size | Fixed `1b19dc5` |
| 3 | Comments loaded oldest first, and "Load earlier comments" loaded newer ones | The issue page opens at the newest comments and loads earlier ones above. The public API still defaults to oldest first | Fixed `1ed003c` |
| 4 | The Create dialog doesn't show custom fields, but the server rejects an issue if a required one is missing | The dialog shows the project's fields under "Project fields", stars the required ones and won't submit without them (12b) | Fixed in module 4 |
| 5 | "Open" on a dashboard widget that uses a saved view went to the unfiltered issues list | The link uses the filter the widget counted with | Fixed `bf0d66d` |
| 6 | Bulk edit accepted a completed sprint | Refused, in both directions. Bulk edit also now refuses moving a subtask on its own and takes subtasks along with their parent | Fixed `669adfb` |
| 7 | Bulk moves and sprint completion weren't recorded in history | `ISSUE_SPRINT_CHANGED` is recorded for both, and for deleting a sprint | Fixed `669adfb` |
| 8 | Adding or removing a project member wasn't in the audit log | `PROJECT_MEMBER_ADDED` and `PROJECT_MEMBER_REMOVED` | Fixed `c3a4ebd` |
| 9 | A manager whose teams are empty was told they manage nobody | Decided from the teams they manage | Fixed `ffebecd` |
| 10 | The workload drill-in took 50 issues by priority, then sorted by remaining work | Ranks up to 500 of the person's open issues by remaining work, then loads the top 50. No SQL query was needed | Fixed `16f4e88` |
| 11 | A new name or photo saved on Profile didn't show in the top bar until the next sign-in. Found by the browser tests, not in the original list | The save now asks the server to re-read the user | Fixed `6f58c33` |

Bugs 6 and 7 could only be reached through the API: today's bulk bar has no sprint picker. The new Issues and Backlog screens add one.

Checked on 2026-12-14: 1,308 unit tests, 410 integration tests and all 61 browser tests pass, and the browser suite passes twice in a row on the same database.

More problems turned up during this work and were not fixed here. They are in the backlog as UI-32 to UI-36.

## 4. Step 1: the shared base (done 2026-12-14)

Order matters here, because all 24 modules depend on it.

**1a. Colours and type.** `DESIGN.md` and the locked rules disagree, and **the locked rules win**: white page, white cards with 14px corners and a 1px `#E8EAED` border, a 64px sidebar, and text in `#0B0D12`, `#2E3440` and `#5F6672`. Update `DESIGN.md` so there is one answer, then `globals.css` and `tailwind.config.ts`.
- Palette: blue `#2F7EDA`, orange `#F76707`, violet `#7950F2`, green `#40C057`, pink `#E64980`, cyan `#15AABF`.
- Issue types: Epic violet, Story green, Task blue, Bug pink, Subtask cyan. These become tokens, so charts and icons always match. Home's image shows Stories blue and Tasks violet; the build uses the type tokens.
- Bright orange, green and pink fail contrast as small text, so each gets a darker shade for words.
- Font: Inter, as in the Stitch HTML checked. Home's image looks like Google Sans Flex, so its line breaks may differ slightly. JetBrains Mono is used for issue keys.

**1b. Shared components** in `src/shared/components/ui`. Restyle: button, input, select, card, badge, tabs, table, pager, drawer, dialog, tooltip, dropdown, stat tile, avatar. Add: segmented control, status pill, issue type icon, project key chip, toast style, bulk action bar, Hours + Minutes field, section card with "View all".

Paging shows only visited pages and Next. Lists page by cursor, so "jump to page 40" isn't possible. `/issues` already works this way.

**1c. Sidebar and top bar.** The 64px sidebar expands on hover and on keyboard focus. Links follow today's role rules. The settings gear appears only for org admins. Approvals gets no link until it has a page (TS-9).

**1d. Loading, empty and error states (screen 28).** Only two loading screens exist today. Add shared skeletons for cards, tables, charts and the board, plus 404, error, no-access and "View only" states.

**1e. Two shared API additions** that many screens need:

| Addition | Used by |
|---|---|
| `IssueFilter`: due range, no due date, unassigned, parent issue, search by key. "This week" is stored as a relative value so saved views don't go stale | 6, 8, 11, 12, 13, 14 |
| Issue card data: due date, epic title, subtask progress, custom status name. The backlog's sprint rows move to this same card | 3, 6, 7, 11 |

**Check:** existing pages still work and look right with the new base before module 1 starts.

### What was built

The work is on the local branch `feat/ui-step-1-base`; nothing is released.

| Part | Commit |
|---|---|
| One set of visual rules, and ADR-0060 for the rollout | `5836ef9` |
| 1a. Colour, type and shape tokens, with tests that check text contrast | `3596694` |
| 1e. Due, unassigned, parent and key filters, and one issue card for every list | `647b26a` |
| 1b, 1c. Shared components, sidebar and top bar, on every page. Icons are listed in [09_Icon_Map.md](09_Icon_Map.md) | `e4e876d` |
| 1d. Loading, error, not-found and view-only states | `0313538` |

**One endpoint that was not in this plan:** `POST /projects/{projectId}/visit`. Home lists the projects a person opened recently, and the project page used to record that while it rendered. With loading screens in place, Next.js renders project pages early for every link on screen, so just looking at `/projects` marked them all as opened. The browser now reports the visit once the page is really open. The rule that came out of this is in [05_Performance_and_Scalability.md](../01_Architecture/05_Performance_and_Scalability.md): never write to the database while a page renders.

**Existing bug fixed on the way:** work due today was shown as overdue on Home, Issues and Dashboards.

**Left for later:** UI-37 to UI-44 in the backlog, each with the module that picks it up.

Checked on 2026-12-14: 1,351 unit tests, 417 integration tests and all 70 browser tests pass, and the browser suite passes twice in a row on the same database with no retries. Pages were photographed at 1280, 1440 and 1920 px in light mode and at 1440 px in dark mode, and none overflows sideways.

## 5. The modules, in build order

Order: small screens first to prove the base, then the issue screens that most others reuse, then Reports and Home, which depend on both, and admin screens last. Size is relative: S, M or L. "Data" lists API work that needs **no** database change.

Numbers in brackets are the Stitch screen numbers.

### Group A: prove the base

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 1 ✅ | **Sign in** (01) + **Profile** (27) | M | None | Privacy, Terms and Status links have no pages, so leave them out. Timesheet bars on Sign in need the fix noted in the status board |
| 2 ✅ | **Projects** (05) | M | Lead, member count, issue counts, active sprint and starred on the project list, in grouped queries; sort by starred and activity | No e2e test today, so add one |

**Module 1, built 2026-12-14.** No database or API change. What differs from the plan or the images:

- The rules on who may sign in moved into `SignInService` so they can be tested. They let in the same people as before.
- Two gaps closed. A refusal from Google or Microsoft ended on a plain Auth.js page; it now returns to Sign in with a reason. A deactivated person read "invalid email or password"; they now read that the account is deactivated, but only once they have proved who they are.
- The light and dark switch stays on Sign in, although the image doesn't draw it.
- Fixed from step 1: toast icons were black. The approved eagle logo is now used everywhere.
- Left for later: UI-45 (Privacy, Terms, Status links), UI-46 (older forms' buttons while saving), and GL-14 (capital letters in an email), which must be fixed before real users.

Checked: 1,357 unit tests, 427 integration tests and all 78 browser tests pass, and the browser suite passes twice in a row with no retries. Photographed at 1280, 1440 and 1920 px and phone width, light and dark; nothing overflows sideways.

**Module 2, built 2026-12-14, re-ported 2026-12-15.** `GET /projects` reads a page at a time with each project's figures (03_projects.md v1.2). From 2026-12-15 every screen is built from its Stitch HTML, stored in `docs/05_UI/stitch/<screen>/code/`, and checked by photographing the Stitch HTML and our page side by side at the same width. What differs from the images:

- One top bar for every page (UI-49); "+ Create" arrives with module 4.
- 05c draws the empty page's header in other greys; 05's header is kept so the page doesn't change when the first project arrives.
- Stitch's colours that fail contrast were darkened to pass once Arin approved it (UI-48, 2026-12-15).
- A freeze found and fixed: each address write made the page reload, which wrote the address again.

Checked: 1,388 unit tests pass; the Projects, Profile, Home, Issues, Sign in and shell browser tests pass. The full suite twice in a row is still to run.

**Module 3, built 2026-12-15** on `feat/ui-module-02-projects`, not pushed. The project Issues page from Stitch 06, 06b and 06c (04_issues v1.1 BR-10, BR-11). `GET /projects/{id}/issues` now takes the full issue filter, `statusId` and `sort` and returns per-status totals; `POST /issues/bulk/delete` is new (23_bulk_edit v1.1 BR-15). Groups come from each project's workflow, each with its own total and paging; filters and sort live in the URL and the server renders the first page of every group. The project header and tabs are 06's on every project page. What differs from the images:

- 06 redefines Tailwind's corner sizes, so its key tile, checkboxes and page buttons render round; ours do too. A checked row stays round (06b draws a rounded square), so a box does not change shape when ticked.
- The column header's Type column is 44px, not Stitch's 52, so Key and Title sit over their columns.
- In Review was amber in every workflow; Arin chose Stitch's violet, so the default and existing projects were changed (UI-50).
- Story and subtask icons, and the High and Medium words, use darker shades to pass contrast; the Create issue pill is #276ECA, not #2F7EDA.
- Page numbers stop at the pages the cursor can reach; no select-all yet; no density or column controls (UI-51, UI-52).
- The other project pages keep the old padding under the new header until they are ported (UI-53).
- Below 768px the page padding is 16px, not 32px. The header and filter row wrap, and the table scrolls sideways inside its card instead of squeezing Key and Title. Stitch draws only the desktop.

Checked: 1,399 unit tests and 442 integration tests pass. In the full browser run 85 of 87 passed. One failure was the labels test, which counted the header's "Lead:" line and is now fixed. The other was a rate limit (429) in `sprint-drag`, logged as E2E-2. Both specs pass on rerun. Photographed at 390, 1024, 1280 and 1920 px, light and dark; nothing overflows sideways. Every write path was exercised on VWP: create, create in a group, bulk priority and bulk delete.


**Module 4, built 2026-12-15** on `feat/ui-module-02-projects`, not pushed. The Create dialog from Stitch 12, 12b and 12c (04_issues v1.2 BR-12). `POST /projects/{id}/issues` now takes `sprintId`, `labelIds` and `componentIds`; every id is checked first and the issue, key, sprint, labels and components are written in one transaction. The dialog loads its options for whichever project is chosen, so it works from the new top bar "+ Create" (UI-37) as well as from a project. What differs from the images:

- Status isn't chosen in Create, though this table listed it: BR-11 already moves an issue created inside a group, so the move is audited. The footer says "Creates in" the default status, or the group's status.
- The footer doesn't promise the next key ("Creates PL-157"), because another person can take it first.
- The toast is the app's Stitch 27d toast with a "View issue" action, not 12c's dark pill, so every toast looks the same.
- The required star and the Bug segment's text use the darker pink (#C2255C), and Create uses the 27d gradient, to pass contrast. The Active sprint chip got its own tokens (#16794B on #E7F5EE); the error banner's border is a new `danger-line` token.
- The `/api/v1` create keeps its old fields; adding sprint, labels and components there is API-11.
- Radix's dialog, popover, menu, select and tooltip were upgraded together: the dialog and popover were on different releases of Radix's layer code, so a popover inside a dialog couldn't be clicked. `npm audit` was 21 findings before and after the upgrade; they are new advisories since August (SEC-6, go-live).

Checked: 1,405 unit tests and 444 integration tests pass, and all 88 browser tests pass twice in a row with no retries. Two harness fixes were needed: each test now starts with an empty write budget (E2E-2), and one date-chip check matches only the visible copy. Pressing `c` on Projects opens only Create project, because the issue dialog now steps aside when another shortcut has handled the key. Photographed filled, with errors, in dark mode and at phone width (390 px, nothing overflows sideways); the top bar "+ Create" shows on every page.

**Module 5, started 2026-12-15.** Founder decisions the same day: the Activity tab reads the audit log by a new `issueId` column (ADR-0061), and the previous and next arrows walk the list the issue was opened from (04_issues BR-14). Files on comments follow ADR-0062. Docs: 04_issues v1.3 (BR-13 to BR-15), 08_comments v2.2 (BR-10), 09_attachments v2.1 (BR-7), 34_code_integration v1.2 (BR-16 to BR-18). Built in this order, each step tested before the next:

1. ✅ **Backend** (2026-12-15: 1,474 unit and 460 integration tests pass). One migration (`audit_logs.issueId` with backfill, `attachments.commentId`); record the edits not recorded so far; the activity, neighbours, code-links summary and paged list endpoints; sprint and start date in the detail; pipeline status on merge requests and commits; code links no longer mark the issue viewed.
2. ✅ **Issue page (11)**, ported from Stitch, with sections shared with the drawer (2026-12-15: 1,499 unit and 460 integration tests pass; all 89 browser tests pass in two full runs, the one flaky create-issue test since fixed, and the issue-page specs pass after the review fixes). Edits on the page queue behind one another so each sends the latest version. Departures from Stitch are UI-54; the phone top bar is UI-55.
3. ✅ **Drawer (10, 10b, 10c, 10d)**, opened from Board, Backlog and the Issues pages (2026-12-15: 1,502 unit and 464 integration tests pass; the full browser suite passed 90/90 and then 89/90, the one failure a search check that also matched Next's route announcer, since fixed; the affected specs pass after the last changes). One read by key (`GET …/issues/drawer?key=`); the sections are the page's own, set smaller. Board and Backlog reread their cards after an edit in the drawer. Departures are UI-54 (g) to (k); the demo-rank collision it exposed is SEED-13.
4. ✅ **View all development (11b).** Checked 2026-12-15 against Stitch with sample merge requests, branches and commits; the one gap is UI-54 (l).

### Group B: the issue core

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 3 ✅ | **Project issues** (06) | L | Full filter set and sort on the route; bulk delete (soft delete, same permission as single delete) | Projects have their own statuses, so groups come from the workflow, not a fixed four |
| 4 ✅ | **Create issue** (12) | M | Status, sprint, labels and components at creation, saved together or not at all | Custom fields and due date are already accepted by the API. Say "Creates in To Do", since the next key can't be promised. Hide "Assign to me" for non-members. `story-points` e2e changes |
| 5 ✅ | **Issue page + side drawer** (10, 11) | L | `GET /issues/{id}/activity` for project members; sprint and start date in the detail; next and previous issue; code-links summary and paged list; pipeline status on merge requests and commits; work-log total; a read that doesn't count as "viewed" | One set of section components serves both the page and the drawer. Title, priority and date edits aren't recorded today: start recording them, and older edits won't appear. New page: "View all development". Includes **files on comments** (migration). Story points are edited here |
| 5b | ✅ **Watch an issue** (2026-12-15: `issue_watchers`, ADR-0063; the eye button sits in the issue page's top bar and in the drawer's header where Stitch 10 draws it, with the count and a list of who is watching. Reads are org-wide (03_projects BR-7), so "loses access" means deactivated, and a deactivated watcher is neither notified nor listed) | M | Migration: watchers table. Watch and unwatch, watcher count, notifications to watchers | Own step after the issue page, because it changes who gets notified. Needs its own ADR and an update to 10_notifications. A watcher who loses project access stops getting notifications |
| 6 ✅ | **Board** (07) (2026-12-15: ADR-0064, 05_board v2.1. Sort, swimlanes by assignee, epic or priority, the "Can't move" veil only when the workflow is enforced, the view-only banner (07b) and the empty board (07c). State is in the URL. Departures are UI-56; the lane cap is BOARD-1) | M | Group and sort options | "Can't drop here" shows only when the project enforces its workflow. Drag and drop and its keyboard path must not change |
| 7 ✅ | **Backlog + sprint dialogs** (08, 09) (2026-12-15: ADR-0065, 06_backlog v2.1, 07_sprint v2.4. Sprint cards with paged, filtered sections; server epic groups with true counts; create, edit, delete, start and complete dialogs; the bulk bar moves issues. Departures are UI-58; empty-sprint start is SPRINT-1) | L | Paging in sprint sections; status split per sprint; filters apply to sprint sections; true epic counts; server counts for unassigned and open issues in the dialogs | The 1,064-line view is split into parts first, with no visible change. Subtasks stay out of sprints (26_subtasks) |

### Group C: reports and Home

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 8 ✅ | **Reports + Work flow** (16) (2026-12-16: ADR-0066, 11_reports v3.0. KPI strip, the Work flow Sankey in SVG with a table view (the only view below 900px), burndown dates with the planned-sprint empty state, restyled burndown, velocity and status charts, cycle-time ring. Both design slips fixed: the average is whole points behind the bars, and the tooltip gives the true ideal. Departures are UI-59; path nodes as links are REPORTS-1) | L | Sprint dates; the ideal line to sprint end; the next planned sprint for the empty state; **new `work-flow` report** (section 6) | Design slips to correct: the "avg 54 pts" label covers Sprint 18's value, and the burndown tooltip should say an ideal of about 39, not 31 |
| 9 ✅ | **Home** (02) | L | Period switch; burn-up for my active sprint; more attention sources (blocked, overdue, mentions); list of timesheets waiting for my approval; approve all | Today's doc bars several approved panels, so an ADR comes first. Team panels show only to team managers and org admins, and the **server** leaves that data out for everyone else. The donut's sample says 151 but its rows add up to 134 and include Done; build it as open work only. Leave out: trends without history, review requests, calendar sync |
| 9b ✅ | **Customize Home** (2026-12-16: ADR-0068, BR-26. A Customize pill in the Home header opens a dialog: rows move up or down, panels hide by checkbox, Save keeps it per person in `home_layouts`, Reset soft-deletes it. The dialog and the page only offer panels the server would build; drag to reorder is HOME-15) | M | Migration: saved layout per user | Show, hide and reorder panels, with a reset. Built after Home is finished, so the default layout is settled. A saved layout never reveals a team panel to someone who may not see it |

### Group D: planning views

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 10 ✅ | **Issues workspace** (13) (2026-12-16: ADR-0069, 22_saved_views v2.0. The view panel is back at 1280 and wider with capped counts; header with Private/Shared, Unsaved changes, Discard, Save as new and Save; Project, Type and Assignee pills with chips and "+ More filters"; Sort pill with key descending (migration); Previous and Next; the 13b dialog and 13c empty state. The people picker and due days close UI-42; a bad link value drops only itself (UI-44). Departures are UI-61) | L | Capped counts per saved view; people picker limited to who the viewer may see; sort by key descending (migration) | The saved-view rail was removed on purpose earlier; the approved design brings it back |
| 11 ✅ | **Timeline** (14) (2026-12-16: ADR-0070, 28_timeline v2.0. Rows grouped under their epic; true totals ("200 of 236", "Unscheduled 12"); start-only issues wait in the tray with the start filled in; the Issues filter row, a conflict pill, Day/Week/Month and Today; month and sprint rows, a TODAY flag, status-coloured bars, Overdue labels, the amber truncation notice, the tray as a table and the 14d empty state. e2e pinned first in `e2e/timeline.spec.ts`. Departures are UI-62) | M/L | Epic grouping; total count; unscheduled total; issues with a start but no due date | No e2e test today, so add one before the restyle. Bars are placed by date, not by the image |
| 12 ✅ | **Calendar** (15) (2026-12-16: ADR-0071, 29_calendar v2.0. One header line — the month as the heading, round ‹ ›, Today, the Issues filter row, Month · Week; a violet today; status-tinted bars with ← → for wrapped weeks; "+N more" as a popover beside the day (15d); week view with dates in the header (15b); the panel with a true total, a due-date field on every row, and start-only issues kept with their start. e2e pinned first in `e2e/calendar.spec.ts`. Departures are UI-63) | M | Unscheduled total; start-only issues | No e2e test today. Bars that don't overlap share a lane |
| 13 ✅ | **Dashboards** (17) (2026-12-16: ADR-0072, 25_dashboards v2.0. The rail as a card with MY DASHBOARDS and SHARED under their owners; a header with the tile, sharing, owner and an Edit switch; number cards with a tinted icon tile; breakdowns as labelled bars, assignees with avatars; list rows with type, key and age; every footer says what it counts; edit mode with dashed cards and a bar (17b); the 17c dialog with Sort for a list; read-only and empty states. Migration `dashboard_widget_sort`. e2e pinned first in `e2e/dashboards.spec.ts`. Departures are UI-64) | M | Created date and avatars in widget data; the new filters | Includes "oldest first" lists (migration) |

### Group E: people and time

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 14 ✅ | **Workload + people** (18, 19) (2026-12-16: ADR-0073, 21_workload v3.0. `teamId` on the issue filter behind "View unestimated"; overview with HTML weeks-queued chart, SVG Team mix ring, Overloaded and Has room side by side; By week as "Demand by week" with Total column and row; All people grouped by band with the drill-in table; Project balance route as a table (19b). Departures in UI-65.) | M | Team filter behind "View unestimated" | A link to a person must open the page that person is on |
| 15 ✅ | **My team** (20) (2026-12-16: ADR-0074, 20_teams v1.1. Deactivated and deleted people are hidden (BR-8); one NAME · EMAIL · TEAM table with the round pager, now shared as `PillPagination`; first e2e spec for the page. Departures in UI-66.) | S | Hide deactivated people | No e2e test today |
| 16 ✅ | **Timesheets** (21) (2026-12-16: ADR-0075, 37_timesheets. KPI strip, Approvers | Deadline row, pill week control, the grid card and states 21b–21i from Stitch's markup; pinned rows carry their category; Unlock only on a week a person locked (TS-17). Departures in UI-68.) | M | Category on pinned rows in a new week; don't offer Unlock on weeks locked by age (TS-17) | Recently shipped and live, so this is a restyle only. "Note required" can't appear until TS-5 |

### Group F: finding things

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 17 ✅ | **Inbox** (04) (2026-12-16: ADR-0076, 10_notifications v2.2. `issueId`/`projectId` on notifications (migration, backfilled); list filters by tab, project and 14-day window; a summary endpoint for the counts; the 04 page, 04b bell popover, 04c empty state and the rail count. Departures in UI-69.) | M | Unread, type and project filters with counts; who did it, issue key and title | Digest and weekend mute are future scope, so leave them out |
| 18 ✅ | **Command palette** (03) (2026-12-16: ADR-0077, 12_search v3.0. Scope chips with capped counts; issue rows with type and status; the preview from the search row itself, so browsing records nothing; people in the Assignee picker's scope; `GET /search/recent`; actions; 03b and 03c. Departures in UI-70.) | M | Type and status on results; counts; recent items | Preview uses the read from module 5, so browsing results doesn't fill "recent". People search needs a doc change |

### Group G: settings and admin

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 19 ✅ | **Project settings** (22) (2026-12-16: ADR-0078. A URL per section under `/settings/…`, `/settings` still General; the section nav with counts; General and danger zone (22i), Members with 25/50/100 and the add dialog (22h), Statuses with the restrict matrix, Labels, Components, Custom fields; the 22g read-only view. Departures in UI-71.) | L | None | One long page becomes sections with their own URLs; old links must still work |
| 20 ✅ | **Automations + recurring** (23) (2026-12-16: ADR-0079. The rule list with When / If / Then sentences, switches and last outcomes; the 23b builder with connector, counters and plain words; the 23c run log with a rule filter, issue links and pages of 25 over the latest 100; 23d with Next run first, created count, recent keys and the failed reason; the 23e dialog with the next three runs; 23f and 23g. `issueId` on runs; a deactivated assignee now fails a firing and is refused on save. Departures in UI-72.) | L | Issue id in the run log; recent issues limited per schedule | "Deactivated person can't be assigned" can't happen today: add the check or change the text. No e2e test today |
| 21 ✅ | **Admin: organization, users, teams** (24) (2026-12-16: ADR-0080. Stitch's 240px section nav from the registry for every admin section, `/admin` still landing on the first allowed; Organization as Identity and Working week cards; Users with four tile filters counted from the list query (`totals`), Role/Status pills, the ⋯ menu, 10/25/50/100 pages, the 24c invite dialog with the refusal under Email, and your own row locked in the UI and now on the server (BR-9 amended, 409); Teams as an indented tree with initials tiles and manager avatars, the 24f side panel for edit and new (manager picker with avatars, parent picker hiding the team and its descendants, members by name with an add search that says where someone is now) and the 24g confirmation. No migration. Departures in UI-73.) | L | User totals; current team and avatars in the people picker; manager avatar | Team icons come from the team's initials, so no migration |
| 22 ✅ | **Admin: fields, code, flags, audit** (25) (2026-12-16: ADR-0081. Custom fields as three tiles, a table with type icons, option chips, Required and Used in, 10/25/50/100 pages and the 25b dialog (locked type with its reason, Required switch, options reordered by drag or Alt+↑/↓, Delete field and its confirmation); Feature flags with a search, the overridden count, Overridden + Reset and Default (on/off); the audit log with Action and Entity pills that turn blue with a × when in force, a From–To popover whose To day is included and read in the viewer's time zone (`tz`), the entry count, Read-only, rows that name the person, the automation rule or the code connection, a sentence with from→to chips, the entity chip and a Before/After diff on expand — all names resolved in one batched, org-scoped lookup per page; Code as one card per connection (provider tile, last event, switch, ⋯ Delete), webhook URL with Copy, events to tick, on merge, the backfill block with an editable window (`backfillDays` on PATCH), the newest run of each repository (DISTINCT ON, not the latest N runs), paused/queued/failed lines and the 25g dark secret dialog. No migration. Departures in UI-74.) | L | Audit log: show real names for people, rules and connections; names for the items; the full action list; date filter including its last day. Editable backfill window; last run per repository | Largest API job outside the issue screens |
| 23 ✅ | **Developer** (26) (2026-12-16: ADR-0082. The 836-line view split first, with no change in behaviour, into the page, the tokens card, the webhooks card, the deliveries dialog, the two New dialogs, the one-time secret dialog and shared parts — none over 280 lines. Then Stitch 26: "‹ Profile", the periwinkle code tile, KPI tiles (Active tokens "n of 20", and for an admin Webhooks "n of 10" and Needs attention) counted from the lists on the page against caps now shared with the server; Getting started on a dark block with a Copy pill; tokens and webhooks as tables with scope chips tinted by risk, neutral event chips, Revoke / Revoked, the switch, Deliveries and delete, an auto-disabled hook's amber reason under its row and "Turn on — clears the reason and the failure count" on its switch; 26b New token as a checklist; 26c/26e the secret once, with the HMAC recipe for a webhook; 26f deliveries that open to the delivery id, "n of 6", the next attempt and the created time; 26g a member's tokens-only view and empty state. No API or schema change. First e2e test, `e2e/developer.spec.ts`. Departures: UI-75) | M | None | One 836-line file is split first. No e2e test today |
| 24 ✅ | **Final pass** (2026-12-16: all 28 screens compared with their Stitch code at 1440×1150 — no regressions since each module shipped; the differences are the logged UI-45…UI-75 departures or different data, with two older notes in UI-76. Removed what nothing used after the Stitch ports: 23 icon variants, seven colour tokens, seven size/radius/shadow utilities and six shared components (UI-76). Speed against 05_Performance_and_Scalability §Final pass results: LCP 48–500 ms and list API P95 4–97 ms, both within budget; First Load JS is 284–620 kB on signed-in pages against a 250 kB budget (PERF-16); reads that grow with the data are listed in PERF-17; two test-only modules in TD-4.) | M | None | Compare all 28 screens side by side, remove unused styles, full test run, speed check against the performance budgets |

### Group H: after the 28 screens

| # | Module | Size | Data needed | Watch for |
|---|---|---|---|---|
| 25 ✅ | **Timesheet approvals + team view** (29) (2026-12-17: Arin chose TS-9 next, a per-person `VIEW_TIME_REPORTS` grant and Stitch first. ADR-0083 Accepted; built 2026-12-17, departures UI-77; `02_Modules/38_timesheet_approvals.md`; Stitch 29 group in `docs/05_UI/stitch/29-timesheet-approvals/`) | L | `user_capability_grants` (one additive migration) and an index on `timesheet_approvals (approverId, decidedAt)`; `Actor.grants`; `GET /timesheets/approvals` extended (view, cursor, filters); new `GET /timesheets/team`; grant/revoke on admin users | `resolveCapabilities` stays the only seam; every hand-built test actor gains `grants: []`; the `?timesheet=` read widens to managers and holders, read-only; the migration runs in prod on push |
| 26 ✅ | **Timesheet admin: activities, clients, policy** (30) (2026-12-18: Arin chose Timesheet admin next. ADR-0084 Accepted; built 2026-12-18, departures UI-78; `02_Modules/39_timesheet_admin.md`; Stitch 30 group in `docs/05_UI/stitch/30-timesheet-admin/`) | L | New admin-only capability `MANAGE_TIMESHEETS` and an Admin → Timesheets registry entry (Activities · Clients · Policy); activity/category/client CRUD (archive, never delete); policy overview, schedule/replace/cancel, history; `GET /timesheets/pickers/clients`; `PATCH /projects/{id}` gains `clientId`, `defaultBillable`. **Approved by Arin 2026-12-18:** the `timesheet_policies` migration (ADR-0084 §6), "client required" enforcement (§4.4), and both the Project settings client and the row client picker | Every existing name is unique including archived rows (Restore, not recreate); the 30-day usage must be one grouped query; DRAFT weeks opened early move onto the new policy; nothing shows reminders, rates or amounts |
| 27 ✅ | **Time reports + CSV** (31) (2026-12-25: Arin chose Time reports + CSV next — TS-13 and TS-21. ADR-0085 Accepted; built 2026-12-25, departures UI-79; `02_Modules/36_time_reports.md` v2.0; 12_Metrics §10; Stitch 31 group in `docs/05_UI/stitch/31-time-reports/`) | L | **No migration** — reads `work_logs` (existing indexes), `timesheets`, the policy history and `timeScope`; new `GET /timesheets/reports`, `GET /timesheets/reports/items`, `GET /timesheets/reports/export` and `GET /timesheets/team/export` (`text/csv`); audit action `TIME_EXPORTED` (string, no enum) | Every grouping must reconcile to the tiles (one test); Expected stops at today and uses the policy in force per day; the No project / No client rows carry the rest; exports stream in keyset batches and count before the first byte; out of scope is 404; the chart needs an HTML legend (PERF-16 removed the ECharts legend) |

## 6. The Sankey: "Work flow" on Reports

![Target](stitch/16-reports/16c-work-flow-target.png)

This target was drawn with our own chart library (ECharts), using sample numbers that match the approved Reports screen: 148 issues. Source: [16c-work-flow-prototype.html](stitch/16-reports/16c-work-flow-prototype.html); replace its `/*ECHARTS*/` marker with the library to run it.

### Why Reports

It answers a question no current report does: **what kind of work comes in, how much of it gets sent back, and where is it now?** In the sample, bugs are a quarter of the work but most of what gets sent back (17 of 28).

| Place | Verdict |
|---|---|
| **Project Reports, full width under the KPI cards** | **Build here first (module 8).** The data exists and no migration is needed |
| Time reports: hours by team, project, kind of work, billable or not | Best second use, once time reports are built (TS-13) |
| Dashboards, as a widget | Later. Needs a migration for the new widget type |
| Home | No. It needs full width and study time; Home is for quick action |

### What each column means

| Column | Meaning |
|---|---|
| Issues | Every live issue in the project, or in the chosen sprint. Same total as the status chart |
| Type | Epic, Story, Task, Bug, Subtask. Types with no issues are hidden |
| Path: **Not started** | In a To do status and never moved out of one |
| Path: **Sent back** | Moved to an earlier stage at least once. Stages run To do, In progress, In review, Done, so reopening a finished issue counts. Moves between two statuses in the same stage don't count |
| Path: **Straight through** | Everything else |
| Now | Current stage. Must equal the status chart exactly |

Issues that moved before history was recorded can't be classified. They count as Straight through, and the card's footer says how many there are whenever it isn't zero.

### How it's built

1. **Docs:** add "Work flow" and "sent back" to `12_Metrics/01_Metric_Definitions.md`, then `11_reports.md` and `openapi.yaml`.
2. **API:** a new entry in the report registry, served by the existing `GET /projects/{projectId}/reports/work-flow?sprintId=`. It returns counts per type, path and stage, plus `untracked`. The database does the grouping, so a project with thousands of issues doesn't load all its history into the app.
3. **Calculation:** a pure, unit-tested function. Tests cover old and new history formats, reopened issues, custom statuses, no history and an empty project.
4. **Chart:** a Sankey option builder in `src/shared/components/charts/options`, colours from tokens only.
5. **Interaction:** hovering a ribbon highlights its whole path and shows the count. Clicking a type or stage opens the matching issue list. Path blocks aren't clickable at first, because the issue list can't filter by "sent back".
6. **Motion:** ribbons draw in once, then small dots drift along them. The chart standard says motion is not decoration (rule 9), so it gets a written exception: dots stop with reduced motion, when the card is off screen and in print.
7. **Accessibility:** a one-sentence summary and a "View as table" option with the same numbers.
8. **Narrow screens:** below about 900px the table replaces the chart.

**Done when:** it matches the target image, the right column equals the status chart on real data, and it loads within the report time budget on the VERUS demo project.

## 7. Features that need a database change

Each chosen feature gets its docs, schema change and tests before its screen. Migrations run locally only, and reach production when Arin releases.

| Chosen | Screen | Needs | Built in |
|---|---|---|---|
| **Files attached to a comment** | 10, 11 | Link from attachment to comment | Module 5 |
| **Watch an issue** | 10, 11 | Watchers table + notification rules | Module 5b |
| **Customize Home** | 02 | Saved layout per user | Module 9b |
| **Extra sorting** | 13, 17 | One more saved-view sort value; a sort setting on dashboard widgets | Modules 10 and 13 |

Left out, and in the backlog (UI-31): Inbox status pills, dismissing attention items, trends on Home's cards.

## 8. Decisions (Arin, 2026-12-14)

| # | Question | Decision |
|---|---|---|
| 1 | Who sees the team panels on Home | Team managers and org admins only |
| 2 | Rollout | Local branches until release, no flag |
| 3 | Features that need a database change | Files on comments, extra sorting, watch an issue, customize Home |
| 4 | Where story points are entered | On the issue page only, not in Create |

Smaller choices use the recommendation in the module tables, and can be changed when that module starts.

### ADRs to write, each before its module

| ADR | Before |
|---|---|
| Rollout on local branches (supersedes 0055) | Step 1 |
| Comment attachments | Module 5 |
| Watchers and who gets notified | Module 5b |
| Work flow report and the chart motion exception | Module 8 |
| Home panel set and who sees team panels (amends 0057) | Module 9 |
| Home layout per user | Module 9b |

## 9. Risks

| Risk | What we do about it |
|---|---|
| Changing the base breaks pages that aren't rebuilt yet | Step 1 ends with a check of every page |
| Drag and drop or keyboard use is lost in a restyle | Those tests exist or are written before the restyle (board, backlog, timeline, calendar) |
| Local work drifts from `main` | `main` is merged in before each module |
| New data makes pages slower | Grouped queries only, checked on VERUS data (about 8,000 issues) |
| Scope grows in the middle of a module | Anything new goes to the backlog, not into the module |

## 10. How we work through it

For each module: update docs, add the API with tests, download the Stitch HTML, build the screen, build its states, check it against the image, fix, show Arin, commit locally, update the status board. Then the next module.

**Next:** Group B, module 5 (Issue page and side drawer, 10 and 11).
