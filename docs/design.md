# Two-way sync of customer and contact records — design

Status: in progress. Assumptions and open questions are being settled first, then the
subproblem order, then the rules.

---

## 1. Assumptions, and the questions I would ask before locking the design

### 1.1 Edit rate

The brief leaves the peak edit rate open. I estimated it two ways and took the pair
because they agree.

**Top-down, from the record base**

```
records                      5,000,000
touches per record per year  2
edits per year               5,000,000 × 2 = 10,000,000 edits/year
seconds per year             365 × 24 × 3600 = 31,536,000 s
flat mean                    10,000,000 ÷ 31,536,000 = 0.3171 edits/s
```

Edits do not happen at 3am, so the year's total compresses into the working window:

```
working seconds per year     10 h/day × 250 days/year × 3600 s/h = 9,000,000 s
compression factor           31,536,000 ÷ 9,000,000 = 3.504
```

The quiet-hour rate comes out of the same annual budget rather than sitting on top of
it, otherwise the assumed churn is no longer 2 touches per record per year:

```
quiet-hour rate              0.1 edits/s
off-hours seconds per year   31,536,000 − 9,000,000 = 22,536,000 s
off-hours edits per year     22,536,000 × 0.1 = 2,253,600 edits
business-hours edits         10,000,000 − 2,253,600 = 7,746,400 edits
business-hours mean          7,746,400 ÷ 9,000,000 = 0.8607 edits/s
```

**Bottom-up, from team sizes**

```
sales users (concurrently active)   120 × 20 edits/h = 2,400 edits/h
portal users (concurrently active)   25 × 30 edits/h =   750 edits/h
total                                                  3,150 edits/h
bottom-up mean                       3,150 ÷ 3,600 s/h = 0.875 edits/s
```

**Convergence**

```
0.875 ÷ 0.8607 = 1.0166
```

The two methods land 1.7% apart. That is why I trust the figure.

### 1.2 Two peaks, not one

Burst and sustained peaks size different things, so they get separate multipliers.

**Burst peak — clumping.** People start the day together, come back from lunch together,
and work the same queue. This lasts seconds to a minute or two, not an hour.

```
burst peak    0.8607 × 5 = 4.3035 edits/s
```

**Sustained peak — month end.** Finance work is billing driven, so it stacks onto the
last few days of the month. That is a busy hour or more, not a spike.

```
sustained peak    0.8607 × 3 = 2.5821 edits/s
```

The multiplier is the input and the peak falls out of it.

**Sanity check against the human ceiling**

```
hard ceiling        145 people × 4 saves/min = 580 saves/min ÷ 60 = 9.6667 edits/s
burst peak in saves 4.3035 × 60 = 258 saves/min
people needed       258 ÷ 4 = 64.5 people   (at 4 saves/min each)
                    258 ÷ 2 = 129 people    (at 2 saves/min each)
```

So the burst peak requires between 45% and 89% of the 145 active users saving in the
same minute, depending on the per-person rate assumed. It sits under the ceiling.

### 1.3 The rate is stated split by side, not combined

Only portal edits spend the Salesforce API cap. Salesforce-side edits arrive as
webhooks, which the brief places outside the cap.

```
portal share        750 ÷ 3,150 = 0.2381 = 23.81%
sustained outbound  2.5821 × 0.2381 = 0.61 edits/s
burst outbound      4.3035 × 0.2381 = 1.02 edits/s
```

Coalescing (1.10) means these are upper bounds, not estimates: two edits to the same
field inside the queue become one call.

### 1.4 Send budget: 80 requests per second

The cap is 100 req/s. I run at 80 and leave 20% of slack, for three reasons:

- Retries spend from the same budget.
- My one-second window and Salesforce's will not line up. A burst I count as 80 could
  land as over 100 in theirs; the 20% absorbs that.
- Anything else touching the record API comes out of the same cap.

At this headroom the exact figure barely matters in steady state — it only matters
during a drain — so I took a round conservative number rather than optimising it.

```
headroom at burst    80 ÷ 1.0246 = 78×
```

### 1.5 What the headroom does and does not mean

