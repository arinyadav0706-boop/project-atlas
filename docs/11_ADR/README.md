# Architecture Decision Records

ADRs record significant, hard-to-reverse engineering decisions: the
context, the decision, alternatives considered, and consequences. Use
`template.md` for new records. Never edit an accepted ADR's decision in
place — supersede it with a new numbered ADR that links back.

| ID | Title | Status |
|---|---|---|
| [0001](0001-feature-first-modular-monolith.md) | Feature-First Modular Monolith | Accepted |
| [0002](0002-tech-stack-selection.md) | Core Technology Stack Selection | Accepted |
| [0003](0003-authentication-strategy.md) | Authentication Strategy (Auth.js, SSO-first) | Accepted |
| [0004](0004-hosting-storage-portability.md) | Hosting/Storage Strategy (Vercel+Supabase now, Docker+Azure portable) | Accepted |
| [0005](0005-deferred-domain-restricted-signin.md) | Configurable, Deferred Domain-Restricted Sign-In | Accepted |
| [0006](0006-dual-distribution-strategy.md) | Dual Distribution Strategy — SaaS + Self-Hosted | Accepted |
| [0007](0007-board-card-ordering.md) | Board Card Ordering — Float Fractional Indexing | Superseded by 0009 |
| [0008](0008-board-project-level-composable-filters.md) | Board is a Project-Level View with Composable Filters | Accepted |
| [0009](0009-board-card-ordering-lexorank.md) | Board Card Ordering — String Fractional Ranking (LexoRank-style) | Accepted |
| [0010](0010-board-rank-collision-free-keys.md) | Board Rank — Collision-Free Keys for Concurrent Reordering | Accepted |
| [0011](0011-optimistic-concurrency-issue-mutations.md) | Optimistic Concurrency Control for Issue Mutations | Accepted |
| [0012](0012-home-unified-attention-model.md) | Home — Unified Attention Model (not per-module gadgets) | Accepted |
| [0013](0013-unified-rank-scoped-reorder.md) | One Rank, Many Views — Scoped Reorder for Board & Backlog | Accepted |
| [0014](0014-sprint-assignment-and-backlog-section.md) | Sprint Assignment as a Move Operation; Sprint as a Backlog-Page Section | Accepted |
| [0015](0015-multi-sprint-planning.md) | Multi-Sprint Planning on the Backlog Page | Accepted |
| [0016](0016-comments-architecture.md) | Comments — Extensible Architecture | Accepted |
| [0017](0017-attachments-storage-architecture.md) | Attachments — Provider-Agnostic Storage Architecture | Accepted |
| [0018](0018-labels-and-components.md) | Labels & Components — Governance and Data Model | Accepted |
| [0019](0019-notifications-delivery.md) | Notifications — Synchronous Fan-out with a Future Event Seam | Accepted |
| [0020](0020-reports-registry.md) | Reports — Pluggable Report Registry over Existing Data | Accepted |
| [0021](0021-search-architecture.md) | Search — Postgres Full-Text via a Swappable Repository | Accepted |
| [0022](0022-admin-control-plane.md) | Admin — Capability-Gated Control Plane with Pluggable Sections | Accepted |
| [0023](0023-feature-flags.md) | Feature Flags — Typed Registry with Per-Org DB Overrides | Accepted |
| [0024](0024-permission-engine-org-admin-lead.md) | Centralized Permission Engine; Org Admins Are Effective LEAD Everywhere | Accepted |
| [0025](0025-navigation-two-rail-registry.md) | Navigation — Registry-Driven Two-Rail Sidebar | Accepted |
| [0026](0026-issue-hierarchy-epic.md) | Issue Hierarchy — Single-Level Epic → Child, Detach-on-Delete | Accepted |
| [0027](0027-profile-self-service-account.md) | Profile — Self-Service Account Settings on the Existing User Row | Accepted |
| [0028](0028-rate-limiting.md) | Rate limiting (DB-backed, portable) | Accepted |
| [0029](0029-session-revocation.md) | Session revocation via per-request state recheck | Accepted |
| [0030](0030-time-tracking.md) | Time tracking model (estimate + work logs) | Accepted |
| [0031](0031-org-team-model.md) | Org / Team model (people axis, matrix org) | Accepted |
| [0032](0032-manager-visibility.md) | Manager visibility (a third authorization axis) | Accepted |
| [0033](0033-demo-seed-data.md) | Demo / seed data as a single deletable organization | Accepted |
| [0034](0034-workload-model.md) | Workload measured as remaining effort against a weekly reference | Accepted |
| [0035](0035-workload-time-phasing.md) | Time-phased workload (the people × weeks grid) | Accepted |
| [0036](0036-charting-library.md) | Apache ECharts is the single charting standard | Accepted |
| [0037](0037-sprint-burndown.md) | Sprint burndown — replaying history we actually have | Accepted |
| [0038](0038-mentions-and-threads.md) | Mentions, participation, and comment threads | Accepted |
| [0039](0039-next16-react19-upgrade.md) | Next 16 / React 19, and a version policy so this is the last forced one | Accepted |
| [0040](0040-saved-views-and-cross-project-queries.md) | Saved views and cross-project issue queries | Accepted |
| [0041](0041-bulk-edit.md) | Bulk edit: partial success, and no per-issue version | Accepted |
| [0042](0042-custom-fields.md) | Custom fields: an org library, per-project enablement, typed EAV | Accepted |
| [0043](0043-custom-field-filtering.md) | Filtering by custom fields | Accepted |
| [0044](0044-dashboards.md) | Dashboards | Accepted |
| [0045](0045-subtasks.md) | Subtasks: a second hierarchy level, Jira's model | Accepted |
| [0046](0046-issue-dependencies.md) | Issue Dependencies: typed links, one cycle rule, warn-don't-block | Accepted |
| [0047](0047-timeline.md) | Timeline: a start date, a bounded axis, and conflicts nobody else shows free | Accepted |
| [0048](0048-calendar.md) | Calendar | Accepted |
| [0049](0049-custom-statuses-and-workflow.md) | Custom statuses and workflow | Accepted |
| [0050](0050-automations.md) | Automations | Accepted |
| [0051](0051-recurring-issues.md) | Recurring issues | Accepted |
| [0052](0052-public-api-and-webhooks.md) | Public REST API and webhooks | Accepted |
| [0053](0053-code-integration.md) | Code integration (GitLab first, provider-agnostic) | Accepted |
| [0054](0054-backfill-and-provider-auth.md) | Backfill, and authenticating to the git host | Accepted |
| [0055](0055-v1-v2-ui-transition.md) | Shipping the V2 UI without forking the product | Superseded by 0060 |
| [0056](0056-time-reporting.md) | Time reporting for HR: who logged what, against what capacity | Proposed; section 4 superseded by 0059 |
| [0057](0057-home-personal-work-dashboard.md) | Home becomes a personal work dashboard (supersedes ADR-0012's frozen section set) | Accepted; panel set amended by 0067 |
| [0058](0058-unify-ui-branches-on-main.md) | One UI on `main` — this branch's design system, main's pages | Accepted |
| [0059](0059-timesheets-and-activities.md) | Weekly timesheets, org-defined activities, and approval | Accepted |
| [0060](0060-ui-rollout-local-branches.md) | Roll out the new UI from local branches, without a flag | Accepted |
| [0061](0061-issue-activity-from-audit-log.md) | An issue's Activity tab reads the audit log by issue id | Accepted |
| [0062](0062-files-on-comments.md) | Files on comments are issue attachments linked to the comment | Accepted |
| [0063](0063-watch-an-issue.md) | Watching an issue: participants watch by default and can unwatch | Accepted |
| [0064](0064-board-swimlanes-and-sort.md) | Board swimlanes and sort | Accepted |
| [0065](0065-backlog-paging-epic-groups-sprint-dialogs.md) | Backlog paging, epic groups and the sprint dialogs | Accepted |
| [0066](0066-reports-work-flow-and-chart-motion.md) | The Work flow report, the Stitch 16 Reports page and chart motion | Accepted |
| [0067](0067-home-panel-set-and-team-panels.md) | Home's Stitch 02 panel set, and who sees the team panels (amends 0057) | Accepted |
| [0068](0068-customize-home-layout.md) | Customize Home: a saved layout per person (rows reorder, panels hide) | Accepted |
| [0069](0069-issues-workspace-view-panel.md) | The Stitch 13 Issues workspace: view panel, view counts, people picker (amends 0040) | Accepted |
| [0070](0070-timeline-epic-groups-and-totals.md) | The Stitch 14 Timeline: epic groups, true totals, the tray as a table (amends 0047) | Accepted |
| [0071](0071-calendar-stitch-15.md) | The Stitch 15 Calendar: one header line, a true Unscheduled total, start-only issues (amends 0048) | Accepted |
| [0072](0072-dashboards-stitch-17.md) | The Stitch 17 Dashboards: list sort (migration), issue age, avatars (amends 0044) | Accepted |
| [0073](0073-workload-stitch-18-19.md) | The Stitch 18–19 Workload: a team filter for "View unestimated", All people by band (amends 0034, 0040) | Accepted |
| [0074](0074-my-team-stitch-20.md) | The Stitch 20 My team: one table, active people only (amends 20_teams) | Accepted |
| [0075](0075-timesheets-stitch-21.md) | The Stitch 21 Timesheets: a restyle, plus pinned-row category and age-locked Unlock fixes (amends 37_timesheets) | Accepted |
| [0076](0076-inbox-stitch-04.md) | The Stitch 04 Inbox: issueId/projectId on notifications (migration), filters and summary (amends 10_notifications) | Accepted |
| [0077](0077-command-palette-stitch-03.md) | The Stitch 03 command palette: richer results, people search, recent, counts (amends 12_search) | Accepted |
| [0078](0078-project-settings-stitch-22.md) | The Stitch 22 Project settings: one URL per section, old link kept (amends 03_projects, 17, 18, 24, 30) | Accepted |
| [0079](0079-automations-recurring-stitch-23.md) | The Stitch 23 Automations and Recurring work: issueId on runs, a deactivated assignee fails the occurrence (amends 31_automations, 32_recurring) | Accepted |
| [0080](0080-admin-org-users-teams-stitch-24.md) | The Stitch 24 Admin: section nav, user tile totals, avatars and current team in the pickers, your own row locked on the server (amends 13_admin, 14_user_management BR-9, 20_teams) | Accepted |
| [0081](0081-admin-governance-stitch-25.md) | The Stitch 25 Admin: custom fields, code, feature flags, and an audit log with names, sentences, the full action list and inclusive day filters; editable backfill window; last run per repository (amends 13_admin, 24_custom_fields, 34_code_integration, 35_code_backfill) | Accepted |
| [0082](0082-developer-stitch-26.md) | The Stitch 26 Developer page: the 836-line view split, KPI tiles from the lists, caps shared with the server, scope chips by risk, deliveries that open to stored fields only (amends 33_public_api) | Accepted |
| [0083](0083-timesheet-approvals-team-view-capability-grants.md) | Timesheet approvals inbox, team timesheets, and per-person capability grants: `VIEW_TIME_REPORTS` reaches non-admins by a grant (`user_capability_grants`), one visibility rule for whose hours you see (closes ADR-0059 Q6; amends ADR-0022 §1, 37_timesheets, 14_user_management, 13_admin, 02_home) | Accepted |
| [0084](0084-timesheet-admin-activities-clients-policy.md) | Timesheet admin: one Admin → Timesheets section (Activities · Clients · Policy) behind a new admin-only `MANAGE_TIMESHEETS`; archive-never-delete for activities, categories and clients; team visibility includes sub-teams; a project's client and billable default in Project settings; "client required" enforced once a client exists; policy changes from the next period with one replaceable, cancellable scheduled change (proposed migration on `timesheet_policies`) (amends ADR-0059 §3.1, §3.5, Q14; ADR-0080; 37_timesheets; 13_admin; 03_projects) | Accepted |
| [0085](0085-time-reports-v2-csv-export.md) | Time reports v2 and CSV export: a Reports tab everyone sees, scoped by ADR-0083's rule plus self (approvers get nothing extra, 404 out of scope); All logged / Approved only; group by person, project, activity or client, all reconciling; "Logged vs expected" replaces "utilisation" (12_Metrics §10); Summary/Detailed report CSV and a Team week CSV — who can export = who can see, streamed, capped at 100,000 rows, audited `TIME_EXPORTED`; no migration (supersedes ADR-0056 §3, §5–§7; amends ADR-0083 §4, 36_time_reports, 38_timesheet_approvals) | Accepted |
| [0086](0086-notification-comment-link-and-recall-notice.md) | Notifications open the comment and a recalled week tells its approvers: nullable `notifications.commentId` (FK, not backfilled) written by the mention/comment notifier, `link` = `commentPermalink` (a reply opens its root's thread at the reply), older rows and deleted comments open the issue; new `NotificationType.TIMESHEET_RECALLED` to the holders of the slots a recall skipped (stand-in admin slot → every admin), linking to `/timesheets?timesheet=<id>`; migration `20261227100000_notification_comment_and_recall` (amends ADR-0076, ADR-0059 §6.3, 37 BR-25a/BR-35) | Accepted |
| [0087](0087-webhook-redelivery.md) | Webhook redelivery: a new delivery row with the stored payload plus `redeliveryOf`, signed fresh at send time; allowed on a disabled webhook as one attempt that leaves it off and its failure count unchanged; 404 for a deleted webhook; 10 per webhook per minute; no migration (amends 33_public_api BR-16, ADR-0052 §8–§9) | Accepted |
| [0088](0088-issue-resolved-at.md) | `Issue.resolvedAt`: a resolution date set on entering a Done-category status, kept on Done → Done, cleared on leaving, by one shared rule every status writer calls; a status category change rewrites it and bumps versions; backfilled from the audit log; `completedFrom/To` issue filter; Home's Completed reads it and opens its list (amends 04_issues, 30_workflow, 02_home BR-10/BR-18, 12_Metrics) | Accepted |
| [0089](0089-attachment-preview.md) | Attachment preview: a proxied `GET /attachments/{id}/preview` (same RBAC as download) that inlines only raster images and PDF whose stored type, extension and magic bytes agree, with `nosniff`, a `sandbox` CSP and same-origin framing; everything else, SVG/HTML included, is an untyped attachment; PDFs in `<object>` (Chrome blocks its viewer in a sandboxed iframe); CSS-sized original images as thumbnails; delete's Undo held in the browser, no restore endpoint, no schema change (amends ADR-0017 §4–§6, 09_attachments) | Accepted |
| [0090](0090-project-creation-policy.md) | Who can create projects: `Organization.projectCreationPolicy` (EVERYONE default · RESTRICTED), a grantable `CREATE_PROJECTS` on ADR-0083's grants, a 403 in `ProjectService.create`, and project requests (`project_requests`, `/projects/requests`: request → approve through the same create path with the requester as LEAD, or decline; cancel; three new notification types) (amends ADR-0083 §1, ADR-0022 §1, 03_projects, 13_admin, 14_user_management, 15_roles, 10_notifications; closes ADR-0057 follow-up 4) | Accepted |
| [0091](0091-true-burndown-committed-scope.md) | True burndown and committed scope: `sprint_scope_issues` rows at start (committed, sizes frozen) and at completion (DONE / CARRIED_OVER / REMOVED), `sprints.completedAt`; burndown starts from committed, steps with scope added or removed, ends at carry-over; velocity committed vs completed by completion date; one-day ideal reaches zero; running sprints backfilled "late" (supersedes ADR-0037 §1 for tracked sprints; amends 11_reports BR-1/BR-4, 07_sprint BR-3, 12_Metrics §3/§6) | Accepted |
| [0092](0092-delivery-view-throughput.md) | The Delivery page: throughput and cycle time on `Issue.resolvedAt` (a re-finished issue counts once, in its latest week; cycle time = first In Progress → last move into Done, Done now; median, mean, nearest-rank p85), Monday–Sunday UTC weeks through the shared day helper (ADR-0095 dependency), a status rollup by project and by the assignee's team (direct members, nested for reading, No team and Unassigned rows), every number linked, for every member over all active projects (exception to ADR-0040 §1, with the list-scope gap stated); `GET /reports/delivery`; no migration. §6 dashboard widgets: built in ADR-0097 after the enum change was approved (amends 11_reports v4.0, 12_Metrics §5/§13/§14, 25_dashboards; closes RP-5) | Accepted |
| [0093](0093-my-day.md) | My Day: a private, ordered plan of issues for the organization's today (`day_plan_items`); suggestions are offered, never added; ticking never changes the issue; no manager view | Accepted |
| [0094](0094-issue-checklists.md) | Checklists inside an issue: one unnamed list per issue (`issue_checklist_items`), items are steps (no owner, no due date), dense positions under an issue row lock with a 100-item cap, no item versioning, issue-edit RBAC, one Activity line per change but none for reorders, no notifications, progress shown but never a gate, convert-to-subtask through the existing subtask path (amends 04_issues; relates to ADR-0045) | Accepted |
| [0095](0095-organization-time-zone-today.md) | "Today" is the organization's day everywhere: the timesheet policy's zone in force, UTC when none; one server helper (`orgClock`) and one client hook (`useOrgToday`); due filters, overdue, Home, Workload weeks, Calendar/Timeline today, work logs and recurring due dates agree with timesheets; no migration (amends 12_Metrics rule 8, 29 BR-11, 28 BR-24, 19 BR-2, 32 BR-10, ADR-0051 §7) | Accepted |
| [0096](0096-one-people-visibility-rule.md) | One people-visibility rule (`PeopleVisibility` in the authorization feature) with each surface's org-wide capability passed in, the full access matrix; person-level management reads audited `MANAGEMENT_VIEW` once per viewer/person/surface/UTC day; an issue list filtered to a report or managed team reads every active project they work in, so My team and Workload links count what Workload counts; no migration (carries out ADR-0032; amends 20_teams, 21_workload, 02_home, 22_saved_views, 36_time_reports, 38_timesheet_approvals, 13_admin) | Accepted |
| [0097](0097-dashboard-delivery-widgets.md) | Delivery cards on dashboards: `DashboardWidgetType` + `THROUGHPUT`, `CYCLE_TIME`, `DELIVERY_ROLLUP` (migration `20261227170000_dashboard_delivery_widgets`); options `{weeks 4/12/26, projectId, teamId, groupBy (rollup)}` in the existing `filter` JSON, sent as `options` and Zod-validated per type, strict (unknown keys 422), project/team checked against the org at save; data is `DeliveryService.get` mapped without arithmetic, shared per distinct question; every active project for every viewer of the dashboard (exception to ADR-0044 §2 / BR-3); links via the page's `deliveryIssuesHref`; a dropped project or team renders unavailable; lazy card chunk (accepts ADR-0092 §6; amends 25_dashboards v2.1, 03_Database, openapi, 12_Metrics) | Accepted |
| [0098](0098-report-links-read-every-active-project.md) | Report links open the Issues workspace over every active project: `IssueFilter.scope=all` (query `scope=all`), set by Delivery's cross-project links, reads every ACTIVE project in the organization (the set Delivery counts) instead of the caller's member projects; a clearable "All active projects" chip; saved views keep it in their filter, panel counts and chip names read the same scope; rows the caller can't edit are `readOnly` (checkbox disabled), writes still 403; `DeliveryDto.listScope` and its note removed; daily `/issues`, saved views and dashboards unchanged; no migration (amends ADR-0040 §1, ADR-0092 §4, 22_saved_views BR-1/BR-2, 11_reports, 12_Metrics §13; closes RP-21) | Accepted |
| [0099](0099-saved-view-grouping.md) | The cross-project Issues workspace groups by assignee or priority (`/issues?group=`), sharing the project page's grouping module (`issues/lib/issue-grouping.ts`, `groupHeading`); `GET /api/issues/groups` (one `groupBy` only when ≤ 10,000 match, else flat with a notice) and `/groups/page` (one group's next page, over the unnarrowed scope); `saved_views.group` nullable `SavedViewGroup { ASSIGNEE, PRIORITY }` (null = flat, no NONE), migration `20261227180000_saved_view_grouping`; Home's Upcoming header links "Due today by assignee" (amends 22_saved_views, 04_issues BR-19, 02_home BR-16; closes FILT-12) | Accepted |
| [0100](0100-home-team-load-panel.md) | A Team load panel on Home (`teamLoad`, eighth row `load`, third by default): Workload's default team in three bands (Overloaded, Balanced, Has room with idle first), five names each linking to the Workload drill-in, mapped from `WorkloadService.getWorkload` with no arithmetic (integration-tested equal to `GET /api/workload`); for exactly the people-visibility rule's team path (managers, admins with `MANAGE_TEAMS`; not project leads); a roll-up, so not audited; server component, no client JS; no team switcher (HOME-30); `HomeDto.teamLoad?`, layout rows eight; no migration (amends 02_home v4.3, 21_workload, 12_Metrics §2, ADR-0096 matrix) | Accepted |
| [0101](0101-people-directory-and-person-picker.md) | An organization people directory and one person picker: `GET /people` (any active member; own org only; active, non-deleted people; id, name, email, avatar, team and, with `projectId`, their role there; `(name, id)` keyset pages of ≤ 50; never role, status or sign-in fields), and a WAI-ARIA combobox picker that lists people on open, searches server-side, shows people who can't be picked disabled with the reason, single or multiple, lazy-loaded; replaces the Email box in project Add a member (several at once, one role) and the admin Teams manager and add-member fields (dropping their unbounded user read); no migration (amends 03_projects BR-6, 20_teams) | Accepted |
| [0102](0102-issue-list-sort-and-title-trigram-indexes.md) | Two `issues` indexes for the cross-project list: `(updatedAt DESC, id)` for the default order and a GIN `gin_trgm_ops` index on `title` for substring search, enabling `pg_trgm` (migration `20261228100000_issue_list_sort_and_title_trigram`; the operator class schema is resolved at run time for hosts that keep extensions outside `public`); founder-approved 2026-12-28 (closes PERF-27; PERF-28 follows) | Accepted |
| [0103](0103-epic-lookup-indexes.md) | Two `issues` indexes for epic lookups: `(epicId)` for an epic's children (Timeline roll-up, child lists) and `(projectId, type, createdAt DESC, id DESC)` for a project's epics in picker order — composite rather than partial, since Prisma 5 can't declare a partial index without drift (migration `20261229100000_epic_lookup_indexes`; founder-approved 2026-12-29; closes PERF-34, PERF-35) | Accepted |
