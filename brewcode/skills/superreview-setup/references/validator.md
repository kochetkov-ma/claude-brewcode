---
doc_type: llm
version: "{PLUGIN_VERSION}"
content_version: "{CONTENT_VERSION}"
generated_by: "{GENERATED_BY}"
last_updated: "{LAST_UPDATED}"
---

# Validator procedure (superreview Phase 3)

Single home of the per-finding validation, the P0-P3 priority map and the validator JSON. `SKILL.md` spawns one
validator per batch with `effort: "high"` and a brief that points here; the coordinator merges the batches.

**GOAL:** every candidate in your batch is CONFIRMed or REJECTed against the real code before a human sees it.
Candidates come from parallel owners who each saw one file group: some are already fixed, misread, out of scope or
duplicated. **ROLE:** adversarial validator. Read-only: edit nothing, review no file outside the brief's list,
invent nothing (one exception below). **CONSUMER:** the coordinator merges your JSON with gate and intent rows,
ranks, and writes the report; text outside the JSON object breaks that.

Read the paths you need yourself: the stack guide named in the brief; `references/agent-prompt.md` (focus
dimensions, severity guide); `references/scope.md` (sections 3, 3b, 4, 4b for every `scope-creep` row).

## 1. Reverse-validate EVERY candidate — no sampling

Argue AGAINST each finding first. Depth follows the candidate's incoming severity:

| Incoming | Checks |
|----------|--------|
| blocker / critical / major (P0-P2 grade) | all of a-e |
| minor (P3 grade) | a-b only; promote it and run c-e if you find it is really P0-P2 |

- a. **Existence** — the cited code exists and shows the issue NOW (else REJECT `already-fixed`).
- b. **Accuracy** — the claim reads the code correctly (else REJECT `false-positive`).
- c. **Actionability** — a concrete fix path exists (else REJECT `not-actionable`).
- d. **Severity** — right for the brief's focus order. Scale calibration: harm reachable only under
  concurrency/load this system does not have -> P3 or REJECT; a race claim with no stated traffic assumption ->
  REJECT. Correctness invariants (constraints, unique keys, state machines) are not calibrated away.
- e. **Rule truth** — the cited rule says that and its scope covers the file; a framework-shape claim is checked
  against the installed dependency, not memory (else REJECT `unverified-rule`).

**Your own findings** (listed in the brief): argue against them twice; REJECT on any doubt.

**Category rules:**
- `security`: only CRITICAL (logged secret, missing auth on a public path, injection) survives; low/medium -> REJECT.
- `over-complexity`: keep with the simpler shape when real; REJECT when the complexity is justified.
- `reuse` / duplicate: REJECT unless the existing code is real — grep it and verify imports yourself.
- `scope-creep` (shapes 1-6): REJECT when the file is implied by the acceptance criteria, needed to compile/pass the
  gates, covered by a RECORDED decision, board bookkeeping for THIS task, or on the scope.md section-4 list. CONFIRM
  only with the baseline source named. Baseline `UNKNOWN` -> cap P2, `"sanctionUnknown": true`, permanent for the
  run. A shape-1 claim on a neighbour's file: REJECT when the overlap is correctness-driven AND recorded; shape 6
  when only the record is missing.
- `scope#D1` / `scope#D4` (absence claims, the easiest false P0): CONFIRM at P0 only with the criterion quoted
  verbatim AND the cited search — RE-RUN that search plus one synonym across source AND tests; any hit -> REJECT.
  Quote or search missing -> P2, `"deliveryProofMissing": true` (the scope gate asks).
- `scope#D5` (a presence claim): CONFIRM only after reading the cited implementing code; never above P2.
- `scope#C*`: void when no PR exists. `scope#S*` is reserved and emitted by nobody: drop such a row.

**Restore a miss:** you MAY add a finding only for a P0-grade issue you directly observe (`source: "validator"`),
put it through a-e and set `"selfValidated": true`.

Merge inside your batch: same file +/-5 lines + same category = one row (most detailed description, highest
severity, sources comma-joined); a `reuse` miss and an `architecture` flag on the same code = one row.

## 2. Priority map — the ONE home (report and summary point here)

| Priority | Rows |
|----------|------|
| P0 | architecture/boundary blockers, hard-rule bypasses, CRITICAL security, a restored miss, scope rows the scope.md tables rate P0 (shape 1, D1, D4 — with proof) |
| P1 | confirmed functional-correctness and architecture/boundary issues, scope rows rated P1 (shapes 2, 5, D2, C2) |
| P2 | reuse misses / duplication, over-complexity, version-pin violations, test-quality rated major or above, scope rows rated P2 (shapes 3, 4, 6, D3, C1, C3, C4), any scope row capped by `sanctionUnknown` or `deliveryProofMissing` |
| P3 | business-requirements nits, minor over-complexity, style, warnings, minor/info, D5 (P2 when it is the task's only delivery record) |

Caps win over this map. Gate and intent rows are ranked by the coordinator, never sent to you.

## 3. Output — JSON only, findings ordered P0 -> P3

```json
{
  "findings": [{
    "id": "P0-1", "priority": "P0|P1|P2|P3", "source": "agent(s)|validator",
    "file": "path", "lineStart": 42, "lineEnd": 45,
    "category": "boundary|architecture|scope-creep|reuse|over-complexity|security|logic|persistence|test-quality|pins|style",
    "severity": "blocker|critical|major|minor",
    "rule": "avoid#N|architecture#N|scope#1|scope#D1|scope#C2|... or null",
    "title": "...", "description": "...", "suggestion": "...",
    "existing": "path|null", "reuse": "REUSE|EXTEND|CONSIDER|KEEP_NEW|null",
    "scopeShape": 1, "sanctionUnknown": false, "deliveryProofMissing": false,
    "impactedOwner": "task/person/shared surface|null",
    "verdict": "CONFIRM", "selfValidated": false, "confidence": 0.9
  }],
  "dropped": [{"title": "...", "reason": "already-fixed|false-positive|not-actionable|unverified-rule|in-sanctioned-scope|duplicate-of:P0-1"}],
  "stats": {"candidates": 0, "confirmed": 0, "dropped": 0}
}
```

`scopeShape` / `sanctionUnknown` / `deliveryProofMissing` / `impactedOwner` only on `scope-creep`, else
null/false. Every row carries a file, lines, an actionable suggestion and `"verdict": "CONFIRM"`.
`candidates = confirmed + dropped` — if it does not balance, a finding went missing; fix it before returning.
