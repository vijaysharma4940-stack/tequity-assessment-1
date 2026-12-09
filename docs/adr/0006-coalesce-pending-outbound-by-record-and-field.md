# ADR-0006: Coalesce pending outbound work by record and field

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

Two portal users editing the same field in quick succession would otherwise produce two
queued Salesforce calls, the first carrying a value that is already superseded before it
is sent.

## Decision

Enqueueing a field that already has a pending row replaces that row's value instead of
adding a second row.

## Alternatives Considered

### Alternative 1: Queue every edit as its own outbound row
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: Two API calls instead of one, and Salesforce sees the transient older value.
- **Why not**: Both of those costs are avoidable and neither buys anything the brief asks
  for.

## Consequences

### Positive
- One API call instead of two.
- Salesforce never sees the transient older value.
- Our own history still carries both edits and both actors, which is what the brief
  actually requires.

### Negative
- TBD — not weighed; recorded as unexamined rather than filled in afterwards.

### Risks
- TBD — not weighed; recorded as unexamined rather than filled in afterwards.

## Addendum — coalescing only reaches pending rows

If the first call is already inflight when the second edit arrives, coalescing cannot
reach it. The second queues behind it, Salesforce sees the older value transiently and
then converges. One extra call, the same unsendable-call problem as ADR-0002, and the
same answer.
