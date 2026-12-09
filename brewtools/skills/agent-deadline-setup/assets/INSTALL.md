<!-- brewcode-meta: version=6.15.0 content_version=6.14.0 generated_by=brewtools:agent-deadline-setup -->
# agent-deadline hooks — install / configure / remove runbook

Self-contained hook assets. The `/brewtools:agent-deadline-setup` skill copies these into a
target hooks dir and wires `settings.json`. Opt-in: brewtools registers
no hooks of its own, so installing the plugin does nothing on its own.

| File | Event | Channel |
|------|-------|---------|
| `agent-deadline-guard.mjs` | PreToolUse (matcher `.*`) | `additionalContext` (soft warn) / `permissionDecision:"deny"` (hard block) |
| `agent-deadline-cleanup.mjs` | SubagentStop | none — stamps the stopped agent's state, prunes by age |

> Pure ESM, Node built-ins only, no plugin-root / npm deps. Each reads stdin,
> never throws, always writes one JSON object and exits 0. The 2 files are
> independent (no shared data file), but install both — without the cleanup hook
> no stop is ever stamped, so a resumed agent never gets a fresh window, and state
> files only disappear via the ~1 day prune.

## What it does

Claude Code has NO wall-clock timeout for subagents (verified against the
v2.1.220 binary), and `maxTurns` stops the agent with only a partial, marked
result (2.1.246+); unwritten analysis is lost. This hook does not kill anything — it FORCES finalization.

| Condition | Action |
|-----------|--------|
| payload lacks `agent_id` OR a non-empty `agent_type` (main session) | no-op |
| config missing / `enabled:false` | no-op |
| first tool call of this `agent_id` | record `start`, no-op |
| elapsed < 80% of budget | no-op |
| elapsed >= 80%, not yet warned | ONE non-blocking `additionalContext`: wrap up, persist, prepare final report |
| elapsed >= 100% | DENY every tool except the finalization set |
| elapsed >= `hardStopRatio` x budget (default 2x) | HARD STOP: allowance shrinks to `Write, Edit, SubagentHandback` |
| `SubagentStop`, then a tool call under 5 min later | same clock continues (see *State*) |

Finalization set as ADVERTISED in the guard's messages:
`Read, Write, Edit, NotebookEdit, TodoWrite, TaskUpdate, SubagentHandback`.
Past 100% the agent can therefore still only write its artifact and answer.

Actually allowed = those 7 **plus** `TaskCreate`, deliberately absent from the
message text. The declared list being a subset of the real one is intentional — do
not "fix" it by widening `FINALIZE_LIST` in the guard. Output of a job that is
already running is read with `Read` on its output file.

`SubagentHandback` is in BOTH sets on purpose. In auto mode it is how a subagent
delivers its report; a guard that denies it leaves the caller with no report at all
(observed on CC 2.1.296: four denied attempts, then `handback: "withheld"`).

`AskUserQuestion` is DENIED by design. A subagent parked on a human answer burns
unbounded wall-clock time, which is precisely the failure this guard exists to stop.

Hard stop: the 100% allow-list still lets a looping agent re-read files and rewrite
todos forever. Past `hardStopRatio` x budget only `Write`/`Edit` and the report call
remain and the deny reason starts `Time budget far exceeded`.

Agent-facing messages are short English facts: the reason (time budget, minutes used
of the budget, `agent-deadline hook`), what is blocked, what is still available, and
one closing instruction. Agents listed in `readOnlyAgentTypes` get "Return what you
have now as your final report"; every other agent gets "Save what you have to a file
if the task expects one, then return your final report".

## Known limitation — read this before trusting it

The hook samples time **only at tool-call boundaries**. An agent stuck inside a
single 25-minute `Bash` call is never observed in between, so its deadline only
fires on the *next* tool call. This is a soft deadline, not a timeout. Cap
long-running commands separately with `BASH_MAX_TIMEOUT_MS` (env var /
`settings.json` `env`). Same for a single long `WebFetch` or MCP call.
This holds for a foreground subagent; a background subagent (the default) has
its shell command moved to the background after 3 min (CC 2.1.318+), so the
guard samples at its next call.

Second limitation: the clock starts at the agent's FIRST tool call, not at
spawn. An agent that thinks for 5 minutes before touching a tool gets those 5
minutes for free.

Third limitation: an agent resumed with `SendMessage` less than 5 minutes after it
stopped continues its old clock; if it had already spent the budget it can only
finalize. Resumed later, it gets a fresh window. An agent that stops and takes 5
minutes or more before its next tool call also gets a fresh window.

Fourth limitation: "read-only" is a config list of agent types
(`readOnlyAgentTypes`), not a fact read from the agent — the hook payload carries no
tool inventory. A custom read-only agent that is not listed is still told to save to
a file.

---

## Config

Project: `<repo>/.claude/agent-deadline.json` — wins.
Global:  `${CLAUDE_CONFIG_DIR:-~/.claude}/agent-deadline.json` — fallback. With
`CLAUDE_CONFIG_DIR` set and no config in it, `~/.claude/agent-deadline.json` is read last:
a profile whose `settings.json` registers the hooks keeps working from one shared config.

```json
{
  "enabled": true,
  "defaultMinutes": 20,
  "byAgentType": {},
  "hardStopRatio": 2,
  "version": "X.Y.Z",
  "content_version": "X.Y.Z",
  "generated_by": "brewtools:agent-deadline-setup",
  "last_updated": "YYYY-MM-DD"
}
```

| Key | Meaning |
|-----|---------|
| `enabled` | must be exactly `true`; anything else (or no file) = feature off |
| `defaultMinutes` | budget for every agent type; default `20` if missing/invalid |
| `byAgentType` | optional per-type overrides, e.g. `{"Explore": 10, "brewtools:text-optimizer": 45}`. Empty by default = one limit for all |
| `hardStopRatio` | optional, default `2`, must be `> 1` — multiple of the budget past which the allow-list shrinks from the finalize set to `Write, Edit, SubagentHandback`. Anything `<= 1` or non-numeric falls back to `2`. Omit the key entirely to take the default |
| `readOnlyAgentTypes` | optional array of `agent_type` values that have no `Write`/`Edit`; default `["Explore", "Plan"]`. These agents are told "Return what you have now" instead of being told to save to a file. A list here REPLACES the default. Not written by the config block — add it by hand |
| `version` / `content_version` / `generated_by` / `last_updated` | provenance, MANDATORY, re-stamped by every mode that writes this file (install, upgrade, enable, disable). `version` = the plugin release that produced THIS write; `content_version` = the config contract: the header CV of `agent-deadline-guard.mjs` (the one hook file that parses this config), read from the asset beside this runbook. A runbook-only change never stales an installed config; a change to the config's keys or meaning ships with a change to `agent-deadline-guard.mjs`. Inert at runtime — `loadConfig()` reads only the budget keys above. Never `doc_type`: that is a `.md`-frontmatter field |

