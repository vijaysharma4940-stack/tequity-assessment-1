# The systems, and what crosses between them

The picture for [§2](design.md) and for beat 2 of the [walkthrough](walkthrough.md).
Nothing here is new: the boxes and arrows are the ones §2 already states.

Two forms of the same picture. The mermaid block below is the source, and GitHub renders
it inline. [diagram.svg](diagram.svg) is a standalone rendering for anyone reading outside
GitHub — see the note at the bottom on how the two are kept in step.

```mermaid
flowchart LR
  sales["Sales user"]
  users["Finance and<br/>CS users"]

  subgraph SF["Salesforce — the client's CRM"]
    direction LR
    sf["Salesforce"]
    sfdb[("Salesforce's own<br/>database")]
    sf --- sfdb
  end

  subgraph NET["The public internet — HTTPS is the only thing that crosses"]
    direction TB
    a["a &nbsp; webhook to our endpoint<br/><b>uncapped, unreliable</b>"]
    b["b &nbsp; record API, create and update only<br/><b>capped at 100 req/s incl. retries, durable</b>"]
  end

  subgraph PORTAL["The portal — one deployable, two processes"]
    direction LR
    web["<b>Web process</b><br/>webhook endpoint<br/>+ portal saves"]
    pg[("<b>Postgres</b><br/>inbound_events<br/>record_fields<br/>outbound_queue")]
    worker["<b>Worker process</b><br/>single dispatcher"]
    web -- "endpoint writes inbound_events;<br/>a portal save writes record_fields<br/>and outbound_queue in <b>one transaction</b>" --> pg
    pg -- "worker reads both" --> worker
  end

  sales --> sf
  users --> web
  sf --> a
  a --> web
  worker --> b
  b --> sf

  classDef store fill:#fff3cd,stroke:#8a6d3b,stroke-width:3px,color:#3a2f10
  classDef proc fill:#e7f0fd,stroke:#2c5aa0,stroke-width:1.5px,color:#102a4c
  classDef wire fill:#f3f0fa,stroke:#6b5b95,stroke-dasharray:4 3,color:#2e2545
  class pg store
  class web,worker proc
  class a,b wire
```

## What the picture is for

**The arrow worth the time is the internal one.** Postgres sits between the web process
and the worker because what crosses that boundary is **rows, not calls** — no in-memory
queue, no RPC. That is why pending work survives a restart for free: the row that creates
the work commits with the work itself.

**The asymmetry is the other thing to read off it.** Inbound webhooks are uncapped and
unreliable. Outbound calls are capped and durable. That is a fact about the picture rather
than a rule, and it is why every mechanism for the 6-hour outage lives on the portal side.

## The two forms, and which is authoritative

**The mermaid block is the source.** `diagram.svg` was drawn by hand from that block — the
same boxes, the same arrows, the same labels — because the mermaid renderer could not be
run in this environment. It is there so the diagram is viewable without a mermaid renderer.

That means the two could drift if one is edited alone. To regenerate the SVG from the
mermaid source instead, and remove the hand-drawn copy from the picture entirely:

```
npx -y @mermaid-js/mermaid-cli -i docs/diagram.md -o docs/diagram.svg
```
