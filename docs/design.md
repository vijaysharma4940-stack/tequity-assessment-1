# Two-way sync of customer and contact records — design

Structured to the outline the brief prescribes.

---

## 1. Assumptions, and the questions I would ask before locking the design

### 1.1 Edit rate

The brief leaves the peak edit rate open. I estimated it two ways and cross-checked one
against the other. What justifies using the result is not that the two agree — see 1.1.1,
where the design is shown not to depend on the number at all.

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

Applied directly, that factor gives `0.3171 × 3.504 = 1.1111 edits/s`, which is the same
as `10,000,000 ÷ 9,000,000`. **That is not the figure carried forward,** and a reader
reproducing it should know why: 1.1111 assumes nothing at all happens outside business
hours. Once the quiet hours are taken out of the same churn budget, the business-hours
mean is lower.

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

**A consistency check, not corroboration**

```
0.875 ÷ 0.8607 = 1.0166
```

The two methods land 1.7% apart. That is worth doing, but it is worth being honest about
what it proves. Both estimates are built from parameters I chose — 120 and 25 users, 20
and 30 edits per hour, 2 touches per record per year — so their agreement is not evidence
that the rate is true. It shows only that I have not made an arithmetic or a unit error
on the way to it.

### 1.1.1 Why the number does not have to be right

What actually justifies using it is that the design does not depend on it. Take the
assumption and multiply it by ten:

```
business-hours mean      0.8607 × 10 = 8.607 edits/s
physical ceiling         145 people × 4 saves/min ÷ 60 = 9.6667 edits/s
outbound                 8.607 × 5/21 = 2.0493 req/s
headroom                 80 ÷ 2.0493 = 39.0×
6-hour backlog           2.0493 × 21,600 = 44,264.6 calls
net drain rate           76 − 2.0493 = 73.951 req/s
drain                    44,264.6 ÷ 73.951 = 598.6 s = 9.98 minutes
```

At ten times my assumption the business-hours mean is 8.607 edits/s against a physical
ceiling of 9.6667 — so this is close to the most that 145 people can produce at all, and
the month-end multiplier cannot also apply on top of it, because humans cannot type that
fast. Even there, outbound sits 39× under budget and a six-hour backlog drains in under
ten minutes.

The design holds across any edit rate humans can physically produce. That is a far
stronger claim than two estimates agreeing with each other.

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
portal share        750 ÷ 3,150 = 5/21 = 0.238095 (23.81%)
Salesforce share  2,400 ÷ 3,150 = 16/21 = 0.761905 (76.19%)

The fractions are canonical. Every product below is computed from 5/21 and 16/21, not
from the rounded decimals, so the divisions reproduce exactly.
sustained outbound  2.5821 × 5/21 = 0.6148 edits/s
burst outbound      4.3035 × 5/21 = 1.0247 edits/s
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

**What that costs, demonstrated on the brief's own example.** Finance sets city = Noida
at 11:30:00; it applies locally and an outbound row goes pending. Sales changes the phone
at 11:30:02, and Salesforce emits a full-record snapshot carrying the new phone and the
*old* city. The snapshot wins current on every differing field, so city reverts; the
pending portal edit drops to history with `applied = false`; and the cancellation rule in
7 removes the outbound row. Noida is gone from both sides, and nobody ever edited city in
Salesforce.

That is the brief's headline scenario failing. It is shown here rather than hidden,
because it is the cost of the fallback rather than a defect in it: with one timestamp for
a whole snapshot there is no honest way to order that city value against the portal edit.
It is also why the per-field-modified-timestamp question is the one that decides whether
this design survives a full-record payload at all.

See [ADR-0002](adr/0002-full-record-snapshot-policy.md).

### 1.7 Edits missed during the outage

**Assumption: we cannot ask Salesforce what changed during the 6-hour window.** The brief
raises it as an open question, so it is not given, and assuming no keeps the design
correct if the answer turns out to be yes.

The cost of that assumption, at the business-hours mean and the Salesforce-side share:

