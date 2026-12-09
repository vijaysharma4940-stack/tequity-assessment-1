# ADR-0005: Optimistic concurrency on portal saves

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

Two portal users can edit the same field at the same time. ADR-0003 decides which save
wins; it does not decide what the losing user experiences. The brief asks both.

## Decision

The save carries the field version the user loaded, and is rejected **only when another
portal edit moved that field**. If the version moved because an inbound Salesforce edit
bumped it, the save is not rejected — it falls through to the merge rule, where the newer
timestamp can still win. When the rejection does fire, the user is shown the current
value.

## Alternatives Considered

### Alternative 1: Last write wins, silently
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: The losing user's edit is silently eaten.
- **Why not**: For a finance portal correcting billing data, a silent overwrite is the
  wrong default.

## Consequences

### Positive
- No portal edit disappears without the user being told.
- The mechanism supports last-write-wins too: if the client wants it, we keep the version
  check and simply stop rejecting.

### Negative
- TBD — not weighed; recorded as unexamined rather than filled in afterwards.

### Risks
- The guard is portal against portal by construction, because it is the portal version we
  hold. Portal against
  Salesforce is not guarded this way — it is merged, not refused. Scoping
  it any wider would let a Salesforce edit refuse a newer finance correction, and the
  merge rule that exists to arbitrate that would never run.
- This is a product decision and needs the client's confirmation. Recorded as open
  question 8.
