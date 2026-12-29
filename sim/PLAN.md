# The plan: the ledger as the working memory (29 December 2026)

Plan only. Nothing is built and no other file was changed. Answers `BUILD.md`. Marks: **(C)** checked today in the code or by running it, **(E)** estimate, **(A)** assumption. Tokens are characters / 4.

**In short.** Five waves: clean ground, `go` by level, honest rules, trouble shown early, patterns. The loop and the eight commands stay; no command is added for agents. Every new refusal is judged when a line is written, never when a ledger is read back. One god function is split first, `check` in `core/engine.mjs`; the rest are left. Today 500 of 500 tests pass on the source, and `gaps.mjs` says 8 of 8 gaps are still there (C).

## 1. The three `go` screens

The level is what was typed, never guessed. A screen is filled in order of urgency up to its limit, then says `and N more`, so the limit holds however large the project. The same project (5 tasks, 3 agents) reads today as 493 tokens with no name and 433 with one (C).

| Level | Typed | Holds | Drawn (E) | Limit |
|---|---|---|---|---|
| Lead | `ldgr go` | the goal, this wave's counts, what needs the owner, who is running, who is stuck, what to grade, what to hand out, what is loose | 170 | 400 |
| Worker | `ldgr go --who ana` | its own package and step, and the four lines it may type; with nothing in hand, what it can take or grade | 154; idle 53 | 250 |
| Planner | `ldgr go all`; `ldgr go W2` for one wave, the captain's shared read | goals, what it is built on, practices by ID, waves, decisions, lesson tags, every open task | 197 | 1,200 |

```
tip-page · safe to clear: no, 1 loose
Goal   G1 Bills split to the cent: not measured, target 0 of 200
Wave   W1 Split: 0 of 5 passed · 1 in hand · 1 asks · 1 to grade · 2 ready
Needs the owner
  T2 ben asks (decision): Round half up or to even?
Running
  ana  T1 Split a bill · step 1 of 2 · sure high · last word 4 min
To grade
  T3 Show each share (cy did it): ldgr brief T3
Hand out next
  T4 Share by link: ldgr brief T4
Loose
  T1 ana: 9 min since its last word, no note: ldgr note T1 "what is done, what is next"
```

```
ana · safe to clear: no, T1 has no note since step 1
T1 Split a bill · wave W1 · moves G1 Bills split to the cent
  in hand · step 2 of 2: make it pass · last word 4 min ago
Next
  step closed:  ldgr step T1 2 --who ana --sure <high|medium|low>
  it works:     ldgr done T1 --who ana --evidence test:<file>
  a choice that touches a goal, the stack or another package: ldgr block T1 "the exact question" --who ana --type <...>
  any other choice, or stopping: ldgr note T1 "what you chose, what is next" --who ana
```

**Safe to clear** is the first line of every screen. Loose means: work in hand whose holder's last line is not a note and is older than the silence limit; a question with no answer; work done with no grade. What was never written cannot be listed, and agents are told so.