```
outage seconds            6 × 3600 = 21,600 s
edits in the window       21,600 × 0.8607 = 18,591.12 edits
Salesforce-side share     18,591.12 × 16/21  = 14,164.66 edits
```

Worst case is an outage landing at month end, which runs at the sustained peak — 3× the
business-hours mean by construction:

```
edits in the window       21,600 × 2.5821 = 55,773.36 edits
Salesforce-side share     55,773.36 × 16/21  = 42,494.0 edits
```

Both are stated as **worst case**; the design is built for the worse one. The brief says
webhooks sent during the window **may** never arrive — not that they never do — so these
figures are the upper bound on what is lost, not a prediction. Those are Salesforce edits
we may never hear about. Under the changed-fields assumption only an edit to that same
field heals the record, and for a billing city that is possibly never. This is a named
gap with no fix, not an oversight.

**If the answer is yes.** Recovery gets a reconciliation sweep that runs through the same
inbound path and the same dedupe. Those are calls we make, so they spend the same cap:

```
mean case     14,164.66 ÷ 80 req/s = 177.06 s = 2.951 minutes
worst case    42,494.0  ÷ 80 req/s = 531.18 s = 8.853 minutes
```

That sweep and the outbound drain in 10 are **alternative branches, not concurrent
demands** on the cap: the sweep exists only if the replay API does, and 1.7 assumes it
does not. They are never both spending the budget in the same minutes.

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

**Cross-system ties** fall to origin rank, then source id. Both keys are defined, because
an undefined tiebreak is not a rule:

- **Origin rank: Salesforce over portal.** Last resort only, and the resulting
  `field_history` row is logged **tiebreak decided**, so a value chosen this way is
  visible as such rather than passing for a time-decided one.
- **Source id.** A webhook has `eventId`. A portal edit has none, so it gets
  `portal:record_id:field:version` — unique, and ordered within a field by the version
  counter.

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

See [ADR-0003](adr/0003-per-field-version-counter.md).

### 1.9 The "recently sent" window

Five minutes. The same constant as loop suppression, defined once rather than twice:
The fingerprint matched inside that window is compared on a **normalised** form —
trimmed, email lowercased, phone in E.164, picklists canonical.

**Assumption: Salesforce normalises stored values, and in these ways.** The brief says
nothing about it, and I have not verified which normalisations Salesforce actually
performs. Getting it wrong in either direction is costly: too little and we miss our own
echo, too much and we over-match a genuine change and drop it silently. So the normaliser
is **configurable per field** rather than hard-coded, and this stays an assumption rather
than an assertion about Salesforce behaviour.

**The fingerprint's lifecycle**, because a stale entry suppresses a real change:

- It is written before the call and matched inside the window.
- It carries a **count equal to the number of sends**, so a retried send has two
  suppressions available and the second echo is not applied as a fresh inbound change.
- **Cancelling or dead-lettering the outbound row removes the fingerprint.** Without
  that, a cancelled send leaves a live entry that swallows a genuine Salesforce edit
  carrying the same value — no history row, permanent divergence on that field.

With those two rules the A → B → A case is closed.

See [ADR-0004](adr/0004-five-minute-recently-sent-window.md).

### 1.10 Two portal users editing the same field

**What the loser sees.** Optimistic concurrency, scoped deliberately: the save carries
the field version the user loaded, and it is rejected **only when another portal edit
moved that field**. If the version moved because an inbound Salesforce edit bumped it,
the save is not rejected — it falls through to the merge rule in 7, where the newer
timestamp can still win.

That scoping is the whole point. Rejecting on a Salesforce-origin bump would refuse a
finance correction in favour of a stale value, on the system built for finance
corrections, and the merge rule that exists to arbitrate it would never run.

When the rejection does fire, the user is shown the current value rather than having
their edit silently eaten. For a finance portal correcting billing data, a silent
overwrite is the wrong default.

This is a product decision and needs the client's confirmation. If they want last-write-
wins, the mechanism stays and we simply stop rejecting.

The guard is portal against portal by construction. Portal against Salesforce is not
guarded this way — it is merged, not refused.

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