The cap is **not binding in steady state**. That claim is not made wider than that.
Three cases are untested and no claim is made either way about them:

- The outage drain. Run separately, in the outage section.
- Bulk jobs. Excluded from the estimate, which structurally cannot see them.
- Day 0, and any re-sync of the existing 5,000,000 records.

Not binding is not the same as not required. The limiter still gets built, we still back
off when told to slow down, and we still keep the work. What moves is where the limiter
sits in the build order, not whether it exists.

**Assumption: the signal to slow down is an HTTP 429.** The brief says only that
Salesforce tells us to slow down; it does not name the mechanism. The rules sections stay
generic and do not depend on the specific status code.

### 1.6 Webhook payload shape: changed fields only

**Assumption: a webhook carries only the changed fields.**

Why: the sample payload in the brief carries `changedFields` with one key, which is the
only evidence available either way. Assuming changed-fields also forces the design to be
field level from the start, which is the thing that stops the city being dropped.

**If a full record turns up instead.** The inbound path diffs the payload against what we
hold, per field, and only treats genuinely different fields as changes. A field matching
what we already hold is a no-op: no history row, no outbound work.

A differing field in a snapshot tells me what Salesforce holds *now*, not when it was
set, so I cannot order it against my own edits at all. The full-record fallback simply
cannot preserve the invariant — one timestamp for a whole snapshot destroys per-field
ordering. So I state a policy rather than pretend to deduce an order:

- The snapshot wins current.
- My pending edit drops to history with `applied = false`.
- Both actors are kept.
- The time is stored as `observed_at`, not `occurred_at`, so later comparisons do not
  treat it as a precision it never had.

Attribution gets weaker in the full-record case regardless: `changedBy` is one person for
the whole payload, but the city may not be theirs. We know what changed and when we
learned it, not reliably who changed it.

See [ADR-0002](adr/0002-full-record-snapshot-policy.md).

### 1.7 Edits missed during the outage

**Assumption: we cannot ask Salesforce what changed during the 6-hour window.** The brief
raises it as an open question, so it is not given, and assuming no keeps the design
correct if the answer turns out to be yes.

The cost of that assumption, at the business-hours mean and the Salesforce-side share:

```
outage seconds            6 × 3600 = 21,600 s
edits in the window       21,600 × 0.8607 = 18,591.12 edits
Salesforce-side share     18,591.12 × 0.7619 = 14,164.66 edits
```

Worst case is an outage landing at month end, which runs at the sustained peak — 3× the
business-hours mean by construction:

```
edits in the window       21,600 × 2.5821 = 55,773.36 edits
Salesforce-side share     55,773.36 × 0.7619 = 42,494.0 edits
```

Both are stated; the design is built for the worse one. Those are Salesforce edits we
never hear about. Under the changed-fields assumption only an edit to that same field
heals the record, and for a billing city that is possibly never. This is a named gap with
no fix, not an oversight.

**If the answer is yes.** Recovery gets a reconciliation sweep that runs through the same
inbound path and the same dedupe. Those are calls we make, so they spend the same cap:

```
mean case     14,164.66 ÷ 80 req/s = 177.06 s = 2.951 minutes
worst case    42,494.0  ÷ 80 req/s = 531.18 s = 8.853 minutes
```

See [ADR-0001](adr/0001-no-salesforce-replay-api.md).

### 1.8 What decides order

Two jobs, so two fields.

**Portal against portal.** A **per-field** version counter, incremented under a row lock
in the write transaction. Same-tick saves serialise, so there is no tie to break. The
counter is per field because the optimistic check in 1.10 is per field: an inbound
Salesforce edit bumps that field's version, so a Salesforce phone edit no longer rejects
a portal city save. A multi-field save locks its field rows in sorted order, which also
fixes the deadlock ordering.

**Portal against Salesforce.** Postgres has no commit timestamp we can use —
`now()` and `transaction_timestamp()` are transaction *start* time, and
`pg_xact_commit_timestamp` is only readable after commit, too late to store on the row.
So: `clock_timestamp()`, captured immediately after the row lock is acquired and stored
as `edited_at`. It is wall-clock and it can step backwards, which is exactly why portal
against portal uses the counter and not the clock. The timestamp is only used for the
cross-system comparison, where there is no alternative.

