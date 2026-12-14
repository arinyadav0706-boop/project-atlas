# ADR-0060: Roll out the new UI from local branches, without a flag

**Status:** Accepted
**Date:** 2026-12-14
**Deciders:** Founders
**Supersedes:** ADR-0055
**Related:** `docs/05_UI/08_Implementation_Plan.md` section 2, ADR-0023 (feature flags)

## Context

28 screens were redesigned and approved. ADR-0055 proposed building them on
`main`, next to the current screens, with a per-user on/off flag
(`FEATURE_UI_V2`) choosing which version a person sees. It was never approved
or built.

Two facts have changed the answer since then:

- **The flag can't work as described.** `feature_flags` stores one value per
  organization. Per-user switching needs a migration and new admin screens,
  only to be deleted at the end.
- **The shared base can't sit behind a flag.** The new design changes the
  colours, the shared components and the sidebar that every page uses. Keeping
  two versions of those is the duplicate codebase ADR-0055 wanted to avoid.

EAGLES also isn't live for customers yet, so nobody needs the old screens
during the work. And every push to `main` deploys to production and runs
migrations, so half-finished screens must not go there.

## Decision

Build the new UI on local branches, one short branch per module, each merged
into one local integration branch. `main` stays as it is until the founders
decide to release.

```
main                 ──────●───────────────────────▶  production, unchanged
                            \ fix merged across
ui (integration)     ────────●────●────●────●──────▶  local only
                        \   /    \    /
                         step 1   module 1 …          days, not weeks
```

1. A module branch starts from the integration branch and is merged back after
   Arin has seen the module running.
2. Screen and API changes stay in separate commits. An API change has its own
   docs and tests.
3. An urgent production fix is made on `main` and merged into the integration
   branch the same day.
4. Nothing is pushed, previews included, without the founders' go: preview
   deployments run migrations too.
5. The old version of a screen is replaced, not kept as `*-legacy.tsx`.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Per-user flag on `main` (ADR-0055) | Needs a migration and admin UI that get deleted later, and can't cover shared colours and components |
| Organization-wide flag on `main` | Everyone or nobody, so it doesn't allow a pilot, and it still ships two versions of the shared components |
| Build directly on `main` | Every push is a production deploy |
| A second repository | Every fix is made twice (ADR-0055 section 2) |

## Consequences

- Positive:
  - One version of every component and page, and no flag to clean up.
  - Each module can be reviewed running, without affecting production.
- Negative / trade-offs accepted:
  - The integration branch lives for a long time, the case ADR-0055 warned
    about. Conflicts stay small only while `main` changes little, so rule 3
    matters.
  - The release is one large step instead of many small ones.
  - The work exists only on the laptop it was built on until it is pushed. A
    local backup is the founders' responsibility.
- Follow-up actions required:
  - Before release: merge `main` in, run the full test suites, rehearse the
    migrations on a copy of production data, and clear the open Go-live items
    in the backlog.
  - If `main` starts changing weekly, or an outside customer goes live before
    the release, review this decision.
