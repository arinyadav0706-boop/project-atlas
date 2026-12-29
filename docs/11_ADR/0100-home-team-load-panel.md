# ADR-0100: A Team load panel on Home, mapped from Workload, for the people who may open a team there

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Founding CTO; Arin (approved the panel 2026-12-27)
**Relates to:** ADR-0034 (Workload model), ADR-0096 (people-visibility rule,
audited management reads), ADR-0067 (Home's panel set and team panels),
ADR-0068 (Customize Home), ADR-0093 §6 (the last row added to Home). Amends
`02_home` (v4.3: BR-22, BR-26, new BR-28), `21_workload` (§1 where shown),
`12_Metrics` §2, `openapi.yaml` (HomeDto, HomeLayout).

## Context

The CEO's success criterion for V2 (`00_Product/05_V2_Management_Visibility_Layer.md`
§7) is "a manager opens EAGLES and immediately sees their team's workload and
who's overloaded — without building a report." The Workload page answers the
question, but it is one click away in the sidebar; Home, where everyone lands
after sign-in, showed a manager nothing about their team's load. ADR-0067 §1
had moved the old capacity panel off Home because it showed only the viewer's
own queue.

Constraints:

- The numbers must be Workload's. A second computation of the bands would
  drift, and a manager who sees "2 overloaded" on Home and 3 on Workload
  trusts neither.
- Visibility must be Workload's: the people-visibility rule (ADR-0096), never
  a Home-only check.
- Home is over its 270 kB first-load JS budget (PERF-16 follow-ups); the panel
  must not add to it.
- Home's panel set is closed (ADR-0067); a new panel needs an ADR. This is it.

## Decision

Home gets a fourteenth panel, **Team load** (`teamLoad`), in an eighth row
(`load`), built from `WorkloadService.getWorkload` for exactly the people who
may open a team on Workload, as a server component with no client code.

### §1 What it shows

Workload's default team — the largest in scope (21_workload BR-12) — in three
bands, using Workload's own labels and colours (`STATUS_META`):

| Band | Holds | Names |
|---|---|---|
| **Overloaded** (> 2 weeks) | `OVERLOADED` rows | most loaded first (21 BR-10) |
| **Balanced** (0.5–2 weeks) | `BALANCED` rows | most loaded first |
| **Has room** (< 0.5 week) | `IDLE` then `LIGHT` rows, `hasRoom()` (21 BR-21) | idle first, then least loaded; "N with no open work" beside the band |

Each band shows its count and its first five names; each name links to that
person on Workload (`/workload/people?teamId=…&person=…`), and "+N more" to
the team's All people. The header names the team and its size and links
**"View workload ›"** to `/workload?teamId=…`. The footer states the basis
("Bands on a 8h × 5 days = 40h week"), "Largest of N teams" when there are
several, and when any open issue has no estimate, "U of O open issues have no
estimate →" linking to Workload's own unestimated list (21 BR-4, BR-18's
link). Empty states: no team in scope (an admin in an organization without
teams) and a team with no active members. A failed read shows an error state
in the panel and is logged (`logSwallowed("home.teamLoad")`); the rest of
Home still renders.

The middle band is called **Balanced**, Workload's word for 0.5–2 weeks, not
"At capacity": one band, one name, on both screens.

### §2 Who gets it