Not the client clock, and not the time the form was opened.

**Cross-system ties** fall to origin rank, then event id.

**Clock skew.** `edited_at` and `occurredAt` are two wall clocks on two systems. Assuming a
bounded skew of 2 seconds, with NTP **slewing rather than stepping** on both sides: if the
gap is wider than 2 seconds the timestamps decide; if it falls inside 2 seconds the order
cannot honestly be determined, so it falls to the deterministic tiebreak and the history
row is marked **tiebreak decided** rather than **time decided**. Arbitrary, but
deterministic, and both sides land the same way. See
[ADR-0007](adr/0007-bounded-clock-skew.md).

**Assumption: `occurredAt` is edit time, not emit time.** If it is emit time the lag is
one-directional — Salesforce edits look newer than they actually are — and the 2-second
bound is calibrated against the wrong error entirely. If that turns out to be the case,
the bound widens and the tiebreak region grows with it.

See [ADR-0003](adr/0003-per-record-version-counter.md).

### 1.9 The "recently sent" window

Five minutes. The same constant as loop suppression, defined once rather than twice:
longer than the worst write-to-echo gap, short enough not to swallow real changes.

The fingerprint matched inside that window is compared on a **normalised** form —
trimmed, email lowercased, phone in E.164, picklists canonical — because Salesforce
normalises values and a raw comparison would silently miss our own echo.

The fingerprint is **single use**: our own echo consumes the entry. A genuine later
change to that same value is therefore not swallowed, which closes the A → B → A case.

See [ADR-0004](adr/0004-five-minute-recently-sent-window.md).

### 1.10 Two portal users editing the same field

**What the loser sees.** Optimistic concurrency. The save carries the field version the
user loaded; if it has moved, the save is rejected and the user is shown the current
value rather than having their edit silently eaten. For a finance portal correcting
billing data, a silent overwrite is the wrong default.

This is a product decision and needs the client's confirmation. If they want last-write-
wins, the mechanism stays and we simply stop rejecting.

The guard only works portal against portal, where we hold the version. Portal against
Salesforce cannot be guarded the same way, because we may not know about the Salesforce
edit yet.

Two kinds of losing, named deliberately, because they are different facts:

- **Superseded** means applied and then beaten. It gets a `field_history` row.
- **Rejected** means refused and never applied. It gets no `field_history` row; it goes
  to a separate audit log of attempted writes.

See [ADR-0005](adr/0005-optimistic-concurrency-on-portal-saves.md).

**What we send Salesforce.** We coalesce. Enqueueing a field that already has a pending
row replaces that row's value instead of adding a second one. One API call instead of
two, and Salesforce never sees the transient older value. Our own history still carries
both edits and both actors, which is what the brief actually requires.

Coalescing only reaches pending rows. If the first call is already inflight when the
second edit arrives, the second queues behind it, Salesforce sees the older value
transiently and then converges. One extra call, and the same unsendable-call problem as
1.6.

See [ADR-0006](adr/0006-coalesce-pending-outbound-by-record-and-field.md).

### 1.11 How our own writes are recognised

**Assumption: a webhook describing a change we made comes back tagged with the
integration user.** The brief does not say what `changedBy` carries for a change made
through the record API, so this is assumed, not given.

It is load-bearing. The corrective write in 1.6 sends Salesforce a value we learned from
Salesforce; it echoes, and the loop rule suppresses it as our own. Without this tag, 1.6
is not correct. That makes loop suppression a prerequisite for the snapshot policy rather
than a later feature, and the build order reflects it.

### 1.12 Webhook identity

**Assumption: a redelivery reuses the same `eventId`.** If it does not, dedupe fails
silently and we get a false history row.

Second line of defence, if that assumption breaks: a content fingerprint over
`recordId`, field, value and `occurredAt` inside a window. It is weaker, because
identical edits collide, so it stays a second line and not the primary.

---

## 2. Open questions

