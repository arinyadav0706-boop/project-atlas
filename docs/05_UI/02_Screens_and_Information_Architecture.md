# Screens & Information Architecture — EAGLES V1

**Status:** Draft v1.0 · **Owner:** Founding CTO · **Last Updated:** 2026-07-10

Applies the direction in `01_UI_Design_Principles.md` to the concrete
screen list implied by the PRD modules. Per-module interaction detail is
owned by each `docs/02_Modules/*.md §UI`; this doc is the shared shell,
navigation, and screen inventory so every module doc references the same
structure instead of each inventing its own.

---

## 1. App Shell

```mermaid
graph TB
    Shell["App Shell"] --> Sidebar["Left Sidebar (persistent)"]
    Shell --> TopBar["Top Bar: global search, notifications bell, profile menu"]
    Shell --> Content["Main Content Area (routed per screen)"]

    Sidebar --> S1["Home"]
    Sidebar --> S2["Projects (list, expandable per-project: Board / Backlog / Sprints / Settings)"]
    Sidebar --> S3["Admin (visible only to ADMIN org role)"]
```

- **Since 2026-12-14** the sidebar is a 64px strip of icons that opens to 248px
  over the page on hover or keyboard focus, and closes with Escape. The top bar
  has search, the bell and the account menu. Sizes are in `DESIGN.md`; the links
  and who sees them are in `app-shell/nav-items.ts`. The notes below describe
  the first version.
- Sidebar is collapsible (icon-only mode) — persistent across all
  authenticated routes, per `src/app/(app)/` layout in the Feature
  Architecture.
- Top bar houses the three things needed from anywhere: search (PRD FR-6),
  notifications (PRD FR-5), and account/profile access.

## 2. Screen Inventory

| # | Screen | Route (indicative) | Primary module doc |
|---|---|---|---|
| 1 | Sign in | `/sign-in` | `01_authentication.md` |
| 2 | Home | `/home` | `02_home.md` |
| 3 | Project list | `/projects` | `03_projects.md` |
| 4 | Project settings | `/projects/:id/settings` | `03_projects.md` |
| 5 | Issue detail (panel or full page) | `/projects/:id/issues/:issueKey` | `04_issues.md` |
| 6 | Board | `/projects/:id/board` | `05_board.md` |
| 7 | Backlog | `/projects/:id/backlog` | `06_backlog.md` |
| 8 | Sprint planning / active sprint header | within Backlog & Board | `07_sprint.md` |
| 9 | Issue comments (panel section) | within Issue detail | `08_comments.md` |
| 10 | Attachments (panel section) | within Issue detail | `09_attachments.md` |
| 11 | Notifications panel | top-bar dropdown + `/notifications` | `10_notifications.md` |
| 12 | Reports | `/projects/:id/reports` | `11_reports.md` |
| 12b | Delivery — throughput, cycle time and status rollup across every active project, for everyone; sidebar "Delivery" after Dashboards; `/reports` redirects here (ADR-0092) | `/reports/delivery` | `11_reports.md` BR-10 |
| 13 | Global search results | top-bar overlay + `/search` | `12_search.md` |
| 14 | Admin — org settings | `/admin` | `13_admin.md` |
| 15 | Admin — user management | `/admin/users` | `14_user_management.md` |
| 16 | Roles (role pickers embedded in Project Settings & Admin, no standalone screen) | n/a | `15_roles.md` |
| 17 | Profile & notification preferences | `/profile` | `16_profile.md` |

## 3. Core Interaction Patterns (apply across screens)

- **Issue detail** opens as a slide-over panel from Board/Backlog list rows
  (keeps board context visible per Apple-style continuity — no full page
  navigation just to check one issue), with a "expand to full page" escape
  hatch for deep work/permalinks.
- **Board columns** (`TODO / IN_PROGRESS / IN_REVIEW / DONE`) support
  drag-and-drop with the fractional `rank` reordering (ADR-0009) from
  `docs/04_API/openapi.yaml` `PATCH /issues/{id}/rank`, animated per
  `01_UI_Design_Principles.md §4`.
- **Inline row edit** (04_issues BR-21): on every issue table — the project
  Issues page, the Backlog's rows and the cross-project `/issues` table —
  Status, Priority, Assignee and Due are buttons that open the issue page's
  own menus, for rows the caller may edit (decided by the server, per row).
  Optimistic, rolled back with a toast; the row stays put until the next
  read; on the Backlog a press on a cell never starts a drag (FILT-15).
- **Destructive actions** (delete issue, remove member, close sprint) use
  the toast+Undo pattern from `01_UI_Design_Principles.md §5`, never a
  blocking native `confirm()` dialog.
- **Empty states** (no projects yet, empty backlog) are designed
  deliberately — a short explanation + single clear primary action — not a
  blank screen.

## 4. Component Inventory (mapped to shadcn/ui primitives)

| UI Need | shadcn/ui primitive |
|---|---|
| Buttons, icon buttons | `button` |
| Issue/project forms | `form` + `input`/`textarea`/`select` (React Hook Form + Zod resolver) |
| Issue detail panel | `sheet` |
| Confirmation-free destructive actions | `sonner` (toast) with an Undo action button |
| Board columns / drag containers | `card` inside a custom drag layer (Framer Motion + `@dnd-kit` or equivalent, decided in Phase 3) |
| Notifications dropdown | `dropdown-menu` |
| Global search overlay | `command` (command-palette style, consistent with Apple's spotlight-like feel) |
| Role/status pickers | `select` / `combobox` |
| Adding or choosing a person from the organization | `PersonPicker` / `LazyPersonPicker` (`features/people/components`, ADR-0101): combobox + listbox over `GET /people`, people listed on open, server search, single or multiple, disabled rows with a reason. Used by project Add a member and admin Teams. Pickers over a project's own members (assignee, reporter, automations) stay menus. |
| Avatars | `avatar` |
| Data tables (admin user list, reports) | `table` |

## 5. Theming Tokens

Token values, light and dark, are in [DESIGN.md](../../DESIGN.md). The brand
blue is `#2F7EDA`; the Apple blue placeholder is gone.

## 6. Open Items Before Phase 3

- Confirm the accent/brand color (placeholder above).
- Confirm rich text vs. Markdown editor component for issue
  description/comments (affects both this doc and `03_Database` §6).