It is load-bearing. A resend triggered by a verify row sends Salesforce a value we learned
from Salesforce — the winner, after our own inflight loser already landed (7.1) — so it
echoes, and the loop rule suppresses it as our own. The corrective write in 1.6 does the
same, if the full-record fallback is ever in play. Without this tag neither is correct,
which makes loop suppression a prerequisite for the snapshot policy rather than a later
feature, and the build order reflects it.


### 1.12 Where the time and the actor come from

The brief asks this directly, because its sample portal edit carries neither.

- **On a portal save**, the actor comes from the **authenticated session, server side**,
  never from the payload. The time is `edited_at` — `clock_timestamp()` captured after
  the row lock (1.8).
- **On a webhook**, the actor is `changedBy` and the time is `occurredAt`, both as
  Salesforce gives them.
### 1.13 Webhook identity

**Assumption: a redelivery reuses the same `eventId`.** If it does not, dedupe fails
silently and we get a false history row.

Second line of defence, if that assumption breaks: a content fingerprint over
`recordId`, field, value and `occurredAt` inside a window. It is weaker, because
identical edits collide, so it stays a second line and not the primary.

---

### 1.14 A Salesforce read operation

**Assumption: we can read a record from Salesforce, not only create and update it.** The
brief grants "the create and update operations Salesforce already documents" and says to
mark any API it does not give us. Three mechanisms need a read:

- the verify read-back that resolves an inflight call after a crash (3, item 8);
- the circuit-breaker probe (10);
- the reconciliation sweep, in the branch where the replay API exists (1.7).

Reads spend the same cap. If the answer is that we cannot read, inflight ambiguity has no
honest resolution and the probe has to become a cheap write against a scratch record
instead — a materially worse design, which is why this is listed as an open question too.

### 1.15 Open questions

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
7. **Does a Salesforce redelivery reuse the `eventId`?** See 1.13.
8. **Does the client want rejection or last-write-wins when two portal users collide on a
   field?** Rejection is the default chosen here; the mechanism supports either — see 1.10.
9. **Can we read a record through the Salesforce API, or only create and update it?**
   Three mechanisms depend on it — see 1.14.
10. **Do webhooks carry a signature or a shared secret we can verify?** The inbound path
    treats verification as a security boundary (3, item 5), and the brief grants no
    mechanism for it.
11. **Is `eventId` comparable or monotonic?** It is used as a tiebreak key in 1.8.
    Uniqueness is enough for that use; ordering is not claimed.
12. **Does Salesforce normalise stored values, and how?** Loop defence 3 compares on a
    normalised form — see 1.9.

---

## 2. The systems, who calls whom, and the boundary

**Diagram: [docs/diagram.md](diagram.md)** — the boxes and arrows below, drawn.

Three parties matter.

| party | owns | users |
|---|---|---|
| **Salesforce** | the client's CRM and its own database | sales |
| **The portal** | our application and its Postgres database | finance, customer success |
| **The network between them** | nothing | — |

**Who calls whom.** When a record changes in Salesforce, Salesforce calls us: an HTTPS
webhook to an endpoint we host. When a record changes in the portal, we call Salesforce
through its record API. A sales user talks only to Salesforce; a portal user talks only
to the portal. Neither user talks to the other system.

**The boundary.** HTTPS over the public internet is the only path between the two
systems. Each side keeps its own database; nothing is shared.

**The interface each side exposes.**

- Salesforce exposes the record API — the documented create and update operations. This
  is the only thing we call, and the 100 req/s cap applies to it, retries included.
- We expose one webhook endpoint. Webhooks arriving at it sit outside that cap.

**One deployable, two processes.** A web process for the endpoint, and a worker.

**What crosses the boundary between them is rows, not calls.** `inbound_events` is
written by the endpoint and read by the worker. `outbound_queue` is written by the portal
save path and read by the worker. There is no in-memory queue and no RPC between them.

Why:

- Pending calls have to survive our own restart, and a shared Postgres gives that
  transactionally — the row that creates the work commits with the work itself.