`PeopleVisibility.scope(actor, OrgWide.WORK)` is org-wide, or names at least
one team: a team manager (directly or through a parent team) or an org admin
holding `MANAGE_TEAMS`. That is 21_workload BR-8's team path exactly.
**The project-lead path (21 BR-17) is out**: a lead who manages no team gets
no panel, because a lead's view counts one project's share and is labelled as
such on Workload; on Home without that caption it would read as the person's
whole load. For everyone else the service returns `undefined`, the page
renders nothing, the row takes no room, Customize does not list it, and
`/api/home` has no `teamLoad` field (02_home BR-22's pattern).

### §3 Numbers: a mapping, not a computation

`HomeService.teamLoad` calls `WorkloadService.getWorkload(actor)` — the call
`GET /api/workload` makes with no parameters — and maps the result
(`home/lib/team-load.ts → toTeamLoad`): it filters and slices rows, and copies
totals. It does no arithmetic. An integration test asserts the panel equals
`GET /api/workload` for the same team, for a manager and for an admin.

The cost is that Home pays for Workload's whole answer (the grid, project
balance and the unassigned count it doesn't show): a handful of indexed reads
for one team, in its own `<Suspense>`, only for managers. Accepted for the
guarantee; HOME-32 tracks a narrower read if it shows in a profile.

### §4 Not audited

ADR-0096 §4 audits **person-level opens** of someone's work; roll-ups (team
lists, grids, totals) are not audited, and the Workload team list — which
shows the same names and bands, and more — is "no (roll-up)" in its matrix.
Team load shows less than that list and no one's issues, so it is a roll-up
and writes no `MANAGEMENT_VIEW`. The drill-in each name opens is audited as
before (`WORKLOAD`). The ADR-0096 matrix gains the row "Home — Team load ·
team path · `MANAGE_TEAMS` · no (roll-up)".

### §5 Layout

- Row `load`, panel `teamLoad`, **third by default**: under My Day, above the
  sprint row, so it is on a manager's first screen. It spans the grid (three
  bands side by side, 300px from `lg` up; stacked below `sm`).
- `HOME_ROWS` grows to eight. A layout saved before this reads forgivingly
  (ADR-0068 §3): the missing row goes in front of the first saved row that
  follows it by default — under My Day for an untouched order. The strict
  write schema now wants eight rows; the Customize dialog and the ⋯ menu
  always write what they read, so neither sends seven.
- Stitch 02's ⋯ with **Hide panel**, like My Day.
- The first row that some viewers have no panel in: Customize does not list
  it for them, and **Move up / Move down step over unlisted rows**
  (`moveRow`), so a press never swaps with an invisible row.

### §6 Weight

`TeamLoadSection` and `TeamLoadPanel` are server components: links, lists and
text, no chart library, no client state. The only client code they use is
the existing `HidePanelMenu`. Home's first-load JS does not grow beyond the
few lines of `moveRow` in the already-loaded Customize dialog.

### §7 No team switcher on Home

A manager of several teams sees the largest and "Largest of N teams"; the
Workload link opens the picker. A switcher on Home would either re-render
the whole page per click (a URL parameter on a server-rendered page) or need
a new endpoint and a client panel (first-load weight). Deferred (HOME-30).

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Put Team load in the existing team row | That row already holds three panels in thirds, and it is fourth by default — not "immediately". |
| Count bands in Home's own service from issues | A second computation of Workload's numbers; drift is the failure this panel cannot afford. |
| Fetch `/api/workload` from a client panel | Ships the whole WorkloadDto and the mapping to the browser; adds first-load JS to an over-budget page. |
| Audit each viewed name | ADR-0096 §4 rejects auditing roll-ups; Home is opened many times a day, and the log would bury the drill-ins that matter. |
| Offer it to project leads too | Their view is one project's share; unlabelled on Home it misstates a person's load. |
| "At capacity" for the middle band | Workload calls it Balanced; two names for one band invite "which is it?". |

## Consequences

- **Positive:** the §7 criterion is met: a manager lands on Home and sees who
  is overloaded, named, one click from the detail. Numbers equal Workload's
  by construction and by test. No schema change, no new endpoint, no new
  client JS on Home.
- **Negative / trade-offs accepted:** Home computes Workload's full answer
  for one team (HOME-32); one team only on Home (HOME-30); project leads
  without a team get nothing here (HOME-31).
- **Follow-up:** HOME-30, HOME-31, HOME-32 in the backlog.

## Amendment 2026-12-29 — rows and totals only (HOME-32)

`WorkloadService.getWorkload` takes `parts: "all" | "rows"`. With `"rows"`
the same code path selects the team and sums the same person buckets, then
skips Project balance, the week grid's placement and the unassigned count
(one grouped read). `HomeService.teamLoad` asks for `"rows"`, so the panel
still equals `GET /api/workload` by construction; the equality integration
test is unchanged and a unit test pins rows and totals equal between the two
forms. Measured for a 15-person team with 4,000 open issues: 53–64 ms
before, 54 ms after — no measurable difference at this size; the saving is
one small read and some CPU, as the backlog row expected.
