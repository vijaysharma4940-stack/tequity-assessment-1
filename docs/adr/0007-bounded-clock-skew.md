# ADR-0007: Assume a bounded clock skew of 2 seconds between the two systems

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

The merge rule (design document §7) decides cross-system conflicts by comparing our
`edited_at` — a `clock_timestamp()` captured after the row lock — against Salesforce's
`occurredAt`. Those are two wall clocks on two systems talking over the public internet,
and the brief guarantees nothing about their agreement. This is the most load-bearing
unresolved item in the design: it decides every same-field conflict where both sides
changed the record, which is the case the merge rule exists for. The brief's own worked
example — city and phone — is two different fields and never exercises it.

## Decision

Assume a bounded clock skew of 2 seconds, with NTP on both sides.

- If the gap between `edited_at` and `occurredAt` is wider than 2 seconds, the timestamps
  decide.
- If it falls inside 2 seconds, the order cannot honestly be determined, so it falls to
  the deterministic tiebreak — origin rank, then event id — and that history row is
  marked **tiebreak decided** rather than **time decided**.

## Alternatives Considered

### Alternative 1: Trust the timestamps at any gap
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: Claims an ordering precision the two clocks do not have.
- **Why not**: Inside the skew bound the order cannot honestly be determined.

## Consequences

### Positive
- Arbitrary but deterministic inside the bound, and both sides land the same way.
- The history row records *how* the winner was chosen, so a tiebreak-decided value is
  never mistaken for a time-decided one.

### Negative
- TBD — not weighed; recorded as unexamined rather than filled in afterwards.

### Risks
- The 2-second bound is an assumption the brief never gave. What skew the client can
  actually guarantee between the two systems is recorded as an open question.

## Amendment, 2026-12-09

The value compared against `occurredAt` is `edited_at`, a `clock_timestamp()` captured
after the row lock — not a commit timestamp, which Postgres cannot give us in-transaction.
The 2-second bound therefore assumes NTP configured to **slew rather than step**, since a
stepping correction would move the clock further than the bound in one jump.
