# What makes the `go`, `brief`, `ready` and `start`/`done` screens

Map for a planner. Paths are repo-relative. Marks: [code] read in source, [run] executed, [MM3-id] MM3 verdict. Nothing was run; no command was executed against a project.

## 1. `ldgr go`  (sessions module, `brief()`)

| Part of the screen | function | file:line | data it reads | tests (test/) |
|---|---|---|---|---|
| Title, "Approvals are not protected" | `brief` | modules/sessions.mjs:39-42 | config.name, st.owner | finish.test.mjs:244 (spend line only) |
| Stage | `brief` via module `stage` hook | sessions.mjs:41-42 | st.on stage hook (standards) | stage.test.mjs |
| Next step | `nextStep` | sessions.mjs:15-37 | handoff (fresh?), st.tasks status, answered(), ready(), heldBy() | modules.test.mjs:284,292,297; finish.test.mjs:207-209 |
| Blocked (up to 5, then "and N more") | `brief` + `attention` | sessions.mjs:43-46; engine.mjs:705-721 | attention items filtered by `needsSomeone` (engine.mjs:42); `toAnswer` hook reports.mjs:~342 | modules.test.mjs:292; reports.test.mjs (silent/asking) |
| Where we stopped (handoff, last 3 work lines) | `brief` | sessions.mjs:47-50 | st.mod.sessions.handoff, st.lines kinds start/step/done/verdict/block | console-join.test.mjs:137-140; modules.test.mjs:292,295 |
| Open tasks (6, then "and N more (ldgr ready)") | `brief` | sessions.mjs:51-53 | st.tasks, shown(), answered(), heldBy() | modules.test.mjs:292 (`- T2 [ready]`) |
| Active decisions (5) | `brief` | sessions.mjs:54-56 | st.decisionLog | modules.test.mjs:292 |
| Module sections | `m.go` hooks | sessions.mjs:57-59 | knowledge.mjs:77 (lesson patterns); runs.mjs:81 ("Running now", jobs); spend.mjs:245 (Spend line); standards.mjs:593 (Goals); reports.mjs:350 ("Check in", own agent only) | finish.test.mjs:244,261,282; modules.test.mjs:291 |
| What to type | `moves` | flow.mjs:66-84; movesFor flow.mjs:47-60 | tasks by shown() state, `who`, module `moves` hooks (reports.mjs:335, standards.mjs:571), fixed lines flow.mjs:79-82 | moves.test.mjs:8-33; flow.test.mjs:92,112; finish.test.mjs:210 |
| The command itself | `go.run` | sessions.mjs:90-93; dispatch bin/ldgr.mjs (generic) | `who` ("agent" means nobody) | modules.test.mjs:280; commands.test.mjs:154 (BARE list) |

## 2. `ldgr brief T1`

| Part | function | file:line | data | tests |
|---|---|---|---|---|
| Header, wave, space, goal, skills, validate | `brief` | core/engine.mjs:740-775 | st.tasks, st.waves, t.skills/stage/domain/capability | brief.test.mjs:17-78; limits.test.mjs:69 |
| state, attempts, priority | `brief` | engine.mjs:754 | shown(), answered(), t.priority | brief.test.mjs |
| blocker / asked / waits on | `brief` | engine.mjs:755 | t.blockType, t.blockedBy | brief.test.mjs:45-47 |
| failed / not met / because | `brief` + module `failed` hooks | engine.mjs:756-761 | t.failed | brief.test.mjs:19-39 |
| Module lines: answer (reports.mjs:341), running (runs.mjs:80), rerun (recheck.mjs:175) | `brief` hook | engine.mjs:760 | asked map; running runs; recheck commands | modules.test.mjs:75; reports.test.mjs |
| steps, accept, needs, notes | `brief` | engine.mjs:762-774 | t.steps, t.acceptance, deps | brief.test.mjs:78 |
| `next:` line | `nextFor` | bin/ldgr.mjs:419-426; flow.mjs:92-104 | shown(), heldBy(), stuck(), goOf() | flow.test.mjs:84,86,100 |

