# Screen 25 — Admin: Custom fields, Code, Feature flags, Audit log
Routes `/admin/custom-fields`, `/admin/code`, `/admin/feature-flags`, `/admin/audit-log`. Source: 13_admin.md, 24_custom_fields.md, 34_code_integration.md, 35_code_backfill.md, ADR-0022, ADR-0023, ADR-0042, ADR-0053, ADR-0054, ADR-0050 §4 (automation actor); shipped `src/features/admin` (flag registry, audit taxonomy), `custom-fields`, `code-integration`. Module scheme: Admin (lavender ink #5E5A73, tint #F1F0F4). The accent goes on the header chip only.
Shell and left pill-nav (240px) are identical to 24: Organization · Users · Teams · Custom fields · Code · Feature flags · Audit log. That is registry order, so Code comes before Feature flags (the prompt pack put Code last). Visual style: colourful Reports v3 (`ca98072c…`).

## Real rules used (differs from the prompt pack where noted)
- **Custom fields:** **8 types**: Text, Number, Date, Checkbox, Select, Multi-select, User, URL. The prompt pack listed 6 and missed Checkbox and URL.
  - Columns: NAME · TYPE · OPTIONS (first 3 chips + "+N") · REQUIRED · USED IN ("Enabled on N projects" / "Not enabled on any projects").
  - The type is **read-only after creation**, with the reason "changing it would reinterpret every stored value — delete and recreate" (BR-2). Options are renameable and keep their values (BR-3). Required applies **on create only**, never on edit (BR-11). Max 30 enabled per project (BR-7).
  - Deleting a field is a soft delete: it disappears everywhere, and **its stored values are kept** (BR-12). Shipped confirm copy says "will drop its values", which is wrong per the doc. Use the doc wording.
  - No filtering, sorting or reporting here.
- **Feature flags:** only the **2 flags in the code registry** exist: `platform.commandPalette` (default on) and `search.fuzzyMatching` (default off, "not yet built"). Both are owned by `search`.
  - Each row: key (mono), owner chip, description, **effective state switch**, and either "Overridden" (+ Reset, which deletes the override) or "Default (on/off)".
  - No invented flags. No targeting or % rollout (future scope).
- **Audit log:** append-only and read-only.
  - Filters are **Action** (taxonomy select), **Entity type** and **Date from–to** (doc + API; the shipped UI has only the first two). Paged 10/25/50/100, newest first. The prompt pack's **Actor filter and IP column are dropped**: the API has no actor filter and no IP is stored.
  - Each row: time · actor (avatar + name; "System" when null; **"Automation · <rule name>"** when a rule wrote it, ADR-0050 §4) · plain sentence built from action + before/after · entity type + name.
  - A row expands to a before/after JSON diff (`beforeData`/`afterData`).
- **Code:** connections are **org-level**, one per git host. GitLab and GitHub are supported, including self-managed and Enterprise hosts (base URL is data).
  - Each card shows: provider, name, base URL, active switch, "last event …" (amber "Nothing has arrived yet" when none), webhook URL with copy, the events to tick in the provider's own words, and the on-merge behaviour. The **secret is shown once**, on creation, beside the webhook URL (BR-11).
  - Backfill (module 35): "Connect GitLab/GitHub" while webhook-only; once connected it shows "Connected as …", a repository checklist (scan / don't scan), a window of N days (default 90), and "Backfill now".
  - Per-repo run line: Queued/Scanning <phase> · scanned/linked · **Paused for rate limits — resuming in Xm** (neutral grey, never red, BR-11) · Failed (coral).
  - The prompt pack's "connected repos count" is replaced by enabled repos. Repos are a work list, never mapped to projects (BR-5).

## Sample data (today Tue Nov 17 2026; viewer Arin Yadav; 9 projects in the org)
- Custom fields (9, sorted by name; KPI tiles **9 fields · 1 required · 1 not enabled anywhere**):

  | Field | Type | Options | Required | Used in |
  |---|---|---|---|---|
  | Affected platforms | Multi-select | Web, iOS, Android, API | | 2 projects |
  | Contract value | Number | | | 1 project |
  | Customer | Text | | | 2 projects |
  | Design link | URL | | | 3 projects |
  | Impact level | Select | Low, Medium, High, Critical | **Required** | 2 projects (Mobile App, Billing API) |
  | QA owner | User | | | 2 projects |
  | Region | Select | India, EMEA, Americas | | Not enabled on any projects |
  | Security review done | Checkbox | | | 1 project |
  | Target release | Date | | | 3 projects |

- Flags: "1 overridden of 2 total". `platform.commandPalette` is **Overridden**, on (same as default; Arin switched it off then on, Fri Nov 13), with Reset. `search.fuzzyMatching` is Default (off).
- Audit log: 18,432 entries, "Showing 1–25 of 18,432". First 8 rows:

  | When | Actor | Event |
  |---|---|---|
  | Today 10:24 | Priya Sharma | changed status of PL-163 To do → In progress |
  | Today 10:18 | Automation · Route new bugs to triage | assigned PL-163 to Priya Sharma |
  | Today 09:40 | Arin Yadav | added Neha Kapoor to Platform |
  | Mon 14:05 | Arin Yadav | changed Rahul Mehta's role Member → Admin |
  | Mon 09:30 | Arin Yadav | invited Neha Kapoor as Member |
  | Fri 17:20 | Priya Sharma | deactivated Vikram Rao |
  | Fri 16:22 | Arin Yadav | turned on platform.commandPalette |
  | Fri 16:20 | Arin Yadav | turned off platform.commandPalette |

- Code connections (2):
  1. **GitLab (self-managed)**: `https://gitlab.atlasworks.com`. Active, last event 3 min ago, connected as `eagles-sync`, window 90 days. Events: Push events, Merge request events, Pipeline events. It is the source of PL-142's !482 / !476 (screens 10/11).
     Repositories: 4 of 6 enabled (platform/auth-service, platform/api-gateway, mobile/app, billing/billing-api). Last run: "Scanned 1,240, linked 386 · yesterday".
  2. **GitHub**: `https://github.com`. Webhook-only, "Nothing has arrived yet" (amber), "Connect GitHub". Events: Pushes, Pull requests, Check suites. Must-do notes: "Set Content type to application/json" and "Choose 'Let me select individual events'".
- On-merge row: "On merge: Do nothing (default)", drawn read-only. **Open question:** `onMergeStatusId` is one status on an org-level connection, but statuses are per project (ADR-0049). The shipped UI has no control for it, so no target-status picker is drawn until that is decided.

## States
- 25 — Custom fields library (main) with KPI tiles and "+ New field".
- 25b — Edit field dialog (Impact level): Type shows "Select" with a lock and the reason. Required is on, noted "Checked when an issue is created; existing issues aren't affected". Options Low/Medium/High/Critical have grips, plus "+ Add option". Footer: coral "Delete field" on the left, Cancel and Save on the right.
- 25c — Feature flags (2 rows, as above, search, "Showing 1–2 of 2").
- 25d — Audit log (main, unfiltered).
- 25e — Audit log filtered to Action = USER_ROLE_CHANGED (1 row). Rahul's row is expanded to a 16px-radius mono diff: `orgRole: "MEMBER"` → `"ADMIN"`.
- 25f — Code connections (main, both cards; GitLab backfill panel open with all runs succeeded).
- 25g — Connection created: a one-time dialog with the webhook URL and the secret in a dark #16181D mono field, copy pills, and the coral note "You won't see this secret again — copy it now."
- 25h — Backfill paused: `platform/api-gateway` shows "Paused for rate limits — resuming in 42m · 118 linked so far" in neutral grey. The other repos read "Queued merge requests · 0 scanned, 0 linked".

## Motion spec (for the build; Stitch is static)
- Enter: cards fade and rise 8px, staggered 60ms. KPI numbers count up only when the value changes.
- Flag switch: thumb 150ms. The "Overridden" chip pops in at scale .9→1 over 150ms. Reset fades the chip out 150ms.
- Audit row expand: height 180ms, diff lines fade in staggered 20ms. A filter change crossfades the table 200ms.
- Backfill: progress text updates in place without a reflow. The paused clock icon pulses gently every 2s. Copy pill becomes "Copied ✓" for 1.2s.
- `prefers-reduced-motion`: no stagger, pop or pulse. Changes are instant.
