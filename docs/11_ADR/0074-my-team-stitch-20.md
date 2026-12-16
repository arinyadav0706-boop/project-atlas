# ADR-0074: The Stitch 20 My team — one table, active people only

**Status:** Accepted (2026-12-16, under the approved plan: module 15)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 20, 20b, 20c approved 2026-12-13; plan row 15 names "hide deactivated people")
**Amends:** 20_teams (BR-8, UI)

## Context

My team (`/my-team`) is a manager's read-only list of reports: name, email,
team (20_teams BR-5, ADR-0032). It shipped as a two-column card grid with a
team Select. Stitch 20 draws one table, NAME · EMAIL · TEAM; its brief adds
team chips when the reports span more than one team (the sample has one team,
so the render shows none).

It also listed deactivated people. A report whose account an admin has
deactivated is no longer someone the manager manages day to day; Workload
already leaves them out, so the two pages disagreed about who is on the team.

## Decision

1. **Active people only.** The reports query keeps
   `user.isActive && user.deletedAt == null`. The membership row stays, so
   reactivating someone brings them back without touching the team.
2. **The page follows Stitch 20's own markup**: header, search pill (with
   20b's clear button and focus ring), team chips only when reports span two
   or more teams (Stitch 18's segmented markup; past six, Stitch 18's team
   pill), one table, the bounded-list footer (25/50/100 per page).
3. **No new data.** No metrics, roles or load are added; load lives on
   Workload (18–19).

## Consequences

- No migration and no API shape change; `GET /api/teams/my` returns fewer
  rows for a team with deactivated members.
- A managed team whose members are all inactive shows "Your team has no
  members yet" rather than an empty table.

## Alternatives considered

- **Show deactivated people greyed out** — keeps history visible, but this
  is a "who reports to me now" list, and Admin → Users is where an admin
  sees inactive accounts.
