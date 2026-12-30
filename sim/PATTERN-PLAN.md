# The pattern language: reviewed, made smaller, and how to test it (29 December 2026)

Plan only. Nothing is built and nothing in LDGR was changed. Answers `ASK-3.md`; the concept reviewed is `PATTERNS.md`.
Marks: **(C)** checked today, in the code, by running it or in an official document; **(E)** estimate; **(A)** assumption. `+` is a call that does not exist yet.

## Recommendation

1. The idea is right, and most of the machine is already there. Today's contract took a `patterns/` folder with no code change: it fingerprinted every file, asked for the owner's signature, refused a file that was not YAML, and stopped all writing when a released file was edited (C: ran it).
2. Three kinds, not five: **teams** (who works together), **skills** (how one task is done well), **workers** (what it runs on). A tool is the card's own check. A workflow is a skill's steps, or a wave.
3. Eleven fields and four step words: read, share, tell, do. Grade and Repeat are never written in a file: they follow every task, and the engine already enforces them.
4. No registry file and no new command. The registry is the released contract. One new flag, `--team`, on `brief` and `start`.
5. Fix the simulation first. It tests the right order only, and 40% of its tokens were its own reading (`CHECK.md`).

## 1. Is the concept right?

**What holds:** the model kept out of the pattern; files that are words, never code; a check before use; a record for each pattern; solo as the default.

**Already there (C):** versions, a fingerprint for each file and a release only the owner can sign (`core/store.mjs:216, 263`, `core/engine.mjs:181`, ran it); `--skill` on a task and a wave, printed by `brief`, any word taken (`bin/ldgr.mjs:75-81`, `core/engine.mjs:263, 749`); a module's files put into a draft (`core/setup.mjs:108`); a record counted at the first verdict (`modules/standards.mjs:420`); model and tokens on `done`, filled in by the adapter (`bin/ldgr.mjs:89`, `modules/reports.mjs:284`); a helper told from its session (`adapters/claude-code.mjs:27`).

| In the concept | Now | Why |
|---|---|---|
| `tools/` | Cut | A fourth way to name a check. A card has `--rerun`, which LDGR runs at `done` (C: `modules/recheck.mjs:163`), and `--validator`, which takes any word as its receipt (C: `core/engine.mjs:314`, ran it). "Tool" already means what an area is built on (C: `modules/standards.mjs:53`). With it cut, no pattern file can run a command |
| `workflows/` | Cut | Steps lived in four places: card, skill, agents file, workflow. The `fix-bug` example is one task with two steps: a skill. Tasks in order are a wave with `--needs`. Bring it back when one set of tasks has been typed three times |
| `agents/` | `teams/` | "Agents" is already `AGENTS.md`, `core/agents.mjs` and every `--who`. Solo is a team of one |
| `kind`, `id`, `version` | Cut | The folder is the kind; the file name is the id, as for capabilities (C: `core/store.mjs:286`). The contract is the version: a release line holds every file's fingerprint (C: `core/store.mjs:263`) |
| `purpose`, `done_when`, `program`, `share_limits`, worker `effort` | Cut | `use_when` is the purpose. The card's `--accept` says done. The file name is the program, the adapter's own word (C: `modules/reports.mjs:156`). Limits in words cannot be checked |
| Flow keys: a role or a verb | Every step is `role: word what` | One shape to write and check |
| Grade and learn in each flow | Not in files | The same two lines every time. The engine refuses a grade from whoever worked the task (C: `core/engine.mjs:321`) |
| Six agents patterns | Three files: solo, captain, pod | Ladder is the hand-out rule, like Router. Scout and relay fit the four words; add them when lessons ask |
| "Settle shared questions" as a step | Not a step | What the captain settles is in what it shares. What it cannot settle, a crew member asks with `block` |
| A built registry; states someone sets | The released contract; state by count | Section 3 |

**Words that clash.** "Pattern" is already a lesson's tag and a console page (C: `core/flow.mjs:28`, `console/pages/lessons.js:26`). `DESIGN.md` shows that flag as `--tag`; do it (`+`: refused today, C). And "worker" here means the program, so whoever does a task is "the agent".

**Three jobs, call by call.** All typed today in a throwaway project, except the `+` calls.

