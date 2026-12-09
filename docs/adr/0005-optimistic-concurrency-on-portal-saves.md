# ADR-0005: Optimistic concurrency on portal saves

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

Two portal users can edit the same field at the same time. ADR-0003 decides which save
wins; it does not decide what the losing user experiences. The brief asks both.

## Decision

The save carries the field version the user loaded. If it has moved, the save is rejected
and the user is shown the current value.

## Alternatives Considered

### Alternative 1: Last write wins, silently
- **Pros**: TBD — not stated in the interview.
- **Cons**: The losing user's edit is silently eaten.
- **Why not**: For a finance portal correcting billing data, a silent overwrite is the
  wrong default.

## Consequences

### Positive
- No portal edit disappears without the user being told.
- The mechanism supports last-write-wins too: if the client wants it, we keep the version
  check and simply stop rejecting.

### Negative
- TBD — not stated in the interview.

### Risks
- The guard only works portal against portal, where we hold the version. Portal against
  Salesforce cannot be guarded the same way, because we may not know about the Salesforce
  edit yet.
- This is a product decision and needs the client's confirmation. Recorded as open
  question 4.
