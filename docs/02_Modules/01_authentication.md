# Module: Authentication

**Status:** v1.2 · **Owner:** Founding CTO · **Last Updated:** 2026-12-25 (BR-1a, GL-14)

## Overview

Every EAGLES screen requires an authenticated session. Sign-in is handled
by Auth.js configured with Google OAuth, Microsoft Entra ID (OIDC), and an
email/password fallback (ADR-0003). Session strategy is JWT (HttpOnly,
`SameSite=Lax` cookie). Email-domain restriction is deferred, configurable
policy — see ADR-0005 — not enforced at launch.

## Business Rules

- BR-1: A user record is matched by email on sign-in. A **new** record is
  auto-created only for an SSO identity whose email domain is on
  `ALLOWED_EMAIL_DOMAINS` (security finding F6, ADR-0005 amendment). With no
  allowlist configured, SSO is **invite-only** — an unknown SSO identity is
  rejected (`SIGNIN_REJECTED_NO_PROVISIONING`), never silently added — so a
  missing config fails closed instead of opening public self-registration. The
  `Organization` link is fixed (V1 has one org).
- BR-1a: **Emails match without regard to case** (GL-14). Sign-in, SSO
  provisioning, the session's user lookup, admin invite and "add project
  member by email" all compare case-insensitively, so `Kavya.Iyer@…` typed by
  hand or sent mixed-case by Microsoft finds `kavya.iyer@…`. Every address
  stored from now on is trimmed and lower-cased; existing mixed-case rows are
  not rewritten and keep matching. If **more than one active account** matches
  an address case-insensitively, sign-in is refused with the generic
  `AccessDenied` reason and a server warning names the account ids — the
  system never picks one (an admin merges or deactivates the extra account).
  One active account plus any number of deactivated twins → the active one.
  "Add project member by email" refuses the same ambiguity with a conflict
  ("Two accounts share that email…") instead of adding either.
  The comparison is **exact apart from case**: `_`, `%` and `\` in an address
  are literal characters, never wildcards (Prisma's case-insensitive `equals`
  is an `ILIKE`, so every such lookup goes through `insensitiveEquals`, which
  escapes them). `k_vya@…` never finds `kavya@…`.
  One active and one deactivated match → the active one is used. An invite
  for an address that already exists in any case is refused as a duplicate.
  One sign-in runs this lookup **once** (PERF-4): the password check, the
  admission rules and the session token share the account it found, keyed
  on the user object Auth.js passes through all three steps, so every rule
  above still applies to the same row.
- BR-2: New users default to `orgRole = MEMBER`. The first `ADMIN` is
  created via a one-time seed/bootstrap script (Phase 3), not through the
  UI (there is no UI path to create the first admin from nothing).
- BR-3: If `ALLOWED_EMAIL_DOMAINS` is set (ADR-0005), any authenticated
  identity whose email domain isn't in the list is rejected in the
  `signIn` callback and logged to `AuditLog` (`action: SIGNIN_REJECTED_DOMAIN`).
- BR-4: A deactivated user (`isActive = false`) is rejected at the
  `signIn` callback regardless of a valid IdP session, and any existing
  session is invalidated on next request (session check re-validates
  `isActive` server-side, not just at login).
- BR-5: The email/password fallback requires a password meeting the
  Validation rules below; passwords are hashed with bcrypt/argon2, never
  stored or logged in plain text.
- BR-6: Successful and rejected sign-in attempts are not spammed to
  `AuditLog` for normal successful logins (would flood the audit trail) —
  only `lastLoginAt` is updated; rejections (BR-3, BR-4) are logged since
  they're security-relevant.
- BR-7: A refused sign-in always comes back to `/sign-in` with a reason the
  person can act on, never to a page from Auth.js. The reasons are listed under
  UI. A reason that says something about an account (deactivated, not invited,
  domain not allowed) is given only after the person has proved who they are,
  with the right password or through Google or Microsoft. Everyone else gets
  the same "invalid email or password".

## Database

`User`, `AuthAccount`, `Organization` — see `docs/03_Database/01_Database_Design.md §2.1-2.3`.
No new tables.

## API

Sign-in/sign-out/callback endpoints are handled entirely by Auth.js's
internal `/api/auth/[...nextauth]` catch-all route and are intentionally
not enumerated in `docs/04_API/openapi.yaml` (see that file's `info.description`).
Every other endpoint in the spec requires the session cookie
(`components.securitySchemes.sessionCookie`).

## UI

Screen #1 (Sign in) in `docs/05_UI/02_Screens_and_Information_Architecture.md`:
the approved design is `docs/05_UI/stitch/01-sign-in/`.

- **Left, 60%:** the brand panel, from 1024px up. Its cards (sprint, timesheet,
  issue) are a drawing of the product with made-up numbers. They are hidden from
  screen readers, never show real data, and shrink to fit a short window.
- **Right, 40%:** "Continue with Google" and "Continue with Microsoft" first,
  because SSO is the intended path, then the work email and password form.
  Both fields are checked in the browser before anything is sent.
- "Forgot password?" and "Ask your EAGLES admin" say that an administrator does
  this. Neither has a self-service flow in V1.
- There are no Privacy, Terms or Status links until those pages exist (UI-45).
- The light and dark switch stays on this page. It is the only place to change
  the theme, and the design doesn't draw it.

| `?error=` | When | What the person reads |
|---|---|---|
| `CredentialsSignin` | Wrong email or password, or too many tries (ADR-0028) | Invalid email or password. After too many tries, sign-in pauses for 15 minutes. |
| `AccountDeactivated` | BR-4, at sign-in or in the middle of a session | This account has been deactivated. Contact your EAGLES admin. |
| `DomainNotAllowed` | BR-3 | This email can't be used here. Sign in with your company account. |
| `NoAccount` | BR-1, an SSO identity nobody invited | There is no EAGLES account for this email. Ask your EAGLES admin to invite you. |
| `AccessDenied` | Google or Microsoft sent no email address | Sign-in was refused. Contact your EAGLES admin if you think this is a mistake. |
| anything else | A provider or configuration problem | Sign-in failed. Please try again. |

## Acceptance Criteria

- Given a user with a valid Google/Entra ID session in the allowed
  tenant, when they click "Continue with Google/Microsoft," then they land
  on `/home` authenticated, and their `User` row is created if it
  didn't exist.
- Given `ALLOWED_EMAIL_DOMAINS` is unset (pre-signoff default), when a person
  who already has an account authenticates via a configured provider, then
  sign-in succeeds regardless of email domain. A person without an account is
  refused with `NoAccount` (BR-1).
- Given `ALLOWED_EMAIL_DOMAINS=consint.ai` (post-signoff), when a user
  authenticates with a non-`consint.ai` email, then sign-in is rejected with
  a clear message and the attempt is logged to `AuditLog`.
- Given a deactivated user, when they attempt to sign in (or have an
  existing session), then access is denied and they're redirected to
  sign-in with an "account deactivated, contact your admin" message.
- Given a deactivated user, when they type a wrong password, then they read the
  same message as anyone else, so the page doesn't reveal which accounts exist.
- Given the email/password fallback, when a user submits a password not
  meeting the Validation rules, then the form shows inline validation
  errors before any request is sent.

## Validation

- Credentials sign-in: `email` (valid email format), `password` (min 8
  chars — full complexity policy owned by this doc, not invented ad hoc
  elsewhere).
- Env schema (`shared/lib/env.ts`, Phase 3): `ALLOWED_EMAIL_DOMAINS`
  (optional, comma-separated), `GOOGLE_CLIENT_ID/SECRET`,
  `AZURE_AD_CLIENT_ID/SECRET/TENANT_ID`, `NEXTAUTH_SECRET` — all
  Zod-validated at process startup, failing fast if malformed/missing in a
  configuration that requires them.

## Future Scope

- Mapping Entra ID group claims directly to `orgRole`/`ProjectRole` (ADR-0003).
- Multi-factor policy beyond what the IdP itself enforces.
- Magic-link / passwordless email sign-in.
- Self-service password reset flow for the credentials fallback (V1:
  admin-assisted reset only, since it's a fallback path, not the primary
  flow).
