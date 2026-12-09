# 10-minute walkthrough — running order

Structure first, then each beat as it is settled in the interview. Nothing here is a
script; the beat sections record what the walkthrough has to land, in my own words.

**Hard stop at 10 minutes.** They have said they will stop you and ask questions, so the
budget assumes the last beat may be cut short — which is why the arithmetic goes last and
the assumptions go first. The brief states that order for the walkthrough itself, so there
are two reasons for it, not one.

| # | beat | minutes | running | draws on |
|---|---|---|---|---|
| 1 | Assumptions, and the questions still open | 2:30 | 2:30 | §1, §1.15 |
| 2 | The diagram: who calls whom | 1:30 | 4:00 | §2 |
| 3 | The rules: conflict, order, loops, outage | 4:00 | 8:00 | §5–§10 |
| 4 | The arithmetic | 2:00 | 10:00 | §1.1, §1.1.1, §10 |

Beat 3 takes the biggest share because four rules in four minutes is already tight.

---

## Beat 1 — Assumptions, and the questions still open (2:30)

**Open with the edit rate, but lead with the fact that the design does not depend on it.**

The number is 5 edits/sec peak. The sentence I actually lead with is that it is not
load-bearing: at 10× — 8.6 edits/s — I am still 39× under the cap and the outage drain is
10 minutes. That tells them inside the first thirty seconds which of my inputs matter and
which do not.

**Second assumption, one line only.** Webhooks carry changed fields. That is why the merge
rule is per field, and why the brief's own city-and-phone case cannot break.

**Three open questions.** Each one gets the question and one sentence on what changes if
the answer goes the other way.

| # | question | if the answer goes the other way |
|---|---|---|
| 1 | Can we ask Salesforce what changed during the outage window? | Yes, and recovery gets a reconciliation sweep and the gap closes in minutes; no, and up to 42,494 Salesforce edits at sustained peak (14,164 at the business-hours mean) are permanently missing, and the client hears that from me rather than finding it later. |
| 2 | Do we get a read API at all? | The brief grants create and update only, and three things lean on reads — the verify read-back, the breaker probe, the sweep. If it is create and update only, verify stops being an observation and becomes a policy guess. |
| 3 | Do bulk jobs exist — imports, mass owner reassignment? | If they do, the 78× headroom is fiction, because the whole estimate is built on humans typing; bulk needs a separate path with its own budget. |

There is a fourth — whether `occurredAt` is edit time or emit time — but it is **not named
here**. It lands in minute two of beat 3, where the mechanism that depends on it is on the
board.

---

## Beat 2 — The diagram: who calls whom (1:30)

**The picture to put up: [docs/diagram.md](diagram.md)** ([svg](diagram.svg)).

**Boxes.** Sales user into Salesforce, which has its own database. Finance and CS users
into the portal — one deployable, two processes, web and worker, over one Postgres. The
public internet across the middle: HTTPS only, nothing else crosses.

**Arrows.**

| | arrow |
|---|---|
| a | Salesforce → my webhook endpoint |
| b | my worker → their record API, create and update only |
| | *internal:* endpoint writes `inbound_events`; a portal save writes `record_fields` and `outbound_queue` in the same transaction; the worker reads both |

**The arrow I spend extra time on is the internal one** — Postgres sitting between the web
process and the worker. The brief asks that question directly, one service or two and what
crosses the boundary, and the answer is **rows, not calls**, which is also why pending work
surviving a restart costs me nothing. No other beat touches it: beat 3 is the rules and
beat 4 is the arithmetic.

**While the diagram is still up, name the asymmetry.** Inbound webhooks are uncapped and
unreliable; outbound calls are capped and durable. That is a picture fact rather than a
rule, and it sets up beat 4: **every mechanism I build for the outage is portal-side** —
the queue, the breaker, the probe, the drain — because the Salesforce half has no
mechanism at all, only the named gap.

---

## Beat 3 — The rules (4:00)

Four rules in four minutes is one minute each, including the interleaving that motivates
each one. This is the beat to rehearse against a clock, and the one to have a 2-minute
version of ready.

**Order, and why.**

| | rule | § | why here |
|---|---|---|---|
| 1 | both sides change the same record | §7, §7.1 | the brief’s own case, and it establishes **per field, not per record** — which the ordering and loop rules both sit on top of |
| 2 | older change after a newer one | §8.2 | the same comparison from a different angle |
| 3 | duplicate webhook | §8.1 | cheapest of the four, lands in twenty seconds and buys time back |
| 4 | the loop | §9 | self-contained, and the better ending |

### Minute one — the merge

**On the board.**

```
T1  finance sets city = Noida in the portal
T2  sales sets phone in Salesforce
T3  both sync
```

**The failure, before the fix.** If anything in the system writes a whole record,
whichever one lands second carries its own full snapshot and the city silently reverts.
End state is the new phone and the old city. The change is gone and nobody gets an error
anywhere.

**The fix, one sentence.** The unit of storage is the field, not the record —
`record_fields` keyed by record id and field — so city and phone are different rows and
neither can see the other. It is not defended against; it is structurally impossible.

**Close the minute on the hard case**, so nobody thinks I only answered the easy one: same
field on both sides. One wins on the ordering tuple, and the loser stays in history with
who set it and when.

### Minute two — out of order

**On the board.**

