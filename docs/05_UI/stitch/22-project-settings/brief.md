# Screen 22 — Project settings
Route `/projects/:id/settings` (last project tab, after Reports). Source: 03_projects.md, 15_roles.md, 17_labels.md, 18_components.md, 24_custom_fields.md, 30_workflow.md, ADR-0018, ADR-0024, ADR-0042, ADR-0049; shipped `project-settings-view.tsx`, `status-manager.tsx`, `labels-manager.tsx`, `components-manager.tsx`, `project-custom-fields.tsx`. Module scheme: Work (sky #40AAF8, glyph #1679C2, tint #E6F4FE), accent on the header chip only. Visual style: the colourful Reports v3 look (`ca98072c…`).
Shell copied from Reports v3 (same header and project tabs, "Settings" active). Layout: Phase F settings pattern — 240px pill section nav on the left inside the page, stacked white setting cards on the right, each with title, one-line explanation, controls.

## Real rules used (differs from the prompt pack where noted)
- **Everyone who can see the project sees Settings** (BR-7; the tab is not role-gated in code). Non-leads get it read-only with a banner; pack said "visible to Project Lead and Org Admin". Org ADMIN = effective LEAD (ADR-0024), full edit.
- **Section nav:** General, Members, Statuses & workflow, Labels, Components, Custom fields, then a divider and Automations →, Recurring work → (both live on this page in code; designed as Screen 23). **No "Code"** — code connections are Admin → Code (module 34), not per project.
- **General:** Name (1–100), Description, Key shown read-only in mono with "Issue keys are built from it, so it can't change" (BR-2). Save changes enabled only when dirty ("Unsaved changes"). **No lead picker, no colour swatches, no Active/Archived control** — the project has no such fields; pack had all three. Archive lives in the Danger zone (LEAD only): "Archive project" (toast + Undo, becomes "Restore project" when archived) and "Delete project" (confirm dialog; soft delete, BR-5).
- **Members:** role select Lead / Member / Viewer, remove (confirm dialog), "+ Add member" = dialog with **Email** + Role, not an org-user search (LEADs have no user-search endpoint, 03 spec change 2026-07-13). **No "added date" column** (pack had it). Search appears above 5 members; pages of 25 (25 / 50 / 100, locked rule; shipped 8/16/32 is backlog UI-27). Removing or demoting the last real LEAD is refused with a message (BR-3). Archived project: no role changes, no add.
- **Statuses & workflow** (30): one list **in board order** (position is one whole-list order; code renders it flat with the category per row — doc §5 says "grouped by category", flagged). Row: drag grip + ↑↓ keyboard buttons, colour swatch (8 tokens: slate, sky, amber, emerald, violet, rose, orange, teal), inline-editable name, category select, issue count, gold ★ default, delete. Delete asks for a same-category replacement and is disabled for the default and for the last status in a category (BR-6). "+ Add status": name, category, colour. Below: "Restrict status changes" switch (off by default) revealing a from → to checkbox matrix with dashes on the diagonal; switched on with nothing ticked shows "Tick at least one move below to turn this on. Until then nothing is restricted."
- **Labels** (17): **org-wide**, card says renaming changes them in every project. Any member adds (colour + name, BR-1); rename/recolour/delete only for an org admin or a LEAD of any project (BR-2). Filter box above 5 labels. **No usage counts** (Future Scope; pack had them).
- **Components** (18): name + **one** Owner, who is the default assignee for unassigned issues (BR-3) — pack had "lead and default assignee" as two fields. Create row: name + Owner select (members only, or "No owner"). Edit / delete per row; LEAD only.
- **Custom fields** (24): two columns, "Shown on issues (N)" with ↑ ↓ − per field and "Available (N)" with +. **Arrows, not drag** (shipped; pack said drag). Each row: name, type word, option count, "required on new issues". Max 30 enabled (BR-7), shown as "2 of 30". Fields are defined in Admin → Custom fields (Screen 24), not here.
- Not drawn: Project billing fields (`clientId`, `currency`, `defaultBillable`, ADR-0059) have no doc'd settings UI.
- Tables keep the locked header row (e.g. NAME · EMAIL · ROLE; COMPONENT · OWNER (DEFAULT ASSIGNEE)).

## Sample data (project Platform, key PL, 148 issues)
- General: Name "Platform", Key PL, Description "Core platform: sign-in, sessions and the public API."
- Members (6 = 2 Lead + 3 Member + 1 Viewer): Arin Yadav (You) Lead · Priya Sharma Lead · Rahul Mehta Member · Sarah Chen Member · Anil Kumar Member · Rohit Mehra Viewer; emails firstname.lastname@company.com. No pager (6 ≤ 25).
- Statuses (board order, = 148): To do · slate · To do · 46 · ★ default; In progress · sky · In progress · 38; In review · violet · In review · 14; Done · emerald · Done · 50. Every delete disabled (each is the last in its category; To do is also the default).
- Restrict status changes ON, 6 moves ticked: To do → In progress; In progress → To do, In review; In review → In progress, Done; Done → In progress (matches Board 07's "Can't move To Do → Done").
- Labels (6): frontend #2F7EDA, backend #7950F2, security #E64980, performance #F76707, customer-reported #15AABF, tech-debt #40C057.
- Components (4): Auth service — Priya Sharma; Public API — Rahul Mehta; Web app — Sarah Chen; Infra — No owner.
- Custom fields: Shown (2 of 30) Environment · select · 3 options · required on new issues (matches 12/12b), Release · text. Available (3): Root cause · select · 5 options; Design link · url; QA owner · user.
- Nav counts: Members 6, Statuses 4, Labels 6, Components 4, Custom fields 2.

## States (viewer Arin Yadav, LEAD, unless stated)
- 22 — General, with the coral-outlined Danger zone card under it.
- 22b — Members.
- 22c — Statuses & workflow, matrix revealed.
- 22d — Labels, one row in inline edit (name + colour + ✓ / ✕).
- 22e — Components.
- 22f — Custom fields.
- 22g — Read-only (viewer Sarah Chen, project Member and org Member; Rahul is an org admin on 24, so he would have full edit) on Members: banner "You're viewing this project's settings as a member. Only a project lead can make changes here."; role shown as pills, no selects, no remove, no Add member; General has no Danger zone. Other sections read-only the same way: General fields disabled, no Save; Statuses as a plain list "To do · To do · 46" + "Only a project lead can change these."; Labels keep "Add label" (any member, BR-1) but no edit/delete; Components with no create/edit/delete; Custom fields as one line "This project shows 2 custom fields. Only a project lead can change them."
- 22h — Add a member dialog: "They must already have an EAGLES account…", Email "colleague@company.com", Role "Member — creates and edits issues" (Lead — manages the project, Viewer — read-only), Cancel / Add member.
- 22i — Delete PL? dialog: "The project disappears from every list and search. Its data is retained for audit purposes…", Cancel / coral "Delete project".

## v3 visual direction
- Header chip sky with #1679C2 glyph, "Platform" + mono PL. Section nav pills: active = blue tint #EAF3FD with #2F7EDA text; counts as small grey pills.
- Colour comes from the content, never card backgrounds: status swatches and category pills, label chips (12% tint + solid dot), role pills (Lead blue tint, Member grey, Viewer outline), member avatars, coral outline only on the Danger zone.
- Matrix: rounded checkboxes, checked = blue gradient fill, diagonal "—" in #5F6672; row/column headers carry status swatches.
- Cards white 14px, 1px #E8EAED, 20–24px padding; primary actions blue gradient pills; destructive actions coral outline pills.

## Motion spec (for the build; Stitch is static)
- Section switch: content crossfades 150ms; active nav pill slides to the new item 200ms ease-out.
- Status drag: lifted row with spring settle; ↑↓ reorder animates the swap 200ms; "Order saved" toast.
- Restrict switch: matrix expands in height 200ms; ticking a box pops 120ms.
- Inline edits (status name, label, component) commit with a 150ms tick; removed rows collapse 180ms; archive shows a toast with Undo.
- Counts in the nav count up only when their value changes. `prefers-reduced-motion`: no slide, spring or collapse; instant.
