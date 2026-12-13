# Screen 28 — System states kit
Routes: `(app)/not-found.tsx`, `(app)/error.tsx`, route `loading.tsx` files, the global toaster, plus empty and read-only states from their modules. Source: 01_UI_Design_Principles.md (§2, §5, EmptyState, "Where cards stop"), 02_Screens_and_Information_Architecture.md, 15_roles.md, 05_board.md BR-5 / AC, 03_projects.md BR-4, shipped copy in `src/`. Module scheme: Overview (Eagle Blue #2F7EDA, tint #EAF2FC) on the header chip only. Visual style: the colourful Reports v3 look (`ca98072c…`).
Every artboard sits inside the normal shell (64px rail, top bar with pill search), copied from Reports v3.

## Real rules used (differs from the prompt pack where noted)
- **404 is also the "no access" page.** Another org's resource is 404, never 403 (F-1), and `/admin/*` for a non-admin renders not-found. So the copy never says "you don't have access". Shipped copy: "Not found" / "This page doesn't exist, or the item was deleted." / "Back to home". Prompt pack's "This page flew away" and a body search box dropped (search is already in the top bar).
- **Error boundary** (shipped): "Something went wrong" / "An unexpected error occurred. Your data is safe — try again, and if this keeps happening, tell an admin." / "Try again". **No technical details, no request id** — nothing records or exposes one (prompt pack had both).
- **Empty state = icon, one-sentence title, one line of what will fill it, at most one action** (EmptyState primitive). Icon in a 56px tinted rounded square (shipped), not a 64px circle. Copy is the shipped copy; screens already approved (03c, 04c, 05c, 17e) are the reference.
- **Toasts are light, bottom-right, with a close button** (shipped Toaster `bottom-right`, rich colours). Prompt pack's dark bottom-centre pills dropped. Undo appears only where shipped (archive/restore project); board moves have no Undo today.
- Conflict copy is the real OCC message, without a Reload button (none exists): "This issue was changed by someone else — refresh and try the status change again."
- **Read-only (VIEWER):** sees board, backlog, issues and reports; cannot create, edit, move or comment (15_roles). Drag is disabled and explained by a tooltip (05_board AC). The prompt pack's banner "You have view access to Platform" is **not** in any doc or the code — replaced by a quiet "View only" role pill in the page header + the tooltip (proposed copy, flagged).
- **No dark-mode artboard.** "Light theme only for now" is locked; Design Principles §2 makes dark mode optional and later. Prompt pack item 7 dropped.
- Skeletons mirror the real layouts (tables keep their header row); lists inside them show a bounded number of rows.

## Sample data (today Tue Nov 17 2026, project Platform PL)
- 404 from a link to a deleted issue (PL-999); error boundary thrown on Platform's Reports tab — rail and top bar stay (they are outside the `(app)` boundary), the project header does not.
- Empty states (6 cards, one grid, equal heights):
  1. "No projects yet" — "Create your first project to start organizing work into issues, sprints, and boards." — + Create project.
  2. Backlog — "The backlog is empty — new issues land here until they're scheduled." — + Create issue.
  3. "All caught up" — "No notifications have been received yet." — no action.
  4. "No cards yet" — "Add a card to pin a count, a breakdown, or a list of issues." — Add card.
  5. Search — "No results for "webhok"." — helper "Type at least 2 characters to search." — no action.
  6. Issues — "Nothing matches this filter" — "Try widening the filter, or clear it to see everything." — no button (shipped).
- Toasts (stacked bottom-right, newest on top): success "Project archived" · Undo; warning "3 updated · 1 unchanged · 1 couldn't be changed" with "PL-139: …" (stays 10 s); error (OCC copy above); info "Some assignment notifications were skipped to avoid flooding inboxes."
- Read-only: Rohit Mehra, Viewer on Platform (as on 22) (a Viewer can still be an assignee, 04_issues BR-3), Board Sprint 24 (same cards as 07: PL-142, PL-145, PL-131…), tooltip "View only — ask a project lead for Member access to move issues."

## States
- 28 — 404 inside the shell: abstract soft-blue rounded shapes (no characters) above the copy, "Back to home" pill.
- 28b — Error boundary inside the shell: coral-tinted icon tile, copy, "Try again" pill; rail and top bar intact.
- 28c — Empty states set: the six cards above in a 3×2 grid.
- 28d — Loading skeletons: KPI strip (4 tiles), table (header row + 8 rows), board (4 columns × 3 cards), chart card (title + bars) — rounded pills.
- 28e — Toasts: the four toasts over the Issues workspace (13), page not dimmed.
- 28f — Read-only Board for a Viewer: no grips, no "+ Create issue", "View only" pill in header, tooltip shown in free space under the In Review column (on the dragged card PL-134) so it covers no other card.

## v3 visual direction
- Illustrations are flat rounded shapes in the palette (#2F7EDA, #6AA5EB, #EAF2FC) only; no characters, no gradients outside functional blue.
- Empty-state icon tiles take one palette colour each (blue, orange, violet, green, pink, teal) at 12% tint; titles #0B0D12, help #5F6672.
- Toasts: white 14px cards, 1px #E8EAED, 3px leading status accent (green / amber / coral / blue) + icon; Undo is a text button in blue.
- Skeleton pills #F1F3F5 with a lighter #F8F9FA sheen; same card frames and radii as the real screens.

## Motion spec (for the build; Stitch is static)
- 404 / error / empty: content fades+rises 8px 200ms; illustration shapes drift in 300ms, staggered 40ms.
- Skeleton sheen sweeps left→right every 1.2 s; real content cross-fades in 150ms, no layout shift.
- Toasts slide in from the right 200ms, stack with a 150ms spring, auto-dismiss (success 4 s shipped default, warning 10 s; §5 asks ~6–8 s when a toast carries Undo — use 8 s there); hover pauses the timer.
- Viewer drag attempt: the card does not lift (no grab cursor); tooltip appears after 150ms.
- `prefers-reduced-motion`: static skeletons, toasts fade only, no drift or nudge.
