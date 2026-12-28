# 41 — Checklists

- **Status:** v1.0 — V2 module (Epic 5 of `00_Product/05_V2_Management_Visibility_Layer.md`)
- **ADR:** `docs/11_ADR/0094-issue-checklists.md`
- **Extends:** `04_issues.md` (a checklist lives inside an issue), `26_subtasks.md`
  (an item can become a subtask)
- **Touches:** 05_board (card progress), 04_issues (page, drawer, list-row progress),
  10_notifications (deliberately none), 13_admin (audit actions)

## 1. Overview

A list of small steps inside one issue — "Write tests", "Update the runbook",
"Ping security" — that one person ticks off while doing the issue. The V2 plan
promised "subtasks (parent/child issues) + lightweight checklists"; subtasks
shipped first (ADR-0045), and ADR-0045 §1 decided only that a subtask is **not**
a checklist item. This module is the other half.

The line between the two is the one ADR-0045 drew: a **subtask** is work with its
own owner, status and time, and shows up in Workload; a **checklist item** is a
step with none of those. When a step turns out to need an owner, it is converted
into a subtask (BR-9).

How the comparable tools do it, and what we took:

| Tool | Model | Taken / not |
|---|---|---|
| Jira | No native checklist; Marketplace apps ("Issue Checklist", "Smart Checklist") add one list per issue, sometimes several, plus action items in Confluence. Items can be turned into sub-tasks. | One list per issue; convert to subtask. |
| ClickUp | Several **named** checklists per task, nested items, assignees on items; an item can become a subtask. | Convert to subtask. Not named lists, nesting or item assignees (§8). |
| Asana | Subtasks only; the lightweight case is a subtask with no assignee. | Not taken — ADR-0045 already chose full subtasks. |
| Linear | Markdown `- [ ]` checkboxes inside the description; sub-issues for real work. | Not taken — a checkbox in prose can't be counted on a card or recorded in Activity. |

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | **One checklist per issue**, unnamed (the section is titled "Checklist"). Every issue type may have one, including Epics and Subtasks — the issue is the container, so there is no checklist row to create first. Named, multiple checklists are deferred (SUB-10). |
| BR-2 | An item is a **step, not an issue**: text, done, position, who ticked it and when. No assignee, due date, status, estimate, comments or attachments. A step that needs any of those is converted into a subtask (BR-9). |
| BR-3 | At most **100 live items per issue**. The 101st add is a 409, and so is restoring a deleted item into a full list. Beyond 100 it is not a checklist, it is a plan, and it belongs in subtasks or issues. Enforced under a row lock on the issue, so two simultaneous adds at 99 can't make 101. |
| BR-4 | Item text is **plain text, 1–500 characters after trimming**, on one line: line breaks are folded into spaces. Not Markdown — a step is a sentence, and rendering it would make the edit box and the row disagree. The exception is a **multi-line paste into the add field** (SUB-11): there each non-empty line becomes its own item, in order, added in one request under the same lock and cap as a single add — all of them, or none if they would pass 100 (BR-3), with a message saying how many would fit. Each line is checked by the same text rule; one bad line refuses the paste and names the line. |
| BR-5 | **Permissions follow issue edit exactly** (`04_issues.md` BR-2). Anyone who can see the issue sees its checklist. Adding, editing, ticking, reordering, deleting, restoring and converting need write access: project `MEMBER` or `LEAD` (org `ADMIN` acts as `LEAD`, ADR-0024). A `VIEWER` gets 403. Every write on an **archived** project is a 409 ("Archived projects are read-only"). Enforced in the service; the UI's read-only state is a convenience, not the boundary. |
| BR-6 | Ticking records **who and when** (`doneById`, `doneAt`); unticking clears both. Ticking a done item or unticking an open one is a no-op that writes nothing — not an Activity line, not an `updatedAt`. The database refuses `done` without `doneAt` and the reverse. |
| BR-7 | **Order** is a dense, 0-based `position` among the issue's live items. A new item goes to the end. A move names the index the item should end up at and rewrites the positions that changed, in one transaction under the issue's row lock. Items carry no version: two people reordering at once is last-write-wins on order, and nothing is lost but an ordering. |
| BR-8 | **Delete is soft**, and the toast offers **Undo** for 8 seconds. Undo restores the item at its old place (its position is kept on the deleted row). Restore is subject to the 100 cap (BR-3). |
| BR-9 | **Convert to subtask.** An *unchecked* item on an issue that may parent a subtask (a Story, Task or Bug — `26_subtasks.md` BR-2) can become a subtask. It goes through the existing subtask create path (`IssueService.createSubtask`), so every subtask rule applies unchanged: the 50-per-parent cap, required custom fields, the parent's sprint, RBAC, notifications and Activity. The subtask's title is the item's text; text over 200 characters (the title limit, counted as the title schema counts them) is cut at a word boundary with "…", and the full text becomes the description. The cut never splits a character: an emoji is kept whole or left out of the title. The item is first **claimed** — soft-deleted only if still live and unchecked, in one statement — so two concurrent conversions of one item make one subtask; the other gets a 404, like any item already gone. If the subtask is then refused, the claim is given back and the item is exactly where it was (even if the list filled to 100 meanwhile: the item never meant to leave). A checked item can't be converted (409) — finished work does not need its own issue. |
| BR-10 | **History.** Each add, text edit, tick, untick, delete, restore and conversion writes one audit row, and so one line in the issue's Activity: "checked **Write tests**", "turned **Write tests** into subtask **VWP-12**". The text is snapshotted in the row, so Activity still reads correctly after the item is edited or deleted. **Reorders are not recorded** — "moved item 4 above item 2" tells nobody anything, and drag-sorting a list would bury the real history. |
| BR-11 | **No notifications.** The existing notifier rules (`10_notifications.md`) notify on assignment, mentions, comments and status changes, and nobody is notified of a field edit; a tick is the smallest field edit there is. Watching an issue does not change that. Checklist changes also fire no automations and no webhooks (the public API does not expose checklists — SUB-16). Conversion is the exception by construction: the subtask it creates notifies its assignee like any created issue (it has none, so in practice nobody). |
| BR-12 | **Progress is a count, not a gate.** `done / total` over live items is shown on the issue's title row, in the checklist header, on board cards and on Issues list rows, in the subtask progress style, whenever the issue has at least one item. It does **not** block moving the issue to Done (unlike `26_subtasks.md` BR-7), does not move the issue when the last item is ticked, and feeds no metric — workload, velocity and cycle time ignore it (`12_Metrics/01_Metric_Definitions.md`). A checklist is a memory aid; making it a workflow gate would turn every forgotten tick into a blocked transition. |
| BR-13 | A soft-deleted issue's checklist goes with it: items are only ever read through their issue, so no cascade write is needed, and restoring an issue would bring them back. |
| BR-14 | **Hide checked items** is a per-browser preference (one setting, every issue), not stored on the issue. Hidden items still count in the progress, and the header says how many are hidden. |
| BR-15 | Search, filters, saved views and the public API do not see checklist items (SUB-15, SUB-16). |