**The two open choices,** each cheap to undo. *Stop and ask:* a choice that touches a goal, the stack or another package's files is a `block`; any other is one `note`, and the lead sees the newest note beside the agent. *Taking quiet work:* at once after the holder's own note or handoff on it; else after 30 minutes with no line from the holder (one number in the contract's rules); else the owner's `exception`.

## 2. The work packages

A captain reads the shared pack, then forks the crew. Each package has one result, its own files and its own new test file. An old test file has one owner in a wave. The captain alone changes `sim/CALLS.md`, `test/calls.test.mjs`, `modules/index.mjs`, `package.json`, `dist/` and the finished example, where each new module must be switched on by the example's own script or `test/kit.test.mjs` goes red (C). The crew use the source, never the built file.

**Models.** Sonnet builds. Sonnet at high effort: 0g, 2a, 2b, 2f. Haiku is enough for 0a, 0f, 1d. Fable grades every package, never having built it.

**A wave is done when** `npm run check` is green, the old ledger reads the same (0f), only the expected cells of the moves table changed (0d), and the captain has moved that wave's `+` lines in the menu.

**The shared pack,** 18,000 to 27,000 tokens a wave (E). Always: `AGENTS.md`, this file, `CALLS.md`, `core/flow.mjs`, `test/helpers.mjs`, and `core/hooks.mjs` once 0c is in: about 12,000. Then the wave's own read. Wave 0: `research/lint.md`, `research/hooks.md`, `PATTERN-PLAN.md` section 5 (6,000). Wave 1: `modules/sessions.mjs`, the reading half of `modules/reports.mjs`, `research/go.md` (8,000). Wave 2: the rules half of `core/engine.mjs`, the writer in `core/store.mjs`, `research/rules.md`, `MOVES.md` (15,000). Wave 3: `modules/reports.mjs`, `modules/knowledge.mjs` (7,500). Wave 4: `PATTERN-PLAN.md` sections 1 to 3, the contract part of `core/store.mjs` (6,500). Beyond it a crew member reads only its own files.

### Wave 0: clean ground. All steps; behaviour does not change.
Order: 0a alone; then 0b 0c 0d 0e 0f side by side; then 0g.

| # | Result | Files it alone changes | Fails first, and done when | Risk |
|---|---|---|---|---|
| 0a | A linter, and its ten breaks fixed | `package.json`, `eslint.config.mjs` (new), one line in `test/harness/check.mjs`, the ten lines `research/lint.md` names | `npm run lint` is red on the ten, then 0 errors. Size and complexity are counted and may only fall. No line is reflowed | A fix changes behaviour: only unused names go |
| 0b | The menu as a test | `test/calls.test.mjs` (new) | Every unmarked line of `CALLS.md`, typed in order, works; every `+` line gives today's answer, so it goes red when built | A line marked working is not: reported |
| 0c | The hooks named and the rings guarded | `core/hooks.mjs` (new: names and comments, no logic), `test/rings.test.mjs` (new) | Red on an empty table, green when all 43 hooks are named. Refuses a new import across a ring, and an adapter missing a member | The wrong-way edges of today are listed, not moved |
| 0d | Every move from every state: 10 states, 10 moves, 3 actors | `sim/moves.mjs`, `sim/MOVES.md`, `sim/FROZEN.txt` | The table is written from this plan first, and Fable checks it before the first run. A cell that differs today is a fault wave 2 owns | A wrong cell: the table is never changed to match |
| 0e | The test's own reading out of the count; a new baseline | `sim/lib.mjs`, `sim/run.mjs`, `sim/compare.mjs`, `sim/README.md` | `calls.jsonl` says who typed each call | Low |
| 0f | An old ledger kept: one of each move wave 2 will refuse, written by today's build | `test/fixtures/old/`, `test/old.test.mjs` (both new) | Green now and after every package: `ldgr check` passes, `ldgr view` equals the saved one | Must be made before any rule changes |
| 0g | `check` split: one small function for each kind of line | `core/engine.mjs` only; no test file | Section 3 | A rule moves by accident: four proofs |

### Wave 1: `go`, by level. Learn: a cleared agent carries on, reading only what its wave needs.
Order: 1a and 1b side by side; then 1c and 1d.

| # | Result | Files | Fails first, and done when | Risk |
|---|---|---|---|---|
| 1a | The three screens, filled to a limit; the three fixed lines only when nothing is open | `modules/sessions.mjs`, `core/flow.mjs`, the `go` hook in `knowledge`, `runs`, `spend`, `standards`; `test/go.test.mjs` (new); the old `go` tests of section 5 | Each level under its limit at 5, 50 and 500 tasks, 3 and 30 agents | A lead whose session sets `LDGR_WHO` gets the worker screen: each screen names its level |
| 1b | Who is running and what is loose; each item says its kind | `modules/reports.mjs`; `test/running.test.mjs` (new) | Today a lead sees no working agent (C) | With no adapter only ledger lines are known: said on the screen |
| 1c | The clear test | `test/clear.test.mjs` (new), `test/harness/play.mjs` | In the five practice projects an agent is cleared after every command; the next knows its name, types `go`, then only what is printed. Same end; reading after a clear under the worker limit plus one brief | Built by an agent that did not build 1a |
| 1d | What agents are told: the levels, stop and ask, a note before stopping | `core/agents.mjs`, `docs/commands.md` | A test for those three sentences | Words only |

### Wave 2: honest. Do, Grade: the ledger cannot say what is not so.
Order: 2a then 2b, beside 2d, 2e, 2f; then 2c.

| # | Result | Files | Fails first, and done when | Risk |
|---|---|---|---|---|
| 2a | One holder. A `start` on work in hand is refused, saying who has it and when it frees; `step`, `done` and `drop` by anyone else are refused; work that waits for a grade is graded, not dropped; failed work is not dropped by whoever worked it | `core/engine.mjs`, `core/flow.mjs`; `test/hold.test.mjs` (new); `wrong`, `review`, `moves` tests | Gaps K4a, K4b; the take-over cells of 0d | An honest take-over waits 30 minutes: the refusal names the three ways through |
| 2b | Order. No restart after a fail until its reason is written; no start before what it needs has passed, and a dropped need no longer holds it; no wave closed with work open; whoever wrote a note on a task does not grade it | `core/engine.mjs` after 2a; `test/order.test.mjs` (new); `test/scenarios.mjs` | Gaps K1, K3, K5, K7 | "Solved in place, reason after" can no longer be written; old ledgers with it still read |
| 2c | A repeat counts once: the same task, wave, decision, goal, lesson or handoff typed again answers `already recorded as T1`, writes nothing, exits 0 | `core/engine.mjs`, `bin/ldgr.mjs` (3 lines), `knowledge`, `sessions`, `standards` after 2f; `test/once.test.mjs` (new) | Ten commands typed twice write ten lines. A cost or a run typed twice stays two | Two tasks meant to share a title: the answer names the first |
| 2d | Proof that names a file must exist: `test:` and `file:` only. A command, commit or address is taken as said | `core/store.mjs` (the writer: the engine reads no file), `test/helpers.mjs`; `test/proof.test.mjs` (new); the set-ups in `test/harness/` and `sim/` that cite proofs | First the test projects get the files their proofs name, suite still green. Then the rule, red on `test:no/such/file` | The widest change to tests: section 5 |
| 2e | A question is never erased, and the owner's answer wins: a `start` on an unanswered question is refused; a signed answer replaces an agent's; agents read `T4 waits for the owner` | `modules/reports.mjs`; `test/answer.test.mjs` (new) | Gap K2; the owner is refused today (C) | With no owner key nobody can overrule: the refusal says to set one |
| 2f | Only dependent work waits: a task waits when its own area lacks research, or it needs the recon | `modules/standards.mjs`; `test/waits.test.mjs` (new); `parts`, `pool`, `review-2`, `review-3` tests, with 2a's two drop fixtures | A task in another area of a paused wave starts | The gate, `go`, the brief and the console read one function: all four tested |

### Wave 3: trouble shown early. Learn, Repeat: seen in `go` and on the console's first page.
Order: 3a, 3c, 3e side by side; then 3b; then 3d.

| Sign | LDGR can see | LDGR cannot |
|---|---|---|
| Going dark | no line from the holder; with an adapter, no tool call, or the program ended with no note | a busy agent with no adapter looks dead |
| Deciding alone | a step closed `--sure low` with no question after; a decision written mid-task; many tool calls and no note | a choice nobody wrote down |
| Drifting | no step closed for 30 minutes; steps out of order; with an adapter, a file changed outside the card | whether the work serves the goal: only the grade says |
| Claiming done | a proof file that is not there; steps still open; a rerun that fails; done and not graded for an hour | a proof that exists and proves nothing |
| In isolation | in hand with nothing since `start`; with an adapter, tool calls rising and no line | anything between two lines, with no adapter |
| Repeating | failed twice the same way; two fails with one cause in a wave; a fail where the brief held a lesson with that tag | a mistake that passes its grade |

| # | Result | Files | Fails first, and done when | Risk |
|---|---|---|---|---|
| 3a | The signs the ledger alone shows, as attention items that lead with the sign's name | `modules/watch.mjs`, `test/watch.test.mjs` (both new) | One project for each sign: no item today | Noise: each sign has one number in the rules file |
| 3b | The signs a program shows | `modules/reports.mjs`, `adapters/claude-code.mjs`; `test/signs.test.mjs` (new) | A stand-in program's events. Needs 3c | The program's format changes: the sign goes silent, never wrong |
| 3c | The card names its files: `task … --touches a.mjs,b.mjs`, shown in the brief; a `start` that overlaps work in hand warns | `bin/ldgr.mjs`, `core/engine.mjs`; `test/touches.test.mjs` (new) | The flag is refused today (C, by reading) | A stale list: it warns, never refuses |
| 3d | The console's first page shows each sign | `console/pages/overview.js` only if one does not show; `test/console-signs.test.mjs` (new) | Seen in a browser, light and dark, with a picture. The page prints an item's kind already (C) | The design: nothing new is drawn |
| 3e | Lessons that helped come first: a lesson shown in a brief is scored at the task's first grade, as practices are | `modules/knowledge.mjs`; `test/lessons.test.mjs` (new) | Today the newest three win (C) | Few grades mislead: show the counts |

### Wave 4: patterns and extending. Optional and last: off, nothing is read and nothing changes.
Order: 4a and 4b side by side; then 4c; then 4d; then 4e.

| # | Result | Files | Fails first, and done when | Risk |
|---|---|---|---|---|
| 4a | The dry run, `ldgr try W1`: the real engine in memory, a stand-in agent, nothing written. It prints each call, what each agent reads, a planted fail and an agent gone quiet | `modules/tryout.mjs`, `test/try.test.mjs` (both new) | The ledger's bytes are the same after; the play ends in a pass | It shows the rules, not what a model would do: it says so |
| 4b | Five kinds read and checked: teams, skills, workers, tools, workflows. A bad file gets its line and its fix at `draft`, and is refused at `release` | `modules/patterns.mjs` (new), two hooks in `core/store.mjs` (about 12 lines), `template/contract-v1.0/patterns/`; `test/patterns.test.mjs`, `test/patterns/` | Each bad file, its exact message. Shipped: solo, captain, pod; fix, build; claude-code; one tool; one workflow | Only `patterns/` is checked, so an old release still passes |
| 4c | Skills and tools on the card: an unknown skill warns; a card with no steps takes the skill's; a tool is one named check, run where `--rerun` runs today; a skill is scored at the first grade and shown in `ready` | `modules/patterns.mjs`, `modules/recheck.mjs`; `test/skills.test.mjs` (new) | A skill is read only by the brief of a task that names it | Old ledgers hold free words: warn only |
| 4d | Workflows and teams: a workflow files its tasks in a fixed order held by `--needs`, which 2b made a refusal, so nothing skips a step; `start --team captain` stores the team and the contract version | `modules/patterns.mjs`; `test/teams.test.mjs` (new) | A later step's `start` is refused; a retired team is refused by name | A workflow nobody needs: ship one |
| 4e | The guide, and the pages that describe `go` | `docs/extend.md` (new), `console/pages/how.js`, one row in `AGENTS.md` | Every example in the guide is typed by a test | A long guide: one page |

## 3. God functions

**Split, before the rules that live in it:** `check` in `core/engine.mjs` (204 lines; complexity 176 by the lint run, not rerun). It becomes a table with one function for each kind of line. Wave 2 changes the rules of at least six kinds. Sameness is proven four ways: the 500 tests pass with no test file touched; every ledger at hand (the example, the kept simulation projects, 0f) gives the same state, as JSON, under the old engine taken from git and the new; the moves table gives the same cells; a simulation run compares equal to the new baseline.

**Rewritten in its own package:** `brief` in `modules/sessions.mjs` becomes the three screens (1a).

**Left:** `commit` in the engine, a flat list of assignments; `main` and `writeLine` in `bin/ldgr.mjs`, where all five waves add under ten lines; `check`, `commit` and `next` in `modules/standards.mjs`, since 2f changes one function beside them; `init`, `hear`, the console's drawing functions. The 650 long lines are not reflowed. The lint counts stop any of these growing.

## 4. Hooks, and the guide

Three rings. **The core** (`core/`, `bin/`): LDGR only. **Hooks:** a module or an adapter, one file each. **Patterns:** files in the contract, anyone, no code. The edges are named in `core/hooks.mjs` and held by `test/rings.test.mjs`:

- **A module's 43 hooks** (C for the 27 the core calls as `m.<name>?.`; the rest from `research/hooks.md`). Lines and rules: `kinds dayOne rules advice init check commit assignId`. The owner: `needsOwner approvalForms`. Commands: `verbs extend hooked written`. What comes next: `next stepped used moves lacks filed step`. Screens: `go brief failed toAnswer stage attention`. Order and waiting: `rank holds waits heldTo answered`. The console: `view task wave places`. Setup: `id on busy opening seeds files agentHooks`. New: `go` is told the level; `loose`; a contract folder a module reads; a module's check of its own draft files.
- **An adapter's six members:** `id callMs hooks read usage reply`.
- **The store:** the only writer of the ledger and the only reader of the contract.
- **Listed, not moved:** `core/store.mjs` imports the module list; `core/agents.mjs` and `core/setup.mjs` name Claude Code; `knowledge` imports from `standards`; `reports` imports its adapter.

**The guide,** `docs/extend.md`, by "I want to…", one worked example each: give agents our way to do a kind of task (a skill); run a wave as captain and crew (a team); say which model is light or strong here (a worker); name a check such tasks must pass (a tool); hold recon before build before review (a workflow); see it play before paying for agents (`ldgr try`); change a number such as the silence limit (the rules file, in a new version); add a command, a rule or a section (a module); support another agent program (an adapter); change the core (you do not: what it holds, and why).

## 5. How each part is proven

- **The menu test** (0b): every working line of `CALLS.md` works after every wave; each `+` flips once.
- **The clear test** (1c): cleared after every command, same end, bounded reading. Free.
- **The moves table** (0d): about 300 cells, written before running. Wave 2 may change only the cells it names.
- **Old ledgers** (0f, and the older-project check already in `npm run check`): in the engine a new refusal sits behind `!replay && !l.imported`; a module's check of another module's kind is skipped on replay already (C); the proof check lives in the writer.
- **The real-agent test, not run:** Haiku types the five practice projects (`npm run check -- --haiku`, about 10 cents by its own note), then again with a clear after every task: 20 to 40 cents (E, could be three times off). Captain against solo, about 3 dollars a pair (E), waits for whole-cost counting, which is cut below.

**Old tests that assert today's behaviour** (C for the lines named, by grep and reading). Any other that goes red when a rule lands is reported with its reason, never changed in silence.

| Test | Says today | Will say | Why the change is honest |
|---|---|---|---|
| `wrong.test.mjs:74-86`, `review.test.mjs:412` | a second `start` takes work in hand; a `done` by another only warns | both refused | `BUILD.md` 2: one holder |
| `moves.test.mjs:66, 82` | `go` offers "take T1 over" while ana holds it | offered once it is free | a printed line must work when typed |
| `parts.test.mjs:146`, `pool.test.mjs:52` | a nameless agent drops ana's work | ana drops it | the fixture only: the tests are about what a drop strikes |
| `scenarios.mjs` 7 and 8 | a fail is retried and passed, the reason written after | the retry is refused | `BUILD.md` 2: a restart never skips a reason |
| `modules.test.mjs:282-299`, `finish.test.mjs:194-282`, `moves.test.mjs:8-33`, `flow.test.mjs:70-112`, `console-join.test.mjs:137-140`, `built.test.mjs:40` | the headings of the one screen | the same facts, on the level that carries each | the screen is replaced; no fact is dropped, and the hand-back says where each went |
| the "is paused" tests in `parts`, `pool`, `review-2`, `review-3`, `review-4` | a whole wave waits | the same where the task draws the wave's areas; a task in another area starts | `BUILD.md` 2 |
| about 200 proofs in 30 test files (`test:a`, `file:n`) | a proof naming no file is accepted | the helper writes those files; no assertion changes | the fixtures were untrue, and the rule now says so |

## 6. Cut, chosen, asked

**Cut from the brief, and why.** Reflowing long lines and splitting six more functions: no coming work lives in them. `go --since`, briefs by ID, each rule stored once (`IMPROVE.md` 2 to 4): the limits do the job with no new flag. Names given by LDGR: with no adapter a name is still a typed word. The whole cost in three kinds of token, and the record by model in `ready`: needed only to prove that a team saves; do it before the paid run. Matching a team to how a worker shares, and falling back to solo: LDGR records and scores a team, the lead chooses it. The owner's yes before any work starts: Foundation's. `plus.mjs`: it is the menu test. Moving the wrong-way imports: listed and guarded. Gap K6, a grade under a second name: a name is not proven, so it stays a known limit.

**Chosen with nobody to ask, each cheap to undo.** The level by what is typed, not a flag: the command line reads a module verb's flag as taking a value (C). A choice is a `note`. Thirty minutes. A repeat exits 0. A wave whose tasks were all dropped may still be closed. Missing proof is refused at once, not warned first. `brief W1` in `CALLS.md` becomes `go W1`. A tool file names a command, and LDGR runs it only where the recheck module runs `--rerun` today. The signs and the dry run are each a module, so each can be switched off.

**Questions for the owner.**
1. Quiet work may be taken after the holder's note, or 30 minutes of silence, or your exception. The right rule, and the right number?
2. Missing proof is refused from the first day, which turns about 200 test proofs into real files. Or warn for one release first?
3. May up to one dollar be spent on Haiku for the real clear test, once wave 1 is graded?

**Not checked.** The lint counts (no linter is installed). `npm run check`, the built file, any console page, `faults.mjs`. The list of old tests comes from grep and reading, not from running with the rules changed. Whether the example holds the files its tests cite. The linter's settings format: the builder looks it up. `PATTERN-PLAN.md`'s own checked claims about the contract folder. Every token count for a new screen is of a drawn screen, not a built one.

## Lead's amendments (29 December 2026). These win over the text above. The owner has said yes to the plan and to wave 0
1. **Quiet work.** An agent known to be running is never taken over, only flagged. Known to have ended, or its holder left a note or handoff to pass it on: free at once. LDGR cannot tell: free after 30 minutes. The owner's exception always works.
2. **Wave 0 code quality.** ESLint: its recommended rules plus limits on function size and complexity. Fix the 10 real faults. Record today's oversized functions with ESLint's own suppressions, so new ones fail and old ones may only shrink. One job for each function and file, plain names, no dead code; comments say why, not what. Look up current ESLint and Node documents first.
3. **Speed.** Measure before and after: `ldgr go` took a median of 49 ms on a new project (25 runs, built file, Node 22). No command gets more than 10% slower. No new package for users. Node's compile cache gave 44 ms: not worth it now.
4. **Before any claim that a team saves money,** the whole cost is counted (cut from this build).
5. **After each wave** the owner sees the result before the next one starts.
