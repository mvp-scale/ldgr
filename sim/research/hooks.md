# LDGR extension map: hooks, adapter, edges, contract, tests

Scope: read-only map for a planner. Paths are relative to the repo. Marks: **[code]** read in source, **[grep]** found by grep only, **[MM3 id]** an MM3 verdict. Line numbers are as of commit 0be6792.

## 1. Hooks a module can offer

A module is one default-exported object in `modules/*.mjs`, listed in `modules/index.mjs`. The engine calls it only when its id is in the project's `config.modules` (`st.on`, `core/engine.mjs:119`). Each hook is optional. Core calls it with `?.`, so a misspelled hook is silently ignored **[code]**.

| Hook | Core call site | Modules that define it | Must return |
|---|---|---|---|
| `id`, `on` | `core/setup.mjs:50-53` (`on` maps a setup answer to a value that turns the module on); `core/engine.mjs:119` | all 9 | `id`: string. `on`: `{answer: [values]}` |
| `kinds` | `core/engine.mjs:130` (`owner`, first match) | all 9 | array of line kinds |
| `dayOne` | `core/engine.mjs:124, 134` | all 9 | array of rule names always enforced |
| `rules` | `core/engine.mjs:134, 428` | journey:62, knowledge:31, spend:131, standards:244 | array of rule names that start as warnings |
| `advice` | `core/engine.mjs:119` | spend:129 | array of rule names that only warn |
| `init` | `core/engine.mjs:125` | 9 modules (journey:65 … standards:246) | per-module state object |
| `check(st,l,ctx)` | `core/engine.mjs:417` (writes: all on; replay: owner only) | 9 modules | nothing; calls `ctx.bad` or `ctx.soft` to refuse or warn |
| `commit(st,l,{config})` | `core/engine.mjs:564` (all modules, on or off) | 9 modules | nothing; mutates `st` |
| `assignId(st,l)` | `core/engine.mjs:577` | knowledge:33, runs:35, spend:148, standards:275 | nothing; sets the id on `l` |
| `needsOwner(st,l)` | `core/engine.mjs:182` | spend:135, standards:254 | a string saying what needs the owner, or falsy |
| `approvalForms` | `core/engine.mjs:208` | spend:134, standards:249 | `{field: fn}` checked on signed lines **[code, shape partly read]** |
| `busy(st)` | `core/setup.mjs:290` | runs:31, spend:142, standards:263 | truthy when turning the module off would lose work |
| `opening(config)` | `core/setup.mjs:181, 294` | spend:147 | decision fields written when the module turns on |
| `seeds` | `core/setup.mjs:298` (`draftFor`) | journey:64 | file names for the starter contract |
| `files` | `core/store.mjs:396` (`kept`), `core/setup.mjs:312` | reports:252 | file names the tool keeps |
| `agentHooks(program)` | `core/agents.mjs:144`; `modules/reports.mjs:254` | reports:254 | `[{event, matcher}]` for the program |
| `hooked[cmd]({tools,args,input,env})` | `bin/ldgr.mjs:335-339` (quiet, never prints) | reports:308 | nothing; output goes to stdout |
| `verbs` | `bin/ldgr.mjs:139, 350-353`; `core/flow.mjs:33, 76, 88, 108`; `core/setup.mjs:264-266`; `core/agents.mjs:56` | journey:113 (none), knowledge:53, recheck:171, reports:298, runs:57, sessions:82, sources:35, spend:210, standards:440 | `{verb: {usage, …}}`; handler shape not read **[code, partial]** |
| `extend` | `bin/ldgr.mjs:18, 137, 172, 347` | journey:108, recheck:155, reports:276, spend:199, standards:425 | `{verb: {usage, flags, boolean}}` |
| `written(tools,st,lines)` | `bin/ldgr.mjs:225` (after a write; errors swallowed) | reports:315 | nothing |
| `view(st,{config,now,contract})` | `core/view.mjs:174` | 9 modules | module's view object |
| `task(st,t)` | `core/view.mjs:35` (`merged`, Object.assign) | recheck:174, reports:346, spend:241, standards:596 | fields merged into the task view |
| `wave(st,w)` | `core/view.mjs:160` (`merged`) | spend:242, standards:601 | fields merged into the wave view |
| `places(st,{contract})` | `core/view.mjs:67-68` (first match) | journey:94 | `{of(task)}` returns a phase or area |
| `attention(st,{config,now})` | `core/engine.mjs:717` | journey:126, knowledge:85, recheck:180, reports:355, runs:92, sessions:97, spend:270, standards:607 | array of `{type,tone,why,href,id}` |
| `brief(st,t)` | `core/engine.mjs:760` | knowledge:69, recheck:175, runs:80, spend:244, standards:473 | array of wrapped text lines |
| `failed(st,t)` | `core/engine.mjs:757` | standards:513 | array of text lines |
| `rank(st,t)` | `core/engine.mjs:656` | journey:104 | number (lower sorts first) |
| `holds(st,t)` | `core/engine.mjs:663` | spend:243 | truthy to keep a task out of ready |
| `waits(st,t)` | `core/engine.mjs:651` (`heldBy`, first) | standards:517 | string naming what it waits for, or falsy |
| `heldTo(st,task)` | `core/engine.mjs:325` | standards:515 | array of criterion ids |
| `answered(st,t)` | `core/engine.mjs:695` (first truthy) | reports:275 | truthy when a question was answered |
| `lacks(st,t)` | `core/flow.mjs:53` | standards:519 | `[[text, command]]` |
| `moves(st,who)` | `core/flow.mjs:79` | reports:335, standards:571 | `[[text, command]]` |
| `filed(st)` | `core/flow.mjs:78` | standards:569 | string appended to the filing hint |
| `next(st,line)` | `core/flow.mjs:110` (first truthy) | reports:326, standards:532 | string: what to do next |
| `stepped(st)` | `core/flow.mjs:113` | reports:325 | string appended to `ldgr step` |
| `used(st,line)` | `core/flow.mjs:119` | spend:209 | string appended to the grade line |
| `go(st,{config,now,who})` | `modules/sessions.mjs:60`: called by the sessions module, not by core | knowledge:77, runs:81, spend:245, reports:350, standards:593 | array of text lines: a section of the go screen **[code, corrected by the lead]** |
| `toAnswer(st,id)` | `modules/sessions.mjs:44`: called by the sessions module, not by core | reports:348 | string beside a waiting question, or falsy **[code, corrected by the lead]** |
| `step(st)` | `modules/sessions.mjs:36`: called by the sessions module, not by core | standards:591 | string: the next step when no task gives one **[code, corrected by the lead]** |