## 3. `ldgr ready`

| Part | function | file:line | data | tests |
|---|---|---|---|---|
| Answered tasks, "answered, ready to carry on" | inline | bin/ldgr.mjs:407-412; ANSWERED engine.mjs:702 | st.tasks filtered by answered() | modules.test.mjs:214 |
| Ready list (`T1 capability title`) | `ready` | engine.mjs:661-665 | shown() in ready/retry, holds hooks, heldBy() | finish.test.mjs:65; modules.test.mjs:214 |
| "nothing is ready" | inline | bin/ldgr.mjs:415 | both lists empty | modules.test.mjs:214 |
| Rules ready to enforce | `readyToEnforce` | engine.mjs:672; bin/ldgr.mjs:414-416 | st.modes, run counts | owner.test.mjs (not opened) |

## 4. Replies of `ldgr start` and `ldgr done`

| Part | function | file:line | data | tests |
|---|---|---|---|---|
| The line "T1 started recorded (...)" | command tail | bin/ldgr.mjs:222-226 | the written line | commands.test.mjs; flow.test.mjs |
| `next:` after start | `nextAfter` case 'start' | core/flow.mjs:116 | t.step, t.steps, endings() (flow.mjs:43) | flow.test.mjs:37-50 |
| `next:` after done | `nextAfter` case 'done' | core/flow.mjs:119; module `used` hooks | line only; no agent state | flow.test.mjs |
| Module hooks that add text | `stepped` (reports.mjs:325), `prepare` (reports.mjs:282), `written` (reports.mjs:315) | reports.mjs:282-325 | now.json is written in `written`, not read into the reply | reports.test.mjs:58-87 |

Start and done replies never read now.json; they say what to type next, not who else runs. [code]

## 5. Every place that knows a live agent's state

| Where | Holds | Written by | Read by go today? |
|---|---|---|---|
| now.json (`FILE`, reports.mjs:9) | one entry per agent: who, task, step, sure, stepAt, pid, toolCalls, tokens, model, ended, left | `written` hook, reports.mjs:313-327, via `note` (69-105) | only via `agentsNow` |
| `agentsNow` reports.mjs:202-220 | states working / unsure / silent / ended / asking / answered / done | reads now.json + ledger | yes, but only inside reports `go` (own agent, 350-353) and `attention` (355-361) |
| reports `go` hook reports.mjs:350-353 | "Check in" for the caller only, when its step is late | — | caller only |
| reports `attention` reports.mjs:355-361 | silent -> Late, ended -> Fix, waiting answer -> Note | — | yes, as Blocked items in go |
| reports `view` reports.mjs:363 | agents[] for the console | — | console overview.js:76, app.js:46 |
| reports `hear` / adapters/claude-code.mjs (reports.mjs:122) | pid, toolCalls, turns, tokens, model, busy | adapter hooks | via agentsNow fields only |
| reports `waitFor` heartbeat reports.mjs:227-239 | a 30 s beat for `block --wait` | — | no |
| handoff (sessions.mjs:78-81) | writer's own words: did, next, blocked | the agent by hand | yes, as "Where we stopped" |
| runs module (runs.mjs:81) | "Running now": jobs, a different ledger kind | runs lines | yes, as its own section |
| engine `stale`/`say` (engine.mjs:668, 679) | in_progress with old lastTs | ledger lines only | attention Late item only |

## 6. Why `go` does not show a lead the live agents [code, MM3-0058, MM3-0059]

- `agentsNow` is filtered to the caller: reports.mjs:350-353 picks only `same(a.who, who)`. A lead with a name sees nothing of other agents except through `attention`.
- Silent or ended agents reach go only as attention items. They sit under the "Blocked" heading, capped at 5 (sessions.mjs:45-46). MM3-0059: the text says "is silent" in the why, but the item has no type label printed (label concern failed: q8 0.03).
- No section lists working agents, their step, or their sureness. `view` has the data (reports.mjs:363); `go` never asks for it.
- `brief` has no notion of a lead: `who` only filters Next step and What to type (sessions.mjs:63; flow.mjs:66-84).
- MM3-0058 (gate fail, consensus STRONG): go does not return agents not owned by the caller (q8 0.02) and shows running agents "no" (route q11 top "partly", p 0.51).