| Job | Calls, in order | What LDGR does not see today |
|---|---|---|
| Fix a bug alone | `task … --skill fix --rerun "<check>"` · `ready` · `brief T1` · `start T1` · `step T1 1` · `done T1 --evidence test:<file>` · another agent: `verdict T1` · `lesson` | Whether `fix` is a skill: any word is taken, and `brief` printed `no-such-skill` (C). What grading cost: `verdict` takes no `--tokens` (C) |
| Wave, captain and crew | lead: `wave`, `task` ×3 · `ready` · captain: `+ brief W1 --team captain` · share · each crew: `brief T2` · `+ start T2 --team captain` · `step` · `done` · another agent: `verdict` ×3 · `lesson` · `ceremony --closes W1` | That it was a team (C: `--team` refused). The captain's read: it holds no task, so its tokens land nowhere; with the spend module on, `cost --usd 0 --wave W1 --tokens n` records them but says nothing was paid (C). Whether the share worked: fresh and cached tokens are added as one (C: `adapters/claude-code.mjs:42`) |
| Decide with a pod | `task "Recon: money" --recon money` · holder: `start T2` · members: `note T2 "…"` · holder: `decision "why" --pick <tool> --area money --from T2 --evidence url:<page>` · `done T2` · an outside agent: `verdict T2` · owner: `decision "yes" --approves money` | Who was in the pod: a member wrote a note, then graded the task, and it passed (C: ran it twice; a note is not counted as work, `core/engine.mjs:468`). A second opinion: one verdict settles it |
| The same wave, no fork | `ready` says captain does not fit, use solo · lead writes what it settled: `decision`, or `lesson --scope <area>` · each agent: `brief`, `start`, `done` · `verdict` | Which program or model an agent runs on, unless it types `done --model`: there is one adapter, Claude Code (C: `modules/reports.mjs:15`). Elsewhere LDGR can advise at `ready`; it cannot refuse |

Every step maps to a call except `share`. LDGR can see a share only by its effect: cached tokens on the crew's first turn, once the three kinds are counted apart (round 3).

## 2. The language, on one page

`.ledger/contract/<version>/patterns/` holds three folders. The file name is the id. At most 30 lines a file.

| Kind | Field | Allowed | Who uses it |
|---|---|---|---|
| team, skill | `use_when`, `not_when` | one sentence, 90 characters | the lead chooses; LDGR prints `use_when` in the registry line |
| team | `needs` | `tasks`: 2 or more; `share`: `fork`, `prefix` | LDGR, at `ready` and `start` |
| team | `otherwise` | a team; there when `needs` is | LDGR: the fallback |
| team | `roles` | 1 to 3. `model`: light, standard, strong, top, same. `effort`: low, medium, high, same. `count`: 3 or 2-5 | the lead launches; LDGR prints the model |
| team | `flow` | 1 to 8 steps, each `role: word what` | LDGR turns each into the exact call; an agent reads its own |
| skill | `steps` | 1 to 4 outcomes, 60 characters, as on a card (C: `core/engine.mjs:23`) | LDGR copies them to a card that types none; the agent |
| skill | `proof` | one sentence | the agent cites it; the grader runs it |
| worker | `share` | `fork`, `prefix`, `none` | LDGR, against `needs.share` |
| worker | `share_minutes` | 1 to 1440 | the lead: start the crew inside it |
| worker | `models` | one name each for light, standard, strong, top | LDGR and the lead |

LDGR records the model it sees, never the effort: the adapter does not report it (C: `adapters/claude-code.mjs:45`). Effort stays because the lead needs it.

| Step | Call | Loop |
|---|---|---|
| `read wave`, `read task` | `+ brief W1`, `brief T1` | Learn |
| `share <role>` | none: the worker forks, or reuses an opening | Do |
| `tell task` | `note T1 "…"` | Do |
| `do task` | `start`, `step`, `done`; `block` to ask | Do |
| always, not written | another agent: `verdict`; after a fail, `postmortem` | Grade |
| always, not written | `lesson` | Repeat |

```yaml
# patterns/teams/captain.yaml
use_when: 2 or more ready tasks in one wave need the same large read
not_when: tasks touch the same files, or a lighter model passes them here
needs: {tasks: 2, share: [fork, prefix]}
otherwise: solo
roles:
  captain: {model: strong, effort: high}
  crew: {model: same, effort: same, count: 2-5}
flow:
  - captain: read wave
  - captain: share crew
  - crew: read task
  - crew: do task
```

