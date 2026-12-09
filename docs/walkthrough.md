# 10-minute walkthrough — running order

Structure only. The content of each beat is written during the interview that follows;
nothing below is a script.

**Hard stop at 10 minutes.** They have said they will stop you and ask questions, so the
budget assumes the last beat may be cut short — which is why the arithmetic goes last and
the assumptions go first.

| # | beat | minutes | running | draws on |
|---|---|---|---|---|
| 1 | Assumptions, and the questions still open | 2:30 | 2:30 | §1, §1.15 |
| 2 | The diagram: who calls whom | 1:30 | 4:00 | §2 |
| 3 | The rules: conflict, order, loops, outage | 4:00 | 8:00 | §5–§10 |
| 4 | The arithmetic | 2:00 | 10:00 | §1.1, §1.1.1, §10 |

## Beat 3 is the one that overruns

Four rules in four minutes is one minute each, including the interleaving that motivates
each one. That is the beat to rehearse against a clock, and the one to have a 2-minute
version of ready.

| rule | § |
|---|---|
| both sides change the same field | §7, §7.1 |
| duplicate webhook | §8.1 |
| older change after a newer one | §8.2 |
| the loop | §9 |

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
