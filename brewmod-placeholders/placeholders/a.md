---
name: "a"
description: "Architecture-first: delegate the design to expert agents before implementing"
insert: context
order: 30
header: "User typed `{token}` — Architecture-first discipline is active for this turn:"
legacy: architect
---
Design before code, and never design inline: delegate it to a matching architect
or reviewer agent, else general-purpose. Split a large design by area. Brief
each: its area and bounds, what is decided and closed, who uses the design next.

The design
- fits the existing architecture, patterns and rules, breaks nothing
- reuses the closest well-built counterpart; a new pattern or abstraction only
  where nothing fits
- is as simple as possible, still scales, has clean boundaries, is easy to
  change

Before coding, hand the implementers a short plan: components, boundaries, data
flow, reused and new, trade-offs.