Ranked on mitigability: I can design around bulk jobs, I can't recover missing data.

1. **Can we ask Salesforce for the records that changed during the outage window?** The
   whole of 1.7 turns on the answer, and missing data cannot be recovered after the fact.
2. **What does a webhook carry for `changedBy` when the change came from our own API
   call?** Loop suppression and the snapshot policy both depend on the answer — see 1.11.
3. **Is `occurredAt` edit time or emit time?** ADR-0007's bound assumes edit time. Emit
   time is a one-directional lag, not skew, so the bound would be calibrated against the
   wrong error — see 1.8.
4. **What clock skew can the client actually guarantee between the two systems?** The
   2-second bound in 1.8 is assumed, not given — see ADR-0007.
5. **Bulk jobs, imports, and mass owner reassignment.** The brief never mentions them and
   they would break the whole rate estimate.
6. **If webhooks carry full records, are per-field modified timestamps available?**
   Without them the brief's own history requirement cannot be met — see 1.6.
7. **Does a Salesforce redelivery reuse the `eventId`?** See 1.12.
8. **Does the client want rejection or last-write-wins when two portal users collide on a
   field?** Rejection is the default chosen here; the mechanism supports either — see
   1.10.

---

## 3. Out of scope

- Day 0 load, and any re-sync or reconciliation of the existing 5,000,000 records. Stated
  explicitly rather than left silent.

---

## 4. The subproblems, in the order I would build them

1. Record identity, and the per-field model with provenance and append-only history.
2. The ordering primitives: version counter, commit time, cross-system tiebreak.
3. The merge rule, plus duplicate suppression on `eventId`.
4. Loop suppression.
5. Webhook verification: signature, then payload shape. Both before anything is stored.
6. The inbound path.
7. The outbound path: durable queue — durable from the start, not retrofitted — and rate
   limiter.
8. Inflight ambiguity: a call that was in flight when we crashed, where we do not know
   whether Salesforce applied it.
   On restart these become **verify rows**: read that field from Salesforce, push the
   result through the inbound path as an observation, and let the merge rule decide
   whether our value still needs sending. Only rows inflight at the moment of the crash
   are ambiguous — tens, not thousands — so the extra API calls cost nothing.
   The read-back resolves into three cases:
   - Salesforce holds our value — it landed. Mark done.
   - Salesforce holds the pre-edit value, which we already hold as `old_value` in
     `field_history` — it never landed. Resend.
     (If someone deliberately sets the field back to the pre-edit value, this case fires
     and we resend over an intentional revert. Low severity, noted rather than engineered
     around.)
   - Salesforce holds a third value — someone wrote after us. Do not resend; take theirs
     as inbound. That portal edit goes to history with `applied = false` and a reason,
     and is surfaced back to the user rather than disappearing quietly, because the user
     was already told the save succeeded. This case is not clean and is not presented as
     clean.
9. Outage drain and backoff.
10. Observability.

**Why that order.**

1 to 4 are one coupled set that defines correctness. Get any of them wrong and everything
above it gets rebuilt, and lost history is unrecoverable.

4 comes before any outbound traffic exists, for two reasons: a loop is self-amplifying,
and the snapshot policy in 1.6 depends on it (1.11).

5 sits ahead of the inbound path because it is a security boundary, not a detail of it.
An unauthenticated endpoint is a public write path into our database.

6 to 9 are mechanism. They cannot be built before correctness is defined.

10 is last. You cannot instrument decisions that do not exist yet.

Worth saying plainly: throughput is the least risky part of this problem at 78× headroom,
which is the opposite of where most people would start.

---

## 5. The rule when both sides change the same record

Each field resolves independently, and nothing ever writes a whole record.

- Inside the portal, the per-field version counter decides.
- Across systems, `edited_at` against `occurredAt` decides, inside the skew rule in 1.8.
- Ties go to origin rank, then event id.

Every losing value that was applied stays in `field_history` with its actor and its time.
A rejected save was never applied, so it goes to the attempted-writes audit log instead
(1.10).

The brief's own case therefore holds by construction: city and phone are different rows
and neither can touch the other. New phone, and Noida is still there.