- Two services buy nothing at this volume and add a hop that would then have to be made
  reliable.
- One process cannot work either: the endpoint has to answer fast, while the worker sits
  in rate-limited HTTP with backoff.
- They scale differently. The endpoint is stateless and horizontal; the worker is
  deliberately a single dispatcher, so coalescing holds.

---

## 3. The subproblems, in the order I would build them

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


---

## 4. The data we store

### 4.1 Record identity

A record has a **local `uuid` primary key** and a **nullable `salesforce_id`**. Both sides
may create, so identity cannot be a Salesforce id:

- A Salesforce-created record arrives with its id; we store it in `salesforce_id` and
  mint the uuid ourselves.
- A **portal-created** record has a uuid immediately and `salesforce_id` null. The create
  call's response fills it in.
- Every webhook resolves to a local row through that mapping, so an echo of our own
  create matches the row that caused it instead of making a second one.
- A portal-created **contact waits for its parent customer's `salesforce_id`** before its
  own create goes out. There is no other way to express the parent link to Salesforce.

Salesforce ids are normalised to 18 characters on the way in (Appendix A), so the
15-character form cannot produce a second row.

### 4.2 The fields

The brief fixes the field set, and no others are synced.

| `object_type` | fields |
|---|---|
| `Customer` | `name`, `status`, `owner` |
| `Contact` | `full_name`, `phone`, `email`, `city`, `owner`, `parent_customer` |

`parent_customer` is a field row like any other, so it merges, versions and keeps history
on the same rules as the rest. Its value is the parent's local uuid.

### 4.3 `record_fields` — the spine

Primary key `(record_id, field)`, where `record_id` is the local uuid.

| column | purpose |
|---|---|
| `value` | the current value of that field |
| `version` | the per-field counter (1.8), what the optimistic check compares |
| `edited_at` | `clock_timestamp()` captured after the row lock (1.8) |
| `origin` | which system the current value came from; also the tiebreak rank (1.8) |
| `actor` | who set it |
| `source_id` | `eventId` for a webhook, `portal:record_id:field:version` for a portal edit |

Everything else in this design hangs off that one row.

### 4.4 The other tables

- `records` — the uuid, `object_type`, `salesforce_id`, and the incomplete flag for stubs
  (5.1).
- `field_history` — append-only. Every superseded value with its actor, its time, and
  whether it was applied.
- Attempted-writes audit log — rejected saves, which were never applied and so get no
  `field_history` row (1.10).
- **Dedupe key table** — `event_id` primary key plus `received_at`. Unpartitioned, kept
  long. The duplicate guarantee in 8 lives on this table precisely because it never gets
  partitioned: a unique index on a partitioned table has to include the partition key,
  which would reduce `ON CONFLICT (event_id)` to per-partition uniqueness.
- **Event payload table** — partitioned by time. Kept as long as the dedupe key for any
  event that has not been processed, because a parked event's payload is the only copy of
  what it said (8.1).
- `outbound_queue` — durable pending work, coalesced by `(record_id, field)`, with
  inflight state, lease, and attempts split by cause (6).
- `sent_values` — loop-suppression fingerprints, with the send count and the lifecycle in
  1.9.

---


---

## 5. The inbound path, from webhook to our database

Assembled from the rules in 7 to 10; each step is decided there, this is the order they
run in.

1. **Accept and check, before anything is stored.** Signature first, then payload shape.
   An unauthenticated endpoint is a public write path into our database, so this is a
   security boundary rather than a detail of the path (3, item 5).
2. **Claim the event.** `INSERT INTO inbound_events ... ON CONFLICT (event_id) DO
   NOTHING`, then return 200 — before any processing. Zero rows inserted means a
   duplicate: return 200 and stop (8).
3. **The worker picks it up** on its next pass, selecting rows with `processed_at IS
   NULL`.
