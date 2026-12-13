# Screen 24 — Admin: Organization, Users, Teams
Routes `/admin/organization`, `/admin/users`, `/admin/teams`. `/admin` redirects to the first section the actor may see. Source: 13_admin.md, 14_user_management.md, 15_roles.md, 20_teams.md, ADR-0022, ADR-0024, ADR-0031, ADR-0032, ADR-0005; shipped `src/app/(app)/admin`, `src/features/admin`, `user-management`, `teams`. Module scheme: Admin (lavender ink #5E5A73, tint #F1F0F4). The accent goes on the header chip only (ShieldCheck).
Header: "Admin". Subtitle: "Organization control plane — settings, feature flags, and audit trail." Rail icon "Admin" active.
Settings pattern: a left section pill-nav (240px) in **registry order**: Organization · Users · Teams · Custom fields · Code · Feature flags · Audit log. To the right are stacked setting cards. Shipped code uses top tabs, so this is a presentation change only. Visual style: colourful Reports v3 (`ca98072c…`).

## Real rules used (differs from the prompt pack where noted)
- **Organization has exactly three settings:** name (1–200); **one** email domain, which is *informational* (BR-4); and working week as **Hours per day (1–24) × Days per week (1–7)** with a live "= 40h week" result.
- The domain helper states: "Metadata only. Sign-in restriction is controlled by the deployment's ALLOWED_EMAIL_DOMAINS environment variable."
- Dropped from the prompt pack:
  - multi-domain chips;
  - **Mon–Fri weekday pills** (the week is a count, not chosen days);
  - **org time zone** (the only zone lives on each recurrence; org default is future scope);
  - **sign-in method switches** (Google / Microsoft / Email are deployment config, ADR-0005; there is no setting).
- **Users:** a table with search (name/email), a Role filter (Admin/Member) and a Status filter (Active/Deactivated), paged 10/25/50/100, newest account first.
  - Columns: USER (avatar, name, email, "You" chip) · ROLE · STATUS (Active / Deactivated, plus an "Invited" pill when the person has never signed in) · LAST LOGIN · ⋯.
  - Actions: change role (Admin/Member), and Deactivate or Reactivate. Users are never deleted (BR-4).
- KPI tiles are allowed only as **filter shortcuts**: each number is the `total` of the existing list query with that filter, so no new endpoint is needed. There is no "invited" tile because no such filter exists.
- **Invite user** dialog = Name, Email, Org role (default Member), with the helper "Admins can manage the whole organization and act as lead on every project." The prompt pack's **multi-email chips and "projects to add" are dropped**: bulk invite is future scope, and the API takes one user with no projects. An out-of-domain email is refused at invite (BR-3).
- **≥1 active admin** (BR-5/9): the server returns 409 "The organization must keep at least one active admin — promote someone else first." The shipped UI is stricter than the doc: **your own row is always locked** (no role change, no deactivate). The viewer is always an admin, so the last-admin case only ever shows on their own row.
- **Teams:** name (1–80), optional manager, optional parent team, members. A person is in at most **one** team, and adding them to another moves them (BR-3). A parent that creates a cycle is refused (BR-4).
  - Deleting a team **re-parents its sub-teams to its parent and detaches its members** (BR-6).
  - The list shows name, manager, member count and parent. The tree indentation is drawn from `parentTeamId` (presentation).
  - "+ New team" opens the same panel as editing.
- Non-admins never see `/admin`: the layout returns **404**, not a "denied" page. So there is no permission artboard here; it reuses screen 28's 404.

## Sample data (org "Atlas Works", ~500 people; today Tue Nov 17 2026; viewer Arin Yadav, Admin)
- Organization: name "Atlas Works", domain `atlasworks.com`, 8 h × 5 days = **40h week** (defaults). Save stays disabled until something changes.
- Users KPI tiles: **All 512 · Active 497 · Deactivated 15 · Admins 3** (497 + 15 = 512).
- Admins: Arin Yadav, Priya Sharma, and Rahul Mehta (promoted Mon Nov 16 14:05 by Arin; matches audit log 25).
- Users table rows (page 1, 25 per page, "Showing 1–25 of 512"):

  | Name | Role | Status | Last login |
  |---|---|---|---|
  | Neha Kapoor | Member | Active + Invited | Never |
  | Vikram Rao | Member | Deactivated | Thu Nov 12 |
  | Rahul Mehta | Admin | Active | Today |
  | Priya Sharma | Admin | Active | Today |
  | Sarah Chen | Member | Active | Mon Nov 16 |
  | Anil Kumar | Member | Active | Today |
  | Rohit Mehra | Member | Active | Fri Nov 13 |
  | Arin Yadav (You) | Admin | Active | Today |

- Teams (8 teams, **165 people in a team**, 2 without a manager):

  | Team | Manager | Direct members |
  |---|---|---|
  | Customer Success | none | 40 |
  | Engineering | Priya Sharma | 6 |
  | ↳ Billing API | Anil Kumar | 15 |
  | ↳ Mobile App | Sarah Chen | 18 |
  | ↳ Platform | Rahul Mehta | 24 |
  | Operations | Arin Yadav | 31 |
  | Product & Design | Rohit Mehra | 22 |
  | ↳ Design | none | 9 |

  Total: 40+6+15+18+24+31+22+9 = 165.

## States
- 24 — Organization (main): two setting cards, **Identity** (name, domain + helper) and **Working week** (hours × days = 40h). Each card has a 40px duotone icon tile.
- 24b — Users (main): KPI filter tiles, filter row, table, pager.
- 24c — Invite user dialog with the error under Email: "Email domain is not allowed. Permitted: atlasworks.com." (entered `neha@gmail.com`).
- 24d — Own-row protection: the Role filter is set to Admin (3 rows), and Arin's row shows a lock with the tooltip "You can't change your own role or deactivate yourself. The organization always keeps at least one active admin."
- 24e — Teams (main): tree list, "+ New team", search.
- 24f — Edit team side panel (Platform):
  - Name, Manager = Rahul Mehta, Parent = Engineering. The parent picker hides Platform itself and its descendants.
  - Members show the first 10 of 24 by name, then "View all 24".
  - Add member = Rohit Mehra, with the hint "Currently in Product & Design — adding moves them."
- 24g — Delete team confirm (Engineering): "Billing API, Mobile App and Platform move to the top level. Its 6 members leave the team but stay in the organization." Buttons: Cancel and a coral Delete team.

## Motion spec (for the build; Stitch is static)
- Enter: cards fade and rise 8px, staggered 60ms. KPI numbers count up only when the value changes.
- Filter tiles: on click, the tile fills with its 12% tint over 150ms and the table crossfades 200ms.
- Side panel: slides from the right 240ms with an ease-out spring. The tree row expand chevron rotates 150ms.
- Role/status change: the pill crossfades 150ms. A refused change (409) shakes the row 4px once and shows a toast.
- `prefers-reduced-motion`: no slide, shake or count-up. Changes are instant.