```yaml
# patterns/skills/fix.yaml
use_when: something that worked is broken
not_when: it never worked; use build
steps:
  - a check that fails because of the fault
  - the fault repaired, and that check passes
  - every other check still passes
proof: the failing check, kept as a test the grader can run
```

```yaml
# patterns/workers/claude-code.yaml
share: fork
share_minutes: 5
models: {light: haiku, standard: sonnet, strong: opus, top: fable}
```

**The five checks.** `+ ldgr draft` prints every problem; `ldgr release` refuses. I wrote them as a throwaway sketch on the real YAML reader and engine: eight good files pass, the three above among them, and each bad file gave this message (C).

| Check | Exact rule | Bad file | Message |
|---|---|---|---|
| 1 Shape | YAML holding one map; only its kind's fields; every value from the table; 30 lines | `rolez:` for `roles:` | `patterns/teams/captain.yaml line 5: unknown field "rolez"` then `fix: a team has: use_when, not_when, roles, flow, needs, otherwise` |
| 2 Links | every role, step word and `otherwise` names something that is there; the first role cannot say `same`; a flow that shares has `needs.share` | `otherwise: sollo` | `line 4: no team "sollo"` then `fix: teams here: captain, pod, solo` |
| 3 Sense | the last step is `do task`; a role reads, or is shared with, before it tells or does; no role without a step; `otherwise` ends at a team that needs nothing | crew does before anyone reads | `line 9: crew is to do before reading, or being shared with` then `fix: put - crew: read task first` |
| 4 Trial run | the flow, as ledger lines, played through LDGR's own engine in memory: once to a pass, once with a fail, its reason and a second try (C: `core/engine.mjs:599`) | a step after the work is done | `line 11: played to a pass, the ledger refused it: bad-transition: …` |
| 5 Difference | no two teams with the same needs, roles and flow; no two skills with the same steps | `skipper.yaml`, a copy | `line 1: it is a copy of captain: the same needs, roles and flow` |

Check 5 is the weakest: it stops exact copies only; a near copy is caught by its record. "Every ledger call exists" needs no check: a file names words, and LDGR holds the one table of calls.

## 3. The registry

- **Built:** it is not. LDGR reads the newest released contract on every command (C: `core/store.mjs:277`), and would read `patterns/` with it.
- **Entry:** `ldgr draft` opens a version (C). Anyone writes a file. `+ ldgr draft` again lists its problems. The owner runs `ldgr release --by <who>` and signs (C). A new optional module, `patterns`, puts LDGR's own files in the draft, as journey does (C: `modules/journey.mjs:64`, `core/setup.mjs:108`).
- **Match:** a skill by the word on the card. A team by its `needs` only: enough ready tasks in one wave, and a worker file whose `share` is in the list. LDGR never reads the sentences.
- **One line:** id, the version it last changed in, state, `use_when`, record. About 38 tokens (E, 4 characters a token):
  `captain  v1.1  trial 1 of 3  2 or more ready tasks in one wave need the same large read · 1 judged, 1 first time, 21,400 tokens a pass (solo 30,100)`
- **`+ ready`** adds the skill and its record to each task, and two lines for each team that fits. About 16 tokens a task and 45 a team (E); about 5 a task today (C).
  `team  captain fits T4, T5 on claude-code · trial, 1 of 3 judged · start the crew within 5 minutes`
  `      captain: ldgr brief W2 --team captain      crew: ldgr brief T4 --team captain`
- **`+ brief T4 --team captain`** adds the role's own steps as calls, and the skill's proof. About 67 tokens (E) on a brief of about 330 (C). Never a whole file; all eight files are about 430 tokens.
  `team     captain (v1.1), you are crew: opus, high effort`
  `         1. ldgr start T4 --who <you> --team captain`
  `         2. ldgr step T4 1 --who <you>, then ldgr done T4 --who <you> --evidence test:<file>`
- **`+ standards`** lists every pattern, one line each, under the practices. No new command.
- **Version with a task:** a skill's steps are copied onto the card, so the card is the version. `+ start … --team captain` stores the team and the contract version in force. A release while T2 is in hand changes nothing for T2.
- **Trial, active, retired:** no field, no command. Trial: judged on fewer than 3 tasks, LDGR's own three (C: `core/engine.mjs:69`). Active: 3 or more. Retired: gone from the newest release; `+ start --team` then refuses and names the version, and the old record stays. When an active team stops beating solo on the same skill, `go` tells the owner. Nothing retires by itself.
- **Record:** counted at the first verdict, as practices are (C: `modules/standards.mjs:395, 420`): judged, passed first time, and tokens a pass once round 3 is in. No `--team` means solo, so every task so far is already solo's record.