Notes:
- `.find` hooks take the first module in `MODULES` order. `view.mjs:12` uses Object.assign, so a later module can overwrite a key silently **[code]**.
- A module that is off keeps its `commit` (engine:564). Replay calls `check` for the owner only (engine:417).

## 2. The adapter contract

`adapters/claude-code.mjs` default export, `id: 'claude-code'`.

| Part | Who calls it | Stand-in (fake) needs |
|---|---|---|
| `id` | `modules/reports.mjs:15` (`ADAPTERS` map key) | a new key in `ADAPTERS` (one edit in reports.mjs) |
| `callMs` (600000) | not read in the grep; likely the timeout for a rerun **[grep]** | a number |
| `hooks()` | `modules/reports.mjs:254` via `agentHooks`; `core/agents.mjs:144` | returns `[{event, matcher?}]` |
| `read(input, env)` | `modules/reports.mjs:122` (`hear`) | returns `{kind,event,session,helper,pid,command,failed,output}` or null |
| `usage(input, {helper,skip})` | `modules/reports.mjs` (not read in full) **[grep]** | `{turns,tokens,model,price}` or null |
| `reply(event, {say,timeoutMs,input})` | `modules/reports.mjs:122` area **[grep]** | JSON for the hook, or null |

A dry-run stand-in needs: an object with those five members, a `hooks()` list, a `read` that maps a fake event to the kinds in `KINDS`, and a `usage` that can return null. The adapter writes nothing (its header says so). Its only file reads are the transcript (`readFileSync`) and the subagents folder (`readdirSync`).

The adapter is wired through a single registry, `ADAPTERS` (`modules/reports.mjs:15`). It is not a core extension point: core asks for `'claude-code'` by string (`core/agents.mjs:144`), and the setup question is named `claude` (`core/setup.mjs:45`).

## 3. Import edges across the rings

| From | To | Where | Direction |
|---|---|---|---|
| core/store.mjs | modules/index.mjs | `core/store.mjs:12` | **wrong way**: core imports its extensions. Everything in `core/` that uses `MODULES` gets it through here (`bin/ldgr.mjs:8`, `core/setup.mjs:9`, `core/agents.mjs:9`) |
| core/setup.mjs | hard-coded Claude | `core/setup.mjs:45, 217` | **wrong way**: core knows the `.claude` folder and the question |
| core/agents.mjs | hard-coded program | `core/agents.mjs:144` | **wrong way**: `'claude-code'` is a string in core |
| modules/reports.mjs | adapters/claude-code.mjs | `modules/reports.mjs:5` | **wrong way for a pattern**: a module imports an adapter directly; `ADAPTERS` is a local map |
| modules/reports.mjs | core/flow.mjs | `modules/reports.mjs:7` | modules write strings into core's step table |
| modules/sessions.mjs | core/flow.mjs | `modules/sessions.mjs:3` | same |
| modules/standards.mjs | core/flow.mjs | `modules/standards.mjs:9` | same |
| modules/knowledge.mjs | modules/standards.mjs | `modules/knowledge.mjs:3` | **module to module**: knowledge uses `areasOf`, `sameArea` |
| all 9 modules | core/engine.mjs | `journey:3, knowledge:2, recheck:5, reports:6, runs:3, sessions:2, sources:4, spend:6, standards:8` | expected direction: modules import helpers (`bare`, `LIMITS`, `nextId`, `Violation`) |
| core ⇢ adapters | none | grep of `adapters` | no core file imports the adapter |

