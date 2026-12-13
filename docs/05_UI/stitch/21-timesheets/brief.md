# Screen 21 — My timesheet
Route `/timesheets` (sidebar "Timesheets", everyone; `?date=` opens another week, `?timesheet=<id>` is the approver/admin view). Source: 37_timesheets.md (LIVE, built 2026-11-13), ADR-0059, 19_time_tracking.md, shipped `src/features/timesheets` + `src/app/(app)/timesheets/page.tsx`, approved mockup `docs/05_UI/mockups/timesheets/my-timesheet-states-b.png` (floor, not ceiling). Module scheme: People & time (teal #1A9C95, tint #E6F5F4), accent on the header chip only. Visual style: the colourful Reports v3 look (`ca98072c…`).
Shell copied from Reports v3, without project tabs (top-level page like Dashboards 17).

## Real rules used (differs from the prompt pack where noted)
- **No running timer.** It is Screen 2, out of scope (§5.6); the top bar keeps its normal search / + Create / bell / avatar. The pack's "▶ Atlas Web App · ATL-142 · 00:42:18" pill and the mockup's timer are dropped.
- **No Leave or Holiday columns.** HR (HROne) is not connected in production (TS-7), so leave and holidays are ignored and the HR note shows on **every** owner artboard (BR-14): "Leave & holidays aren't synced from HR (HROne). Expected hours are calculated for a full working week (5 days)." + "Integrate HR →", which opens a "coming soon" popover, not a page. The pack's state 4 is therefore not its own state; its Thu Leave / Fri Holiday tints are dropped.
- **No clients.** No client picker exists (Clients admin is TS-5) and "client required" is not enforced (BR-24, ADR-0059 Q14). Work-item sub-lines are "Platform" (issue) or "Activity · Platform" / "Activity". The pack's "Client is required → Go to row" problem is dropped.
- **No future days** (BR-6): on Tue Nov 17 only Mon 16 and Tue 17 take hours; Wed–Sun show "—" and are not editable. So the pack's 25h 30m mid-week sheet cannot exist this week. No today-column tint (not in doc or code).
- **Approvers are resolved at submit** (BR-29): a DRAFT shows "Approvers · Chosen when you submit", never names. Default relation is REPORTING only → one approver, Arin's manager Rohit Mehra (pack listed Rohit + Priya). Deadline shows only in Draft/Returned.
- Expected = 5 × 8h = 40h (org working day 480 min). Overtime = a day over 8h, flag only (BR-15); header reads "Mon 16 Nov (8h 30m)" in coral. Summary: Logged / expected + %, Billable, Non-billable (BR-16). **No money anywhere** (BR-12).
- Cells: one compact duration input ("0:00" placeholder) accepting 1:30, 1.5, 1h 30m, 90m; bare number = hours (BR-5). This is the shipped grid and overrides the locked "Hours + Minutes inputs" rule for this one screen (flagged). Autosave per cell. Note marker = small blue corner triangle; required-note missing = coral ring + icon (BR-9). A cell with several logs shows a stack icon and an explainer popover (BR-8, TS-18).
- Row menu (BR-18/19): Pin as recurring / Unpin (recurring), Edit, Duplicate, Move up, Move down, Remove. Billable marker toggles only when the policy allows (BR-11; on by default).
- Footer: + Add row ▾ (Issue / Activity), Copy last week, Manage recurring, View approval history (non-Draft), autosave text ("Saving…" / "Autosaved just now ✓" / "Couldn't save"), primary "Submit timesheet" (or "Resubmit", or disabled "Edit timesheet").
- Status chips: Draft (amber), Submitted (blue), Returned (coral), Approved / "Approved automatically" (green), separate Locked chip (umber), "Submitted late" outline chip when late.
- Grid is not paginated (one person's week, as shipped); header row `# · WORK ITEM · (billable) · MON 16 NOV … SUN 22 NOV · TOTAL`, footer row "Total (N items)" with day totals.

## Sample data (viewer Arin Yadav unless stated; today Tue Nov 17 2026)
Week Mon 16 – Sun 22 Nov 2026 (Draft). Deadline "Mon, 23 Nov, 11:00 (due in 6 days)". Assumes the org's seeded activity "Hiring & interviews" is set to note-required (the flag exists; editing the catalogue is TS-5).
1. PL-142 SSO redirect loops on Safari · Platform · Billable — Mon 4h, Tue 3h 30m = **7h 30m**
2. PL-145 Rate-limit public API tokens · Platform · Billable — Mon 3h, Tue 2h = **5h**
3. Daily stand-up · Activity · pinned · Non-billable — Mon 30m, Tue 30m = **1h**
4. Planning & grooming · Activity · Platform · pinned · Non-billable — Mon 1h = **1h**
5. Hiring & interviews · Activity · Non-billable — Tue 1h, note missing (coral flag) = **1h**
Day totals Mon **8h 30m** (overtime), Tue **7h**, Wed–Sun —. Week **15h 30m** / 40h = **39%**. Billable **12h 30m** (rows 1–2, Arin's override) + Non-billable **3h** = 15h 30m.
Previous week Mon 9 – Sun 15 Nov: 40h, all weekdays 8h. PL-131 Rotate IdP signing keys 14h (4/4/3/3/—); PL-142 12h 30m (3/3/3h 30m/1/2); PL-120 Migrate sessions to Redis 10h (—/—/1/3h 30m/5h 30m); Daily stand-up 2h 30m (30m × 5); Planning & grooming 1h (Mon, Tue 30m). Billable 36h 30m + Non-billable 3h 30m = 40h, 100%. History: submitted Mon 16 Nov 09:12 → Rohit returned PL-120 at 10:00 ("Fri 5h 30m — add a note on what was migrated"; comment "One line needs detail, the rest is fine.") → resubmitted 10:40 (on time) → approved and auto-locked Tue 17 Nov 10:24.

## States
- 21 — Draft, current week (main) with the row ⋮ menu open on Daily stand-up (Unpin (recurring) highlighted). Approvers "Chosen when you submit"; Submit enabled.
- 21b — Submit blocked: right panel "Can't submit timesheet" with one problem card "Missing required note — Hiring & interviews, Tue 17 Nov · Go to cell"; footer button "Fix issues to submit" disabled; the cell ring is visible beside the panel.
- 21c — Returned (week Nov 9–15, Mon 16 10:00): coral banner "Returned for changes" + Rohit's comment; PL-120 row amber-tinted with "Returned: Fri 5h 30m — add a note…", only it editable; deadline "Mon, 16 Nov, 11:00 (due in 1 hour)"; footer has no Add row / Copy last week; "Resubmit".
- 21d — Approved & Locked (Nov 9–15): green Approved + umber Locked chips; "Rohit Mehra · Approved · Tue 17 Nov, 10:24"; read-only grid (PL-120 Fri shows a note marker); "View approval history"; disabled "Edit timesheet" with tooltip "This week is locked — an admin can unlock it".
- 21e — Submitted (Nov 9–15, round 2, Mon 16 10:40): blue Submitted chip, "Rohit Mehra · Waiting", read-only, disabled "Edit timesheet" ("Waiting for approval").
- 21f — Empty week (viewer Sarah Chen, no recurring rows): "Nothing logged this week yet" + Add issue / Add activity / Copy last week; Logged "— / 40h expected", 0%.
- 21g — Add an activity dialog: search, Favourites (Daily stand-up ★ gold), Recent (Planning & grooming, Hiring & interviews · "note required"), then categories Meetings (Internal meeting, Daily stand-up, Planning & grooming, Retrospective, 1:1) and Internal (Preparation, Documentation & drafting, Research, Support & on-call) scrolling inside. 21g2 — its second step: "Planning & grooming — tag a project if it was for one (optional)", Project select = Platform, Back / Add row.
- 21h — Approver view `?timesheet=` (viewer Rohit Mehra, Arin's Nov 9–15 round 1): title "Arin Yadav's timesheet", breadcrumb "Timesheets / Review", row checkboxes with PL-120 ticked, footer "View approval history", "Return 1 line", primary "Approve".
- 21i — Org-admin view of a locked week (viewer Arin, Rahul Mehta's Nov 9–15, approved by Rohit Mon 16 Nov 14:02; PL-145 24h + PL-139 12h billable = 36h, Daily stand-up 2h 30m + Planning & grooming 1h 30m = 4h, total 40h) with the "Unlock this week?" dialog: required reason "Hours for Fri were logged to the wrong issue", Cancel / Unlock. Owner never sees Unlock.

## v3 visual direction
- KPI strip of 3 tiles (duotone 40px icon tiles, same facts as BR-16, nothing new): Logged **15h 30m** / 40h with a blue progress pill and "39%" (coral fill and pill only above 100%) · Billable **12h 30m** (green #40C057 tile) · Non-billable **3h** (orange #F76707 tile). HR note sits above the strip as a slim blue info row.
- Info row under the week controls: Approvers block | Deadline block (amber "due in 6 days", coral when overdue).
- Grid card white, 14px, 1px #E8EAED. Issue rows: blue #2F7EDA type tile + mono key; activity rows: category glyph on a 12% orange tile. Overtime column coral 7% tint; weekend columns muted; future cells plain "—".
- Week control: ‹ › pill pair + "Mon, 16 Nov – Sun, 22 Nov 2026 ▾" pill + "This week" pill (disabled on the current week). Primary button uses the blue gradient; panels and menus are white 16px popovers.

## Motion spec (for the build; Stitch is static)
- First paint: KPI tiles and grid card fade+rise 8px, staggered 60ms; progress fill grows 500ms ease-out.
- Cell edit: focus ring 150ms; on save the row total, day total and KPI numbers count up only because their value changed; autosave text crossfades Saving… → Autosaved ✓.
- Submit blocked: panel slides in from the right 200ms; "Go to cell" smooth-scrolls and focuses the cell; "Go to row" tints the row blue and fades it out over 2.5s.
- Menus and dialogs scale from 98% + fade 150ms. Status chip change crossfades 200ms.
- `prefers-reduced-motion`: no slide, grow or count; instant render.