## 3. Database

```prisma
model IssueChecklistItem {
  id       String    @id @default(cuid())
  issueId  String
  issue    Issue     @relation(fields: [issueId], references: [id])
  text     String    @db.VarChar(500)
  done     Boolean   @default(false)
  position Int
  doneById String?
  doneBy   User?     @relation("ChecklistItemDoneBy", fields: [doneById], references: [id])
  doneAt   DateTime?
  // audit fields + deletedAt (CLAUDE.md rule 9)

  @@index([issueId, position])
  @@index([doneById])
  @@map("issue_checklist_items")
}
```

Plus, in migration `20261227160000_issue_checklists` and not expressible in
Prisma:

```sql
CHECK ("done" = ("doneAt" IS NOT NULL))        -- BR-6
CHECK (char_length(btrim("text")) > 0)         -- BR-4
```

No `organizationId`: an item is only reached through its issue, whose project
carries the tenant, and every read starts from the issue. No checklist table:
one list per issue (BR-1), so the issue is the list. `doneById` is `SET NULL` on
user delete; users are soft-deleted in practice, so this never fires from the app.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/issues/{issueId}/checklist` | The issue's checklist, progress and the caller's rights. |
| `POST` | `/api/issues/{issueId}/checklist` | Add an item at the end (BR-3, BR-4), or with `{ texts }` several in order, all or none (SUB-11). 201. |
| `PATCH` | `/api/checklist-items/{itemId}` | Edit `text` and/or set `done` (BR-6). |
| `DELETE` | `/api/checklist-items/{itemId}` | Soft-delete (BR-8). |
| `POST` | `/api/checklist-items/{itemId}/restore` | Undo a delete (BR-8). |
| `POST` | `/api/checklist-items/{itemId}/move` | Move to `toIndex` (BR-7). |
| `POST` | `/api/checklist-items/{itemId}/convert` | Turn into a subtask (BR-9). Returns the subtask's id and key plus the checklist. |

Every write returns the whole checklist as it now stands (`Checklist` in
`openapi.yaml`). A list capped at 100 short rows is small, and returning it
means the client never has to replay a write locally to know what the list
looks like — including after a move, where the server is the one that knows
where everything ended up.

Errors: 403 without write access, 404 for an issue or item the caller can't see
(another tenant's is indistinguishable from absent), 409 for an archived project,
the 100 cap (for `{ texts }`, when they would pass it: nothing is added, and the
message says how many would fit), or converting a checked item, 422 for invalid
text (for `{ texts }`, the entry is named: `texts.2: …`), or for a conversion
the subtask rules refuse (an Epic or Subtask parent).

Several items are one request, not a loop of single adds, so a paste can't
half-land when the list fills part-way or another add races it. An array on
the existing POST rather than a new endpoint: same resource, same answer, same
errors, one handler.

`IssueListItem` (every card and list row) gains an optional
`checklistProgress: { done, total }`, present when the issue has items.

## 5. UI

A **Checklist** section on the issue page and in the drawer, under the
description and above Subtasks (steps of *this* issue first, then the issues it
was broken into). Same visual language as the Subtasks panel: section label with
`3/7` and a percentage, a 5px green progress bar, one bordered list.

- **Add inline.** "+ Add checklist item" opens a one-line field; **Enter adds
  the item and keeps the field open** for the next one, Esc (or Done) closes it.
  The field empties as the item is sent, so the next one can be typed while it
  saves; if the add fails, the text comes back only into an empty field, never
  over what was typed since. Same reasoning as the
  subtask quick-add: breaking work down happens while reading the issue.
- **Paste several lines** (SUB-11) into the add field and each non-empty line
  becomes an item, in order, in one request. The paste lands where the cursor
  is, as in a text area, so "Buy " then a paste of "milk⏎eggs" adds "Buy milk"
  and "eggs". The field empties as they are sent; if the add fails, the field
  gets back what was typed before the paste (only if it is still empty), and
  the pasted lines are still on the clipboard. A line the text rule refuses
  refuses the paste with "Line 3: …" and adds nothing. A one-line paste is an
  ordinary paste.
- **Tick** with the row's checkbox; a ticked row is struck through and greyed,
  and its tooltip says who ticked it and when.
- **Edit in place**: click the text (or press Enter on the focused row); Enter
  saves, Esc abandons, an empty edit is refused rather than read as delete.
- **Reorder** by dragging the row's handle, or from the keyboard: ↑/↓ on the
  focused handle, or Alt+↑ / Alt+↓ anywhere on the row; a screen reader hears
  "Moved … to position 2 of 5". Drag uses the browser's native drag and drop,
  not `@dnd-kit`: the issue page doesn't load dnd-kit today, and 16 kB for one
  list would eat its JS budget (PERF-20). Native drag doesn't work in phone
  browsers, so a phone can't reorder yet (SUB-18).
- **Delete** from the row's ⋯ menu; the toast's **Undo** restores it (BR-8).
- **Convert to subtask** in the same menu, on Stories, Tasks and Bugs, for
  unchecked items; the toast links to the new subtask. While one conversion
  is in flight the action is disabled (and reads "Converting…" on its item),
  so a double click can't ask for two subtasks.
- **Hide checked items** toggle in the section header (BR-14); with items hidden
  it reads "Show 3 checked items", and a list whose every item is checked says
  so instead of looking empty.
- **Read-only** (VIEWER, archived project): checkboxes disabled, no add, edit,
  drag or menu. An empty checklist shows nothing for a reader — an empty
  "Checklist" heading with nothing to do under it is noise.
- **Progress elsewhere**: a `☑ 3/7` chip beside the title on the issue page and
  drawer; the same chip (the `checklist` icon, to tell it apart from the subtask
  `check_box` chip) on board cards and Issues list rows.

There is no Stitch frame for this section; it follows Stitch 10/11's Subtasks
panel, which is its neighbour on both surfaces.

## 6. Acceptance Criteria

1. A MEMBER adds three items to a Task; they appear in order and the card on the
   board shows `0/3`.
2. Ticking one shows `1/3` on the page header, the card and the list row, and
   Activity reads "checked *item*"; unticking clears who/when.
3. A VIEWER sees the checklist but every write is a 403; on an archived project
   every write is a 409, and the UI offers none of them.
4. The 101st item is a 409; restoring a deleted item into a full list is a 409.
5. Moving the last item to index 0 puts it first, and the order survives a reload.
6. Deleting an item and pressing Undo puts it back where it was.
7. Converting an unchecked item on a Story creates a subtask with the item's
   text as its title and removes the item; Activity shows the conversion.
   Converting on an Epic is a 422 and leaves the item in place. Two
   conversions of one item at once make one subtask; the other is a 404.
8. Moving an issue with unchecked items to Done succeeds.
9. Reordering writes no Activity line; nobody receives a notification for any
   checklist change.

## 7. Validation

`checklistTextSchema` — string, newlines folded to spaces, trimmed, 1–500; a NUL
character is refused (422, "An item can't contain a NUL (\0) character."), as
Postgres text can't store one.
`createChecklistItemSchema` — `{ text }`.
`createChecklistItemsSchema` — `{ texts: checklistTextSchema[] }`, 1–100 entries
(SUB-11).
`updateChecklistItemSchema` — `{ text?, done? }`, at least one.
`moveChecklistItemSchema` — `{ toIndex: int ≥ 0 }`; an index past the end means
"last".
`MAX_CHECKLIST_ITEMS = 100`, `MAX_CHECKLIST_TEXT = 500`.

## 8. Future Scope

Each is logged in `10_Roadmap/02_Backlog_and_Tech_Debt.md`:

- Several named checklists per issue (ClickUp) — SUB-10.
- ~~Pasting several lines to add several items at once — SUB-11.~~ Done
  2026-12-28 (BR-4, §4, §5).
- Checklist templates ("every bug gets Reproduce / Fix / Verify"), sharing the
  shape of subtask templates — SUB-12.
- An assignee or due date on an item (ClickUp) — deliberately not: that is a
  subtask (BR-2). Revisit only if teams convert most items — SUB-13.
- Converting a subtask back into an item, and bulk convert — SUB-14.
- Search and filters over items ("issues with open checklist items") — SUB-15.
- Checklists in the public API and webhooks — SUB-16.
- An optional per-project rule "Done needs every item ticked" — SUB-17.
- Drag to reorder on touch screens — SUB-18.