Budget = `byAgentType[agent_type] ?? defaultMinutes`. `agent_type` is the value
Claude Code puts in the payload — plain (`Explore`, `developer`) or
plugin-scoped (`brewtools:text-optimizer`). Check a real value in hook debug output
before adding an override; a typo silently falls back to `defaultMinutes`.

> A syntactically BROKEN project config is skipped and the GLOBAL config is used
> instead. Fix or delete the project file rather than leaving it corrupt.

### Parameters — export these before running any block below

| Var | Set by | Meaning |
|-----|--------|---------|
| `RUNBOOK` | skill | absolute path to THIS file (source dir = its dirname) |
| `MINUTES` | skill (user's answer) | `defaultMinutes` to write; REQUIRED, no default — empty aborts the config block |
| `OVERRIDES` | skill (user's answer) | `byAgentType` JSON object; default `{}` |
| `HARD_STOP_RATIO` | skill (optional) | `hardStopRatio` to write; leave UNSET to omit the key and take the hook default `2` |
| `PLUGIN_VERSION` | skill (optional) | `X.Y.Z` for the metadata stamp. OPTIONAL: unset/malformed falls back to `<SRC>/../../../.claude-plugin/plugin.json`, resolved by the block itself. Never a literal |
| `LAST_UPDATED` | skill (optional) | `YYYY-MM-DD` for the stamp; unset falls back to the LOCAL date the block computes |
| `CLAUDE_PROJECT_DIR` | skill (status `project_root`) | the session start dir, the value hooks get; first choice of the *Project root* block. Not in the Bash tool env unless exported |
| `ROOT` | the *Project root* block | absolute project root; every project-scope `.claude/...` path is built from it |
| `CFG` / `SETTINGS` / `HOOKS_DIR` | scope | project = `$ROOT/.claude/...`, global = `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/...` |

These are read from `process.env` by the node blocks below — they must be REAL shell
variables, exported before the block runs:

```
export RUNBOOK='/abs/path/to/assets/INSTALL.md' MINUTES='45' OVERRIDES='{}'
echo "MINUTES=$MINUTES OVERRIDES=$OVERRIDES RUNBOOK=$RUNBOOK"
```

A value that exists only as prose in a prompt reaches nothing: `MINUTES` stays empty
and the config block ABORTS loudly rather than writing a silent `20` over the budget
the user picked. Each Bash call starts a fresh shell — re-export in EVERY call, or
prefix the block.

NEVER hardcode the budget — the user picked it; `MINUTES`/`OVERRIDES` carry it.
ONE scope per run: set the vars for THAT scope only and never touch the other.

### Project root

Every project-scope path below is `$ROOT/.claude/...`, never `$PWD`. The shell cwd
moves with `cd` and persists across calls, so `$PWD` can be a subdirectory —
installing there builds a second, nested `.claude/` that the running Claude Code never
reads. Resolve it once, in the SAME Bash call as the block that uses it:

```
# rc 0: the dir is HOME or the active config dir's parent - its .claude is a profile, never a project root.
is_profile_parent() {
  _pp=$(cd "${1}" 2>/dev/null && pwd -P) || return 1
  [ -n "${HOME:-}" ] && [ "$_pp" = "$(cd "$HOME" 2>/dev/null && pwd -P)" ] && return 0
  [ -n "${CLAUDE_CONFIG_DIR:-}" ] && [ "$_pp/.claude" = "$(cd "$CLAUDE_CONFIG_DIR" 2>/dev/null && pwd -P)" ]
}
# Project root: CLAUDE_PROJECT_DIR -> git toplevel -> upward walk (profile parents skipped) -> PWD.
claude_project_root() {
  if [ -n "$CLAUDE_PROJECT_DIR" ] && [ -d "$CLAUDE_PROJECT_DIR" ]; then
    printf '%s\n' "$CLAUDE_PROJECT_DIR"; return 0
  fi
  if r=$(git rev-parse --show-toplevel 2>/dev/null) && [ -n "$r" ]; then
    printf '%s\n' "$r"; return 0
  fi
  d=$PWD
  while [ "$d" != "/" ]; do
    if [ -d "$d/.git" ] || { [ -d "$d/.claude" ] && ! is_profile_parent "$d"; }; then printf '%s\n' "$d"; return 0; fi
    d=$(dirname "$d")
  done
  printf '%s\n' "$PWD"; return 1   # nonzero: caller decides
}
if ROOT=$(claude_project_root); then export ROOT; echo "✅ ROOT=$ROOT"; else
  echo "❌ ABORT: no project root — CLAUDE_PROJECT_DIR unset, no git toplevel, no .git/.claude above $PWD; run no project block below"; fi
```

> **STOP if ❌** — an installer never writes into a guessed root. `CLAUDE_PROJECT_DIR`
> reaches hook child processes, not the Bash tool: the skill exports it from its status
> `project_root`. Unset, the git toplevel decides; for a session started in a subdirectory
> that is the wrong root: hooks resolve the portable arg against the start dir. The GLOBAL scope ignores `ROOT` entirely.

Every write of the config also stamps the three mandatory JSON metadata keys —
`version`, `generated_by`, `last_updated` (never `doc_type`: that is a `.md`
frontmatter field). `version` is resolved from `.claude-plugin/plugin.json`, never
hardcoded; `last_updated` is the LOCAL date.

**EXECUTE** config write (read-modify-write, Bash tool). Set `CFG` per scope:

```
# project: CFG="$ROOT/.claude/agent-deadline.json"
# global:  CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-deadline.json"   (Bash ONLY — protected path)
SRC="$(dirname "$RUNBOOK")"
CFG="$ROOT/.claude/agent-deadline.json" PJSON="$SRC/../../../.claude-plugin/plugin.json" OVERRIDES="${OVERRIDES:-}" HARD_STOP_RATIO="${HARD_STOP_RATIO:-}" node -e '
const fs=require("fs"), p=require("path");
const f=process.env.CFG;
const GB="brewtools:agent-deadline-setup";
function pluginVersion(){                       // env first, plugin.json fallback; NEVER a literal
  const ev=(process.env.PLUGIN_VERSION||"").trim();
  if(/^[0-9]+\.[0-9]+\.[0-9]+$/.test(ev)) return ev;
  try{ const j=JSON.parse(fs.readFileSync(process.env.PJSON||"","utf8")); if(typeof j.version==="string"&&j.version.trim()) return j.version.trim(); }catch{}
  return "";
}
function today(){                               // LOCAL date, like date +%F - never toISOString (UTC)
  const ev=(process.env.LAST_UPDATED||"").trim();
  if(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ev)) return ev;
  const d=new Date();
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function contentVersion(){                      // config contract = CV of agent-deadline-guard.mjs beside RUNBOOK, never the runbook header
  if(!process.env.RUNBOOK) return "";
  try{
    const head=fs.readFileSync(p.join(p.dirname(process.env.RUNBOOK),"agent-deadline-guard.mjs"),"utf8").split("\n").slice(0,3).join("\n");
    const m=/content_version=([0-9]+\.[0-9]+\.[0-9]+)(?=\s|$)/.exec(head);
    if(m) return m[1];
  }catch{}
  return "";
}
let c={};
if(fs.existsSync(f)){
  const raw=fs.readFileSync(f,"utf8");
  if(raw.trim()){
    try{ c=JSON.parse(raw); }
    catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix or delete it; nothing was written"); process.exit(1); }
    if(c===null||typeof c!=="object"||Array.isArray(c)){ console.error("ABORT: "+f+" is not a JSON object; nothing was written"); process.exit(1); }
  }
}
const mRaw=(process.env.MINUTES||"").trim();  // NO default: an empty MINUTES means the export did not arrive
if(!mRaw){ console.error("ABORT: MINUTES is empty - export it before this block (the skill always has a value; defaulting here would hide a lost export)"); process.exit(1); }
const m=Number(mRaw);
if(!Number.isInteger(m)||m<=0){ console.error("ABORT: MINUTES must be a positive integer, got: "+mRaw); process.exit(1); }
let ov; try{ ov=JSON.parse((process.env.OVERRIDES||"").trim()||"{}"); }
catch(e){ console.error("ABORT: OVERRIDES is not valid JSON: "+process.env.OVERRIDES); process.exit(1); }
if(ov===null||typeof ov!=="object"||Array.isArray(ov)){ console.error("ABORT: OVERRIDES must be a JSON object"); process.exit(1); }
const hsrRaw=(process.env.HARD_STOP_RATIO||"").trim();   // unset -> key omitted, hook defaults to 2
let hsr;
if(hsrRaw){
  hsr=Number(hsrRaw);
  if(!Number.isFinite(hsr)||hsr<=1){ console.error("ABORT: HARD_STOP_RATIO must be a number > 1, got: "+hsrRaw); process.exit(1); }
}
const keep=c.byAgentType&&typeof c.byAgentType==="object"&&!Array.isArray(c.byAgentType)?c.byAgentType:{};
const hadEnabled=Object.prototype.hasOwnProperty.call(c,"enabled");
if(!hadEnabled) c.enabled=true;              // reinstall must NOT silently re-enable a disabled setup
c.defaultMinutes=m;
c.byAgentType=Object.assign({},keep,ov);     // existing overrides survive a reinstall
if(hsr!==undefined) c.hardStopRatio=hsr;     // absent env keeps whatever was there (or nothing)
const pv=pluginVersion();
if(!pv){ console.error("ABORT: cannot resolve plugin version - export PLUGIN_VERSION=X.Y.Z or fix PJSON: "+process.env.PJSON); process.exit(1); }
const cv=contentVersion();
if(!cv){ console.error("ABORT: cannot resolve content_version - agent-deadline-guard.mjs header marker unreadable/missing beside "+process.env.RUNBOOK); process.exit(1); }
const lu=today();
delete c.version; delete c.content_version; delete c.generated_by; delete c.last_updated;
c.version=pv; c.content_version=cv; c.generated_by=GB; c.last_updated=lu;   // the 4 mandatory JSON metadata keys, on EVERY write, in fixed order
delete c.doc_type;                                    // frontmatter-only field; a JSON carrier never takes it
fs.mkdirSync(p.dirname(f),{recursive:true});
fs.writeFileSync(f,JSON.stringify(c,null,2)+"\n");
const back=JSON.parse(fs.readFileSync(f,"utf8"));   // post-write verification
if(back.defaultMinutes!==m){ console.error("ABORT: verification failed for "+f); process.exit(1); }
if(back.version!==pv||back.content_version!==cv||back.generated_by!==GB||back.last_updated!==lu){ console.error("ABORT: metadata verification failed for "+f); process.exit(1); }
console.log("OK wrote "+f+" "+JSON.stringify(back));
if(back.enabled!==true) console.log("NOTE: enabled=false was preserved from the existing config - run ENABLE to switch it on");
' && echo "✅ config" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing. A broken existing config aborts the
> install ON PURPOSE: it is never overwritten blind.

### State

`<os.tmpdir()>/brewtools-agent-deadline/<session_id>/<agent_id>.json`, holding
`{ "start": <epoch ms>, "warned": bool, "expired": bool, "config": "<path>", "stopped": <epoch ms> }`.
Session/agent ids are sanitized to `[A-Za-z0-9._-]` before use as path
segments. Nothing is ever written under `~/.claude` (harness-protected path).

| Field | Meaning |
|-------|---------|
| `config` | symlink-free path of the config file that governs this agent — `<project root>/.claude/agent-deadline.json`, or the global one. Keyed on the project root, never on the raw `cwd`. **STATE REMOVAL** matches on it |
| `stopped` | present only between a `SubagentStop` and the agent's next tool call |

Stop and resume. `SubagentStop` fires several times per `agent_id` — after another
hook blocks the stop, after each harness nudge, after each `SendMessage` resume — so
the cleanup hook does NOT delete the state: it stamps `stopped`. On the agent's next
tool call the guard reads the stamp:

| Stamp age | Meaning | Clock |
|-----------|---------|-------|
| under 5 min | same piece of work (blocked once, nudged) | original `start` kept, time between stop and call counts |
| 5 min or more, or state already pruned | a later resume | fresh window from that call |

The tool-call payload does not tell a continued run from a resumed one (same
`agent_id`, same session; stop -> next call measured 2.2-2.9 s for both on CC 2.1.296),
so the rule is time-based.

Pruning, at most 64 entries per directory per hook call: `SubagentStop` drops state
files whose stamp is past the 5 min, files untouched for ~1 day, and the session dir
once empty; both hooks drop session dirs untouched for ~1 day.

---

## settings.json hook entry shape

Project entries use the runtime-portable literal `${CLAUDE_PROJECT_DIR}/.claude/hooks/<script>`;
Claude Code expands it for the active checkout or worktree. Global entries use the expanded absolute
`${CLAUDE_CONFIG_DIR:-~/.claude}/hooks/<script>` path because they have no project root.

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/agent-deadline-guard.mjs"], "timeout": 5 } ] }
    ],
    "SubagentStop": [
      { "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/agent-deadline-cleanup.mjs"], "timeout": 3 } ] }
    ]
  }
}
```

Merge rule, in order:

1. ABORT if `settings.json` exists and is not valid JSON — never rewrite a file
   you could not parse (that turns one stray comma into total data loss).
2. Remove agent-deadline handlers individually, preserving every foreign co-handler and dropping a
   matcher entry only when no handlers remain. This removes duplicates, miswired tuples, and legacy
   absolute project paths without deleting foreign work. Ownership = a script name in `command` or
   `args`, so a shell-form `node "<path>"` is rewritten too. A **wrapped** handler (first word of
   `command` is not `node`: the project's own launcher around the script) is kept as is.
3. APPEND exactly one desired handler into `PreToolUse` / `SubagentStop` — never overwrite the arrays.
   Re-running converges to the same bytes. A script with a wrapped handler gets none: a second,
   unwrapped copy would run it twice.
4. Re-read the written file and assert exactly one full event/matcher/type/command/arg tuple per
   script, zero for a wrapped one.

Marker for all agent-deadline entries = any hook whose `args` contain a path
ending in one of those two basenames.

`timeout` is in SECONDS and is not optional here: an entry without it inherits
Claude Code's 600 s default, so a hung `node` on a `.*` matcher would stall the tool
call for 10 minutes. 5 s for the guard, 3 s for the cleanup — both are
~80x the measured runtime.

The matcher stays `.*`: in auto mode a subagent reports through the tool
`SubagentHandback`, and the guard must see that call to let it through by name.
No `onFailure` on either entry: the guard is fail-open by contract, and
`onFailure: "block"` on a `.*` matcher would turn a missing script into every tool
call of every session being blocked.

> Coexistence: the guard NEVER returns `updatedInput`, so it cannot clobber
> another `PreToolUse` hook's payload edits. It returns `permissionDecision`
> only to DENY, and emits `additionalContext` WITHOUT a decision, so it never
> upgrades a tool call past the user's own deny rules.

Cost, measured on Apple M-series / Node v24.1.0 / 30 runs — NOT a universal
constant, re-measure on your machine: median **58.3 ms** per tool call, p90
**62.5 ms**; the main-session no-op path (hook exits doing nothing) still cost
**61.5 ms**. Node startup dominates; on top of it the guard does up to 20
`readFileSync` — 1 stdin payload, up to 16 project-config probes as it walks from
`cwd` to the filesystem root, up to 2 global configs, 1 state file — and at most 1
`writeFileSync`. The matcher is `.*`, so EVERY tool call pays this — a
global install charges it to every session in every repo.

---

## PROJECT target  (`<repo>/.claude/`)

Project `.claude/` is a protected path too (only `.claude/worktrees/` and plan files are
exempt): `Write`/`Edit`, and a Bash `>`/`tee` into it, are prompted in `default`/`acceptEdits`,
denied headless and in `dontAsk`, allowed in `bypassPermissions`. Run the Bash blocks below
as written; never a hand `Write`/`Edit`.

1. Ensure dir `<repo>/.claude/hooks/`.
2. Copy both asset files there. Source dir = this `assets/` dir; derive it from
   THIS runbook's own path — the skill passes `RUNBOOK` = absolute path to this
   `INSTALL.md`, which lives IN the assets dir, so `SRC="$(dirname "$RUNBOOK")"`.
   (Do not rely on any plugin env var — it is injected as prompt text and
   expands to empty in Bash.)
3. Write `<repo>/.claude/agent-deadline.json` — the **Config** block above with
   `CFG="$ROOT/.claude/agent-deadline.json"`, honouring `MINUTES`/`OVERRIDES`.
4. Merge the 2 hook entries into `<repo>/.claude/settings.json`
   (create `{}` if absent), using `${CLAUDE_PROJECT_DIR}/.claude/hooks/<script>` args.

**EXECUTE** copy (project, Bash tool; `RUNBOOK` = absolute path to this INSTALL.md):
```
SRC="$(dirname "$RUNBOOK")"
DST="$ROOT/.claude/hooks"
mkdir -p "$DST" && \
cp "$SRC/agent-deadline-guard.mjs" "$SRC/agent-deadline-cleanup.mjs" "$DST/" && \
test -f "$DST/agent-deadline-guard.mjs" && test -f "$DST/agent-deadline-cleanup.mjs" && \
node --check "$DST/agent-deadline-guard.mjs" && node --check "$DST/agent-deadline-cleanup.mjs" && \
echo "✅ copied + verified in $DST" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing.

**EXECUTE** merge settings (project). Use this node merge, NOT a hand `Edit` —
it is the only path that aborts on a broken file and verifies afterwards:
```
SETTINGS="$ROOT/.claude/settings.json" HOOKS_DIR="$ROOT/.claude/hooks" HOOK_ARG_SCOPE=project node -e '
const fs=require("fs"), path=require("path");
const f=process.env.SETTINGS, dir=process.env.HOOKS_DIR, scope=process.env.HOOK_ARG_SCOPE;
const hookArg=script=>scope==="project"?"${CLAUDE_PROJECT_DIR}/.claude/hooks/"+script:path.join(dir,script);
const marks=["agent-deadline-guard.mjs","agent-deadline-cleanup.mjs"];
function lock(f){                                      // O_EXCL dir lock; stale-break by mtime
  const l=f+".lock", w=new Int32Array(new SharedArrayBuffer(4));
  for(let i=0;i<100;i++){
    try{ fs.mkdirSync(l); return ()=>{ try{ fs.rmdirSync(l); }catch{} }; }
    catch(e){
      if(e.code!=="EEXIST") throw e;
      try{ if(Date.now()-fs.statSync(l).mtimeMs>30000) fs.rmdirSync(l); }catch{}
      Atomics.wait(w,0,0,100);
    }
  }
  console.error("ABORT: "+l+" is held by another installer; nothing was written"); process.exit(1);
}
fs.mkdirSync(path.dirname(f),{recursive:true});
process.on("exit",lock(f));                            // acquire now, release on ANY exit - read+merge+write below is one critical section
let s={};
if(fs.existsSync(f)){
  const raw=fs.readFileSync(f,"utf8");
  if(raw.trim()){
    try{ s=JSON.parse(raw); }
    catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix or delete it; nothing was written"); process.exit(1); }
    if(s===null||typeof s!=="object"||Array.isArray(s)){ console.error("ABORT: "+f+" is not a JSON object; nothing was written"); process.exit(1); }
  }
}
s.hooks=s.hooks||{};
const want=[["PreToolUse",".*","agent-deadline-guard.mjs",5],["SubagentStop",null,"agent-deadline-cleanup.mjs",3]];
const argsOf=h=>Array.isArray(h&&h.args)?h.args.filter(a=>typeof a==="string"):[];
const names=(h,list)=>!!h&&[h.command,...argsOf(h)].some(t=>typeof t==="string"&&list.some(m=>t.includes(m)));
const launcher=h=>{ const m=/^\s*(?:"([^"]*)"|\x27([^\x27]*)\x27|(\S+))/.exec(typeof h.command==="string"?h.command:""); return m?String(m[1]??m[2]??m[3]).split(/[\\/]/).pop():""; };
const isWrapped=h=>names(h,marks)&&typeof h.command==="string"&&!/^node(\.exe)?$/i.test(launcher(h));   // project launcher: kept, never duplicated
const wrappedOf=(root,script)=>Object.values((root&&root.hooks)||{}).filter(Array.isArray).flat().flatMap(e=>(e&&e.hooks)||[]).filter(h=>isWrapped(h)&&names(h,[script])).length;
const matcherIs=(e,matcher)=>matcher===null?!Object.prototype.hasOwnProperty.call(e,"matcher"):e.matcher===matcher;
const exact=(e,h,matcher,script)=>matcherIs(e,matcher)&&h&&h.type==="command"&&h.command==="node"&&argsOf(h).length===1&&argsOf(h)[0]===hookArg(script);
for(const ev of Object.keys(s.hooks)){                 // remove owned handlers, preserving foreign co-handlers and entries
  if(!Array.isArray(s.hooks[ev])) continue;
  s.hooks[ev]=s.hooks[ev].map(e=>{
    if(!e||typeof e!=="object"||!Array.isArray(e.hooks)) return e;
    return {...e,hooks:e.hooks.filter(h=>isWrapped(h)||!names(h,marks))};
  }).filter(e=>!e||typeof e!=="object"||!Array.isArray(e.hooks)||e.hooks.length>0);
  if(s.hooks[ev].length===0) delete s.hooks[ev];
}
for(const [ev,matcher,script,timeout] of want){
  if(wrappedOf(s,script)) continue;                    // the project launches it: no unwrapped copy
  s.hooks[ev]=s.hooks[ev]||[];
  const full=hookArg(script);
  const entry={hooks:[{type:"command",command:"node",args:[full],timeout}]};   // no timeout = CC default 600s per tool call
  if(matcher) entry.matcher=matcher;
  s.hooks[ev].push(entry);
}
fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n");
const back=JSON.parse(fs.readFileSync(f,"utf8"));      // post-write verification
for(const [ev,,script] of want){
  const matcher=want.find(w=>w[0]===ev&&w[2]===script)[1];
  const n=(back.hooks&&back.hooks[ev]||[]).reduce((sum,e)=>sum+((e&&e.hooks)||[]).filter(h=>exact(e,h,matcher,script)).length,0);
  if(n!==(wrappedOf(back,script)?0:1)){ console.error("ABORT: verification failed - "+ev+"/"+script+" present "+n+" times in "+f); process.exit(1); }
}
console.log("OK merged "+f);
' && echo "✅ settings" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing.

> Both merge blocks take a `settings.json.lock` directory (`mkdir`, O_EXCL) around the
> whole read-modify-write and release it on any exit. Without it two setup skills
> merging at once both read the OLD document and the second writer silently erases the
> first's registration. A lock older than 30 s is treated as stale and broken.

---

## GLOBAL target  (`~/.claude/`)

"Global" = the active profile dir: `$CLAUDE_CONFIG_DIR` when set, else `~/.claude`.
Every global path below is built as `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/...`, and the
guard reads its global config from the same dir first — writing to `~/.claude` while
the session runs under another profile dir wires nothing that session ever loads.

CRITICAL: `~/.claude/*` is a SENSITIVE path. `Write` / `Edit` there is
an ASK — it prompts in `default`/`acceptEdits`, is auto-approved only under
`bypassPermissions`, and FAILS outright headless without bypass. The global install
MUST go entirely through the **Bash tool** (`cp`, `node`, `printf`), the only route
that works unattended.

**EXECUTE** copy (global, Bash tool; `RUNBOOK` = absolute path to this INSTALL.md):
```
SRC="$(dirname "$RUNBOOK")"
DST="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks"
mkdir -p "$DST" && \
cp "$SRC/agent-deadline-guard.mjs" "$SRC/agent-deadline-cleanup.mjs" "$DST/" && \
test -f "$DST/agent-deadline-guard.mjs" && test -f "$DST/agent-deadline-cleanup.mjs" && \
node --check "$DST/agent-deadline-guard.mjs" && node --check "$DST/agent-deadline-cleanup.mjs" && \
echo "✅ copied + verified in $DST" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing.

**EXECUTE** merge settings (global — the SAME node script as the project block,
only `SETTINGS`/`HOOKS_DIR` change; `~/.claude` is Bash-only):
```
G="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
SETTINGS="$G/settings.json" HOOKS_DIR="$G/hooks" HOOK_ARG_SCOPE=global node -e '
const fs=require("fs"), path=require("path");
const f=process.env.SETTINGS, dir=process.env.HOOKS_DIR, scope=process.env.HOOK_ARG_SCOPE;
const hookArg=script=>scope==="project"?"${CLAUDE_PROJECT_DIR}/.claude/hooks/"+script:path.join(dir,script);
const marks=["agent-deadline-guard.mjs","agent-deadline-cleanup.mjs"];
function lock(f){                                      // O_EXCL dir lock; stale-break by mtime
  const l=f+".lock", w=new Int32Array(new SharedArrayBuffer(4));
  for(let i=0;i<100;i++){
    try{ fs.mkdirSync(l); return ()=>{ try{ fs.rmdirSync(l); }catch{} }; }
    catch(e){
      if(e.code!=="EEXIST") throw e;
      try{ if(Date.now()-fs.statSync(l).mtimeMs>30000) fs.rmdirSync(l); }catch{}
      Atomics.wait(w,0,0,100);
    }
  }
  console.error("ABORT: "+l+" is held by another installer; nothing was written"); process.exit(1);
}
fs.mkdirSync(path.dirname(f),{recursive:true});
process.on("exit",lock(f));                            // acquire now, release on ANY exit - read+merge+write below is one critical section
let s={};
if(fs.existsSync(f)){
  const raw=fs.readFileSync(f,"utf8");
  if(raw.trim()){
    try{ s=JSON.parse(raw); }
    catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix or delete it; nothing was written"); process.exit(1); }
    if(s===null||typeof s!=="object"||Array.isArray(s)){ console.error("ABORT: "+f+" is not a JSON object; nothing was written"); process.exit(1); }
  }
}
s.hooks=s.hooks||{};
const want=[["PreToolUse",".*","agent-deadline-guard.mjs",5],["SubagentStop",null,"agent-deadline-cleanup.mjs",3]];
const argsOf=h=>Array.isArray(h&&h.args)?h.args.filter(a=>typeof a==="string"):[];
const names=(h,list)=>!!h&&[h.command,...argsOf(h)].some(t=>typeof t==="string"&&list.some(m=>t.includes(m)));
const launcher=h=>{ const m=/^\s*(?:"([^"]*)"|\x27([^\x27]*)\x27|(\S+))/.exec(typeof h.command==="string"?h.command:""); return m?String(m[1]??m[2]??m[3]).split(/[\\/]/).pop():""; };
const isWrapped=h=>names(h,marks)&&typeof h.command==="string"&&!/^node(\.exe)?$/i.test(launcher(h));   // project launcher: kept, never duplicated
const wrappedOf=(root,script)=>Object.values((root&&root.hooks)||{}).filter(Array.isArray).flat().flatMap(e=>(e&&e.hooks)||[]).filter(h=>isWrapped(h)&&names(h,[script])).length;
const matcherIs=(e,matcher)=>matcher===null?!Object.prototype.hasOwnProperty.call(e,"matcher"):e.matcher===matcher;
const exact=(e,h,matcher,script)=>matcherIs(e,matcher)&&h&&h.type==="command"&&h.command==="node"&&argsOf(h).length===1&&argsOf(h)[0]===hookArg(script);
for(const ev of Object.keys(s.hooks)){
  if(!Array.isArray(s.hooks[ev])) continue;
  s.hooks[ev]=s.hooks[ev].map(e=>{
    if(!e||typeof e!=="object"||!Array.isArray(e.hooks)) return e;
    return {...e,hooks:e.hooks.filter(h=>isWrapped(h)||!names(h,marks))};
  }).filter(e=>!e||typeof e!=="object"||!Array.isArray(e.hooks)||e.hooks.length>0);
  if(s.hooks[ev].length===0) delete s.hooks[ev];
}
for(const [ev,matcher,script,timeout] of want){
  if(wrappedOf(s,script)) continue;                    // the project launches it: no unwrapped copy
  s.hooks[ev]=s.hooks[ev]||[];
  const full=hookArg(script);
  const entry={hooks:[{type:"command",command:"node",args:[full],timeout}]};   // no timeout = CC default 600s per tool call
  if(matcher) entry.matcher=matcher;
  s.hooks[ev].push(entry);
}
fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n");
const back=JSON.parse(fs.readFileSync(f,"utf8"));
for(const [ev,,script] of want){
  const matcher=want.find(w=>w[0]===ev&&w[2]===script)[1];
  const n=(back.hooks&&back.hooks[ev]||[]).reduce((sum,e)=>sum+((e&&e.hooks)||[]).filter(h=>exact(e,h,matcher,script)).length,0);
  if(n!==(wrappedOf(back,script)?0:1)){ console.error("ABORT: verification failed - "+ev+"/"+script+" present "+n+" times in "+f); process.exit(1); }
}
console.log("OK merged "+f);
' && echo "✅ settings" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing. An ABORT means the global `settings.json`
> was left EXACTLY as it was: `model`, `env`, `permissions.deny` and every foreign
> hook are intact. Fix the JSON by hand, then re-run.

> The config dir is a protected path like project `.claude/` (PROJECT target): `Write`/`Edit`
> and a Bash `>`/`tee` into it prompt in `default`/`acceptEdits` and are denied headless and in
> `dontAsk`. Run these blocks as written; the copy block's `test -f` catches a denied write.

---

## UPGRADE  (re-emit from the current plugin version, budget preserved)

After a brewtools update the target scope still holds the OLD hook files — nothing about
a plugin update reaches an installed scope by itself. `UPGRADE` replays the install for
ONE scope against the current assets, at the budget ALREADY configured.

1. Read `defaultMinutes` back out of that scope's config and export it as `MINUTES`.
   `OVERRIDES` stays `{}` and `HARD_STOP_RATIO` stays UNSET on purpose — the config
   block merges `byAgentType` and keeps an existing `hardStopRatio` untouched, so an
   upgrade must not re-state them. **EXECUTE** using Bash tool — set `CFG` for the ONE
   scope you were asked about:

```
# project: CFG="$ROOT/.claude/agent-deadline.json"
# global:  CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-deadline.json"
MINUTES=$(CFG="$ROOT/.claude/agent-deadline.json" node -e '
const fs=require("fs"); const f=process.env.CFG;
if(!fs.existsSync(f)){ console.error("ABORT: not installed in this scope - no config at "+f+"; run INSTALL instead"); process.exit(1); }
let c; try{ c=JSON.parse(fs.readFileSync(f,"utf8")||"{}"); }
catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix it; nothing was written"); process.exit(1); }
const m=Number(c&&c.defaultMinutes);
if(!Number.isInteger(m)||m<=0){ console.error("ABORT: config has no usable defaultMinutes ("+JSON.stringify(c&&c.defaultMinutes)+") - run INSTALL and pick one"); process.exit(1); }
process.stdout.write(String(m));
') && export MINUTES OVERRIDES='{}' && unset HARD_STOP_RATIO && echo "✅ MINUTES=$MINUTES" || echo "❌ FAILED"
```

> **STOP if ❌** — no config, a broken config or a missing `defaultMinutes` means this is
> an INSTALL (ask the user for scope and budget), not an upgrade. Never default to `20` here.

2. Re-run the **EXECUTE copy** block for that scope (*PROJECT target* or *GLOBAL target*)
   — it overwrites both hook files with the current ones and `node --check`s them.
3. Re-run the **Config** block for that scope with `MINUTES` exported above — `enabled`,
   `byAgentType` and `hardStopRatio` are all preserved, so a disabled setup stays disabled,
   only keys a newer version introduced are added, and `version` / `generated_by` /
   `last_updated` are re-stamped to the current plugin.
4. Re-run the **merge settings** block for that scope — it drops its own stale-path
   entries first, so a moved hooks dir converges.

Nothing is asked and nothing is deleted. Upgrade ONE scope per run; "both" is two runs.

> Wiring changed -> applies to the running session (settings are watched); `/hooks` confirms.

---

## DISABLE / ENABLE  (no file removal)

Flip `enabled` in the config. Hooks stay wired and become no-ops — they read the
config on every call, so this takes effect immediately, no restart.

**EXECUTE** using Bash tool — set `CFG` for the ONE scope you were asked about.
`RUNBOOK` must be exported here too: this is a config WRITE, so it re-stamps the three
metadata keys.
```
# project: CFG="$ROOT/.claude/agent-deadline.json"
# global:  CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-deadline.json"
SRC="$(dirname "$RUNBOOK")"
CFG="$ROOT/.claude/agent-deadline.json" PJSON="$SRC/../../../.claude-plugin/plugin.json" node -e '
const fs=require("fs"), p=require("path"); const f=process.env.CFG;
const GB="brewtools:agent-deadline-setup";
function pluginVersion(){
  const ev=(process.env.PLUGIN_VERSION||"").trim();
  if(/^[0-9]+\.[0-9]+\.[0-9]+$/.test(ev)) return ev;
  try{ const j=JSON.parse(fs.readFileSync(process.env.PJSON||"","utf8")); if(typeof j.version==="string"&&j.version.trim()) return j.version.trim(); }catch{}
  return "";
}
function today(){                               // LOCAL date, like date +%F - never toISOString (UTC)
  const ev=(process.env.LAST_UPDATED||"").trim();
  if(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ev)) return ev;
  const d=new Date();
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function contentVersion(){                      // config contract = CV of agent-deadline-guard.mjs beside RUNBOOK, never the runbook header
  if(!process.env.RUNBOOK) return "";
  try{
    const head=fs.readFileSync(p.join(p.dirname(process.env.RUNBOOK),"agent-deadline-guard.mjs"),"utf8").split("\n").slice(0,3).join("\n");
    const m=/content_version=([0-9]+\.[0-9]+\.[0-9]+)(?=\s|$)/.exec(head);
    if(m) return m[1];
  }catch{}
  return "";
}
let c={defaultMinutes:20,byAgentType:{}};
if(fs.existsSync(f)){
  const raw=fs.readFileSync(f,"utf8");
  if(raw.trim()){
    try{ c=JSON.parse(raw); }
    catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix or delete it; nothing was written"); process.exit(1); }
    if(c===null||typeof c!=="object"||Array.isArray(c)){ console.error("ABORT: "+f+" is not a JSON object; nothing was written"); process.exit(1); }
  }
}
c.enabled = process.env.ON === "1";
const pv=pluginVersion();
if(!pv){ console.error("ABORT: cannot resolve plugin version - export PLUGIN_VERSION=X.Y.Z or fix PJSON: "+process.env.PJSON); process.exit(1); }
const cv=contentVersion();
if(!cv){ console.error("ABORT: cannot resolve content_version - agent-deadline-guard.mjs header marker unreadable/missing beside "+process.env.RUNBOOK); process.exit(1); }
const lu=today();
delete c.version; delete c.content_version; delete c.generated_by; delete c.last_updated;
c.version=pv; c.content_version=cv; c.generated_by=GB; c.last_updated=lu;   // every write stamps the 4 mandatory keys, in fixed order
delete c.doc_type;                                    // frontmatter-only field; a JSON carrier never takes it
fs.mkdirSync(p.dirname(f),{recursive:true});
fs.writeFileSync(f,JSON.stringify(c,null,2)+"\n");
const back=JSON.parse(fs.readFileSync(f,"utf8"));
if(back.enabled!==c.enabled){ console.error("ABORT: verification failed for "+f); process.exit(1); }
if(back.version!==pv||back.content_version!==cv||back.generated_by!==GB||back.last_updated!==lu){ console.error("ABORT: metadata verification failed for "+f); process.exit(1); }
console.log((back.enabled?"ENABLED ":"DISABLED ")+f);
' && echo "✅ toggled" || echo "❌ FAILED"
```
Prefix `ON=1` on the `CFG=...` line to enable, omit it (or `ON=0`) to disable.

> **STOP if ❌** — fix before continuing.

Change the budget the same way — edit `defaultMinutes` / `byAgentType` /
`hardStopRatio` in the config; no reinstall, no restart.

---

## UNINSTALL  (settings entries + hook files + this scope's state; config kept)

Marker = the 2 script basenames, in `command` or `args` (a wrapped handler included: the file it launches is deleted). ONE scope per run — uninstall the scope you were
asked about and leave the other alone. Foreign hook entries are never touched.

Step 1. **EXECUTE** using Bash tool — pick ONE pair of paths:
```
# GLOBAL:  G="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; export HOOKS_DIR="$G/hooks" SETTINGS="$G/settings.json"
# PROJECT: export HOOKS_DIR="$ROOT/.claude/hooks" SETTINGS="$ROOT/.claude/settings.json"
export HOOKS_DIR="$ROOT/.claude/hooks" SETTINGS="$ROOT/.claude/settings.json"
node -e '
const fs=require("fs");
const f=process.env.SETTINGS;
const marks=["agent-deadline-guard.mjs","agent-deadline-cleanup.mjs"];
function lock(f){                                      // O_EXCL dir lock; stale-break by mtime
  const l=f+".lock", w=new Int32Array(new SharedArrayBuffer(4));
  for(let i=0;i<100;i++){
    try{ fs.mkdirSync(l); return ()=>{ try{ fs.rmdirSync(l); }catch{} }; }
    catch(e){
      if(e.code!=="EEXIST") throw e;
      try{ if(Date.now()-fs.statSync(l).mtimeMs>30000) fs.rmdirSync(l); }catch{}
      Atomics.wait(w,0,0,100);
    }
  }
  console.error("ABORT: "+l+" is held by another installer; nothing was written"); process.exit(1);
}
if(!f){ console.error("ABORT: SETTINGS unset - export it (the GLOBAL/PROJECT line); nothing was removed"); process.exit(1); }
if(!fs.existsSync(f)){ console.log("no settings to clean: "+f); process.exit(0); }
process.on("exit",lock(f));                            // re-read under the lock - a concurrent installer must not lose its merge
const raw=fs.readFileSync(f,"utf8");
if(!raw.trim()){ console.log("empty settings, nothing to clean: "+f); process.exit(0); }
let s;
try{ s=JSON.parse(raw); }
catch(e){ console.error("ABORT: "+f+" is not valid JSON ("+e.message+") - fix or delete it; nothing was written"); process.exit(1); }
if(s===null||typeof s!=="object"||Array.isArray(s)){ console.error("ABORT: "+f+" is not a JSON object; nothing was written"); process.exit(1); }
const argsOf=h=>Array.isArray(h&&h.args)?h.args.filter(a=>typeof a==="string"):[];
const isAD=h=>!!h&&[h.command,...argsOf(h)].some(t=>typeof t==="string"&&marks.some(m=>t.includes(m)));   // wrapped too: its target file goes
let removed=0;
if(s.hooks&&typeof s.hooks==="object"){
  for(const ev of Object.keys(s.hooks)){
    if(!Array.isArray(s.hooks[ev])) continue;
    s.hooks[ev]=s.hooks[ev].map(e=>{
      if(!e||typeof e!=="object"||!Array.isArray(e.hooks)) return e;
      const rest=e.hooks.filter(h=>!isAD(h)); removed+=e.hooks.length-rest.length;
      return {...e,hooks:rest};
    }).filter(e=>!e||typeof e!=="object"||!Array.isArray(e.hooks)||e.hooks.length>0);
    if(s.hooks[ev].length===0) delete s.hooks[ev];
  }
  if(Object.keys(s.hooks).length===0) delete s.hooks;
}
if(removed&&Object.keys(s).length===0){ fs.unlinkSync(f); console.log("OK removed "+f+" (agent-deadline was its only content)"); process.exit(0); }
fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n");
const back=JSON.parse(fs.readFileSync(f,"utf8"));      // post-write verification
const left=Object.values((back.hooks)||{}).flat().flatMap(e=>(e&&e.hooks)||[]).filter(isAD).length;
if(left!==0){ console.error("ABORT: verification failed - "+left+" agent-deadline handlers still in "+f); process.exit(1); }
console.log("OK cleaned "+f);
' && rm -f "$HOOKS_DIR/agent-deadline-guard.mjs" "$HOOKS_DIR/agent-deadline-cleanup.mjs" \
  && test ! -e "$HOOKS_DIR/agent-deadline-guard.mjs" && test ! -e "$HOOKS_DIR/agent-deadline-cleanup.mjs" \
  && { rmdir "$HOOKS_DIR" 2>/dev/null || true; } \
  && { node -e '
const fs=require("fs"), p=require("path"), os=require("os");
const scope=p.dirname(p.resolve(process.env.SETTINGS)), home=p.join(os.homedir(),".claude");
const G=(process.env.CLAUDE_CONFIG_DIR||"").trim()?p.resolve(process.env.CLAUDE_CONFIG_DIR):home;
if(scope===G||scope===home) process.exit(0);           // global uninstall: nothing shadows
const cfg=p.join(scope,"agent-deadline.json"), gs=p.join(G,"settings.json");
let c=null; try{ c=JSON.parse(fs.readFileSync(cfg,"utf8")); }catch{}
if(!c||typeof c!=="object"||Array.isArray(c)) process.exit(0);
let wired=false; try{ wired=/agent-deadline-(guard|cleanup)\.mjs/.test(JSON.stringify(JSON.parse(fs.readFileSync(gs,"utf8")).hooks||{})); }catch{}
if(wired) console.log("WARNING: kept "+cfg+" still GOVERNS: the global agent-deadline guard ("+gs+") reads the nearest project config first, so enabled="+c.enabled+" defaultMinutes="+c.defaultMinutes+" override "+p.join(G,"agent-deadline.json")+". Hand control to the global config: /brewtools:agent-deadline-setup purge project. Keeping it on purpose is valid.");
' || true; } \
  && echo "✅ uninstalled from $HOOKS_DIR" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing. What install created goes when emptied: a
> `settings.json` left as `{}` is deleted, an empty hooks dir removed.

> A project uninstall keeps `agent-deadline.json` by design. When the global scope still
> registers the hooks, that kept file keeps GOVERNING the global guard (`loadConfig`: nearest
> project config first), so the block prints `WARNING: kept <cfg> still GOVERNS ...`. Relay it;
> the fix is PURGE for the project.

> Global uninstall: `Write`/`Edit` on `~/.claude/*` prompts and fails headless — use
> the Bash `node`/`rm` form above. Project uninstall goes through the same block: it
> is the only path that locks, verifies and keeps foreign hooks.

Step 2: run **STATE REMOVAL** below for the same scope. With the hooks gone nothing
prunes this scope's state any more, so uninstall takes it along; the config stays.

## STATE REMOVAL  (this scope only)

Step 2 of UNINSTALL and step 3 of PURGE. Every state file names the config that
governs it (`config`), so the block deletes exactly the files of ONE scope — the
one whose config path is `CFG`, whether or not that file still exists. It never
deletes the `brewtools-agent-deadline` root or a session dir unless that is empty:
the root is shared by every project and by the global install, and wiping it
would reset the clock of every live agent everywhere. Files untouched for a day
go too (the hooks' own prune age, any scope).

**EXECUTE** state removal (Bash tool) — `CFG` = this scope's config path:
```
# project: CFG="$ROOT/.claude/agent-deadline.json"
# global:  CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-deadline.json"
CFG="$ROOT/.claude/agent-deadline.json" node -e '
const fs=require("fs"), os=require("os"), p=require("path");
const root=p.join(os.tmpdir(),"brewtools-agent-deadline");
const cfg=(process.env.CFG||"").trim();
if(!cfg){ console.error("ABORT: CFG is empty - set the scope config path; nothing was removed"); process.exit(1); }
let want=p.resolve(cfg);                               // spelled like the guard records it: realpath(dir)/basename
try{ want=p.join(fs.realpathSync(p.dirname(want)),p.basename(want)); }catch{}
let st; try{ st=fs.lstatSync(root); }catch{ console.log("OK no state root at "+root); process.exit(0); }
const uid=typeof process.getuid==="function"?process.getuid():null;
if(!st.isDirectory()||(uid!==null&&st.uid!==uid)){ console.error("ABORT: "+root+" is not a directory owned by this user; nothing was removed"); process.exit(1); }
const stale=Date.now()-24*60*60*1000;
let removed=0, kept=0;
for(const s of fs.readdirSync(root)){
  const d=p.join(root,s);
  let ds; try{ ds=fs.lstatSync(d); }catch{ continue; }
  if(!ds.isDirectory()){ kept++; continue; }
  for(const n of fs.readdirSync(d)){
    const f=p.join(d,n);
    let mine=false;
    try{
      const fst=fs.lstatSync(f);
      if(fst.isFile()){
        let o=null; try{ o=JSON.parse(fs.readFileSync(f,"utf8")); }catch{}
        mine=(o!==null&&typeof o==="object"&&o.config===want)||fst.mtimeMs<stale;
      }
    }catch{}
    if(mine){ fs.rmSync(f,{force:true}); removed++; } else kept++;
  }
  try{ fs.rmdirSync(d); }catch{}                         // only an EMPTY session dir goes
}
try{ fs.rmdirSync(root); }catch{}                        // only an EMPTY root goes
console.log("OK removed "+removed+" state file(s) of "+want+"; left "+kept+" of other scopes in "+root);
' && echo "✅ state" || echo "❌ FAILED"
```

> **STOP if ❌** — fix before continuing. The block reads `os.tmpdir()`: run it with the
> same `TMPDIR` Claude Code's hook processes have, or it looks at a different root (it
> prints the root it used). State written by a pre-6.5 hook carries no `config` and is
> left to age out.

## PURGE  (uninstall + config + this scope's state)

1. Run UNINSTALL for THIS scope (both of its steps).
2. Delete THIS scope's config. `CFG` is a single path — purging the project
   MUST NOT delete the global config, and vice versa.
3. Re-run **STATE REMOVAL** with the same `CFG`: hooks wired in the other scope may
   have written state for this config between steps 1 and 2.

**EXECUTE** using Bash tool:
```
# project: CFG="$ROOT/.claude/agent-deadline.json"
# global:  CFG="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agent-deadline.json"
CFG="$ROOT/.claude/agent-deadline.json"
rm -f "$CFG" && test ! -e "$CFG" && echo "✅ removed $CFG" || echo "❌ FAILED"
rmdir "$ROOT/.claude" 2>/dev/null || true   # project only: a .claude/ the purge left empty
```

> **STOP if ❌** — fix before continuing.

---

## Verify

Synthetic payloads, no session needed (`<absdir>` = installed hooks dir,
`<repo>` = a dir whose `.claude/agent-deadline.json` has `enabled:true`):

```
# 1. main session -> must print {}
echo '{"session_id":"S","cwd":"<repo>","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{}}' \
  | node <absdir>/agent-deadline-guard.mjs; echo " exit=$?"

# 2. subagent first call -> must print {} and create the state file
echo '{"session_id":"S","cwd":"<repo>","hook_event_name":"PreToolUse","agent_id":"A1","agent_type":"developer","tool_name":"Bash","tool_input":{}}' \
  | node <absdir>/agent-deadline-guard.mjs; echo " exit=$?"
cat "$(node -e 'console.log(require("path").join(require("os").tmpdir(),"brewtools-agent-deadline"))')/S/A1.json"

# 3. force the deadline, then replay call 2 -> must return permissionDecision "deny"
node -e 'const fs=require("fs"),os=require("os"),p=require("path");
const f=p.join(os.tmpdir(),"brewtools-agent-deadline","S","A1.json");
const s=JSON.parse(fs.readFileSync(f,"utf8")); s.start=Date.now()-24*60000; s.warned=true;
fs.writeFileSync(f,JSON.stringify(s));'

# 4. same state, tool_name "Write" or "SubagentHandback" -> must NOT deny
# 5. SubagentStop for A1 -> state file stays and gains "stopped"; replay call 2 -> still "deny"
echo '{"session_id":"S","cwd":"<repo>","hook_event_name":"SubagentStop","agent_id":"A1","agent_type":"developer"}' \
  | node <absdir>/agent-deadline-cleanup.mjs; echo " exit=$?"
```

Live check: set `defaultMinutes` to `1`, spawn any subagent that makes several
tool calls, and watch its Bash/Grep calls come back with `Time budget spent`
while `Read`/`Write` and the report call keep working.

> After install or removal `/reload-plugins` is NOT needed (plain settings.json
> hooks, not plugin hooks): Claude Code watches settings files and applies wiring
> changes to the running session; `/hooks` confirms. Config-value changes
> (`enabled`, minutes) are read live and need no restart.
