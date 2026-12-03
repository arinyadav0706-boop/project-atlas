# Screen 10 — Issue detail drawer (brief)

Opens over Board/Backlog/Issues. Source: `issue-detail-view.tsx` (hierarchy, subtasks, links, development, details), modules 04, 08 comments, 09 attachments, 19 time tracking, 26 subtasks, 27 dependencies, 34 code integration, 17 labels, 18 components, 24 custom fields.

## Design
- Right drawer 640px, full page height of the canvas, white, left radius 16, shadow; board dimmed (24% scrim, absolutely positioned).
- Header: breadcrumb "Platform / Epic SSO revamp / PL-142", actions (copy link, open full page, watch, ⋯, close). Title 22/600.
- Control row: status dropdown pill (only legal next statuses enabled), assignee, priority, sprint, due date. No story points.
- Tabs: Details · Comments 6 · Activity · Time.
- Details: description; Subtasks (2/5, rows with status pills, "+ Add subtask"); Linked issues ("Blocked by" PL-131, "Relates to"); Development (branch, 3 commits, MR open); Attachments; right-side meta column (reporter, labels, components, epic, start/due, custom fields, created/updated).
- 10b Comments tab with composer + @mention autocomplete.
- 10c Time tab: estimate 8h, logged 6h 30m, remaining 1h 30m bar; "Log time" form (duration, date, note); work-log list (paged).

## 10d Activity tab (added 2026-11-17)
Per-issue history from `audit_logs` (index entityType+entityId+createdAt). Real events only: status changes (menu, board drag, bulk edit), estimate set, comments, attachments uploaded/deleted, work logged, automation changes (badge "Automation", never a person — automations BR-3). Filter All/Status/Comments/Files/Time, newest first, grouped by day, "Show older activity" paging.
Not audited today: assignee, priority, due date, sprint, labels, title. Needs backend work before it can appear.
