# ADR-0003: Per-record version counter for portal-against-portal ordering

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

The sample portal edit in the brief carries no time field, and the brief asks what we
trust for order on a portal save. Two portal saves can land in the same tick. Ordering is
two jobs, not one: portal against portal, and portal against Salesforce.

## Decision

Portal against portal is decided by a per-record version counter, incremented under a row
lock in the write transaction, so same-tick saves serialise and there is no tie.

Portal against Salesforce is decided by the Postgres commit timestamp, the only thing
comparable to `occurredAt`. Cross-system ties fall to origin rank, then event id.

## Alternatives Considered

### Alternative 1: The client clock
- **Pros**: TBD — not stated in the interview.
- **Cons**: TBD — not stated in the interview.
- **Why not**: Explicitly rejected as the ordering source.

### Alternative 2: The time the form was opened
- **Pros**: TBD — not stated in the interview.
- **Cons**: TBD — not stated in the interview.
- **Why not**: Explicitly rejected as the ordering source.

## Consequences

### Positive
- Same-tick portal saves serialise, so there is no tie to break within the portal.

### Negative
- A row lock per record serialises every write to that record. Two users on the same
  record queue behind each other, and a slow transaction blocks it.
- In this model the lock costs effectively nothing: at 1.02 edits/s outbound across
  5,000,000 records collisions are rare, and the counter is per record so there is no
  global bottleneck. The only thing that would change that is a single hot record under
  repeated writes, which nothing in these assumptions produces. Mass reassignment and
  imports are throughput pressure, not lock contention.

### Risks
- The commit timestamp is compared against a Salesforce clock. Clock agreement between
  the two systems is not given by the brief. Resolved by ADR-0007: a bounded skew of
  2 seconds, below which the deterministic tiebreak decides.
- `eventId` is used as a tiebreak. Whether it is monotonic or comparable is not given by
  the brief. TBD — not addressed in the interview.
