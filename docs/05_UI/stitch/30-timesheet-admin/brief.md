# Screen 30 — Timesheet admin: activities, clients, policy

Routes `/admin/timesheets/activities` (default for `/admin/timesheets`), `/admin/timesheets/clients`, `/admin/timesheets/policy` (`?view=history` for 30g). Also Project settings → General (`/projects/{key}/settings/general`, 30j) and My timesheet's tag step (Stitch 21g2, 30k). Source: `docs/02_Modules/39_timesheet_admin.md` (spec 2026-12-18), ADR-0084 (Proposed), ADR-0059 §3.1, §3.5, §6.3, Q14, Q16, 37_timesheets BR-2, BR-10, BR-12, BR-22, BR-24, BR-30, 03_projects BR-11, 13_admin UI. Module scheme: Admin (lavender ink #5E5A73, tint #F1F0F4) on the Admin header chip, as 24/25; the People & time teal (#1A9C95, tint #E6F5F4) appears only on the Timesheets section's own icon tile. Visual style: the colourful Reports v3 look; shell, header, 240px left pill nav, KPI tiles, tables and dialogs copied from Stitch 25 (custom fields) and 24 (organization cards, team panel).

## Real rules used
- **Admin only** (39 BR-1). The left nav gains **Timesheets** (icon `schedule`) between Teams and Custom fields: Organization · Users · Teams · Timesheets · Custom fields · Code · Feature flags · Audit log. Under the page header a tab row: **Activities · Clients · Policy**.
- **Archive, never delete** (39 BR-7, BR-13). No Delete anywhere; ⋯ menus say Archive / Restore. Archived items are hidden unless "Show archived" is on.
- **Group headers carry no actions** (locked rule): a category's header shows its name and count only; categories are managed in the **Manage categories** dialog (30i).
- **Billable** has three values: Inherit · Billable · Non-billable. "Inherit" means the project's, then the client's, then the policy's default (37 BR-10).
- **Requires** chips: Notes, Project, Client (only the ones that are on).
- **Visibility**: "All teams", or named teams; a team's sub-teams see it too (39 BR-6).
- **No money anywhere** (37 BR-12, TS-11): a client's currency appears as a code only, with "Stored for invoicing later. EAGLES shows no rates or amounts." No rates, amounts, budgets or invoices.
- **No reminders** (TS-8): the policy shows and edits no reminder setting.
- **Policy changes start at the next period** (39 BR-19): Mon 23 Nov 2026. The policy in force is never edited; there is one scheduled change, which can be edited or cancelled until it starts.
- **Honest approver switches** (39 BR-22): functional managers come only from the HR integration, so "0 of 497 active people have a functional manager".
- **Lists scale** (locked rule 1): clients and history are paged (25 per page with the pager); activities are bounded by the 500 cap and grouped by category.

## Sample data (today Tue 17 Nov 2026, 09:45; viewer Arin Yadav, org admin of Atlasworks)
Teams as 24e (Engineering with sub-teams Billing API, Mobile App, Platform; Customer Success; Operations; Product & Design with Design). 497 active people. Projects include Platform (PL) and Billing API (BILL); every project has a lead (9 of 9).

**Activities (30)** — KPI tiles: **Activities 15** ("in 4 categories") · **Client required 3** · **Archived 1** ("Town hall", hidden). Columns ACTIVITY · BILLABLE · REQUIRES · VISIBLE TO · LAST 30 DAYS · ⋯.
- **Meetings · 5**: Internal meeting · Inherit · — · All teams · 186h — Daily stand-up · Inherit · — · All teams · 412h — Planning & grooming · Inherit · — · All teams · 238h — Retrospective · Inherit · — · All teams · 96h — 1:1 · Inherit · — · All teams · 74h
- **Client work · 3**: Client meeting · Billable · Client · All teams · 58h — Pre-sales & proposals · Inherit · Client · All teams · 31h — Client support · Billable · Client · All teams · 22h
- **Internal · 4**: Preparation · Inherit · — · All teams · 64h — Documentation & drafting · Inherit · — · All teams · 118h — Research · Inherit · — · All teams · 52h — Support & on-call · Inherit · — · Engineering · 140h
- **People & HR · 3**: HR activity · Inherit · — · All teams · 18h — Hiring & interviews · Inherit · Notes · All teams · 46h — Training & learning · Inherit · — · All teams · 88h
(15 activities; 3 with Client; one Notes; one team-limited.)

**Edit activity (30b)** — right panel over 30, "Support & on-call": Name; Category "Internal"; Description "On-call shifts and incident follow-up."; Billable segmented **Inherit** | Billable | Non-billable, helper "Inherit uses the project's default, then the client's, then the policy's (non-billable)."; Requires: Notes ☐, Project ☐, Client ☐; Visible to: ( ) All teams (•) Selected teams, chip **Engineering ×** + "Add team", helper "Members of Engineering and its sub-teams (Billing API, Mobile App, Platform) see it."; note "Changes apply to time logged from now on. Submitted weeks keep their rules."; footer Archive activity (text, left) · Cancel · **Save changes**.

**Archive (30h)** — over 30: "Archive Hiring & interviews?" · "It leaves the Add row list. Weeks that already use it keep it." · "46h logged in the last 30 days · 6 people have it pinned — it won't be added to their new weeks." · "You can restore it at any time." · Cancel / **Archive activity**.

