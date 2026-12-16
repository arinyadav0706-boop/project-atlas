# ADR-0075: The Stitch 21 Timesheets — a restyle, plus two fixes it exposed

**Status:** Accepted (2026-12-16, under the approved plan: module 16)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 21, 21b–21i approved 2026-12-13; plan row 16)
**Amends:** 37_timesheets (BR-34, UI)

## Context

My timesheet (`/timesheets`, `?date=`, `?timesheet=`) shipped on 2026-11-13
and is live (ADR-0059). Stitch 21 redraws it in the Reports v3 look: a KPI
strip of three tiles, an Approvers | Deadline info row, the week control as
pills, the grid card with type tiles and coloured status chips, and nine
states (21b submit blocked, 21c returned, 21d approved and locked, 21e
submitted, 21f empty week, 21g/21g2 add an activity, 21h approver view, 21i
unlock dialog). Plan row 16 names it a restyle only, and two data faults that
the new screens would put on show:

- A pinned activity row brought into a week that does not exist yet had an
  empty category and claimed it needed neither a project nor a client.
- Unlock was offered on a week that a person locked **and** the policy's
  lock-after rule now covers; the unlock "succeeded" and the week stayed
  locked (TS-17).

## Decision

1. **Port Stitch 21's own markup**, state by state, with its icons and
   font, as every module since the 2026-12-16 fidelity audit. Colours follow
   UI-48 as revised that day: Stitch's exact colour, moved by the computed
   minimum only where WCAG fails.
2. **Nothing new on the screen.** The brief's own limits stand: no running
   timer, no Leave/Holiday columns (HR not connected, TS-7), no clients
   (TS-5), no money, approvers named only once resolved at submit, no future
   days. "Note required" shows only where the seeded catalogue sets it.
3. **Pinned rows read their activity.** The pinned-row query selects the
   activity's category, `requiresProject` and `requiresClient`.
4. **Unlock only a person's lock.** `canUnlock` needs `lockedAt` and that
   the age rule does not cover the week; the service refuses the same case
   with 409, so a client cannot do what the screen does not offer.

## Consequences

- No migration and no API shape change. `canUnlock` is false in one more
  case; `POST /timesheets/{id}/unlock` answers 409 in that case instead of
  200 with a week that is still locked.
- Unlocking an age-locked week still needs a policy exception ("unlocked
  until"); TS-17 stays open for that.

## Alternatives considered

- **Keep the shipped look and only fix the data.** Rejected: the plan and
  Arin's direction are an exact port of every approved screen.
- **Let Unlock lift the age rule too.** Needs a per-week exception the
  schema does not have; a schema change is out of scope for a restyle.
