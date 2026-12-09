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
set, so I cannot order it against my own edits at all. The rule for that case:

- Apply a differing field only if I have no pending, or recently sent, outbound work for
  that field. If I do, my queued call carries my value anyway.
- Store the time as `observed_at`, not `occurred_at`, so later comparisons do not treat
  it as a precision it never had.

Attribution gets weaker in the full-record case regardless: `changedBy` is one person for
the whole payload, but the city may not be theirs. We know what changed and when we
learned it, not reliably who changed it.

### 1.7 Edits missed during the outage

**Assumption: we cannot ask Salesforce what changed during the 6-hour window.** The brief
raises it as an open question, so it is not given, and assuming no keeps the design
correct if the answer turns out to be yes.

The cost of that assumption, at the business-hours mean and the Salesforce-side share:

```
outage seconds            6 × 3600 = 21,600 s
edits in the window       21,600 × 0.8607 = 18,591.12 edits
Salesforce-side share     18,591.12 × 0.7619 = 14,164.6 edits
```

Roughly 14,165 Salesforce edits we never hear about. Those records stay stale until
someone touches them. This is a named gap with no fix, not an oversight.

**If the answer is yes.** Recovery gets a reconciliation sweep that runs through the same
inbound path and the same dedupe. Those are calls we make, so they spend the same cap:

```
14,164.6 ÷ 80 req/s = 177.06 s
```

---

## 2. Open questions

Ranking between these two is not yet settled.

- **Bulk jobs, imports, and mass owner reassignment.** The brief never mentions them and
  they would break the whole rate estimate.
- **Can we ask Salesforce for the records that changed during the outage window?** The
  whole of 1.7 turns on the answer.

---

## 3. Out of scope

- Day 0 load, and any re-sync or reconciliation of the existing 5,000,000 records. Stated
  explicitly rather than left silent.