Every hook is optional, so a typo in a hook name produces no error (read in code).

## 4. Contract folder: load, check, release

| Step | Where | What |
|---|---|---|
| Find versions | `core/store.mjs:168-175` `versions()` | folders `contract/vN.N` under the project, sorted; each reads `release.yaml` if present |
| Load the live contract | `core/store.mjs:276-290` `contract()` | newest released version; reads `journey.yaml` and other files, each optional, wrong shapes dropped |
| Verify | `core/store.mjs:201-211` `verify()` | compares each released folder against the fingerprints recorded in the ledger |
| Owner check | `core/store.mjs:494-501` | the contract in use must be recorded as released by the owner |
| Release | `core/store.mjs:237-263` `releaseHeld()`; writes `release.yaml` and a `release` line | refuses placeholder files (`core/setup.mjs:232` checks against the `contract-v1.0` template) |
| Rules from contract | `core/store.mjs:431` | `contract.rules.ledger` |

Pattern files would go in a new `contract/vN.N/` file. The loader reads named files only: `journey.yaml`, `capabilities`, `experience.yaml`, `north-star.yaml` (the seeds in `modules/journey.mjs:64`), plus the rules file. (Lead: a `patterns/` folder is fingerprinted, checked as YAML and signed with no change, run today; only reading it is missing.) A new pattern file needs: a name in `versions()`/`contract()`, a `verify` fingerprint (automatic per folder), and a placeholder check. No pattern-specific loader exists today **[code]**.

## 5. Bundle and tests

| Item | Where | Depends on layout |
|---|---|---|
| bundle | `scripts/bundle.mjs` | `esbuild` bundles `bin/ldgr.mjs` and everything it imports (so `modules/` and `adapters/` enter `dist/`). Carries `console/` and `template/` via `core/embedded.mjs` (onLoad plugin) |
| bundle check | `scripts/bundle.mjs --check` | fails if `dist/ldgr.mjs` is behind the source |
| `test/kit.test.mjs:49` | lists `modules/*.mjs` (except index) | every module file must be in `modules/index.mjs` **[grep]** |
| `test/dev.test.mjs:20-23` | builds the source map over `adapters bin core modules console` | the map and dev tools assume these five dirs |
| `test/modules.test.mjs:332, 375` | "every module off: history replays" and "writer refuses a line of a module that is off" | the main edge guard for optional modules **[grep, names only]** |
| `test/harness/faults.mjs` | mutation tests into `modules/standards.mjs` | faults are planted by file name, so a move breaks the harness |
| `test/harness/check.mjs:40` | copies `adapters bin core modules console template scripts test dist examples` | layout is hard-coded |
| `test/stage.test.mjs`, `test/console-join.test.mjs`, `test/setup.test.mjs` | import module and core internals directly | a rename breaks them |

Not checked: whether any test fails when `core/store.mjs` imports `modules/` in a different way, or when a core file names `claude-code`. No test I found asserts the ring rule itself.

## 6. MM3 checks

| Run | Goal | Result | Gate |
|---|---|---|---|
| MM3-0060 | "No file in core/ imports from modules/ or adapters/" | fail. Q1 store imports modules (yes, 1.00). Q2 engine imports modules or adapters (no, 0.01). Q3 agents names `claude-code` (yes, 0.97). Q4 reports imports adapters (yes, 1.00). Q5 reports imports core/flow (yes, 1.00). Q7 reports hard-codes `claude-code` (yes, 0.98). Q8 engine calls `m.check` on every on module (unsure, 0.31). Consensus split, escalate | fail |
| MM3-0061 | "A stand-in adapter with only hooks, read, usage and reply satisfies every adapter call" | design fail: Q1 reports calls an adapter method other than read, usage, reply (yes, 0.90, the `hooks()` at reports.mjs:254). Q2 and Q3 no. Design-risk unsure. Correctness fail on Q7-9, but those flags are my own polarity error (I wrote "no" as the good answer where the code's correct behaviour is "yes"). Treat Q7-9 as noise. | fail (design), unsure (design-risk) |

## 7. Not checked

- No test, bundle, `npm run check` or dry run was run. Everything is read or grep.
- `verbs` handler shape, `approvalForms` values, and reports.mjs `usage`/`reply` callers were not read in full.
- Duplicate `verbs` or `kinds` across modules were not checked. Test bodies were located by name and grep, not read.