---

## 6. The data you store

`record_fields` is the spine. Primary key `(record_id, field)`, holding:

| column | purpose |
|---|---|
| `value` | the current value of that field |
| `version` | the per-field counter (1.8), what the optimistic check compares |
| `edited_at` | `clock_timestamp()` captured after the row lock (1.8) |
| `origin` | which system the current value came from |
| `actor` | who set it |
| `source_event_id` | the event that produced it, where there was one |

Everything else in this design hangs off that one row.

The other tables:

- `field_history` — append-only. Every superseded value with its actor, its time, and
  whether it was applied.
- Attempted-writes audit log — rejected saves, which were never applied and so get no
  `field_history` row (1.10).
- **Dedupe key table** — `event_id` primary key plus `received_at`. Unpartitioned, kept
  long. The duplicate guarantee in 7 lives on this table precisely because it never gets
  partitioned: a unique index on a partitioned table has to include the partition key,
  which would reduce `ON CONFLICT (event_id)` to per-partition uniqueness.
- **Event payload table** — partitioned by time, kept short. Split from the dedupe key
  for exactly that reason.
- `outbound_queue` — durable pending work, coalesced by `(record_id, field)`, with
  inflight state and backoff.
- `sent_values` — loop-suppression fingerprints (1.9).
- Stub parent rows — id-only customers flagged incomplete (9).

---

## 7. The rule for a duplicate webhook

The endpoint stores the raw event and returns 200 **before** any processing:

```sql
INSERT INTO inbound_events (...) VALUES (...) ON CONFLICT (event_id) DO NOTHING
```

The primary key is the guarantee. The database rejects the second copy before any logic
runs. Zero rows inserted means we return 200 and stop — no merge, no history row.

Processing is a separate pass. Claim, merge, history, and any corrective enqueue from 1.6
go in **one transaction**. If it rolls back, `processed_at` stays null and our own worker
picks the event up on the next pass.

The recovery path is our worker, not Salesforce redelivery. We never depend on Salesforce
retrying anything. If claim and history could commit separately, our own dedupe would
make a loss permanent — the worst version of that bug.

---

## 8. The rule for an older change arriving after a newer one

The older change never becomes current. The comparison is always against the stored
value's **per-field** ordering tuple, never against arrival order.

It still gets a `field_history` row with `applied = false`, so the earlier edit, who made
it, and when it happened all stay on record.

Because resolution is per field, an older event touching a *different* field still
applies normally.

---

## 9. A child arriving before its parent

If a contact arrives before the customer it belongs to, we create a **stub customer row**
carrying just the id and flagged incomplete, and apply the contact's own fields normally
— phone, email and city do not depend on the parent. When the customer webhook turns up
it populates the stub through the same merge rule.

Parking the whole event instead would block fields that have nothing to do with the
missing row, and under an outage the parent might never arrive at all.

---

## 10. The rule that stops a loop

Three defences, in order:

1. **Structural.** A change whose origin is Salesforce never enqueues outbound work. This
   kills the common case outright.
2. **By actor.** The echo arrives with `changedBy` set to the integration user (1.11).
3. **By fingerprint**, if that tag is not there: `record_id`, field and normalised value
   are written to `sent_values` before the call, and matched inside the 5-minute window
   (1.9). The entry is single use — our own echo consumes it.

If all three miss, it still cannot run away. The echo carries a value we already hold,
with an equal or older tuple, so nothing changes and nothing is enqueued. The three
defences exist to stop a loop costing API budget, not to stop a runaway.

---

## 11. The 6-hour Salesforce outage

### What is on disk

`outbound_queue` pending rows with their backoff, `sent_values`, and the stubs. All in
Postgres, nothing in memory. Inflight rows whose **lease has expired** become verify rows
on restart, with the three-case read-back from 4, item 8 — not a blind resend. The lease
is what lets a restarting node tell its own crashed rows from another node's live ones.

Nothing inbound queues during the outage, because the webhooks never arrive at all. The
whole outage is a portal-side problem.

### Why per-row backoff is the wrong mechanism here

