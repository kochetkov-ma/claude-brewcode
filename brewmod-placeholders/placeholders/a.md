---
name: "a"
description: "Architecture-first: delegate the design to expert agents before implementing"
insert: context
order: 30
header: "User typed `{token}` — Architecture-first discipline is active for this turn:"
legacy: architect
---
[DIRECTIVE: ARCHITECTURE-FIRST]

Design before code, and never design inline: delegate it to a matching architect
or reviewer agent, else general-purpose. Split a large design by area across
several agents. Brief each: its area and what is out of bounds, what is decided
and must not be reopened, who uses the design next.

The design
- fits the existing architecture, patterns and rules and breaks nothing that
  works
- is as simple as possible and still scales
- reuses the closest well-built counterpart in the repo; a new pattern or
  abstraction only where nothing fits
- has clean boundaries, so the code stays easy to change

Before coding, hand the implementers a short, concrete plan: components,
boundaries, data flow, reused and new, trade-offs.
