# Screen 20 — My team
Route `/my-team` (sidebar "My team", shown only when the caller manages ≥ 1 team). Source: 20_teams.md v1.0 (BR-1/3/5, API `GET /api/teams/my`, UI "My Team"), ADR-0031, ADR-0032. Module scheme: People & time (teal #1A9C95 accent on the header chip only, tint #E6F5F4). Visual style: colourful Reports v3 look (`ca98072c…`) — white 14px cards; this page has no charts, so colour stays in avatars and the header chip.
Shell copied from Reports v3 (`ca98072c…`), then from 18 once 18 is approved. Viewer: Rohit Mehra.

## Real rules used (differs from the prompt pack where noted)
- **A read-only list of the caller's reports: name, email, their team** (UI "My Team"). Nothing else is computed here.
- Reports = members of every team the caller manages **plus all descendant teams**, the caller excluded, sorted by name (BR-5, ADR-0032). One team per person (BR-3), so each person appears once.
- Header: network chip + "My team", subtitle "People who report to you, across every team you manage." **No "Open workload" pill** (not in doc or code; Workload is its own sidebar entry, 18).
- **No KPI tiles** — prompt pack's "Open issues 64 · Due this week 17 · Blocked 4" dropped: the doc's list has no metrics, and Workload metrics shipped on `/workload`, not here.
- **No load bar, %, role, status pills or "View work" link** per person — no role field exists, and load/status belong to Workload (manager-only drill-in lives on 19).
- **No "Sub-teams" rail** — descendant teams' members are folded into the same list; the TEAM column (and a team filter) says which team each sits in. Team structure is edited only in Admin → Teams (MANAGE_TEAMS, BR-2); managers do not self-manage, so no Add/Remove buttons here.
- One table, header row **NAME · EMAIL · TEAM** (locked rule); NAME cell = 32px avatar + name. Prompt pack's 8-card grid + list variant collapses to this one table.
- Control bar: search pill "Search reports by name or email…"; team filter chips "All teams (N) · <team> (n)" shown **only when reports span more than one team** (shipped code) — hidden in this sample.
- Bounded list footer per locked rule: "Showing 1–5 of 5" + page controls + rows-per-page (25/50/100).

## Sample data (consistent with 18/19)
Rohit Mehra manages **Platform squad** (5 members) and its child team **Platform QA pod** (0 members). Rohit himself is not listed (actor excluded).
| Name | Email | Team |
|---|---|---|
| Anil Kumar | anil.kumar@company.com | Platform squad |
| Arin Yadav | arin.yadav@company.com | Platform squad |
| Priya Sharma | priya.sharma@company.com | Platform squad |
| Rahul Mehta | rahul.mehta@company.com | Platform squad |
| Sarah Chen | sarah.chen@company.com | Platform squad |
5 reports = Platform squad 5 + Platform QA pod 0; only one team name among them, so the team chips are hidden. Same five people and team as Workload 18 ("Platform squad · 5 people").

## States
- 20 — main: 5 reports, table as above.
- 20b — search "zoe": table body replaced by one centred line "No team members match "zoe"." (footer "Showing 0 of 0").
- 20c — not a manager (Sarah Chen opening the URL directly; sidebar hides the entry): empty card "You don't manage a team yet — An admin can assign you as a team manager, and your reports will appear here."
- Not drawn: "Your team has no members yet" — the page has the branch, but `getMyTeam` returns `manages: false` when the set is empty, so a manager of empty teams actually sees 20c. Flagged as a doc/code gap.

## Motion spec (for the build; Stitch is static)
- Enter: card fades + rises 8px; rows fade in staggered 30ms (first page only), ease-out cubic-bezier(.2,.8,.2,1).
- Search/filter: rows crossfade 150ms; no layout jump (table height animates 200ms).
- Hover: row tint #F8F9FA. Page change: content crossfade 150ms.
- `prefers-reduced-motion`: instant render and instant filtering.