**Manage categories (30i)** — over 30: rows Meetings (5 activities) · Client work (3) · Internal (4) · People & HR (3), each with Rename (pencil), Move up / Move down arrows and Archive; Archive is disabled on all four, and the helper reads "A category can be archived once it has no active activities." "+ Add category" at the bottom; Done.

**Clients (30c)** — KPI: **Active 3** · **Archived 1**. Toolbar: search "Search clients…", switch Active (3) | Archived (1), **+ New client**. Table CLIENT · CURRENCY · BILLABLE BY DEFAULT · PROJECTS · ⋯:
- Contoso Retail · USD · Billable · 1 project (Mobile App)
- Fabrikam Labs · EUR · Non-billable · Not used by any project
- Northwind Health · INR · Billable · 1 project (Billing API)
"Showing 1–3 of 3". Archived (not shown): Tailspin Travel · USD.

**Edit client (30d)** — dialog over 30c, "Northwind Health": Name; Currency "INR — Indian rupee" with "Stored for invoicing later. EAGLES shows no rates or amounts."; Billable by default (switch on) with "Used when the project or activity doesn't decide."; Used by: **Billing API** (BILL) link; footer Archive client (text, left) · Cancel · **Save changes**.

**Policy (30e)** — line "In force since Mon 26 Oct 2026" + **View history** (text link) + **Edit scheduled change** (secondary pill). Banner (blue tint card, not a full-width gradient): "Scheduled change · takes effect **Mon 23 Nov 2026**", rows "Time zone · UTC → Asia/Kolkata (UTC+05:30)" and "Lock weeks older than · Off → 30 days", "Saved by Arin Yadav today at 09:40", actions **Edit** · **Cancel change**. Then four cards (2 × 2):
- **Week and deadline**: Week starts on Monday · Time zone UTC · Deadline Monday 11:00, for the week before.
- **Locking**: Lock a week when it's approved — On · Lock weeks older than — Off.
- **Hours and notes**: Overtime above the working day (8h) · Notes required — None (activities can still require them) · Default billable — Non-billable · People may change billable — Yes.
- **Approvers**: Reporting manager — On (their team's manager) · Functional manager — Off · Project lead — Off · "One approver, so no order to set."

**Change policy (30f)** — right panel (560px) over 30e, "Edit scheduled change", subtitle "Takes effect Mon 23 Nov 2026. Weeks before that keep today's rules." Fields: Time zone [Asia/Kolkata (UTC+05:30) ▾]; Week starts on [Monday ▾]; Deadline [Monday ▾] [11:00] "after the week ends"; Lock a week when it's approved (switch on); Lock weeks older than (switch on) [30] days; Overtime above (•) the working day (8h) ( ) a custom day [ h ] [ m ]; Notes required: segmented **None** | Billable lines | All lines; Default billable: segmented Billable | **Non-billable**; People may change billable (switch on); Approvers: ☑ Reporting manager "Their team's manager" · ☐ Functional manager "0 of 497 active people have one; their weeks would go to an org admin instead." · ☐ Project lead "Approves their project's lines. 9 of 9 projects have a lead." Footer: Cancel · **Save change**.

**History (30g)** — Policy tab with the history table EFFECTIVE FROM · STATE · SAVED · CHANGES:
- Mon 23 Nov 2026 · **Scheduled** (blue) · Arin Yadav, today 09:40 · Time zone UTC → Asia/Kolkata; Lock weeks older than Off → 30 days
- Mon 16 Nov 2026 · **Cancelled** (grey) · Arin Yadav, Tue 10 Nov 14:20 · Week starts on Monday → Sunday
- Mon 26 Oct 2026 · **In force** (green) · System, Mon 26 Oct 08:00 · Created with the defaults
"Showing 1–3 of 3". A "← Back to policy" link above the table.

**Project settings → General (30j)** — 22's layout for project **Billing API** (key BILL, description "Invoices, payments and the billing webhooks."): after Description, **Client** select "Northwind Health" (with "Billable time for this project resolves through the client unless you set it here.") and **Billable by default** segmented **Inherit from client (Billable)** | Billable | Non-billable. Save changes enabled ("Unsaved changes").

**Tag a row (30k)** — 21g2's dialog for **Client meeting**: "Client meeting — choose the client; tag a project if it was for one." Project (optional) [BILL Billing API ×]; Client (required, small "Required" tag) with the open list "Contoso Retail · Fabrikam Labs · Northwind Health" and Northwind Health highlighted; Back / **Add row**.

## States
- 30 — Activities (main), Show archived off.
- 30b — Edit activity panel (Support & on-call, selected teams).
- 30c — Clients, Active.
- 30d — Edit client dialog (Northwind Health).
- 30e — Policy with a scheduled change.
- 30f — Edit scheduled change panel.
- 30g — Policy history.
- 30h — Archive activity confirmation.
- 30i — Manage categories dialog.
- 30j — Project settings → General with Client and Billable by default.
- 30k — My timesheet: tag a Client meeting row with a client.

## Motion spec (for the build; Stitch is static)
- First paint: tiles and the group cards fade+rise 8px, staggered 60ms.
- Panels (30b, 30f) slide in from the right 200ms with the backdrop fading; dialogs scale from 98% + fade 150ms.
- Archive: the row fades and collapses 200ms and the Archived tile ticks up; Restore reverses it.
- Saving a policy change: the scheduled banner crossfades its rows; Cancel change collapses the banner 200ms.
- Move up/down: the row slides one position 150ms.
- `prefers-reduced-motion`: instant.
