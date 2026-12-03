# 03 — Command palette (⌘K) · design brief

**Job:** find or do anything in 2 keystrokes. It's opened from the top-bar search pill or ⌘K, over any screen. The search route (`/search`) shares the same results logic.

**References:** Linear / Raycast / ClickUp ⌘K for speed and a preview pane; Google for calm white surfaces.

**Decisions (follow the Home v14 locked rules):**
- **Overlay and shell:** dark scrim rgba(11,13,18,0.32) with a 2 px blur over Home v14. The palette is 880 px wide and centred about 96 px from the top, white, radius 16, border #E8EAED, shadow 0 24px 64px rgba(16,24,40,.18).
- **Input row:** 56 px, search icon, 16 px text, query "login", blue caret, "Esc" key chip on the right.
- **Scope chips:** All (active) · Issues 4 · Projects 2 · People 2 · Actions 3, with Tab cycling between them.
- **Left pane, results (520 px):** caption headers ISSUES / PROJECTS / PEOPLE / ACTIONS. Rows are 44 px, and the match is highlighted on a #FFF3BF background. The selected row is tinted #EAF3FD with a ↵ key chip.
- **Right pane, preview (360 px):** the selected issue's key, title, status, assignee, priority, sprint, due date and a 2-line description, plus "Open ↵" and "Open in new tab ⌘↵".
- **Footer:** key hints ↑↓ navigate · ↵ open · ⌘↵ new tab · Tab switch scope.
- **Extra states to draw:** empty query (Recent + Quick actions) and no results.
