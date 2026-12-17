# Screen 29 — Timesheet approvals and team timesheets

Routes `/timesheets/approvals` (Waiting, `?view=decided` for Decided) and `/timesheets/team` (`?period=YYYY-MM-DD&team=<id>&status=…&q=…`), as tabs of the Timesheets page next to My timesheet (`/timesheets`, Stitch 21). Admin → Users (`/admin/users`, Stitch 24b) gains the grant control (29g). Source: `docs/02_Modules/38_timesheet_approvals.md` (spec 2026-12-17), ADR-0083 (Proposed), 37_timesheets BR-3, BR-12, BR-24–BR-35, ADR-0059 §6.3–§6.4, ADR-0067 §5 (shared approval predicate, bulk approve), 14_user_management BR-10–BR-13. Module scheme: People & time (teal #1A9C95, tint #E6F5F4), accent on the header chip only. Visual style: the colourful Reports v3 look; shell, header and KPI tiles copied from Stitch 21 / 21h; the Users table from Stitch 24b.

## Real rules used
- **Seeing is not deciding** (38 BR-2). Only Approvals rows carry checkboxes and Approve; the Team page is read-only and has no Approve, Return, Remind or Export button anywhere.
- **Approvers come from the policy** (37 BR-29/30): the default relation is REPORTING only, so every sample row's "My part" reads **Reporting manager**. A team with no manager (Design, 24e) falls back to an org admin, so Design members' weeks are **not** in Rohit's inbox.
- **Return is one week at a time** (38 BR-12), from the week (21h). The inbox has bulk **approve** only. The Return dialog (29c) has one reason per line (required, ≤ 500) and an optional overall comment (≤ 1000) — the fields the API takes.
- **Late** = submitted after the deadline (Mon 11:00 after the week, 37 BR-3). **Resubmitted** = round > 1. **Overdue** (Team) = deadline passed and the week is Not started, Draft or Returned.
- **No money** (37 BR-12), **no reminders** (TS-8), **no export** (TS-21), **no timer** (TS-10). Hours only, in the shipped format (`40h`, `12h 30m`, `8:30` in day cells).
- **Lists scale** (locked rule 1): Approvals groups by week, each group bounded at 25 rows with a footer; Team shows 25 people per page with a pager and 10/25/50/100.
- **Summary tiles** on Team count the whole scope for the week, not the page (38 BR-18): Not submitted + Waiting + Returned + Approved = People.
- **The viewer is never in their own Team list** (38 BR-14).
- **`VIEW_TIME_REPORTS`** (29g/29h): granted only to active Members; Admins already hold it, so their ⋯ has no such item and they get no chip (14 BR-11). The chip is teal (People & time).
- Status chips as Stitch 21: Draft amber, Submitted blue, Returned coral, Approved green (and "Approved automatically"), Locked umber, plus Not started grey, Late and Overdue as coral outline chips, Resubmitted as a blue outline chip.

## Sample data (today Tue 17 Nov 2026, 09:30; viewer Rohit Mehra unless stated)
Roster as QUALITY_BAR (org admins Arin, Priya, Rahul; Rohit is a Member). Teams as Stitch 24e: Rohit manages **Product & Design** (22 people), whose sub-team **Design** (9 people) has no manager. Rohit sees 22 + 9 − himself = **30 people**. Policy: REPORTING only, weekly Mon–Sun, deadline Mon 11:00, 40h expected (5 × 8h). The Nov 9–15 history matches Stitch 21 (Arin returned Mon 16 10:00, resubmitted 10:40; Rahul approved by Rohit Mon 16 14:02 and locked).

**Approvals — Waiting (4)** (KPI: Waiting for me **4** · Late **2** · Resubmitted **1**)
- Group "Mon 9 – Sun 15 Nov 2026 · 3 waiting":
  - Arin Yadav · Product & Design · **40h** / 40h · billable **36h 30m** · Reporting manager · Mon 16 Nov, 10:40 · *Resubmitted*
  - Dev Malhotra · Product & Design · **42h 30m** / 40h · billable **40h** · Reporting manager · Mon 16 Nov, 14:20 · *Late*
  - Kavya Iyer · Product & Design · **38h** / 40h · billable **30h** · Reporting manager · Mon 16 Nov, 09:05
- Group "Mon 2 – Sun 8 Nov 2026 · 1 waiting":
  - Ananya Reddy · Product & Design · **36h** / 40h · billable **28h 30m** · Reporting manager · Mon 9 Nov, 16:45 · *Late*
- In 29, Dev and Kavya are ticked: bar "2 selected · Clear · Approve selected (2)".

**Approvals — Decided** (newest decision first; "Showing 1–25 of 64")
| Person | Week | Logged / expected | My decision | Decided | Status now |
|---|---|---|---|---|---|
| Rahul Mehta | 9–15 Nov | 40h / 40h | Approved | Mon 16 Nov, 14:02 | Approved · Locked |
| Arin Yadav | 9–15 Nov | 40h / 40h | Returned 1 line | Mon 16 Nov, 10:00 | Submitted (round 2) |
| Rahul Mehta | 2–8 Nov | 40h / 40h | Approved | Mon 9 Nov, 15:10 | Approved · Locked |
| Arin Yadav | 2–8 Nov | 40h / 40h | Approved | Mon 9 Nov, 11:35 | Approved · Locked |
| Dev Malhotra | 2–8 Nov | 41h / 40h | Approved | Mon 9 Nov, 11:32 | Approved · Locked |
| Kavya Iyer | 2–8 Nov | 40h / 40h | Approved | Mon 9 Nov, 11:30 | Approved · Locked |

**Return lines (29c)** — over 21h (Arin's 9–15 Nov, round 1, PL-120 ticked): "Return 1 line to Arin Yadav"; line card "PL-120 Migrate sessions to Redis · 10h (Wed 1:00, Thu 3:30, Fri 5:30)"; reason "Fri 5h 30m — add a note on what was migrated"; comment "One line needs detail, the rest is fine."; helper "Arin can change only the returned lines, then resubmits."; Cancel / **Return 1 line** (coral).

**Approve confirmation (29b)** — over 29: "Approve 2 timesheets?" · "Dev Malhotra · Mon 9 – Sun 15 Nov · 42h 30m · Late" and "Kavya Iyer · Mon 9 – Sun 15 Nov · 38h"; helper "Each week is approved on its own. If one changed since you loaded this page, it's skipped and stays in your list."; Cancel / **Approve 2**.

**Team (29d)** — week Mon 9 – Sun 15 Nov 2026 (deadline Mon 16 Nov 11:00, passed), picker "Product & Design · includes Design". Tiles: People **30** · Not submitted **5** (5 overdue) · Waiting for approval **5** · Returned **1** · Approved **19** (5 + 5 + 1 + 19 = 30). Table, first 12 of 30 by name ("Showing 1–25 of 30", pages 1 2):
| Person | Team | Status | Mon | Tue | Wed | Thu | Fri | Sat | Sun | Logged / expected |
|---|---|---|---|---|---|---|---|---|---|---|
| Aarav Shah | Design | Approved | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
| Aditi Rao | Product & Design | Not started · Overdue | — | — | — | — | — | — | — | 0h / 40h |
| Ananya Reddy | Product & Design | Draft · Overdue | 8:00 | 8:00 | 8:00 | — | — | — | — | 24h / 40h |
| Arin Yadav | Product & Design | Submitted · Resubmitted | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
| Dev Malhotra | Product & Design | Submitted · Late | 9:00 | 9:00 | 8:30 | 8:00 | 8:00 | — | — | 42h 30m / 40h |
| Diya Menon | Design | Submitted | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
| Ishaan Kapoor | Design | Returned · Overdue | 8:00 | 8:00 | 8:00 | 8:00 | 6:00 | — | — | 38h / 40h |
| Kabir Sethi | Product & Design | Approved | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
| Kavya Iyer | Product & Design | Submitted | 8:00 | 8:00 | 8:00 | 8:00 | 6:00 | — | — | 38h / 40h |
| Meera Nair | Design | Approved · Locked | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
| Neha Kapoor | Product & Design | Not started · Overdue | — | — | — | — | — | — | — | 0h / 40h |
| Rahul Mehta | Product & Design | Approved · Locked | 8:00 | 8:00 | 8:00 | 8:00 | 8:00 | — | — | 40h / 40h |
Over-8h days (Dev Mon/Tue/Wed) are coral; a row's logged total over expected is coral. "Not started" rows show "No timesheet yet" on hover and do not open.

**Team, org-wide (29h)** — viewer Pooja Shah (HR, Member, granted `VIEW_TIME_REPORTS`), same week, picker "Everyone". Tiles: People **496** · Not submitted **41** (41 overdue) · Waiting **37** · Returned **6** · Approved **412** (41 + 37 + 6 + 412 = 496). Rows from several teams (Billing API, Customer Success, Design, Engineering, Mobile App…), "Showing 1–25 of 496", pages 1 2 3 … 20. Her tabs: My timesheet · Team (no Approvals: she holds no slot).

**Admin → Users with the grant (29g)** — viewer Arin (admin), 24b's data (All 512 · Active 497 · Deactivated 15 · Admins 3). Pooja Shah (pooja.shah@atlasworks.com, Member, Active, Today) shows a teal **Time reports** chip after "Member". The ⋯ menu is open on Sarah Chen's row: Make admin · ☐ **Can view time reports** (helper line "See everyone's timesheets, read-only") · Deactivate. The Role filter's open list is not shown (its options: All, Admin, Member, Time reports).

## States
- 29 — Approvals, Waiting (main), two rows ticked, selection bar visible.
- 29b — Approve confirmation dialog over 29.
- 29c — Return lines dialog over 21h (fills the gap 21h left; replaces the undrawn dialog of module 16).
- 29d — Team, manager view (Rohit), week Nov 9–15.
- 29e — Approvals empty (viewer Anil Kumar, manager of Billing API): KPI tiles 0 · 0 · 0, block "You're all caught up — nothing is waiting for your approval." + "See what you decided →". A Team page whose filters match nobody reuses this block ("No one matches these filters" + Clear filters).
- 29f — Approvals, Decided.
- 29g — Admin → Users with the grant control and chip.
- 29h — Team, org-wide (Pooja Shah).

## Motion spec (for the build; Stitch is static)
- First paint: tiles and the table card fade+rise 8px, staggered 60ms.
- Ticking a row slides the selection bar up from the card's bottom edge 160ms; unticking the last slides it away.
- After bulk approve, approved rows fade and collapse 200ms; a skipped row flashes amber once and stays.
- Tile click: the table crossfades 150ms; the active tile's border animates in.
- Week switch: the table crossfades; numbers do not count up.
- Dialogs scale from 98% + fade 150ms. `prefers-reduced-motion`: instant.