4. **Resolve, in one transaction** — mark it processed, merge, history, and any
   corrective enqueue:
   - Per field, never per record. The ordering tuple decides, not arrival order (7, 8).
   - `occurredAt` against `edited_at`, inside the skew rule (1.8).
   - If the contact's parent customer does not exist yet, create a stub (5.1).
   - Write `record_fields` for anything that wins, and a `field_history` row for
     everything, winners and losers alike.
   - **For every field the event wins, cancel any pending outbound row for that field**
     and remove its fingerprint; if that row is inflight, turn it into a verify row
     (7.1). Skipping this is the permanent-divergence bug.
5. **Do not enqueue new outbound work.** A change whose origin is Salesforce never
   creates outbound work (9). **One live exception** under the changed-fields assumption
   adopted here: a resend triggered by a verify row (3, item 8). A second — the corrective
   write in 1.6 — exists **only if the full-record fallback is in play**, since under
   changed-fields an inflight row becomes a verify row and there is no corrective enqueue
   at all. Both echo back to us, and both rely on loop suppression being in place first
   (1.11).
6. **Commit.** If the transaction rolls back, `processed_at` stays null and the worker
   retries it. The recovery path is our worker, never Salesforce redelivery.

### 5.1 A child arriving before its parent

If a contact arrives before the customer it belongs to, we create a **stub customer row**
carrying just the id and flagged incomplete, and apply the contact's own fields normally
— phone, email and city do not depend on the parent. When the customer webhook turns up
it populates the stub through the same merge rule.

Parking the whole event instead would block fields that have nothing to do with the
missing row, and under an outage the parent might never arrive at all.

---


---

## 6. The outbound path, from a portal edit to a Salesforce API call

Assembled the same way: each step is decided elsewhere, this is the order.

1. **The portal save.** The actor comes from the authenticated session, server side,
   never from the payload. The optimistic check compares the per-field version the user
   loaded; if it has moved, the save is rejected and the current value is shown (1.10).
2. **Write, under a row lock.** Bump the per-field version, capture `clock_timestamp()`
   as `edited_at`, update `record_fields`, append to `field_history`. A multi-field save
   locks its field rows in sorted order.
3. **Enqueue, in the same transaction.** Into `outbound_queue`, coalescing by
   `(record_id, field)` against any row still pending — replacing its value rather than
   adding a second row (1.10).
4. **The dispatcher claims it.** A single dispatcher, so a newer pending row cannot be
   sent while an older one for the same field is still inflight. The claim sets inflight
   with a lease (`worker_id`, `started_at`).
   Because a field's rows are strictly sequential — one inflight at a time — Salesforce
   never has two updates to the same field in flight together, so it cannot apply them
   out of send order.
5. **If the record has no `salesforce_id` yet, this is a create, not an update** (4.1).
   A portal-created contact waits for its parent customer's `salesforce_id` before its own
   create goes out; the response fills in the id, and every later webhook resolves
   through that mapping.
6. **Record the fingerprint before the call.** `record_id`, field and the normalised
   value go to `sent_values`, so the echo can be recognised as ours (1.9).
7. **Call Salesforce**, under the limiter at 80 req/s, retries counted against the same
   budget (1.4).
8. **Handle the outcome.** A 4xx is not one thing, so it does not get one rule. Nothing
   here is retried blindly: a permanent failure retried spends cap on a call that can
   never succeed, which is the same mistake as the futile retries in 10. **`attempts` is
   split by cause: only a permanent 4xx can dead-letter. Transient causes never do — they
   keep the work, the way the brief requires.**

   | outcome | what it means | what happens |
   |---|---|---|
   | 429 | not permanent at all | the rate-limit path — back off, keep the work, never dead-letter |
   | 401, 403 | credentials | refresh once; if it still fails, **pause the dispatcher** rather than burning the whole queue against a broken token, and page |
   | 404 | the record is not there | dead-letter and page — it probably means the stub logic manufactured a phantom (5.1) |
   | 400, 422 | validation | dead-letter immediately |
   | 5xx sustained | Salesforce is unwell | the breaker opens and the drain rules in 10 take over |
   | transport — DNS failure, connection refused, timeout | we cannot reach Salesforce at all | consecutive failures open the breaker; the work is kept, never dead-lettered |

   One dead-lettered row does not stop the queue; the rest keeps draining. A spike past
   the 0.1% threshold is a different thing — that means something systemic changed in
   Salesforce, and that is when the dispatcher pauses (11).
