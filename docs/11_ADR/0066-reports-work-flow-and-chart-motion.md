# ADR-0066: The Work flow report, the Stitch 16 Reports page and chart motion

**Status:** Accepted
**Date:** 2026-12-16
**Deciders:** Founders (within the approved Stitch 16/16b screens and the
implementation plan's section 6, module 8)
**Related:** ADR-0020 (report registry), ADR-0036 (ECharts everywhere),
ADR-0037 (burndown), 11_reports BR-4 and BR-6 to BR-8, 12_Metrics §6 and §9,
03_Data_Visualisation rule 9, Stitch 16/16b, `16c-work-flow-target.png`

## Context

The approved Reports page (Stitch 16 v3) adds a KPI strip, a sprint chip in
the header, a burndown whose ideal line runs to the sprint's end, a "hasn't
started" state that names the next sprint's start date (16b), and richer
velocity, status and cycle-time cards. The implementation plan adds a new
report under the KPI strip: **Work flow**, a Sankey from issues → type →
path (not started, straight through, sent back) → current stage.

Four things don't fit today's code:

1. The burndown stops its points at today, so the ideal can't be drawn to the
   sprint's end, and it returns no dates, so the header chip and "Nov 10–21"
   can't be said.
2. When no sprint has run, the burndown says "No sprint has run yet" and
   nothing about the sprint that is about to.
3. Nothing computes "sent back".
4. The target's ribbons carry small drifting dots. Rule 9 of the chart
   standard says motion is a transition, not decoration.

## Decision

1. **Burndown (11_reports BR-4, amended).**
   - The result carries the selected sprint's `startDate` and `endDate`.
   - `points` run from the start to the **planned end**. Days after today
     have `remaining: null`, so the ideal reaches zero on the last day while
     the line stops at today.
   - When no sprint has run, the burndown selects the **next planned
     sprint** (the head of the planned queue, as the Backlog orders it) and
     says why there is no line with a `reasonCode`: `NO_SPRINT`, `NO_DATES` or `NOT_STARTED`. The sentence
     in `reason` stays for older callers.
2. **Work flow (11_reports BR-6, 12_Metrics §9).** A new registry entry,
   `work-flow`, chartType `sankey`, on the existing
   `GET /projects/{projectId}/reports/{reportId}` with an optional
   `sprintId`.
   - **Scope:** every live issue in the project, or in one sprint.
   - **Path:** `SENT_BACK` if any recorded status change moved it to an
     earlier stage (To do < In progress < In review < Done; read by
     category, both history shapes). Else `NOT_STARTED` if it is in To do
     now and never left To do. Else `STRAIGHT`.
   - **Untracked:** issues that are not in To do and have no recorded status
     change can't be classified. They count as straight through, and
     `untracked` says how many.
   - **Computation:** the database groups history per issue, then per
     (type, current stage, flags), so a project of thousands of issues
     returns a few dozen rows. A pure function turns those rows into the
     response.
   - An unknown `sprintId` falls back to the whole project, as the
     burndown's does: it is a chart parameter, not a resource lookup.
3. **The KPI strip and the header chip are read from the four reports
   already on the page.** No new endpoint:
   - Sprint progress comes from the burndown's last drawn day.
   - Average velocity is the mean of the bars shown.
   - Cycle time comes from its report.
   - Open issues come from the status breakdown.
4. **Work flow is drawn in SVG, not ECharts.** This is the one exception to
   ADR-0036. Ribbons, nodes and labels come from a pure, unit-tested layout
   function in `src/shared/components/charts/options/sankey-layout.ts`.
   Reasons:
   - ECharts draws the Sankey on a canvas and exposes no ribbon geometry
     except through internal models. The dots need that geometry.
   - On a canvas, the type and stage nodes can't be keyboard-reachable
     links. They must be links, because clicking one opens the matching
     issue list.

   Colours come from tokens (`story`, `task`, `bug`, `subtask`, `epic`, and
   the status tokens), so dark mode follows.
5. **Motion exception to chart rule 9.**
   - The Reports page may draw its charts in once on first paint, for 700 ms
     at most: lines draw, bars grow, donuts sweep and ribbons fade in. Never
     on a refetch.
   - Work flow's dots drift along the ribbons.
   - All of it stops under `prefers-reduced-motion`, when the card is off
     screen, and in print.
   - Numbers are text from the first frame, so no animation delays reading.
6. **Accessibility and small screens.**
   - Work flow has a one-sentence summary and a "View as table" switch with
     the same numbers.
   - Below 900 px the table replaces the chart.
   - Path nodes aren't links, because the issue list can't filter by "sent
     back".

## Consequences

- The burndown's `points[].remaining` becomes nullable. The line chart
  treats null as "not yet", and the summary reads the last drawn day.
- A second chart technology exists for one card. If ECharts later exposes
  Sankey edge geometry, the card can move back without changing the API.
- The Work flow query reads all status history for the scoped issues in
  one grouped statement. On VERUS (about 8,000 issues) it must load inside
  the report time budget; the index on `audit_logs(entityType, entityId,
  createdAt)` serves it.
- History before custom statuses stored `{status}` only. Both shapes are
  read by category, as everywhere else (12_Metrics, shared vocabulary).
