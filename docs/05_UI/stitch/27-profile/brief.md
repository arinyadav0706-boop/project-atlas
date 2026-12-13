# Screen 27 — Profile (identity, notifications, access)
Route `/profile` (top-bar avatar menu → Profile, and the sidebar avatar). Source: 16_profile.md, ADR-0027, 10_notifications.md BR-2, 15_roles.md, 01_authentication.md, shipped `src/features/profile/*`. Module scheme: Personal (ink #353536, tint #EBEDF1) on the header chip only. Visual style: the colourful Reports v3 look (`ca98072c…`), kept calm — colour only in icon tiles and role pills.
Shell copied from Reports v3.

## Real rules used (differs from the prompt pack where noted)
- **One centred column (~720px), three cards: Identity, Notifications, Access.** Prompt pack's right-hand "summary card" dropped — no doc content for it, and a form stretched wide is harder to fill (shipped decision).
- Header: icon chip, "Profile", subtitle "Manage how you appear across EAGLES and your personal preferences.", outline pill **"Developer" → `/developer`** (screen 26).
- **Identity** (BR-1, BR-4): 80px round avatar (initials fallback) with **Upload** (no avatar) or **Replace** + trash icon (Remove). PNG / JPEG / WebP / GIF, max 2 MB. Name input (1–100 chars). Email read-only with lock icon and "Email is tied to your sign-in and can't be changed here." **Save changes** governs the name only and is disabled until it changes.
- **Notifications** (BR-2): **one** "In-app notifications" switch that saves on flip (optimistic, reverted on failure), no Save button. It gates every notification type (single creation path). Helper: "Get notified about assignments, mentions, and status changes. When off, no new notifications are created for you."
- **No per-type list, not even greyed "Coming soon"** — per-type preferences and email digest are Future Scope (16 / 10). Prompt pack's Assigned / Mentioned / … list dropped.
- **Access is read-only** (BR-3): org role pill ("Organization admin" or "Member"), "Your role and project access are managed by an administrator.", then a table PROJECT · ROLE with key chip + name linking to the project and a Lead / Member / Viewer pill. Never editable here.
- **No Theme row, no Density row** — "Light theme only" is locked; no doc defines a theme or density preference (the code's light/dark toggle lives only on sign-in; table density is per-table, not per-person). Prompt pack's Light/Dark/System and Comfortable/Compact dropped.
- No password change, no email change, no timezone (auth Future Scope / 16 Future Scope).
- Feedback is toasts (bottom-right, shipped): "Name updated." · "Avatar updated." · "Avatar removed." · "Notifications on." / "Notifications off." · errors "Avatars must be a PNG, JPEG, WebP, or GIF image." / "Image is too large — the limit is 2 MB."
- Memberships are few per person; the table pages at 25 with the standard footer if ever longer (locked rule).

## Sample data (today Tue Nov 17 2026)
- Arin Yadav · arin.yadav@example.com · avatar photo set · Organization admin.
- In-app notifications: on.
- Access (3): **PL** Platform — Lead · **MA** Mobile App — Member · **BA** Billing API — Member (as org admin he has lead powers everywhere anyway; the table shows the stored membership role).
- Top bar and rail avatar show the same name and photo (they read the same User row, AC-1).

## States
- 27 — main (name unchanged → Save changes disabled; switch on).
- 27b — name edited to "Arin K. Yadav" → Save changes enabled (blue gradient pill); nothing else changed.
- 27c — name cleared → inline error "Name must be 1–100 characters.", input coral ring, Save disabled.
- 27d — notifications switched **off**: switch grey, helper unchanged, toast "Notifications off." bottom-right.
- 27e — avatar rejected: no photo (initials "AY", Upload pill), error toast "Image is too large — the limit is 2 MB."; avatar unchanged (AC-4).
- 27f — Sarah Chen (org Member, no photo so initials "SC" + Upload): "Member" pill, memberships PL Platform — Member, MA Mobile App — Lead, BA Billing API — Viewer; same page otherwise (Developer pill still shown — tokens are personal).

## v3 visual direction
- Each card header gets a 40px duotone icon tile from the validated palette: Identity #2F7EDA (user), Notifications #F76707 (bell), Access #7950F2 (shield). Cards stay white 14px.
- Role pills on 12% tints: Lead violet #7950F2, Member blue #2F7EDA, Viewer neutral grey; org role pill ink #353536 on #EBEDF1 (the one Personal-accent highlight).
- Project key chips exactly as Projects (05): rounded square, palette tint derived from the key. Avatar with a 2px white ring + 1px #E8EAED border.

## Motion spec (for the build; Stitch is static)
- Enter: cards fade+rise 8px, staggered 60ms, ease-out cubic-bezier(.2,.8,.2,1).
- Save changes enables with a 150ms fade; on save, top-bar name/avatar cross-fade 200ms.
- Switch thumb 150ms; on failure it slides back and the toast explains.
- Avatar replace: old image cross-fades to the new 250ms; upload shows a spinner ring on the avatar.
- `prefers-reduced-motion`: instant states, no cross-fades.
