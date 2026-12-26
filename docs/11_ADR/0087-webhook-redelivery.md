# ADR-0087: Webhook redelivery is a new delivery, and a disabled webhook gets one test shot

**Status:** Accepted (2026-12-27)
**Date:** 2026-12-27
**Deciders:** Founders (Arin approved API-10, 2026-12-27)
**Amends:** 33_public_api (BR-16, §4, §5, §6, AC-12), ADR-0052 §8–§9 (adds a
manual path into the same delivery queue)
**Implements:** API-10 (audit S-19)

## Context

The Deliveries dialog shows what happened to each event but can't send one
again. Somebody whose endpoint was down, or rejected payloads because of a bug
on their side, has to wait for the next real event to find out whether the fix
worked. Every delivery row already stores the payload (`webhook_deliveries.payload`),
and every attempt is signed at send time, so the schema supports a resend
without a migration. Four choices had to be made.

## Decision

Redelivering writes a **new** `WebhookDelivery` row with the stored payload plus
`redeliveryOf: <original id>` and runs it through the existing attempt path;
the original row is never touched. On a **disabled** webhook it is allowed as a
single attempt that changes neither the webhook's switch nor its failure count.
It is rate-limited to **10 per webhook per minute** with the existing
DB-backed limiter (ADR-0028).

1. **New row, new delivery id.** The delivery log stays a record of what was
   sent and when; resetting the old row would erase the evidence of the failure
   being debugged. The new id travels as `X-Eagles-Delivery` and as the body's
   `deliveryId`, so a receiver that de-duplicates on it processes the redelivery rather than dropping it — dropping it would defeat
   the point. `redeliveryOf` lets a receiver link the two if it wants to.
   `occurredAt` keeps the original event time: it is the same event.
2. **Fresh timestamp and signature.** Nothing new to build — `attempt()` signs
   `<now>.<body>` on every send. Re-sending a captured signature would fall
   outside the receiver's ±5-minute tolerance anyway, and would be the exact
   replay BR-8 exists to prevent.
3. **Disabled webhook: one attempt, no side effects.** Testing a fix before
   switching the webhook back on is the main use. Retrying on a disabled hook
   would contradict "disabled", and counting the result would either re-trip
   the auto-disable (overwriting the reason) or quietly reset the count the
   admin is about to clear by re-enabling. Re-enabling stays a deliberate act;
   a successful test does not switch it on.
4. **The inline attempt holds its row.** The new row is written with
   `nextAttemptAt` one claim-hold (60 s) ahead, so a scheduler tick that runs
   during the inline attempt can't also POST it. If the process dies mid-send,
   the tick picks it up after the hold, as with any claimed row.

A deleted webhook is `404`, like every other route on it. Any status can be
redelivered, including one still retrying: the next scheduled retry may be an
hour away, and the admin is the one who knows they just fixed something.

Not audited: no webhook administration (create, edit, delete) writes to the
audit log today, and the new delivery row is itself the record.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Reset the original row to PENDING (GitHub keeps the same delivery GUID) | Loses the failed attempt's response code and error, the thing being debugged; and a receiver that de-duplicated the first copy would drop the second |
| Refuse redelivery on a disabled webhook | Forces "switch on, hope, switch off" to test a fix, during which real events also go to the broken endpoint and count toward the next auto-disable |
| Treat a disabled-webhook redelivery as a normal delivery (retries, counts) | The tick settles a disabled webhook's pending rows as failed anyway, and counting could re-disable with a new reason or reset the count before the admin re-enables |
| Rate-limit per user, or not at all | The resource being protected is the receiver's endpoint and our outbound request budget, both per webhook; one inline attempt can hold a request for up to 10 s |
| Also add it to `/api/v1` | v1 is a contract we owe forever (BR-1); nobody has asked for it there |

## Consequences

- Positive: no schema change; the attempt, signing, retry and auto-disable code
  is reused as is; the delivery log shows both the failure and the resend.
- Negative / trade-offs accepted: a redelivery of a row that is still retrying
  can reach the receiver twice (the original's retry and the new row), which
  `redeliveryOf` lets them detect. The request holds for up to the 10 s
  delivery timeout while the inline attempt runs.
- Follow-up actions required: none required. Redeliver on `/api/v1` is in
  33_public_api §8.