```
T1  sales sets phone = P1 in Salesforce,  occurredAt 11:30:04
T2  sales sets phone = P2 in Salesforce,  occurredAt 11:30:09
T3  P2 arrives first, then P1 arrives
```

**The failure, before the fix.** Apply in arrival order and the record ends on P1, the
older value. The current value is wrong and nothing looks broken — no error, no alert,
the system reports healthy.

**The fix, one line.** The comparison is always against the stored field’s ordering tuple
and never against arrival order, so P1 fails it and never becomes current.

**What minute one did not show them.** Minute one was two changes both surviving as
current. This is a change that *loses* and is still on record: P1 gets a `field_history`
row with `applied = false`, so I know it happened, who made it and when, even though it
never became the value. That is the brief’s own line — dropping that history counts as
losing a change.

Smaller second difference: minute one was cross-system, this one is one side on its own,
which says ordering matters even when Salesforce is the only system in the picture.

**The fourth open question lands here.** If `occurredAt` is emit time rather than edit
time, P2 — emitted first — carries the earlier stamp, the tuple picks P1, and this board
produces the failure it was drawn to prevent. Stronger here than in beat 1, because they
have just watched the mechanism that depends on it.

### Minute three — the duplicate webhook (20 seconds)

**The sentence worth saying is not the dedupe, it is the consequence of it.** The rule is
a primary key — `ON CONFLICT (event_id) DO NOTHING` — so there is no check-then-insert
race: the database rejects the second copy before any of my code runs.

**But because a duplicate can never get a second chance**, the claim, the merge and the
history write have to be one transaction. If they are not, a crash between them loses the
change permanently, and it is my own dedupe that guarantees it cannot be recovered. The
strength of the constraint is what makes a partial commit unrecoverable.

**If two seconds are left.** Dedupe is the first line, not the only one. The merge rule is
idempotent anyway: a reprocessed event finds its own value already current with an equal
tuple and changes nothing.

### Minute four — the loop (1:40, bought back from minute three)

**On the board.**

```
T1  finance sets phone = P in the portal
T2  I call Salesforce with P
T3  Salesforce emits a webhook for my own write, phone = P
T4  I treat it as a new edit and call Salesforce again, which emits again
```

Every cycle spends API budget.

**The layer that actually stops it is layer 1** — a change whose origin is Salesforce never
enqueues outbound. That is not a check, it is the absence of a code path, so it does not
depend on recognising anything: no tag, no fingerprint, no window.

**Layer 1 is not absolute, and the clause goes in** — anyone who has read §5 step 5 pushes
here. In the branch I adopted it has exactly **one** hole: a resend from a verify row. A
second — the corrective write after an inflight call — only if the full-record fallback is
ever in play. In both, the value I send is not one I already hold.

**Layers 2 and 3 exist for the resend path**, plus the corrective write if the fallback
applies — where neither layer 1 nor value-equality covers us. They cannot carry the general case — they are recognition
heuristics resting on assumptions the brief never gave me. Layer 2 needs Salesforce to
stamp `changedBy` with my integration user on API writes. Layer 3 needs the echoed value to match exactly what I
sent — Salesforce may normalise it — and it expires after 5 minutes anyway.

**The backstop.** If all three miss, it still cannot run away: the echo carries a value I
already hold, so the merge is a no-op — nothing changes, nothing is enqueued, and it
terminates on the second pass. The echo’s tuple is **strictly newer**, not older; it is
value-equality that stops the loop, not ordering. The same no-op is what protects
attribution — an equal value leaves `actor` and `origin` untouched — so that job belongs to
value-equality, not to layers 2 and 3.

**Closing the beat.** Three of the four rules make the failure *structurally impossible*
rather than detected — per-field rows, a primary key, and a missing code path. Out of
order is the one that is genuinely a rule.

---

## Beat 4 — The arithmetic (2:00)

**The division that changed a decision.** — *45 seconds*

```
13,280 ÷ 300 = 44.27 req/s
```

Per-row backoff at a 5-minute ceiling, during the outage, spends 44 requests a second —
over half my budget — on calls that cannot succeed. That number killed per-row backoff and
replaced it with a circuit breaker probing every 10 seconds. It is the only arithmetic in
the document that changed a mechanism instead of describing one.

**Then the drain the brief actually asked for.**

```
13,280 ÷ 75.4 = 176 s = 2.9 minutes
```

**Then what does not drain.** — *20 seconds*

Up to 42,494 Salesforce edits at sustained peak. No mechanism, only the named gap.

**Close on the sensitivity.** At 10× my assumed rate it is still 10 minutes — so none of
this rests on the number I picked.

---

## What each beat has to land

- [ ] **Beat 1** — the single assumption that would change the design most, and why the
      open questions are ranked the way they are.
- [ ] **Beat 2** — one service or two, and what crosses the boundary.
- [ ] **Beat 3** — for each rule, the failure it prevents, not the mechanism.
- [ ] **Beat 4** — the division that changed a decision, not the divisions that only
      describe one.

## Questions to expect, and where the answer lives

| likely question | § |
|---|---|
| what happens when the same field is contested across systems | §7.1 |
| why 30 seconds is not mentioned during the outage | §10 |
| what the brief's own example does *not* exercise | §7.2, ADR-0007 |
| what you would build first and why | §3 |
| which number would make you call someone | §11 |
| what you left out on purpose | §12 |