**New `+` lines for `CALLS.md`** (the lead adds them):

```
+ ldgr draft                                    -> every problem in the open version: file, line, fix
+ ldgr release, with a bad pattern file         -> refused, with the same lines
+ task … --skill nosuch                         -> warned: no skill nosuch; skills here: build, fix
+ task … --skill fix, with no --step            -> the skill's steps are on the card
+ ldgr ready                                    -> a skill and record for each task; two lines for each team that fits
+ ldgr brief W1 --team captain                  -> the wave once, and the captain's steps as calls
+ ldgr brief T4 --team captain                  -> adds the crew's steps as calls, and the proof
+ ldgr start T4 --who a7 --team captain         -> stored with the contract version; "counted as solo" when the needs are not met
+ start … --team, unknown or retired            -> refused, naming the teams here
+ a note on a task                              -> its writer cannot grade that task
+ ldgr standards                                -> each pattern on one line, with its record
+ lesson "…" --tag rounding                     -> the same as --pattern, which is still read
+ verdict … --tokens n --model m; cost --wave W1 --tokens n   -> the whole cost, with no --usd
```

## 4. What works across providers

Asked for during the review: ways to use context better than sending an agent off to read. From official documents read today; links at the end. Nothing here was measured.

| Technique | Claude | OpenAI, Codex | Gemini | Own GPU (vLLM) | Used by |
|---|---|---|---|---|---|
| Write it once in the ledger; each agent reads a short brief | works | works | works | works | every team. A brief is about 330 tokens here (C) |
| Fork a live context | Claude Code: a fork gets the same system prompt, tools, model and history, and its first request reads the parent's cache. Same model only. A fork cannot fork (C) | `codex fork` copies a saved session. How a helper inherits history: the page does not say (C) | not looked up | no | captain |
| Reuse an opening | Exact match from the start; a cache for each model; 5 minutes or 1 hour; a read costs 0.025 to 0.1 of input by model, a write 1.25 or 2. Calls sent together miss until the first answer starts (C) | Automatic from 1,024 tokens; lasts 5 to 10 idle minutes, an hour at most, or up to 24 hours if asked; cached input up to 95% off; no promise of a hit (C) | Automatic from 2,048 or 4,096 tokens, with "no guaranteed retention window or cost savings"; or a stored cache with a set life (C) | Prefix caching reuses the work for a shared opening. It saves time, not a bill (C) | captain by `prefix` |
| A fresh helper that hands back a short finding | Claude Code: a helper starts with a fresh context (C) | Codex helpers return summaries (C) | not looked up | a second call | scout |
| A bare decision call: no project context, your own system prompt, no tools, one turn, a fixed answer shape | Claude Code: `--bare`, `--system-prompt`, `--tools ""`, `--max-turns 1`, `--json-schema`, `--model` (each flag C; together not run). Bare mode needs an API key, not the plan's login, and runs no hooks, so LDGR's adapter cannot see it; its JSON answer reports the cost | not looked up | not looked up | one plain call | the hand-out pick, a yes or no, a grade against one rule |
| Send it to the cheapest model that has passed | Input prices run 1 : 20 : 40 : 80, Haiku to Fable. Haiku costs five times more for a prompt over 100,000 tokens, so a scout reads in pieces (C) | Three model sizes; effort is set for each helper (C) | not looked up | your own | the hand-out rule |
| Keep the cache alive | Choose the model at the start: a switch reads everything again. With an API key or a plan, a change of effort keeps the cache on current models. Sessions run side by side in the same folder can read each other's opening (C) | not looked up | not looked up | same server (A) | every team |
| Batch | Half price, not interactive (C) | Half price, done within 24 hours (C) | not looked up | no | grading many finished tasks; never work in hand |
| Resume, do not restart | A resumed helper reads the cache its first run warmed (C) | `previous_response_id` carries the context, but earlier input is billed again (C) | not looked up | no | relay |