## 7. Same every time in `go` (fixed text)

| Text | where |
|---|---|
| "<name>: session brief", the section headings (Next step, Blocked, Where we stopped, Open tasks, Active decisions, What to type) | sessions.mjs:42-63 |
| "  and N more (ldgr ready)", "  nothing", "  none", "  no work recorded yet" | sessions.mjs:46,50,53,56 |
| "New work, or a goal to reach" and "Something every later agent should know" lines | flow.mjs:79-82 (added to every What to type) |
| "ldgr go" / "ldgr ready" wording in every next: | flow.mjs:88 goOf |
| Module section titles: "Running now", "Check in", "Spend:", "Lesson patterns:", "Goals" | runs.mjs:81; reports.mjs:352; spend.mjs:246; knowledge.mjs:78; standards.mjs:593 |

## 8. Callers that break if go's text changes

| Caller | What it matches |
|---|---|
| test/modules.test.mjs:280-300 | "Next step", "Blocked", "handoff by", "- T2 [ready]", "D1", line count <= 45 |
| test/finish.test.mjs:194-282 | "Next step" wording, "What to type" split, "Spend:" line |
| test/moves.test.mjs:8-33 | splits on "What to type", verb extraction from the bullets |
| test/flow.test.mjs:30,50,70-112 | help verbs; "ldgr go" in next:; "What to type" and "You take T1" |
| test/console-join.test.mjs:137-140 | "Where we stopped" and "handoff by ana" |
| test/built.test.mjs:40 | "T1: First" from go |
| test/commands.test.mjs:154 | go in the BARE list |
| test/guard.test.mjs:120 | "ldgr go --who ana" as a command |
| test/harness/play.mjs, test/harness/faults.mjs, test/console.test.mjs, test/review*.test.mjs, test/wrong.test.mjs, test/types.test.mjs, test/standards.test.mjs | matched "go" or "ldgr go" in grep; not opened |
| console/pages/how.js:10,28; console/lib.js | the text "ldgr go" in example screens |
| console/pages/overview.js:76; console/app.js:46 | read reports.agents (view, not go text) |
| docs/commands.md, docs/reference.md, docs/how-ldgr-works.md, docs/index.html, dev/words.mjs | describe go or ready output |
| core/flow.mjs:94,102; reports.mjs:117,233,237,329; standards.mjs:269,533 | goOf wording inside other next: lines |

## 9. What would have to change (plan input, not done)

| Change | Where | Note |
|---|---|---|
| Pass `who` as a lead flag, or treat a named lead as one | sessions.mjs:90-93, 39 | a lead sees all agents, a worker sees its own |
| Add a "Running now" block built from agentsNow without the caller filter | reports.mjs `go` hook (350-353) | reuses agentsNow states; keep the 45-line cap |
| Show state word and step for each agent | agentsNow fields in reports.mjs:211-219 | fields exist already |
| Separate Stuck (blocked/silent/ended) from Blocked | sessions.mjs:45-46 | MM3-0059 suggests a type label |
| Add a "Hand out next" block from ready() | sessions.mjs, engine.mjs:661 | ready() exists |
| Update every test in section 8 in the same change | test/ | do not edit tests to match; add failing tests first (AGENTS.md rule 3) |

## 10. Not checked

- No command was run; nothing in dist/ or examples/ was touched.
- adapters/claude-code.mjs and the body of `hear` (reports.mjs:122-200): how pid, tokens and busy get into now.json.
- core/agents.mjs (what agents are told about go), the body of test/reports.test.mjs, and the console render path.
- MM3-0059 came back SPLIT (escalate true); its filter and heading questions are trustworthy, its label verdict is one run only.
