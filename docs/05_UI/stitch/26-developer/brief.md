# Screen 26 — Developer (API tokens, webhooks, deliveries)
Route `/developer` (reached from the Profile header's "Developer" pill — not the sidebar, not the admin console). Source: 33_public_api.md, ADR-0052, shipped `src/features/public-api/*` (types, `lib/backoff.ts`, `webhook.service.ts`). Module scheme: Platform (periwinkle #637AD5, text #4B5FBF, tint #EEF0FB) on the header chip only; code surfaces dark #16181D, 20px radius. Visual style: the colourful Reports v3 look (`ca98072c…`).
Shell copied from Reports v3.

## Real rules used (differs from the prompt pack where noted)
- **One page, no tabs.** Stacked cards: API tokens, then Webhooks (org ADMIN only, BR-12). Prompt pack's "API tokens | Webhooks | Docs" tabs dropped — there is no Docs page and no served OpenAPI link (`openapi-v1.yaml` lives only in the repo), so the quickstart has no "OpenAPI spec" link.
- **Five scopes**, coarse and read/write split (BR-3): `projects:read`, `issues:read`, `issues:write`, `comments:write`, `webhooks:manage`. Prompt pack showed three.
- **Tokens are personal** and act as their owner, never more (BR-2). Row = name, hint `…k3f9` (last chars of the public id, never the secret), scopes, last used (BR-14), expiry, Revoke. Revoked tokens stay in the list dimmed with a "Revoked" pill. Max **20 active tokens** per person.
- **New token dialog:** "What is it for?" (≤60 chars), scope checklist with one-line descriptions, Expires = In 30 days / In 90 days / In a year / Never. Create disabled until a name and ≥1 scope.
- **Secret shown once** (BR-4), format `eag_<publicId>_<secret>`: dialog "Your new token", dark mono field + Copy pill, **amber** note "Copy this now — it will never be shown again. If you lose it, revoke this one and create another." and "I've copied it". Prompt pack's coral note → amber (shipped).
- **Webhooks:** URL (mono), event chips, active switch, delete, deliveries button. Max **10 per org**. URL must be http(s) and public — "A webhook can't point at a private or local address."
- **Four events only:** `issue.created`, `issue.updated`, `issue.deleted`, `comment.created` (§5).
- **Signing secret shown once** at creation, same one-time dialog, with the recipe: HMAC-SHA256 over `<X-Eagles-Timestamp>.<raw body>`, compared with `X-Eagles-Signature` (BR-8).
- **Retry / auto-disable:** 1 inline try + retries at 1, 5, 15, 30, 60 min → **6 attempts max** per delivery; 4xx (except 408/429) is not retried; 10 s timeout. **Auto-disabled after 10 consecutive failed deliveries** (BR-10) — prompt pack said 20. Reason text (shipped): "Disabled automatically after 10 failed deliveries in a row. Last error: …". Disabled, not deleted; switching back on clears the reason and the failure count.
- **Deliveries** (dialog over the page, latest 50, 8 per page): STATUS · EVENT · RESPONSE · ATTEMPTS · ERROR · WHEN. Status pills **Delivered** (green) / **Retrying** (grey, = PENDING) / **Failed** (coral). Prompt pack's "Succeeded / Pending" labels → shipped wording.
- **No request/response JSON** in an expanded delivery: response bodies are not stored and the payload is not exposed by the API (`WebhookDeliveryDto`). Expanded row shows only real fields: delivery id (matches `X-Eagles-Delivery`), attempts "n of 6", response code, error, next attempt time, created time.
- Quickstart card (shipped "Getting started"): `curl -H "Authorization: Bearer eag_…" https://eagles.example.com/api/v1/me` + Copy, and "Every list is cursor-paginated and every response carries your remaining rate budget in `X-RateLimit-Remaining`." (120 requests / min per token.)
- Lists are hard-capped (20 tokens, 10 webhooks) and page at 5 with a "Filter tokens…" / "Filter webhooks…" input once there are more than 3 (shipped); table header row on each.

## Sample data (Arin Yadav, org ADMIN; today Tue Nov 17 2026)
KPI strip: Active tokens **3 of 20** · Webhooks **3 of 10** · Needs attention **1** (auto-disabled).
Tokens (4 · 3 active):
- Nightly export script `…k3f9` — projects:read, issues:read — last used 2h ago — expires Feb 15 2027.
- CI release notes `…p7Qa` — issues:read, issues:write, comments:write — 12m ago — expires Nov 17 2027.
- Webhook admin (Terraform) `…x2Lm` — webhooks:manage — 9d ago — never expires.
- Old Zapier test `…r8Dd` — issues:read — Revoked (dimmed), last used Oct 2.
Webhooks:
- `https://ops.example.com/hooks/eagles` — issue.created, issue.updated — active.
- `https://ci.example.com/eagles/comments` — comment.created — active.
- `https://legacy-sync.example.com/eagles` — issue.created, issue.updated, issue.deleted — off, amber reason "Disabled automatically after 10 failed deliveries in a row. Last error: The endpoint returned 503."
Deliveries for ops.example.com (Showing 1–8 of 50): issue.updated Delivered HTTP 200 2m ago · issue.created Delivered 200 14m · issue.updated Retrying 503 attempt 3 "The endpoint returned 503." next try 10:45 · issue.updated Failed 404 attempt 1 "The endpoint returned 404." (not retried) · issue.created Failed — "No response within 10s." attempt 6 · 3 more Delivered 200.

## States
- 26 — main (admin view: quickstart, tokens, webhooks incl. the disabled one).
- 26b — New token dialog (name "Sprint report bot", issues:read + projects:read ticked, In 90 days).
- 26c — One-time token secret: `eag_Hq3k…` in the dark field, Copy, amber never-again note.
- 26d — Auto-disabled webhook close-up: legacy-sync row with the full amber reason (wraps, never truncated), switch off, hover tooltip on the switch "Turn on — clears the reason and the failure count".
- 26e — New webhook created → one-time signing secret dialog with the HMAC recipe.
- 26f — Deliveries dialog with the **Failed** "No response within 10s." row expanded (attempts 6 of 6, no further retry, delivery id).
- 26g — Member view (Sarah Chen, org Member; Priya is an org admin on 24): tokens only, no Webhooks card; empty tokens "No tokens yet." + New token.

## v3 visual direction
- KPI strip on top: 3 duotone 40px icon tiles (key #2F7EDA, webhook #7950F2, alert #F76707), numbers from the lists below.
- Cards white 14px; scope and event chips are mono pills on 12% palette tints (read scopes blue, write scopes orange, webhooks:manage violet; events one neutral tint).
- Dark #16181D code blocks with periwinkle-tinted syntax for the curl and secrets; Copy pill white on dark.
- Status pills: green / grey / coral on 12% tints; amber reason row with icon, never a red banner.

## Motion spec (for the build; Stitch is static)
- Enter: cards fade+rise 8px, staggered 60ms, ease-out cubic-bezier(.2,.8,.2,1).
- Copy: icon morphs to a check for 2 s ("Copied"); secret field gets a 300ms periwinkle ring.
- Webhook switch 150ms; disabling fades the row to 60%; re-enabling collapses the amber reason 200ms.
- Delivery row expand: height 200ms, chevron rotates; Retrying pill pulses slowly (2 s) only while PENDING.
- `prefers-reduced-motion`: no rise, pulse or ring; instant state changes.