Two corrections to `PATTERNS.md` and `DESIGN.md`: with an API key or a plan, effort is no longer a limit on sharing for current Claude models, and a cached read is no longer "about a tenth" on three of the four.

## 5. The simulation

**Every move, from every state.** New `moves.mjs`, with its table in `MOVES.md`, hashed into `FROZEN.txt` before the first run. Ten states (ready, waiting, in hand, asked, answered, done, failed, failed with its reason, passed, dropped) by ten moves (start, step, done, block, note, drop, verdict pass, verdict fail, postmortem, answer) by three actors (the holder, another agent, the owner): about 300 cells (E). Each cell says `ok`, `warned <rule>` or `refused <rule>`, written from `AGENTS.md` and `CALLS.md` before anything runs. Where LDGR differs is a finding; the table is never changed to match. Each state is reached from a clean project by the shortest commands, as `gaps.mjs` does (C: `sim/gaps.mjs:10`).

**The test's own reading stays out.** In `lib.mjs` every command is typed by an agent's session or by `test`, and `calls.jsonl` says which. Only agents' reading is counted. A check reads `ldgr view` or the ledger's lines, never a screen. Then a new baseline, `baseline-2`. The old one is kept and honestly marked: its rows still compare, its tokens do not, and `compare.mjs` says "rows only" between the two.

**Patterns.** New `patterns.mjs`, with `patterns/good/` and `patterns/bad/`:

- Files: each bad file gets its exact message from `draft` and is refused by `release`; the good ones are released.
- Each team on each worker, against this table. Refused: an unknown team, a retired one.

| | claude-code (fork) | codex (prefix) | local (none) |
|---|---|---|---|
| solo, pod | works | works | works |
| captain | works | works | falls back to solo |

- A mixed team: a crew member that is not a helper of the captain's session is counted as solo, and told so. The script sends what Claude Code's hooks send (A: as `test/reports.test.mjs` does).
- A crew member dying: it starts T3, `clock.mjs` moves the clock 31 minutes, another agent takes T3. Captain's record gets one task, and the lost tokens.
- A changed version: v1.2 is released while T2 is in hand. T2 is scored to v1.1, the next start to v1.2.
- A retired pattern: v1.3 has no captain. `+ start --team captain` is refused; its record is still listed.