9. **The echo comes back** as a webhook and is suppressed (9).

---

## 7. The rule when both sides change the same record

Each field resolves independently, and nothing ever writes a whole record.

- Inside the portal, the per-field version counter decides.
- Across systems, `edited_at` against `occurredAt` decides, inside the skew rule in 1.8.
- Ties go to origin rank, then source id (1.8).

Every losing value that was applied stays in `field_history` with its actor and its time.
A rejected save was never applied, so it goes to the attempted-writes audit log instead
(1.10).

### 7.1 A losing portal edit must not still be sent

**When an inbound event wins the merge for a field, any pending outbound row for that
field is cancelled and marked superseded.** If the row is already inflight it cannot be
unsent, so it becomes a verify row instead (3, item 8).

This is not scoped to the full-record branch — it applies to every inbound win, in the
adopted design too. Without it the two sides diverge permanently and both believe they
have converged:

```
12:00:00.0  finance sets phone=P1, edited_at=12:00:00.0; outbound row (rec,phone,P1) pending
12:00:05.0  sales sets phone=P2 in Salesforce, occurredAt=12:00:05.0
12:00:06    webhook arrives; 5 s gap > the 2 s bound, so timestamps decide
            Salesforce wins: portal current = P2, our P1 → field_history applied=false
12:00:07    the dispatcher sends the still-pending P1. Salesforce now holds P1.
            The echo is suppressed as our own, so nothing corrects it.
→ portal P2, Salesforce P1, no further event reconciles them.
```

Cancelling the row also removes its fingerprint (1.9), so the cancellation cannot in turn
swallow a genuine Salesforce edit carrying that value.

### 7.2 The brief's own case

City and phone are different rows and neither can touch the other: new phone, and Noida
is still there. That holds **by construction** — which is the point. The brief's example
is two *different* fields, so it never exercises the cross-system rule at all. 7.1 is
what that rule looks like when the same field is contested, and it is the case worth
asking about.

---

## 8. A duplicate webhook, and an older one arriving after a newer one

### 8.1 A duplicate

The endpoint verifies the event, then claims it, then returns 200 — all before any
processing. Verification is not processing: nothing is stored until the signature and the
payload shape have passed (3, item 5).

```sql
INSERT INTO inbound_events (...) VALUES (...) ON CONFLICT (event_id) DO NOTHING
```

The primary key is the guarantee. The database rejects the second copy before any logic
runs. Zero rows inserted means we return 200 and stop — no merge, no history row.

If the `eventId` assumption in 1.13 turns out to be wrong, the content fingerprint
described there is the second line: `record_id`, field, value and `occurredAt` inside a
window. It is weaker, because identical edits collide, which is why it is second and not
first.

Processing is a separate pass. Marking it processed, the merge, the history and any
corrective enqueue go in
**one transaction**. If it rolls back, `processed_at` stays null and our own worker picks
the event up on the next pass.

The recovery path is our worker, not Salesforce redelivery. We never depend on Salesforce
retrying anything. If claim and history could commit separately, our own dedupe would
make a loss permanent — the worst version of that bug.

**An inbound event never dead-letters.** A poison event *parks*: `processed_at` stays
null, its payload is retained for as long as its dedupe key, and it alerts. Dead-lettering
it would be that same worst version of the bug by another route — the dedupe key would
reject every redelivery, and with the payload aged out of its partition there would be no
copy of what the event said. Parking keeps the only evidence and keeps the recovery path
open.

### 8.2 An older change arriving after a newer one

The older change never becomes current. The comparison is always against the stored
value's **per-field** ordering tuple, never against arrival order.

It still gets a `field_history` row with `applied = false`, so the earlier edit, who made
it, and when it happened all stay on record.

Because resolution is per field, an older event touching a *different* field still
applies normally.

---

