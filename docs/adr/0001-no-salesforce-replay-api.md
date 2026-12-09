# ADR-0001: Assume no Salesforce replay API for the outage window

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

The brief says webhooks Salesforce tried to send during the 6-hour outage may never
arrive, and separately lists "can we ask Salesforce for records that changed during the
6 hours" as one of its own open questions. So the capability is not given.

## Decision

Assume we cannot ask Salesforce what changed during the window.

## Alternatives Considered

### Alternative 1: Assume the replay query exists
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: Assuming no keeps the design correct if the answer turns out to be yes.
  The reverse is not true.

## Consequences

### Positive
- The design stays correct under either answer.

### Negative
- At the business-hours mean, `21,600 × 0.8607 × 16/21 = 14,164.66` Salesforce edits are
  never heard about. At the month-end sustained peak, `21,600 × 2.5821 × 16/21 =
  42,494.0`.
- Under the changed-fields assumption (ADR-0002 context), only an edit to that same field
  heals the record. For a billing city that is possibly never.
- This is a named gap with no fix, not an oversight.

### Risks
- Ranked the number one open question, on mitigability: bulk jobs can be designed around,
  missing data cannot be recovered.
- If the answer turns out to be yes, recovery gets a reconciliation sweep through the same
  inbound path and the same dedupe. Those are calls we make, so they spend the same cap:
  `14,164.66 ÷ 80 = 177.06 s` at the mean, `42,494.0 ÷ 80 = 531.18 s` at the worst case.
