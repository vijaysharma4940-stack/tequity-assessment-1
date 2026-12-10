# Salesforce ↔ portal two-way sync — Round 1

Design submission. The brief is [`Round1-Problem Statement.html`](Round1-Problem%20Statement.html), committed first and unmodified.

| | |
|---|---|
| [docs/design.md](docs/design.md) | the design document, in the order the brief prescribes — assumptions and open questions, systems, subproblems, data, the two paths, the four rules, the outage, what I watch, what I left out |
| [docs/adr/](docs/adr/) | seven decision records for the choices that are hard to reverse, with the alternatives and the consequences, not just the outcome |
| [docs/diagram.md](docs/diagram.md) | the systems and the boundary, drawn — mermaid source and [an SVG](docs/diagram.svg) |
| [docs/walkthrough.md](docs/walkthrough.md) | running order and time budget for the 10-minute walkthrough |
| [docs/chats/](docs/chats/) | the design session transcript, unedited, with the raw session log and the script that renders it |

**No code.** The brief says so directly: *"Code is optional… It is not required, and we will not treat a missing program as a gap."* The weekend went into the design and into the reasoning behind it instead; [§12](docs/design.md) states what else I left out and why.

The git history is unsquashed on purpose. One decision per commit, including the ones I got wrong and reversed.
