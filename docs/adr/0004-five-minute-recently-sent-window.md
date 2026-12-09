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
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: TBD — no alternative length was weighed.

### Alternative 2: Separate constants for the two uses
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: Defined once rather than twice.

## Consequences

### Positive
- One constant, two uses, so the snapshot rule and the loop rule cannot drift apart.
- Claimed to be longer than the worst write-to-echo gap, and short enough not to swallow
  real changes.

### Negative
- TBD — the cost of the window length is not quantified.

### Risks
- "Longer than the worst write-to-echo gap" assumes a worst-case Salesforce webhook
  latency that the brief does not give. Recorded as an assumption.

## Amendment, 2026-12-10

Two lifecycle rules, without which the window suppresses real changes rather than echoes:

- The entry carries a **count equal to the number of sends**, so a retried send has two
  suppressions available and the second echo is not applied as a fresh inbound change
  writing a false history row.
- **Cancelling or dead-lettering the outbound row removes the entry.** A cancelled send
  otherwise leaves a live fingerprint that swallows a genuine Salesforce edit carrying
  the same value — no history row, and permanent divergence on that field.

The comparison is on a normalised form, and that normalisation is configurable per field
rather than hard-coded, because which normalisations Salesforce performs is an assumption
and not a verified fact (open question 12).
