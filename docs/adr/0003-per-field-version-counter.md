# ADR-0003: Per-field version counter, and what orders a cross-system conflict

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
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: Explicitly rejected as the ordering source.

### Alternative 2: The time the form was opened
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: Explicitly rejected as the ordering source.

## Consequences

### Positive
- Same-tick portal saves serialise, so there is no tie to break within the portal.
- Two users editing *different* fields of the same record never block or reject each
  other, and neither does an inbound Salesforce edit to an unrelated field.

### Negative
- A row lock per field row serialises writes to that field. Two users editing the same
  field queue behind each other, and a slow transaction blocks it.
- In this model the lock costs effectively nothing: at 1.02 edits/s outbound across
  5,000,000 records, collisions on one field row are rare and there is no global
  bottleneck. Only a single hot field under repeated writes would change that, which
  nothing in these assumptions produces. Mass reassignment and imports are throughput
  pressure, not lock contention.

### Risks
- `edited_at` is compared against a Salesforce clock. Clock agreement between
  the two systems is not given by the brief. Resolved by ADR-0007: a bounded skew of
  2 seconds, below which the deterministic tiebreak decides.
- `eventId` is used as a tiebreak key. Whether it is monotonic or comparable is not given
  by the brief. Uniqueness is all this use needs, and ordering is not claimed; recorded
  as open question 11. A portal edit has no `eventId`, so it carries
  `portal:record_id:field:version` instead — see the design document §1.8.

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
