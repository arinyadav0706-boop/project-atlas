# ADR-0082: The Stitch 26 Developer page — tokens, webhooks and deliveries in one view

**Status:** Accepted (2026-12-16, under the approved plan: module 23)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 26, 26b–26g approved 2026-12-13; plan row 23)
**Amends:** 33_public_api (UI)

## Context

`/developer` (ADR-0052) shipped as one 836-line component: a quickstart, a
token list, a webhook list and four dialogs, in the old card style. Stitch 26
redraws it:

- **26:** a "‹ Profile" link over the page title and its periwinkle `code`
  tile; three KPI tiles (Active tokens "3 of 20", Webhooks "3 of 10", Needs
  attention); Getting started as a dark code block with a Copy pill; API
  tokens as a table (name and hint, scope chips tinted by risk, last used,
  expires, Revoke or a Revoked pill); Webhooks as a table (URL, event chips,
  the active switch, Deliveries and delete), with an auto-disabled hook's
  reason in amber under its row.
- **26b:** New token — "What is it for?", a checklist of the five scopes with
  a line each, and Expires.
- **26c / 26e:** the one-time secret: a token on a dark field with an amber
  never-again note; a webhook's signing secret with the HMAC recipe.
- **26d:** an auto-disabled hook with "Turn on — clears the reason and the
  failure count" on its switch.
- **26f:** Deliveries as an 880px table (status, event, response, attempts,
  error, when) whose rows open to the delivery id, "n of 6" attempts, the next
  attempt and the created time.
- **26g:** a member's view: one KPI tile, no Webhooks card, and an empty
  tokens state.

Everything Stitch shows already exists: `DeveloperSettingsDto` carries the
tokens, the webhooks and `canManageWebhooks`; `WebhookDeliveryDto` carries
every column and every expanded field.

## Decision

1. **The page takes Stitch 26's layout** in Inter with JetBrains Mono for
   code, as Stitch's head specifies. Colours are Stitch's; where its words
   fall under 4.5:1 the nearest passing shade of the same hue stands in
   (UI-75).
2. **The 836-line component is split first** (plan row 23), with no change in
   behaviour, into `developer-view` (the page and its data), `token-list`,
   `webhook-list`, `deliveries-dialog`, `new-token-dialog`,
   `new-webhook-dialog`, `secret-once-dialog` and `developer-parts`.
3. **The KPI numbers come from the lists on the page** (`developerCounts`):
   Active tokens counts unrevoked tokens, which is what the 20-token cap
   counts (`countLiveForUser`); Webhooks counts the organisation's webhooks;
   Needs attention counts webhooks that are off with a `disabledReason`, i.e.
   switched off automatically (BR-10). A member sees only the first tile.
4. **The caps move to the types file.** `MAX_TOKENS_PER_USER` (20) and
   `MAX_WEBHOOKS_PER_ORG` (10) are now exported from `public-api.types.ts`,
   and the services re-export them, so the tiles' "of 20" and "of 10" can't
   drift from what the server enforces.
5. **Scope chips are tinted by risk:** reads blue, writes orange,
   `webhooks:manage` violet (`scopeTone`). Event chips share one neutral tint.
6. **Deliveries:** the status pills are Delivered / Retrying / Failed (the
   shipped words); Retrying pulses slowly while pending. An expanded row shows
   only stored fields — the delivery id (it matches `X-Eagles-Delivery`),
   attempts out of `MAX_ATTEMPTS`, the next attempt ("None" unless pending)
   and the created time. Response bodies are not stored and payloads are not
   exposed, so there is no request/response view.
7. **Times are computed in the browser against one clock** (`ago`, `stamp`,
   `fullDate`, `clock` in `lib/developer-display.ts`): "12m ago", "9d ago",
   "Oct 2"; expiries as "Feb 15 2027"; a delivery's created time as
   "Today 07:31".

**No migration, and no API change.**

## Left out

- The prompt pack's tabs (API tokens | Webhooks | Docs) and an OpenAPI link:
  there is no served docs page (the brief's rule).
- A request/response JSON view on a delivery, for the reason in Decision 6.
- A confirmation before deleting a webhook or revoking a token: neither had
  one and Stitch draws none. Logged in UI-75 rather than added unasked.

## Consequences

- The Developer page is eight files of under 300 lines each, and has an e2e
  test (`e2e/developer.spec.ts`) for the first time.
- `PillPagination` takes `sizes={[]}` for a fixed page size with no per-page
  control.
- Departures from the Stitch screens are UI-75 in the backlog.