## 9. The rule that stops a loop

Three defences, in order:

1. **Structural.** A change whose origin is Salesforce does not enqueue outbound work.
   This kills the common case outright. It is not absolute: 5, step 5 names **one live
   exception** in the branch adopted here — a resend triggered by a verify row — and a
   second, the corrective write after an inflight call (1.6), only if the full-record
   fallback is in play. Both exist precisely because our own write has to be undone or
   completed. Defence 1 cannot cover them by construction, which is why defences 2 and 3
   carry them.
2. **By actor.** The echo arrives with `changedBy` set to the integration user (1.11).
3. **By fingerprint**, if that tag is not there: `record_id`, field and the normalised
   value are written to `sent_values` before the call, and matched inside the 5-minute
   window. The entry carries a count equal to the number of sends, and is removed when
   the row is cancelled or dead-lettered (1.9).

**If all three miss, it still cannot run away** — but be precise about why. The echo
carries a value we already hold, so the merge is a no-op: no change, no history row, no
enqueue. The tuple is *not* older — Salesforce stamps the echo at the moment it applied
our write, so it is strictly newer than our `edited_at`. It is value-equality that stops
the loop, not ordering.

The no-op is total: an equal value leaves `actor`, `origin` and the ordering tuple
untouched. Otherwise every echo would rewrite the current value's attribution to the
integration user seconds after a finance user set it, and the "who" the brief requires
would be destroyed on every single portal edit.

The three defences exist to stop a loop costing API budget. Value-equality is what stops
a runaway.


---

## 10. The 6-hour Salesforce outage

### What is on disk

`outbound_queue` pending rows with their backoff, `sent_values`, and the stubs. All in
Postgres, nothing in memory. Inflight rows whose **lease has expired** become verify rows
on restart, with the three-case read-back from 3, item 8 — not a blind resend. The lease
is what lets a restarting node tell its own crashed rows from another node's live ones.

**A verify row that cannot be verified stays `pending_verify`.** During the outage the
read-back is itself a Salesforce call, so a restart mid-outage leaves those rows
unresolvable. They are never sent and never dropped; they simply wait. When the breaker
closes, **verifies run first**, before the drain — resolving them is what tells us
whether their values still need sending at all.

If no webhooks arrive during the outage — the worst case the brief allows — nothing
inbound queues, and the whole outage is a portal-side problem. If Salesforce's event
delivery survives while its REST API is down, the backlog below is an under-count and the
42,494 figure in 1.7 is an over-count. Both move on the same unknown.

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
backlog         2.5821 × 5/21 × 21,600 = 13,279.6 calls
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
2.5821 × 16/21 × 21,600 = 42,494.0 Salesforce edits
```

Those we may never hear about at all (1.7) — the upper bound the brief allows. The drain
is minutes; the loss is not recoverable.

---


---

## 11. Three numbers I would watch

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
| 5xx, or transport failure | 5xx over 5% for 2 minutes, or consecutive transport failures | open the breaker and notify; escalate to the client only past the 6-hour window, because that is when the inbound gap grows beyond what this design covers |
| 4xx (excluding 429) | over 0.1% | page, and call the integration owner — it never self-heals, and it may be a Salesforce validation-rule change. At this threshold the dispatcher pauses: a spike means something systemic changed in Salesforce (6, step 7) |

**A fourth, watched but not counted in the three: inbound webhook arrival rate hitting
zero.** That failure mode is silence, and all three numbers above stay green straight
through it.

---

## 12. What I am leaving out of this weekend's work

Out of scope in the brief, and not attempted:

- Deletes.
- Salesforce login and authorisation screens.
- Any visual user interface.
- A second region.
- A load test against real Salesforce.

Out of scope by my own decision, stated rather than left silent:

- **Day 0 load**, and any re-sync or reconciliation of the existing 5,000,000 records.
- **Bulk jobs, imports and mass owner reassignment.** The rate estimate in 1.1
  structurally cannot see them; they are open question 5, not a solved case.

---

## Appendix A. Implementation notes carried from the database review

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

