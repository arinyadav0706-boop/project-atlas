# Screen 12 — Create issue dialog (brief)

Source: `create-issue-dialog.tsx`, `createIssueSchema` (issue.schemas.ts), ADR-0045 §1, ADR-0030, ADR-0042.
Opened from "+ Create issue" (top bar / board / list rows). POST `/api/projects/:projectId/issues`.

## Real fields (only these)
- Project (picker; prefilled from the page you are on) — dialog is project-scoped.
- Type: Epic · Story · Task · Bug (Subtask excluded — created from a parent).
- Title* (1–200). Description (≤20,000).
- Priority (default Medium: Lowest/Low/Medium/High/Highest). Assignee. Epic (hidden when Type = Epic). Due date.
- Estimate (minutes, LEAD-only; non-leads see it disabled with "Only project leads can set an estimate").
- Custom fields of the project; required ones marked * and enforced on create (BR-11).
- NOT at create: labels, components, sprint, status (starts To Do), story points (removed by product rule).

## States
- 12: filled form (Bug, "Safari logout clears session cookie", Highest, Arin Yadav, epic SSO revamp, due Nov 28, estimate 4h, Environment = Staging), "Create another" toggle, Cancel / Create issue.
- 12b: validation — empty title ("Title is required"), required custom field "Environment" missing, error summary at top; Create disabled until fixed.
- After create: dark toast bottom-centre "PL-157 created · View issue" (destination = page 11).

## v2 changes (user feedback 2026-11-19)
- Labels, Components and Sprint CAN be set at creation, inside a collapsible "More fields" section (backend extension done separately by Claude Code; design only here). Story points still excluded.
  - Sprint: "Backlog" (default) or an ACTIVE / PLANNED sprint of the project; MEMBER/LEAD only (sprints BR-4).
  - Labels: multi-select of org labels; any member may create a new one inline ("Create label "…"" — labels BR-1, name 1–50 chars, unique per org).
  - Components: multi-select of the project's components.
- Estimate uses the real DurationFields component: two numeric inputs **Hours** and **Minutes (0–59)**, stored as minutes. NOT free text like "1h 30m" or "2d". (Same component is used by the Log time form → 10c / 11 "1h 30m" text input is wrong; build with Hours + Minutes.)
- One calendar icon on Due date. "Assign to me" shortcut. Footer shows "Creates PL-157 in To Do" and "⌘ Enter" hint.

## 12c success (added 2026-11-20)
After Create: toast "PL-157 created · View issue" (→ page 11). With "Create another" ON the dialog stays open, keeps every field except Title and Description (cleared, title focused), footer shows next key "Creates PL-158 in To Do".
