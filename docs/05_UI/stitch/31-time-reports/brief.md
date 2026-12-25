# Screen 31 — Time reports and CSV export

Route `/timesheets/reports` (a fourth tab of the Timesheets page: My timesheet · Approvals · Team · **Reports**), query `?from=YYYY-MM-DD&to=YYYY-MM-DD&scope=me|team|everyone|person&team=<id>&person=<id>&counts=all|approved&group=person|project|activity|client`. The Team tab (`/timesheets/team`, Stitch 29d) gains **Export CSV** (31g). Source: `docs/02_Modules/36_time_reports.md` v2.0 (spec 2026-12-25), ADR-0085 (Proposed), ADR-0083 §2 (who sees whose time), 37_timesheets BR-10, BR-12–BR-16, 39_timesheet_admin (activities, categories, clients), `docs/12_Metrics/01_Metric_Definitions.md` §10 (Time reports), `docs/05_UI/03_Data_Visualisation.md`. Module scheme: People & time (teal #1A9C95, tint #E6F5F4), accent on the header chip only. Visual style: the colourful Reports v3 look; shell, header, tabs and KPI tiles copied from Stitch 29d; chart card in Stitch 16's style.

## Real rules used
- **Who sees what is ADR-0083's rule, unchanged** (36 BR-11, BR-13): everyone sees their own time; a team manager sees their teams and descendant teams; a `VIEW_TIME_REPORTS` holder (every org admin, and members granted it) sees everyone. **Being an approver adds nothing here** (36 BR-12): approval access is per week and per line, so it is not turned into a reporting grant. Out of scope → 404.
- **Read-only** (36 BR-10): no edit, approve, return or lock anywhere on Reports. A person's weeks link to the existing week view (21h), read-only unless the viewer holds a slot.
- **Counts** (36 BR-2): **All logged** (default; every live work log, any week status) or **Approved only** (logs on APPROVED weeks). Drafts count under All logged because that is what the Team tab and Home show.
- **Expected** (36 BR-7, metrics §10): the timesheet rule (37 BR-13) for every day of the period up to today, per person. HR is not connected, so leave and holidays are not taken off, and every screen that shows Expected says so under the tile (37 BR-14).
- **Billable is the stored value** on each log (37 BR-10): no re-resolution, so a later default change never alters a past report. **No money** (37 BR-12, TS-11): hours and percentages only.
- **Periods** (36 BR-1): This week · Last week · This month · Last month · Custom (≤ 366 days). The URL carries dates. The chart buckets by day up to 62 days, by week above that.
- **Group by** (36 BR-3–BR-5): Person · Project · Activity · Client. Every grouping of one period sums to the same totals; "No project" / "No client" rows carry the rest. Clicking a group row filters the page to it (a removable chip) and switches the grouping to Person; clicking a person opens their drill-down (31c).
- **Lists scale** (locked rule 1): group tables page at 25 with 10/25/50/100; a person's work items page at 25; weeks are bounded by the period (≤ 53).
- **CSV** (36 BR-15–BR-21): Summary (the table on screen, all pages) or Detailed (one row per work log), same scope, period and counts as the screen; capped at 100,000 rows (422 beyond, with "Narrow the period or scope"); UTF-8; every export is written to the audit log (`TIME_EXPORTED`) and the dialog says so.
- Hours in the shipped format (`176h`, `12h 30m`); tabular numbers.

## Sample data (today Tue 17 Nov 2026, 09:30; viewer Rohit Mehra unless stated)
Roster and teams as 29: Rohit manages **Product & Design**, whose sub-team **Design** has no manager → he sees **30 people** (himself excluded from team scopes). Policy: weekly Mon–Sun, 8h working day, 5-day week. **October 2026** has **22 working days**, so Expected = **176h per person**, **5,280h** for 30 people.

**Reports, manager (31)** — scope "Product & Design · includes Design", period **Last month · 1 – 31 Oct 2026**, Counts **All logged**, Group by **Person**.
- Tiles: **Logged 4,923h 30m** ("29 of 30 people logged time") · **Billable 1,870h** ("38% · non-billable 3,053h 30m") · **Logged vs expected 93%** ("of 5,280h expected" + caveat line) · **People 30** ("1 logged nothing").
- Chart "Logged by day" (Oct 1–31): stacked columns, billable (#2F7EDA) under non-billable (#15AABF), ~210–240h on each weekday, nothing on weekends (shown as explicit "0" gaps, not missing), dashed Expected line at **240h** on weekdays (30 × 8h). Legend: Billable · Non-billable · Expected. Caption "30 people · 22 working days · All logged".
- Table PERSON · TEAM · LOGGED · EXPECTED · VS EXPECTED · BILLABLE · BILLABLE % · DAYS LOGGED, sorted by logged, with a totals row "All 30 people · 4,923h 30m · 5,280h · 93% · 1,870h · 38% · —"; page 1 shows rows 1–25 ("Showing 1–25 of 30", pages 1 2, 25 per page):

| # | Person | Team | Logged | Expected | Vs expected | Billable | Billable % | Days |
|---|---|---|---|---|---|---|---|---|
| 1 | Dev Malhotra | Product & Design | 186h | 176h | 106% | 130h | 70% | 22 |
| 2 | Kabir Sethi | Product & Design | 180h 30m | 176h | 103% | 86h 30m | 48% | 22 |
| 3 | Arin Yadav | Product & Design | 179h 30m | 176h | 102% | 111h 30m | 62% | 22 |
| 4 | Aarav Shah | Design | 179h | 176h | 102% | 53h 30m | 30% | 22 |
| 5 | Leela Das | Product & Design | 178h 30m | 176h | 101% | 27h | 15% | 22 |
| 6 | Sneha Pillai | Product & Design | 178h 30m | 176h | 101% | 103h 30m | 58% | 22 |
| 7 | Varun Desai | Product & Design | 178h 30m | 176h | 101% | 71h 30m | 40% | 22 |
| 8 | Siddharth Menon | Product & Design | 177h 30m | 176h | 101% | 44h 30m | 25% | 22 |
| 9 | Meera Nair | Design | 177h | 176h | 101% | 62h | 35% | 22 |
| 10 | Omar Siddiqui | Product & Design | 177h | 176h | 101% | 97h 30m | 55% | 22 |
| 11 | Diya Menon | Design | 176h 30m | 176h | 100% | 39h | 22% | 22 |
| 12 | Kunal Arora | Design | 176h 30m | 176h | 100% | 44h | 25% | 22 |
| 13 | Nikhil Rao | Product & Design | 176h | 176h | 100% | 88h | 50% | 22 |
| 14 | Karan Bhatia | Product & Design | 175h 30m | 176h | 100% | 105h 30m | 60% | 22 |
| 15 | Ira Kulkarni | Product & Design | 174h 30m | 176h | 99% | 113h 30m | 65% | 22 |
| 16 | Rahul Mehta | Product & Design | 173h | 176h | 98% | 34h 30m | 20% | 22 |
| 17 | Ishaan Kapoor | Design | 171h 30m | 176h | 97% | 31h | 18% | 21 |
| 18 | Mira Pandey | Design | 170h 30m | 176h | 97% | 34h | 20% | 22 |
| 19 | Vikram Seth | Design | 170h 30m | 176h | 97% | 47h 30m | 28% | 22 |
| 20 | Kavya Iyer | Product & Design | 168h 30m | 176h | 96% | 92h 30m | 55% | 21 |
| 21 | Riya Sen | Product & Design | 167h | 176h | 95% | 50h | 30% | 21 |
| 22 | Neha Kapoor | Product & Design | 166h 30m | 176h | 95% | 75h | 45% | 21 |
| 23 | Yash Gupta | Product & Design | 162h 30m | 176h | 92% | 62h | 38% | 20 |
| 24 | Tara Bose | Design | 159h 30m | 176h | 91% | 16h | 10% | 20 |
| 25 | Ananya Reddy | Product & Design | 155h 30m | 176h | 88% | 81h | 52% | 20 |
| 26 | Tanvi Joshi | Product & Design | 155h | 176h | 88% | 54h | 35% | 19 |
| 27 | Sana Mirza | Design | 154h 30m | 176h | 88% | 18h 30m | 12% | 19 |
| 28 | Zoya Ahmed | Product & Design | 147h 30m | 176h | 84% | 41h 30m | 28% | 18 |
| 29 | Farah Khan | Product & Design | 130h 30m | 176h | 74% | 55h | 42% | 17 |
| 30 | Aditi Rao | Product & Design | 0h | 176h | 0% | 0h | — | 0 |

(Rows 26–30 are on page 2. Over 100% is coral; Aditi Rao's 0h row reads "0%" and shows nothing on hover beyond the caveat.)

**Grouped by project (31b)** — same scope and period, Group by **Project**. Table PROJECT · CLIENT · LOGGED · SHARE · BILLABLE · BILLABLE % · PEOPLE (share as a thin bar + %):
| Project | Client | Logged | Share | Billable | Billable % | People |
|---|---|---|---|---|---|---|
| MOB Mobile App | Contoso Retail | 1,412h | 28.7% | 1,268h 30m | 90% | 14 |
| PL Platform | — | 1,186h 30m | 24.1% | 111h 30m | 9% | 17 |
| DS Design System | — | 1,104h | 22.4% | 0h | 0% | 11 |
| BILL Billing API | Northwind Health | 396h | 8.0% | 396h | 100% | 6 |
| No project (activities) | — | 825h | 16.8% | 94h | 11% | 29 |
| **All projects** | | **4,923h 30m** | 100% | **1,870h** | 38% | 29 |
Tiles and chart as 31. (Platform's 111h 30m billable are Arin Yadav's overridden lines, 37 BR-11.)

**Person drill-down (31c)** — Arin Yadav, same period, opened from 31 (breadcrumb "Product & Design · includes Design › Arin Yadav", back link). Tiles: **Logged 179h 30m** · **Billable 111h 30m** ("62%") · **Logged vs expected 102%** ("of 176h") · **Days logged 22** ("of 22 working days"). Chart "Logged by day" (Arin only, ~8h bars, Expected line 8h). Two cards:
- "Work items" (ISSUE / ACTIVITY · PROJECT · LOGGED · BILLABLE): PL-120 Migrate sessions to Redis · Platform · 42h · Billable — PL-131 Rotate IdP signing keys · Platform · 38h · Billable — PL-142 SSO redirect loops on Safari · Platform · 31h 30m · Billable — PL-118 Audit-log retention job · Platform · 24h · Non-billable — Documentation & drafting · Activity · Platform · 18h · Non-billable — Daily stand-up · Activity · 11h · Non-billable — Planning & grooming · Activity · Platform · 6h · Non-billable — Internal meeting · Activity · 5h · Non-billable — Hiring & interviews · Activity · 4h · Non-billable. Footer "9 items · 179h 30m".
- "Weeks in this period" (WEEK · STATUS · LOGGED IN PERIOD · →): Mon 28 Sep – Sun 4 Oct ("Thu 1 – Sun 4 Oct in this period") · Approved · Locked · 16h — 5–11 Oct · Approved · Locked · 41h — 12–18 Oct · Approved · Locked · 40h 30m — 19–25 Oct · Approved · Locked · 42h — 26 Oct – 1 Nov · Approved · Locked · 40h; each row opens the week (21h, read-only for Rohit unless he holds the slot — he does, as Arin's reporting manager).

**Org-wide, approved only (31d)** — viewer Pooja Shah (HR Member granted `VIEW_TIME_REPORTS`; tabs My timesheet · Team · Reports), scope **Everyone**, Last month, Counts **Approved only**, Group by **Client**. 496 people; Expected 496 × 176h = **87,296h**.
- Tiles: **Logged 80,412h 30m** ("471 of 496 people have approved time") · **Billable 21,860h** ("27%") · **Logged vs expected 92%** ("of 87,296h expected" + caveat) · **People 496**.
- Chart by day, ~3,500–3,800h per weekday, Expected line 3,968h (496 × 8h).
- Table CLIENT · PROJECTS · LOGGED · SHARE · BILLABLE · BILLABLE % · PEOPLE: Contoso Retail · Mobile App · 9,840h · 12.2% · 9,612h · 98% · 58 — Northwind Health · Billing API · 6,120h 30m · 7.6% · 6,120h 30m · 100% · 31 — No client · — · 64,452h · 80.2% · 6,127h 30m · 10% · 471 — **All clients 80,412h 30m · 100% · 21,860h · 27% · 471**. (Fabrikam Labs has no time and is not listed; a note under the table: "Clients with no time in this period aren't listed.")

**Export (31e)** — dialog over 31: "Export time report" · summary line "Product & Design · includes Design · 1 – 31 Oct 2026 · All logged". Radio cards: (•) **Summary** "The table as on screen, all 30 rows. Grouped by person." ( ) **Detailed** "One row per work log — 3,412 rows." Columns list for the chosen option (Summary: Person, Email, Team, Logged (h), Expected (h), Vs expected, Billable (h), Billable %, Days logged; Detailed: Date, Person, Email, Team, Project, Issue, Issue title, Activity, Category, Client, Hours, Billable, Note, Week status). Note with a shield icon: "This file contains people's time. Each export is recorded in the audit log." Footer Cancel · **Download CSV**. Filename shown: `eagles-time-product-design-2026-10-01-to-2026-10-31.csv`.

**Own time only (31f)** — viewer Neha Kapoor (Member of Product & Design; manages no team, holds no grant, no approval slots): tabs My timesheet · Reports (no Approvals, no Team). No scope picker; a label "Your time". Period **This week · 16 – 22 Nov 2026** (today Tue 17; consistent with 29, where her 9–15 Nov week is Not started · Overdue, and with 31, where she logged 166h 30m in October). Tiles: Logged **0h** ("Nothing logged yet") · Billable **—** · Logged vs expected **0%** ("of 16h expected to date · 2 working days" — Mon 16 and Tue 17 count, the rest of the week is in the future, 36 BR-7) · Days logged **0** ("of 2 working days so far"). The chart card shows an empty state: icon, "Nothing logged between 16 and 22 Nov 2026", "Time you log on My timesheet appears here.", button "Go to My timesheet". Export CSV is disabled (nothing to export). Helper under the toolbar: "You can see your own time. Team managers, and people HR gives access to, see their teams." Group by offers Project · Activity · Client (Person is pointless for one person).

**Team week export (31g)** — 29d with **Export CSV** (secondary pill, right of the search) and its dialog open: "Export team week" · "Product & Design · includes Design · Mon 9 – Sun 15 Nov 2026 · 30 people · All statuses". Columns: Person, Email, Team, Status, Late, Overdue, Mon … Sun (h), Logged (h), Expected (h). The same audit note. Cancel · **Download CSV**. Filename `eagles-team-week-product-design-2026-11-09.csv`.

## States
- 31 — Reports, manager, grouped by person (main).
- 31b — Grouped by project.
- 31c — Person drill-down (Arin Yadav).
- 31d — Org-wide, approved only, grouped by client (HR holder).
- 31e — Export dialog over 31.
- 31f — Own time only, nothing logged.
- 31g — Team tab (29d) with Export CSV and its dialog.

## Motion (build)
- Tabs and segmented controls: 150 ms colour/indicator slide. Changing period, scope, counts or grouping keeps the old numbers dimmed (60%) until the new ones arrive, then cross-fades (150 ms); no skeleton flash under 300 ms.
- The chart draws in once on first paint (≤ 700 ms, ADR-0066 rule) and eases bar heights on refetch; tiles never count up.
- Row hover: #F8F9FA; the drill-down slides in from the right (200 ms) on desktop.
- Dialog: 150 ms fade + 4 px rise; Download shows a spinner until the file starts.
- Reduced motion: no draw-in, no slide, instant swaps.

## Approved (2026-12-25, auto-approval against QUALITY_BAR.md)
| State | PNG | Code |
|---|---|---|
| 31 (v2) | `31-reports-by-person.png` | `code/31.html` |
| 31b (v3) | `31b-reports-by-project.png` | `code/31b.html` |
| 31c | `31c-person-drilldown.png` | `code/31c.html` |
| 31d | `31d-org-wide-by-client.png` | `code/31d.html` |
| 31e | `31e-export-report.png` | `code/31e.html` |
| 31f (v2) | `31f-own-time-empty.png` | `code/31f.html` |
| 31g (v2) | `31g-team-week-export.png` | `code/31g.html` |

Departures from this brief, decided in review: Export CSV on Reports sits at the right of the tab row (the 1280px toolbar can't hold it); 31b lists No project last, above the totals row; person grouping shows its totals row first (paged), the short groupings last (36 §5). Stitch ids and rejected versions are in `manifest.json`.
