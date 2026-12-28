# ADR-0094: Checklists inside an issue — one list, items are steps, convert to subtask

**Status:** Accepted (2026-12-27). Arin decided to build checklists and approved the schema addition.
**Date:** 2026-12-27
**Deciders:** Founders (Arin, 2026-12-27: "Build both" — My Day and checklists)
**Relates to:** ADR-0045 (subtasks), ADR-0061 (Activity from the audit log),
ADR-0019 (notifications), `docs/02_Modules/41_checklists.md`

## Context

The V2 plan (`00_Product/05_V2_Management_Visibility_Layer.md`, Epic 5) promised
"subtasks (parent/child issues) + lightweight checklists", and the CEO's test
"a developer plans their day in EAGLES instead of a notebook" needs the second.
Subtasks shipped (ADR-0045). ADR-0045 §1 settled only that a subtask is not a
checklist item, because a subtask needs its own owner, status and time. What a
checklist *is* was left open.

Forces:
- It has to stay light. If adding a step costs as much as creating an issue,
  people keep the steps in a notebook, which is the failure the CEO named.
- It must not become a second, weaker subtask. Every field an item gains
  (assignee, due date, status) is a field the subtask already has, and the two
  would compete.
- It must not pollute the numbers EAGLES sells on: workload, velocity and cycle
  time are derived from issues and status transitions (ADR-0031, ADR-0034).
- Activity and notifications already have rules (ADR-0061, ADR-0019) that a
  tick-heavy feature could drown.

## Decision

Each issue has **one unnamed checklist of plain-text items** (`issue_checklist_items`),
any of which can be **converted into a subtask** through the existing subtask
path. Specifically:

1. **One list per issue, no checklist table.** Items hang off `issueId`. Named,
   multiple checklists (ClickUp) are deferred (SUB-10): every Jira checklist app
   starts with one list, and the second list is mostly wanted for templates,
   which are deferred too.
2. **An item is a step**: text (≤ 500), done, position, `doneBy`/`doneAt`, audit
   fields, soft delete. No assignee, no due date. A step that needs an owner is
   a subtask, and the conversion is one click (BR-9) — that is what keeps the
   two from competing.
3. **Dense integer positions**, renumbered in a transaction on move, under a
   `SELECT … FOR UPDATE` on the issue row. With a cap of 100 items, a move writes
   at most 100 tiny rows. A fractional rank (ADR-0009) would make a move one
   write, but needs the `COLLATE "C"` handling and buys nothing at this size.
   The same row lock makes the 100-item cap exact under concurrent adds.
4. **No item versioning.** Two people editing one item's text is last-write-wins.
   Items are a sentence long; the optimistic-concurrency machinery of ADR-0011
   exists for issues because a lost update there loses a status or an assignee.
5. **Permissions are issue edit, verbatim**: MEMBER/LEAD (ADMIN as LEAD) on an
   active project, checked in the service. VIEWER 403, archived 409.
6. **History at action granularity, reorders excluded.** One audit row per add,
   edit, tick, untick, delete, restore and convert, with the item's text
   snapshotted in `afterData` and `issueId` set so the Activity tab's one
   indexed read picks it up (ADR-0061). Reordering is not recorded.
7. **No notifications, automations or webhooks.** The notifier fires on
   assignment, mention, comment and status change; field edits notify nobody,
   and a tick is a field edit. A watcher who wants to see progress sees it on
   the card.
8. **Progress is displayed, never enforced.** `done/total` on the title row,
   cards and list rows. It does not block Done (unlike subtasks, ADR-0045 §8),
   does not auto-transition, and is not a metric.
9. **Convert = create subtask, then delete item.** It calls
   `IssueService.createSubtask`, so caps, required fields, sprint-following,
   RBAC and the subtask's own Activity are inherited, not reimplemented. Not one
   transaction: the subtask path has its own writes and side effects (key
   counter, automations, webhook). Ordering the two steps means the only
   possible partial state is "subtask created, item still there" — a duplicate
   the user can delete, never a lost step.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Markdown `- [ ]` in the description (Linear) | Free to build, but a checkbox inside prose can't be counted on a card, ticked without editing the description (and its version), or recorded as "checked X" in Activity. |
| Several named checklists per issue (ClickUp) | A second table and a second level of UI for a need nobody has raised yet; one list covers the notebook case. Additive later (SUB-10): the items would gain a `checklistId`. |
| Item = lightweight issue with optional assignee (ClickUp items) | Rebuilds the subtask badly; ADR-0045 §1 is exactly the argument against it. |
| Fractional `rank` string like issues | One write per move, but collation handling and a rebalancing story for a list capped at 100. |
| Notify watchers on every tick | A ten-item checklist ticked in a sitting would be ten notifications per watcher; the Inbox would stop being read. |
| Block Done while items are open | Turns a memory aid into a workflow gate; a forgotten tick would block a real transition. Left as an opt-in per-project rule for later (SUB-17). |

## Consequences

- Positive: steps live with the issue; progress is visible on every card without
  opening it; the step-to-subtask path means no-one has to choose up front.
- Positive: zero effect on metrics, workload, sprints or notifications.
- Negative / trade-offs accepted: a new table read on every card list (one
  `issueId`-indexed sub-select returning booleans, at most 100 per issue);
  last-write-wins on concurrent text edits and reorders; conversion is two
  steps, not one transaction.
- Follow-up actions required: SUB-10 … SUB-17 in the backlog (named lists,
  multi-line paste, templates, item assignees, reverse/bulk convert, search,
  public API, Done gate).

## Amendment — 2026-12-28: convert claims the item first

§9's order let two concurrent conversions of one item both pass the "item
is live" check and make two subtasks (proven 5 of 5 on Postgres). The order
is now **claim, create, give back on failure**: the item is soft-deleted
only if still live and unchecked, in one conditional statement; exactly one
request wins, the other answers 404 like any item already gone. The winner
then creates the subtask; if that throws (an Epic parent, the subtask cap,
a required field), the claim is undone, so the item is back in place and
§9's guarantee — never a lost step — holds. The give-back ignores the
100-item cap: an item that never meant to leave outranks a cap that a
concurrent add filled in the same instant. The one remaining partial state
is a crash between claim and give-back, which leaves the item soft-deleted
and restorable, not gone. The panel also disables "Convert to subtask"
while a conversion is in flight. 41_checklists BR-9.

## Amendment — 2026-12-28: a multi-line paste adds one item per line (SUB-11)

BR-4 folded every line break into a space, so pasting a list made one long
item. The add field now treats a paste of two or more non-empty lines as that
many items, in order. They go to the server as `{ texts: [...] }` on the same
`POST /api/issues/{issueId}/checklist` — an array body rather than a bulk
endpoint, because it is the same resource, answer and errors — and are written
in **one transaction under the issue's row lock**, exactly like a single add,
so the 100-item cap stays exact. The paste is **all or nothing**: if the lines
would take the list past 100 nothing is added, and the 409 says how many would
have fit; a single add or a second paste racing it is serialised by the lock.
Every line passes `checklistTextSchema` (trim, 1–500, no NUL); one bad line
refuses the request (422 naming `texts.N`), and the panel refuses it before
sending with "Line N: …". Each item still writes its own `CHECKLIST_ITEM_ADDED`
audit row, so Activity reads as if they had been added one by one. `{ text }`
keeps folding line breaks for API clients. 41_checklists BR-4, §4, §5, §7.
