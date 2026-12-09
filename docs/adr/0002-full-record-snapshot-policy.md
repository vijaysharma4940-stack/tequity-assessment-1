# ADR-0002: Full-record snapshot policy — snapshot wins current, pending edit kept in history

**Date**: 2026-12-09
**Status**: accepted
**Deciders**: design author

## Context

The design assumes webhooks carry changed fields only. If they turn out to carry full
records instead, a differing field in a snapshot tells us what Salesforce holds *now*,
not when it was set. One `occurredAt` for a whole snapshot destroys per-field ordering,
so a snapshot cannot be ordered against our own edits at all.

## Decision

State a policy rather than pretend to deduce an order. The snapshot wins current, the
pending portal edit drops to history with `applied = false`, and both actors are kept.
The time is stored as `observed_at`, not `occurred_at`.

## Alternatives Considered

### Alternative 1: Apply any field that genuinely differs, treating event time as an upper bound
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: A stale value beats a newer portal edit, losing exactly the change the
  brief is protecting.

### Alternative 2: Apply a differing field only when no pending or recently sent outbound work exists for that field, on the grounds that ours is newer by construction
- **Pros**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Cons**: TBD — not weighed; recorded as unexamined rather than filled in afterwards.
- **Why not**: Ours is not newer by construction. A Salesforce edit made after our queued
  portal edit would be dropped. Rejected rather than patched a third time: the full-record
  fallback cannot preserve the invariant.

## Consequences

### Positive
- No pretence of a deduced order where none is available.
- Both actors are kept on the record.

### Negative
- A portal edit can be superseded by a snapshot value that may in fact be older.
- Attribution is weaker: `changedBy` is one person for the whole payload, so we know what
  changed and when we learned it, not reliably who changed it.

### Risks
- Open question raised by this decision: if webhooks are full record, per-field modified
  timestamps are needed or the brief's own history requirement cannot be met.

## Addendum — cancellation of pending outbound work

When a snapshot supersedes a field, any pending outbound row for that record and field is
cancelled and marked superseded. Without this the policy undoes itself by pushing the
loser to Salesforce.

A row that is already inflight cannot be unsent. It is allowed to finish, and the winning
value is enqueued behind it, so both sides still converge.

## Dependency

The corrective write enqueued behind an inflight call is a value we learned from
Salesforce, written back to Salesforce. It echoes. That echo is suppressed by the loop
rule, which makes loop suppression a prerequisite for this ADR being correct at all, not
a later feature. The build order in the design document reflects that.

## Amendment, 2026-12-10

The cancellation rule in the addendum above was scoped to this ADR's own branch, which
was wrong. It is now general: **any inbound event that wins the merge for a field cancels
pending outbound rows for that field**, in the adopted changed-fields design as much as
in the full-record fallback, and an inflight row becomes a verify row instead. Scoped as
written, the adopted design had no cancellation rule at all and diverged permanently —
see design document §7.1 for the interleaving.

Cancelling a row also removes its loop-suppression fingerprint (§1.9), so cancellation
cannot in turn swallow a genuine Salesforce edit carrying that value.
