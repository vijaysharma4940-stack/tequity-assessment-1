# ADR-0004: Five-minute "recently sent" window, shared with loop suppression

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

"Recently sent" needs a bound. The same bound is doing work in two places: the
full-record snapshot rule (ADR-0002) and loop suppression.

## Decision

Five minutes, defined once as a single constant rather than twice.

## Alternatives Considered

### Alternative 1: A different window length
- **Pros**: TBD — not stated in the interview.
- **Cons**: TBD — not stated in the interview.
- **Why not**: TBD — no alternative length was weighed in the interview.

### Alternative 2: Separate constants for the two uses
- **Pros**: TBD — not stated in the interview.
- **Cons**: TBD — not stated in the interview.
- **Why not**: Defined once rather than twice.

## Consequences

### Positive
- One constant, two uses, so the snapshot rule and the loop rule cannot drift apart.
- Claimed to be longer than the worst write-to-echo gap, and short enough not to swallow
  real changes.

### Negative
- TBD — the cost of the window length was not quantified in the interview.

### Risks
- "Longer than the worst write-to-echo gap" assumes a worst-case Salesforce webhook
  latency that the brief does not give. Recorded as an assumption.