**Each `+` line, a check that fails today.** New `plus.mjs`, shaped like `gaps.mjs`: one check for each of the 16 `+` lines in `CALLS.md` and the 13 above, printing `NOT YET` or `built`. Today all 29 should say `NOT YET`; I typed eight by hand and they do (C: `--touches`, `--team`, `--tag`, `brief W1`, `verdict --tokens`, a second `start` on work in hand, a `start` after a fail with no reason, a note-writer's grade). A `+` that says `built` today is a wrong mark.

**What scripts cannot prove:** that a model follows its part of a brief; that a fork's first turn is read from the cache; that a skill file raises first-time passes; that a light model passes.
**The smallest real run:** one wave of three small tasks that share one read of about 30,000 tokens, on Sonnet, once solo and once as captain with three crew, graded by Haiku. Count first-time passes, and fresh, cached and written tokens for every role. About 3 dollars a pair, about 15 for five pairs (E, list prices; could be three times off). It needs round 3. Not run.

**Keep:** `run.mjs`, `map.mjs`, `PROJECTS.md`, `faults.mjs`, `gaps.mjs`. **Change:** `lib.mjs`, `compare.mjs`, `FROZEN.txt`, `README.md`. **Add:** `moves.mjs`, `MOVES.md`, `plus.mjs`, `patterns.mjs`, `patterns/`. **Remove:** `sim.mjs`, `full.txt`, `cli.txt`, `BRIEF.md` once `moves.mjs` runs, since it replaces them; `PATTERNS.md` once the files ship.

## 6. The order of work

| # | Round | Proves | Files | Risk |
|---|---|---|---|---|
| 0 | The simulation: the moves table, test reading apart, `plus.mjs`, a new baseline | Where the rules stand from every state; the true token count; every `+` fails today | `sim/` only | A wrong cell: an agent that did not write the table checks it |
| 1 | The language is read and checked: the `patterns` module; checks 1, 2, 3, 5 at `draft` and `release`; ship solo, captain, pod, fix, build, claude-code | A bad file cannot enter; a good one is fingerprinted and signed | `modules/patterns.mjs` (new), `modules/index.mjs`, `core/store.mjs`, `core/setup.mjs`, `template/contract-v1.0/patterns/` | A release that passed before is refused: only `patterns/` is checked |
| 2 | Skills on the card: an unknown skill warns, steps are copied, `proof` in `brief`, a record by skill and model in `ready` and `standards` | The solo loop has a record; the hand-out rule has figures | `modules/patterns.mjs`, `bin/ldgr.mjs` | Old ledgers hold free words: warn only, never on replay |
| 3 | The whole cost: fresh, cached and written apart; `+ verdict --tokens`; a wave's tokens with no `--usd` (`DESIGN.md`, change 1) | A share can be seen | `adapters/claude-code.mjs`, `modules/reports.mjs`, `modules/spend.mjs`, `bin/ldgr.mjs` | The transcript's format changes: it then reads "unknown" |
| 4 | Teams: `+ --team`, `+ brief W1`, the team lines in `ready`, a note-writer cannot grade, check 4 | Captain and pod are in the ledger; fallback, version and retirement work | `modules/patterns.mjs`, `bin/ldgr.mjs`, `core/engine.mjs`, `core/flow.mjs` | An honest grader who left a note is refused: the refusal says why |
| 5 | The real run, with the owner's yes | Whether captain beats solo | none | Money; a small sample |

Rounds 1 and 2 need none of `DESIGN.md`'s other changes (one holder, repeats, `--touches`). Those go on beside them, and `plus.mjs` watches each.

**Cut:** `tools/` and `workflows/`; eight fields; ladder as a file; scout and relay for now; a registry file; states that someone sets; a flag to name the worker; an adapter for each worker until one is used; `needs.touches`, which waits for `--touches` and is a sentence in `not_when` until then.

**Chosen with nobody to ask, each cheap to undo:** `teams` for `agents`; every pattern enters by the owner's signed release, where `PATTERNS.md` proposed that agents may add a trial alone (loosening later is easy, taking it back is not); the lesson flag shown as `--tag`; three effort words; 30 lines a file.

## Questions for the owner

1. Three kinds, with `tools` and `workflows` cut and `agents` called `teams`: yes?
2. May an agent put a pattern on trial without your signature? I chose no.
3. May about 15 dollars be spent on the one real run? Without it the captain's saving stays unproven.

## Not checked

- Only `test/kit.test.mjs` was run: 8 of 8 pass with this file in place. No other test, console page or model. The sketch of the checks was about 190 lines outside the repo, and is removed; it is not LDGR code.
- No saving in this file is measured. The 300 cells are not written. Whether `checkDraft` takes a module's checks cleanly, and what reading `patterns/` on every command costs in time.
- Gemini's command line: forks, helpers, batch. OpenAI's fixed answer shape. Whether a stored Gemini cache belongs to one model: its page did not say.
- Codex: how a helper inherits its parent's history, and whether a copied session shares a cache.
- vLLM: whether prefix caching is on by default, and that it holds only within one server (A).
- Whether a Claude Code fork takes its parent's effort; whether a hook tells a fork from a fresh helper.
- The bare decision call was not run. `test/reports.test.mjs` was not read through.
- How Foundation's signing will fit, as in `DESIGN.md`.

## Sources

- Claude Code, subagents and forks: https://code.claude.com/docs/en/sub-agents
- Claude Code, prompt caching: https://code.claude.com/docs/en/prompt-caching
- Claude Code, command line and bare mode: https://code.claude.com/docs/en/cli-reference and https://code.claude.com/docs/en/headless
- Claude API, prompt caching and prices: https://platform.claude.com/docs/en/build-with-claude/prompt-caching and https://platform.claude.com/docs/en/about-claude/pricing
- OpenAI, prompt caching, conversation state, batch: https://developers.openai.com/api/docs/guides/prompt-caching, https://developers.openai.com/api/docs/guides/conversation-state, https://developers.openai.com/api/docs/guides/batch
- Codex, helpers and `codex fork`: https://learn.chatgpt.com/docs/agent-configuration/subagents and https://learn.chatgpt.com/docs/developer-commands (where developers.openai.com/codex now sends its readers)
- Gemini, caching: https://aistudio.google.com/docs/caching (where ai.google.dev/gemini-api/docs/caching now sends its readers)
- vLLM, automatic prefix caching: https://docs.vllm.ai/en/latest/features/automatic_prefix_caching.html
