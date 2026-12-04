# Screen 15 — Calendar (project month/week)
Route `/projects/:id/calendar` (tab after Timeline). Source: 29_calendar.md, ADR-0048. Module scheme: Plan (violet #7A5CD6, tint #F1EDFB).
Shell copied from Timeline v4 (`86ed3264…`) so header, tabs and filter bar match.

## Real rules used (differs from the prompt pack where noted)
- Only issues with a due date are drawn; due-only = one-day bar (BR-1/2). No due date → Unscheduled **sidebar beside the grid** (not below), each row with grip + keyboard date input (UI §5).
- One bar per issue; across a week boundary = one segment per week row with a continuation arrow (BR-3). Overlaps take distinct lanes (BR-4).
- Month cap 12 bars per day, week cap 30; rows grow to fit; beyond the cap "+N more" opens the day in full (BR-5). The prompt pack's "+3 more" on a normal day is wrong — overflow only appears past 12.
- **Bars are tinted pills with a 3px leading status accent and dark text** — never saturated blocks with white text (BR-15). Only HIGHEST/HIGH carry a priority dot.
- Rolled-up epics (no own dates) are NOT drawn; epics with own dates are (BR-13).
- Opens on the whole project's open work: filter bar shows a removable chip "Open (not done)" (BR-16). So Done bars do not appear by default (prompt pack's struck-through Done bars only show with the chip cleared).
- Monday-first weeks, UTC days (BR-10/11). Truncation notice past 500 events (BR-12). Drag moves the whole span, no resize (BR-6); drop from panel sets due date only (BR-7). Click opens issue; drag never does (BR-14).

## Sample data (consistent with 10–14)
Today **Tue Nov 17 2026**. Month grid Mon Oct 26 – Sun Dec 6 (6 rows).
- PL-142 SSO redirect loops on Safari — Nov 4–12, In Progress, Highest (coral dot), overdue → segments in rows Nov 2–8 and Nov 9–15.
- PL-120 Migrate sessions to Redis (epic, own dates) — Nov 3–20, In Progress → segments in three rows.
- PL-131 Rotate IdP signing keys — Nov 10–14, In Review.
- PL-145 Rate-limit public API tokens — Nov 16–18, In Progress.
- PL-150 Audit log export to CSV — Nov 19–22, To do.
- PL-139 Rate limiter counts OPTIONS — Nov 24–30, To do.
- PL-133 Webhook retries exceed backoff — Nov 26–Dec 5, To do, High (amber dot) → segments in two rows.
- PL-157 Safari logout clears session — due Nov 28 only (one-day), To do.
- Not drawn: SSO revamp (rolled-up epic), PL-151 (Done, hidden by "Open (not done)").
- Unscheduled 12: show PL-154, PL-155, PL-160, PL-162 + "View all 12 →".

## States
- 15 — Month (main).
- 15b — Week view (Nov 16–22): time-less day columns, stacked bars.
- 15c — Drag from Unscheduled: PL-154 being dragged onto Thu Nov 19, cell highlighted violet tint, plus a crowded Wed Nov 25 showing 12 bars + "+3 more" with its day popover open (BR-5 overflow).
