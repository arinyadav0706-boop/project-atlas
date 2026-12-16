# ADR-0078: The Stitch 22 Project settings — one URL per section

**Status:** Accepted (2026-12-16, under the approved plan: module 19)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 22, 22b–22i approved 2026-12-13; plan row 19)
**Amends:** 03_projects (UI), 30_workflow (UI), 17_labels (UI), 18_components (UI), 24_custom_fields (UI)

## Context

`/projects/:id/settings` is one long page: General, Members, the danger
zone, Statuses, Labels, Components, Automations, Recurring work and Custom
fields, stacked. Stitch 22 splits it: a 240px section nav on the left
(General, Members, Statuses & workflow, Labels, Components, Custom fields,
then Automations → and Recurring work →) and one section's cards on the
right. The plan's warning: old links must still work.

## Decision

1. **A route per section:** `/projects/:id/settings/{general | members |
   statuses | labels | components | fields | automations | recurring}`.
   Each is a server page that loads only its own data. An unknown section
   is a 404.
2. **`/projects/:id/settings` still works** and shows General (no redirect,
   so a bookmark or the ⋯ menu's link keeps its URL). The nav marks General
   active on both.
3. **The nav is links**, with counts from the section data the layout
   already reads (members, statuses, labels, components, enabled custom
   fields): one small layout read, no new API.
4. **Automations and Recurring work move to their own sections unchanged**;
   module 20 (Stitch 23) restyles them.
5. **Rules don't change.** Everyone who can see the project sees Settings
   (03_projects BR-7); a non-lead sees each section read-only as 22g
   draws it; an org admin is an effective lead (ADR-0024). The services
   still enforce every write.
6. **Stitch's samples that don't match the data model stay out**, as the
   brief already records: no lead picker, colour swatches or Active/Archived
   control on General; no "added" date on Members; no label usage counts;
   one component Owner; custom fields ordered with arrows, not drag.

## Consequences

- A section can be linked to directly (e.g. "Restrict status changes" from
  the Board's blocked-move message can point at `/settings/statuses`).
- Tests that scrolled the single page to a section now open its URL.
- No migration and no API change.
