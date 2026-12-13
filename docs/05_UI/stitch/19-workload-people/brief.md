# Screen 19 — Workload people & projects detail
Routes `/workload/people?teamId=&person=` and `/workload/projects?teamId=` (reached only from 18's "View all" / person links). Source: 21_workload.md v2.0 §5 (detail routes, BR-9/10/11/16), ADR-0034, ADR-0035, ADR-0032, backlog UI-8. Module scheme: People & time (teal #1A9C95 accent on the header chip only). Visual style: colourful Reports v3 look (`ca98072c…`). Band colours exactly as 18 (Overloaded #E8706E · Balanced #2F7EDA · Has room #40C057 · No open work #C9CDD3).
Shell copied from Reports v3 (`ca98072c…`), then from 18 once 18 is approved. Viewer: Rohit Mehra.

## Real rules used (differs from the prompt pack where noted)
- **Detail routes, not anchors**; `?teamId` rides on every link. Header: "‹ Workload" back link (to `/workload?teamId=…`), title **"All people"** / **"Project balance"**, subtitle, and team label "Platform squad · 5 people". **No team picker here** — switching team happens on 18 (prompt pack title "People · Engineering").
- **No heat grid on this route.** The people × weeks grid is the By week toggle on 18, fixed at 4 weeks + Overdue/Later/Unscheduled (ADR-0035 §3). Prompt pack's 8-week heat grid, warm-grey→teal ramp, per-person "40h/wk", **role** and hatched **leave** weeks all dropped: no role field on User, capacity is org-wide, leave/part-time is WL-1.
- People: every direct member, **grouped by band** under headings Overloaded → Balanced → Has room → No open work, each with a count; status shown by label **and** colour; groups collapsible; no actions on group headers; bounded 25/page footer per locked rule. Within a group: most remaining first, ties by name (BR-10). Search pill "Search team members…".
- Person row: chevron, avatar, name, band dot, weeks queued (bold) over "remaining · N issues" (or "no open work"). **No load bar** — that is the chart's job on 18.
- Drill-in (BR-11): expanding loads that person's open issues — header row **KEY · TITLE · PROJECT · STATUS · PRIORITY · REMAINING**, most remaining first, capped at 50; unestimated shows "no est."; key links to the issue page (11), where it can be reassigned. Prompt pack's estimate/due columns and per-project mini stacked bar dropped. `?person=` opens and scrolls to the row, outlined blue.
- Projects: **every** project the team has open work in, ranked by **remaining** (not "committed hours"); row = name + key (links to project issues, 06), remaining, bar segmented by person in band colours (tooltip name + hours), "N people · N issues", "~N wk per person" with the note "even split among people already on it — a spread, not a forecast" (BR-16). Unestimated-only project still listed (AC 20). Search appears only past 5 projects; none here.
- Read-only throughout. A `teamId` outside the caller's scope or org → 404 (screen 28), never a leak (BR-9).

## Sample data (identical to 18)
Groups (5 people, 252h, 25 open issues):
- Overloaded 2 — Priya Sharma 2.6 wk · 104h · 9 issues; Rahul Mehta 2.2 wk · 88h · 7 issues.
- Balanced 1 — Arin Yadav 1.2 wk · 48h · 6 issues.
- Has room 1 — Sarah Chen 0.3 wk · 12h · 3 issues.
- No open work 1 — Anil Kumar — · no open work.
Priya expanded (`?person=priya`), 9 rows = PL 64h + BA 40h = 104h:
| Key | Title | Project | Status | Priority | Remaining |
|---|---|---|---|---|---|
| PL-133 | Webhook retries exceed backoff | PL | To do | High | 24h |
| PL-139 | Rate limiter counts OPTIONS | PL | To do | Medium | 16h |
| BA-77 | Invoice totals rounded twice | BA | In progress | High | 16h |
| PL-145 | Rate-limit public API tokens | PL | In progress | Medium | 12h |
| PL-150 | Audit log export to CSV | PL | To do | Medium | 12h |
| BA-81 | Proration on plan downgrade | BA | In review | Medium | 12h |
| BA-84 | Retry failed card charges | BA | To do | Low | 12h |
| PL-160 | SSO error page copy | PL | To do | Low | no est. |
| BA-88 | Currency code on receipts | BA | To do | Low | no est. |
PL 24+16+12+12 = 64h; BA 16+12+12 = 40h; 2 unestimated (matches 18).
Projects route, 5 projects, sum 252h / 25 issues: Platform PL 146h · 3 people · 12 issues · ~1.2 wk; Billing API BA 40h · 1 · 4 · ~1.0; Mobile App MA 34h · 2 · 4 · ~0.4; Design System DS 32h · 2 · 4 · ~0.4; Analytics AN — · 1 · 1 · ~0 (one unestimated issue, Arin). Segments as in 18. Footer "Showing 1–5 of 5".

## States
- 19 — All people, Priya expanded and scrolled into view.
- 19b — Project balance route (`/workload/projects`), full ranked list.
- 19c — Platform QA pod (`?teamId=` of a 0-member team): empty card "This team has no members yet — Add people to the team in Admin → Teams and their load will appear here."
- 19d — Anil Kumar expanded: drill-in body "No open issues."

## Motion spec (for the build; Stitch is static)
- Enter: cards fade + rise 8px, 60ms stagger; project bar segments fill left→right 400ms, ease-out cubic-bezier(.2,.8,.2,1).
- Expand/collapse a person or group: height animates 200ms; drill-in rows fade in 150ms once loaded (one-line "Loading issues…" meanwhile).
- `?person=` deep link: smooth scroll to the row, outline pulses once (600ms).
- Hover: row tint; segment tooltip, other segments dim to 60%. `prefers-reduced-motion`: instant expand, jump scroll, no pulse.
