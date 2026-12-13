# Screen 23 — Automations + Recurring work (Project settings)
Route `/projects/:id/settings`, sections **Automations** and **Recurring work**. Source: 31_automations.md, 32_recurring.md, ADR-0050, ADR-0051, 15_roles.md; shipped `src/features/automations`, `src/features/recurrence`, `projects/components/project-settings-view.tsx`. Module scheme: Platform (periwinkle #637AD5, text #4B5FBF, tint #EEF0FB). The accent goes on the section header chip only.
Settings pattern: project header + tabs (view switcher on "Settings"), then a left section pill-nav (240px) and stacked setting cards. Nav = the shipped sections: General · Members · Statuses · **Automations** · **Recurring work** · Components · Labels · Custom fields. Visual style: colourful Reports v3 (`ca98072c…`).

## Real rules used (differs from the prompt pack where noted)
- Rule = **1 trigger, ≤10 conditions (ANDed), ≤5 actions (in order)**; **≤20 rules per project** (BR-1). Show "5 of 20 rules" plus counters "2 of 10 conditions" and "2 of 5 actions" in the builder.
- **Triggers (4 only):** An issue is created · Status changes · The assignee changes · Priority changes. No scheduled or "due date" triggers (future scope).
- **Conditions (6 only):** Issue type is · Priority is · Status category is · Status is · Assignee is (people or Unassigned) · Has label. Each takes a multi-select chip list.
- **Actions (5 only):** Move to status · Assign to (person or unassign) · Set priority to · Post a comment · Notify (**the assignee, the reporter, or one named person**). The prompt pack's **"Notify watchers" is dropped**: no such target exists. There are no smart values, webhooks or branches.
- Outcome pills use the shipped labels **Ran** (green) / **Skipped** (grey) / **Failed** (coral). The prompt pack said "Success".
- Rules act as themselves: comments carry an "Automation" badge (BR-3). Changes a rule makes never trigger another rule (BR-2), so the builder shows that as a one-line caption. A failure never undoes the person's action (BR-4).
- **Run log:** newest first, one sentence per row, with an optional filter by rule (the API's only filter). The API returns at most the latest 100 runs (`take` ≤ 100), so there is no outcome filter and no date filter. Skips name the condition that failed (BR-5).
- Deleting a status a rule uses does not rewrite the rule. The next run **fails** and leaves the issue alone (BR-11/12), and the summary then reads "move it to a status".
- MEMBER/VIEWER can read the rules and the run log, but not create or edit them. LEAD and org ADMIN can (BR-9).
- **Recurring:** a schedule repeats On a schedule or After the last one is done, Daily / Weekly / Monthly × interval 1–24 (**no Yearly**: "Every quarter" = monthly×3, "Every year" = monthly×12). It has weekdays, day-of-month (31st clamps), Skip weekends (daily only), Skip if the last one is still open (fixed only), start date, time, **per-recurrence IANA time zone**, and a stop condition (a date and/or a count, or never). Template fields: title, description, type, priority, assignee, due-in-days. **≤25 per project** (cap is in code, not in the doc).
- Each firing creates a **new issue**. Missed runs are never backfilled. A failed occurrence is recorded and the schedule still advances (BR-1/4/13). The list leads with **Next run** (REC-4).
- Prompt pack "Next 3 runs: Mon 16 Nov…" is wrong for today (Nov 16 is past): it must be **Mon Nov 23 · Mon Nov 30 · Mon Dec 7**.

## Sample data (Platform PL; today Tue Nov 17 2026, viewer Arin Yadav = LEAD)
Rules (5 of 20, 4 enabled):
1. Route new bugs to triage: "When an issue is created → if type is bug → assign it to Priya Sharma". On. Last: Ran 10:18.
2. Escalate highest bugs: "When priority changes → if type is bug and priority is highest → post a comment, then notify Rahul Mehta". On. Last: Skipped 09:52.
3. Tell reporter when done: "When status changes → if status category is done → notify the reporter". On. Last: Ran Mon 15:02.
4. Move reviewed work to QA: "When status changes → if status is In Review → move it to a status". On. Last: **Failed** Fri Nov 13 16:40.
5. Unassigned highest to lead: "When the assignee changes → if the issue is unassigned and priority is highest → assign it to Rahul Mehta". **Off** (dimmed). Last: Ran Nov 2.

Run log (latest 100, rows 1–25 of 100 shown, 4 pages):
- Ran: Route new bugs to triage · PL-163, "assigned PL-163 to Priya Sharma", 10:18.
- Skipped: Escalate highest bugs · PL-145, "Condition not met: type is bug.", 09:52.
- Ran: Tell reporter when done · PL-151, "notified 1 person", Mon 15:02.
- Failed: Move reviewed work to QA · PL-131, "move it to a status failed — status not found", Fri 16:40.
- Ran: Route new bugs to triage · PL-157, "assigned PL-157 to Priya Sharma", Thu Nov 12 11:05.

Recurring work (5 schedules, 4 active, of 25), all Asia/Kolkata:
- Monday standup: "Every Monday at 09:00". Next Mon Nov 23 09:00. Created 14 (since Aug 17). Recent PL-161 · PL-152 · PL-146. Skip-if-open on.
- Security review: "Every other Thursday at 15:00". Next Thu Nov 26 15:00. Created 7 (since Aug 20).
- Monthly access review: "Every month on the 1st at 10:00". Next Tue Dec 1 10:00. Created 4.
- DR drill: "Every quarter on the 15th at 10:00". Next Mon Feb 15 2027 10:00. Created 1. **Last run failed** Sun Nov 15: "Couldn't create the issue — Vikram Rao is deactivated and can't be assigned."
- Release notes draft: "Every other Friday at 16:00". **Paused** (dimmed). Created 6.

## States
- 23 — Automations card (main): rule rows, each with name, sentence, enable switch, last-outcome pill + time, and edit/delete. Header buttons "Run log" and "+ New rule".
- 23b — Rule builder dialog, editing #2. **When / If / Then** are stacked sections joined by a connector with round periwinkle nodes. The live sentence card sits on the right. Footer: Cancel / Save changes, with an inline problem text when the rule is incomplete (e.g. "Choose who to notify.").
- 23c — Run log with the failed run (row 4 expanded, coral).
- 23d — Recurring work list (DR drill shows the coral "Last run failed" pill plus the reason line).
- 23e — Recurring builder dialog, editing Monday standup. Sections are Schedule / The issue it creates / Stop after. The summary card reads "Every Monday at 09:00 · Next: Mon Nov 23 09:00 · Mon Nov 30 09:00 · Mon Dec 7 09:00".
- 23f — Permission: Sarah Chen (MEMBER) sees the banner "You're viewing this project's settings as a member. Only a project lead can make changes here." Switches are disabled, and there is no New rule, edit or delete. Run log is still available.
- 23g — Empty (new project). Automations shows "Let the project do its own admin" plus its example sentence. Recurring work shows "Stop re-typing the same ticket".

## Motion spec (for the build; Stitch is static)
- Enter: setting cards fade and rise 8px, staggered 60ms. Rule rows stagger 30ms. Ease-out cubic-bezier(.2,.8,.2,1).
- Enable/pause switch: thumb 150ms. The row dims to 60% over 200ms when turned off.
- Builder: an added condition or action expands height 180ms. The connector line grows to the new node. The sentence card crossfades text 150ms on every change.
- Run log: new rows slide in from the top 200ms. The expanded row's detail opens 180ms.
- `prefers-reduced-motion`: no stagger, grow or slide. Changes are instant.