Per-row backoff with a 5-minute ceiling, applied to a backlog of 13,280 rows:

```
13,280 rows ÷ 300 s = 44.27 req/s
```

That is over half the 80 req/s budget spent on retries that cannot succeed, for six
hours, achieving nothing. So: a **circuit breaker** instead. One probe, resume on
success, probing every 10 seconds with jitter. The interval has to sit well under 30
seconds, because it is the entire delay between Salesforce recovering and the 30-second
clock restarting. Six hours of probing is `21,600 ÷ 10 = 2,160` calls, nothing against
the budget. Half-open on success: a small batch, then full rate.

### The arithmetic

Worst case, an outage landing at month end, so the sustained peak applies.

```
backlog         2.5821 × 0.2381 × 21,600 = 13,279.6 calls
```

Draining it:

```
send budget                                 80 req/s
5% fail and retry, so effective             80 × 0.95 = 76 req/s
minus portal edits still arriving           76 − 0.6148 = 75.385 req/s net
drain                 13,279.6 ÷ 75.385 = 176.16 s = 2.936 minutes
```

Naive, ignoring failures and new arrivals:

```
13,279.6 ÷ 80 = 166.0 s = 2.767 minutes
```

Coalescing (1.10) makes 13,280 an upper bound, not an estimate.

**Assumption: a 5% failure rate.** The brief gives no figure. The conclusion is not
sensitive to it — at 20% failure:

```
80 × 0.8 = 64 req/s effective
64 − 0.6148 = 63.385 req/s net
13,279.6 ÷ 63.385 = 209.5 s = 3.49 minutes
```

Still under four minutes.

### What does not drain

```
2.5821 × 0.7619 × 21,600 = 42,493.9 Salesforce edits
```

Those we never hear about at all (1.7). The drain is minutes; the loss is not
recoverable.

---

## 12. Implementation notes carried from the database review

Named rather than designed around, since code is optional:

- `FOR NO KEY UPDATE` on the parent customer, not `FOR UPDATE`, so a customer save does
  not block contact writes holding `FOR KEY SHARE`.
- Stub creation by `INSERT ... ON CONFLICT (id) DO NOTHING`, then lock. Never
  select-then-insert. The customer-arrives path upserts onto the stub.
- No Salesforce calls inside the merge transaction, so the verify read-back runs outside
  it.
- Partial unique index on `(record_id, field) WHERE status = 'pending'` for coalescing.
- A single dispatcher, so a newer pending row cannot be sent while an older one for the
  same field is still inflight.
- Inflight lease with `worker_id` and `started_at`, so a restart can tell its own crashed
  rows from another node's live ones.
- Salesforce ids normalised to 18 characters, so the 15-character form does not create a
  second row and phantom stubs.
- `attempts` and `next_attempt_at` with a dead-letter state, so a poison event is not
  head-of-line retried forever.

---

## 13. Three numbers I would watch

**1. Age of the oldest pending row in `outbound_queue`.** Depth hides a poisoned row
sitting for hours; age does not. Warn at 60 seconds. Page the on-call engineer at 5
minutes. Suppressed while the breaker is open, where the drain slope is watched instead.

**2. End-to-end sync lag, p99, per direction** — from `edited_at` or `occurredAt` to the
other side actually holding the value. This is the real SLO. Warn at 20 seconds, page at
30 seconds sustained for 2 minutes. Measured separately per direction because they fail
differently: inbound is webhook delivery, outbound is our queue.

**3. Salesforce API outcomes, split 429 / 5xx / 4xx.** One number would hide three
different incidents.

| outcome | threshold | action |
|---|---|---|
| 429 | over 1% | page — it means the limiter is wrong |
| 5xx | over 5% for 2 minutes | open the breaker and notify; escalate to the client only past the 6-hour window, because that is when the inbound gap grows beyond what this design covers |
| 4xx | over 0.1% | page, and call the integration owner — it never self-heals, and it may be a Salesforce validation-rule change |

**A fourth, watched but not counted in the three: inbound webhook arrival rate hitting
zero.** That failure mode is silence, and all three numbers above stay green straight
through it.
