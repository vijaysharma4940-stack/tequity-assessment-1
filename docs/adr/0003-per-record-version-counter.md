# ADR-0003: Per-record version counter for portal-against-portal ordering

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

The sample portal edit in the brief carries no time field, and the brief asks what we
trust for order on a portal save. Two portal saves can land in the same tick. Ordering is
two jobs, not one: portal against portal, and portal against Salesforce.

## Decision

Portal against portal is decided by a per-field version counter, incremented under a row
lock in the write transaction, so same-tick saves serialise and there is no tie. It is
per field because the optimistic check in ADR-0005 is per field.

Portal against Salesforce is decided by `edited_at`, a `clock_timestamp()` captured after
the row lock. Postgres has no usable commit timestamp. Cross-system ties fall to origin
rank, then event id.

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

## Amendment, 2026-12-09

Two corrections from the database review:

- **The counter is per field, not per record.** A per-record counter makes two users
  editing different fields reject each other, and lets an unrelated inbound Salesforce
  edit reject a portal save.
- **There is no usable Postgres commit timestamp.** `now()` and `transaction_timestamp()`
  are transaction start time; `pg_xact_commit_timestamp` is only readable after commit,
  too late to store on the row. The value stored is `clock_timestamp()` captured
  immediately after the row lock, as `edited_at`. It is wall-clock and can step
  backwards, which is why portal-against-portal ordering uses the counter and never the
  clock.

A multi-field save locks its field rows in sorted order, which fixes the deadlock
ordering the review raised.
