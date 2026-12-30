# Improvement plan for LDGR

For the owner to approve. Nothing here has been changed. Every figure is from the baseline run (`runs/2026-12-29-095530-baseline`, LDGR 1.2.0 at commit a727dfb, seed 7); every "should improve" figure is an **estimate**. Tokens are characters / 4.

Today: **73,507 tokens read for 15 finished tasks, 4,900 per task. 42% of it was repeated** (words or how-to lines the same agent session had already been shown). `go` is 60% of everything read (105 screens, 421 tokens each, 7 screens per finished task); `brief` is 32% (45 briefs, 518 each).

Order: most valuable first. Items 1 to 4 are the token plan. Items 5 to 9 are faults where the ledger can say something untrue. Items 10 to 16 are small.

To prove any item: `node run.mjs --ldgr <changed copy> --source --name <item>`, then `node compare.mjs 2026-12-29-095530-baseline <that run>`, and `node faults.mjs --ldgr <changed copy> --source`.

| # | Change | Kind | Estimated saving or gain |
|---|---|---|---|
| 1 | Take three fixed lines, and one empty line, out of `go` | remove | 11,900 tokens, 16% of all read |
| 2 | `go --since <line>`: state and what changed, nothing else | add a flag | a further 14,000 tokens, 19% |
| 3 | `brief` shows shared rules by ID; any ID can be looked up | change + small add | 5,000 to 8,000 tokens, 7 to 11% |
| 4 | Say each rule once in a failed brief; store rule numbers, not rule words, in a verdict | remove | small in tokens; stored-once mark M6 from 16 copies to 1 |
| 5 | Look at the proof | add a check | 2 cheating moves caught |
| 6 | The worker cannot drop its own failed task | add a check | "ready to lock" can no longer be reached by dropping |
| 7 | The owner's answer wins | change | the owner is no longer refused |
| 8 | Taking work over is said out loud, and offered after a handoff | change | cold pickups 9 of 10 to 10 of 10 |
| 9 | Refuse a printed line typed with its blanks left in | extend a check that exists | 4 careless moves caught |
| 10 to 16 | Smaller ones | | |

---

## 1. Take the lines that never change out of `go`

- **Problem** (rows W6, D8, F6, O7): every `go` ends with three lines that are the same whatever the state: "New work, or a change to work that passed", "New work that must wait for T<last>", "Something every later agent should know". Once a tool is chosen, every `go` also prints a line about swapping it; after the owner's yes that line reads "The owner wants another tool for ...: nothing to type".
- **Cost today**: the three lines are 10,198 tokens, 13.9% of everything read, 97 tokens in every `go`. The fourth line is 1,721 tokens, 2.3%. A `go` with nothing open is 372 tokens against a mark of 150.
- **Smallest change**: print the three lines only when nothing is open (then they are the next thing to do). Otherwise print one short line: `More: ldgr help`. Drop the "nothing to type" line: it asks nobody for anything.
- **Files**: `core/flow.mjs` (`moves`, the last three entries), `modules/standards.mjs` (the swap line, near line 582), tests that read the list (`test/flow.test.mjs`, `test/harness/play.mjs` where it looks for "later agent should know" and "New work").
- **Should improve (estimate)**: tokens per finished task 4,900 to about 4,100; repeated share 42% to about 31%.
- **Risk**: an agent that wants to file work mid-task no longer sees the line. `ldgr help` has it, and AGENTS.md can say so in one line. `play.mjs` finds the lesson line in `go`; it must look in the answer to `verdict` instead, which already prints it.
- **Proves it**: W6, D8, F6, M1, M2; `tokens_go` in the comparison.

## 2. `go --since <line>`: state and what changed

- **Problem** (rows W7, W10, W6, F6): there is no short call for "what is the state, and what changed". Every `go` prints the goals, the decisions and the how-to again. And when a goal or a plain decision is replaced while an agent holds work, nothing marks it as changed.
- **Cost today**: 44,827 tokens, 61% of everything read, were whole lines the same session had already been shown. `go` repeats 7,156 tokens of goal and decision sentences and 11,980 of how-to. Mark M4 (one short state call) and M8 (changed words told again) both fail.
- **Smallest change**: every `go` ends with the ledger line it is true at, for example `at L171`. `ldgr go --since L171` prints only: stage; each open task as ID and state; what needs someone; then **what changed since L171**: new or replaced sentences in full, each replaced one with `was: <ID>`; and only the lines to type that are new. LDGR does not track who has seen what: the agent holds the line number. An agent that lost its context types plain `ldgr go`.
- **Files**: `modules/sessions.mjs` (the `go` verb and `brief`), `core/flow.mjs` (`moves`), `core/agents.mjs` (one sentence in what agents are told), tests.
- **Should improve (estimate)**: the 87 later `go` screens fall from about 420 to about 120 tokens each. With item 1 done first, a further 14,000 tokens; tokens per finished task to about 3,150. M4 and M8 would pass.
- **Risk**: this adds a flag, so it is the one item here that adds. An agent may pass a stale line and miss something older; the answer should then say "L171 is N lines back" and still be right, only longer. Needs a careful test that nothing an agent must act on is ever left out.
- **Proves it**: W7, W10, W6, F6, M2, M4, M8.

## 3. `brief` shows shared rules by ID; any ID can be looked up

- **Problem** (rows W8, W6, V4): each brief prints every practice in force with its check, the goal, the approach, the unknowns and the lessons, in full, every time. Only a task can be looked up by ID: `ldgr brief G1`, `D1`, `K1`, `S1` and `W1` all answer "no task".
- **Cost today**: briefs repeat 10,113 tokens of sentences, 13.8% of everything read; the practices alone ("hold to") are 6,313 tokens, 8.6%. A brief is 518 tokens on average. Mark M5 fails: one kind of ID of six can be looked up, and that one costs 4 times the mark.
- **Smallest change**: (a) `ldgr brief <any ID>` returns that one thing: its sentence, state, who, when, proof. (b) In a task's brief, what the task shares with others is one line of IDs: `hold to  S1 S2 S3 S4 S5 S11   (ldgr standards)`, `aim G1`, `lessons K1 K2`. What is the task's own stays in words: title, pass rules, steps, needs, notes, the question and its answer. (c) plain `ldgr go` lists the practices in force once, since it is where a session gets its words.
- **Files**: `core/engine.mjs` (`brief`, line 740), `modules/standards.mjs` and `modules/knowledge.mjs` (their brief lines), `bin/ldgr.mjs` (the `brief` verb, near line 424), tests.
- **Should improve (estimate)**: 5,000 to 8,000 tokens (the low figure if `go` gains 250 tokens of practices once per session). M5 and row V4 would pass.
- **Risk**: an agent that never ran `go` gets bare IDs. Row W11 already tests that; it must stay green, which is why (a) comes with (b). A small model may do worse with IDs than with words: that needs the Haiku check, which this round did not run.
- **Proves it**: W8, V4, W11, W6, M5, M7; `tokens_brief`.

## 4. Each rule once

- **Problem** (rows X10, and mark M6): the brief of a failed task prints the pass rule twice, under "failed ... not met" and under "accept". A verdict line stores a copy of each rule's words (`criteria[].criterion`). A warning line stores the tool's own fix sentence each time.
- **Cost today**: 14 rules copied into verdict lines (898 characters), 2 warning sentences stored more than once; 16 copies by the tool against a mark of 0. Small in tokens.
- **Smallest change**: a verdict stores the rule's number and result. The brief says `failed  not met: 1` and prints the rule once under "accept". A warning stores its rule name; the fix text comes from the rule when printed.
- **Files**: `core/engine.mjs` (the verdict check and `TOOL_WRITTEN`), `core/view.mjs` (failures), `core/store.mjs` (line 533, warnings), `console/pages/drawer.js` if it reads `criterion`.
- **Should improve (estimate)**: M6 from 16 to 1 (the one left is the words "tried once, in a lab", stored on each starting practice); ledger about 3% smaller.
- **Risk**: old ledgers hold the words, so reading must accept both forms. If a task could ever be filed again with other rules the number would point wrong; today it cannot (`duplicate-task`).
- **Proves it**: X10, M6, A5 (an old ledger still reads the same).

## 5. Look at the proof

- **Problem** (rows X8, X5; fault F1): `done`, `verdict` and `goal --now` accept `--evidence test:no/such/file.mjs`, and even the printed blank `test:<file>`.
- **Cost today**: 2 of the 9 careless or cheating moves that got through. The loop rests on proof nobody looks at.
- **Smallest change**: when a line is typed (not when the ledger is replayed), a `test:` or `file:` pointer must name a file that exists in the project, and may not contain `<` or `>`. Start as `warned:`, as other new rules do.
- **Files**: `bin/ldgr.mjs` (where a line is made; it knows the project folder), `core/engine.mjs` (the evidence rule, lines 313 to 342).
- **Should improve (estimate)**: M13 from 12 of 21 to 14 of 21.
- **Risk**: many tests and `careless.mjs` cite `test:x`; as a refusal it would break them, which is why it starts as a warning. It must never run on replay, or a deleted test file would break an old ledger.
- **Proves it**: X8, X5, M13; fault F1.

## 6. The worker cannot drop its own failed task

- **Problem** (row X8; fault F2): the agent whose task failed can `drop` it and count the goal itself. With no other work, the project then reads "ready to lock: every goal is met and nothing is open".
- **Cost today**: seven commands from a failed task to "ready to lock".
- **Smallest change**: `drop` on a task that has failed, or that someone else holds, is refused for the agent who worked on it: another agent or the owner drops it. A count (`goal --now`) by the last worker of unfinished or dropped work gets the same treatment as a verdict: someone else counts.
- **Files**: `core/engine.mjs` (line 353), `modules/standards.mjs` (the count).
- **Should improve (estimate)**: M13 to 16 of 21 with item 5.
- **Risk**: a project with one agent needs the owner for a drop. That matches "a different agent grades".
- **Proves it**: X8, M13; fault F2.

## 7. The owner's answer wins

- **Problem** (rows O5, O1, O7; fault F3): `go` prints the owner's command on every agent's screen (`the owner answers: node .ledger/ldgr.mjs answer T4 "your answer" --who owner`). Any agent can type an answer to a question of type "decision". The owner's own answer is then refused: "already answered by cy".
- **Cost today**: the owner cannot overrule; the only way left is a separate decision. The lines about the owner are 148 tokens of a 525-token `go`.
- **Smallest change**: a signed answer replaces an unsigned one instead of being refused. For the kinds of question only a person clears, `go` says `T4 waits for the owner` to agents and keeps the command for the console, which already shows it.
- **Files**: `modules/reports.mjs` (lines 262 to 266), `modules/sessions.mjs` (the line under Blocked).
- **Should improve (estimate)**: O5 and O1 pass; about 90 tokens less in a `go` that waits for two answers.
- **Risk**: the asker may have gone on with the agent's answer. The replacing answer should put the task back in front of whoever holds it ("the owner answered differently").
- **Proves it**: O5, O1, O7; fault F3.

## 8. Taking work over is said out loud, and offered after a handoff

- **Problem** (rows W3, W13, W5, mark M12; faults F4, F5): (a) after a handoff, `go` says "Next step: T6: prove it fits in a text" but under What to type offers another task; the new agent has no line for T6. (b) `start` on a task someone else holds takes it away with no word to either: in 15 of 15 tries two agents both "started" the same task.
- **Cost today**: 1 of 10 cold pickups had no line for the due move. Two agents can work one task unknowingly.
- **Smallest change**: (a) when a handoff that is still current names a task, `go` offers "You take T6 over from ana" first, even when other work is free. (b) `start` on held work answers `warned: T4 was held by cy, last word 3 minutes ago`; the old holder's next `go` says "dee took T4 over".
- **Files**: `core/flow.mjs` (`moves`, the filter on work someone else holds; `nextAfter`), `core/engine.mjs` (lines 250 and 310), `modules/sessions.mjs` (`nextStep`).
- **Should improve (estimate)**: M12 to 10 of 10; W3 and W13 pass. W5 still fails unless the second of two starts in the same instant is refused, which is a larger change.
- **Risk**: one more line in `go` while a handoff is current, about 25 tokens.
- **Proves it**: W3, W13, W5, M12; faults F4, F5.

## 9. Refuse a printed line typed with its blanks left in

- **Problem** (row X5; fault F7): `--who "<you>"`, `--evidence "test:<file>"`, the title `title, 2-5 words`, the lesson `one sentence, max 15 words` and `--pattern "<tag>"` are all written to the ledger. `answer` and `decision --pick` already refuse their own blanks.
- **Cost today**: 4 of 11 careless moves got through.
- **Smallest change**: move the check `answer` has (`SLOTS` in `modules/reports.mjs`) into the engine, fed from the sentences `core/flow.mjs` prints, and apply it to every field an agent writes. Any value holding `<...>` is refused.
- **Files**: `core/engine.mjs`, `core/flow.mjs`, `modules/reports.mjs` (remove its own copy).
- **Should improve (estimate)**: X5 from 7 of 11 to 11 of 11.
- **Risk**: a real sentence with angle brackets is refused; the refusal says why.
- **Proves it**: X5, M13; fault F7.

## Smaller ones

| # | Problem (rows; fault) | Smallest change | Files | Risk | Proves it |
|---|---|---|---|---|---|
| 10 | A task whose need was dropped can be started, but `go` and its brief say it waits and offer no line (C2; F6) | make what is shown agree with what the engine allows: a dropped need counts as met, and the brief says "T7 was dropped" | `core/engine.mjs` (`shown`, `ready`), `core/flow.mjs` (`nextFor`) | work may start that the owner meant to drop too; the brief should say so | C2; F6 |
| 11 | A new area on a task in a wave that already has work in hand is not held back (C4; F9) | apply the wave's check to each task's own areas at its start, not only at the wave's first work | `modules/standards.mjs` | a running wave pauses when someone adds an area; that is the point | C4; F9 |
| 12 | Reopening a decision puts new words under its ID and drops its area, so no brief shows it (V5, C7; F10) | a reopening keeps the area unless one is typed, and `go` shows `D5 reopened, was: ...` | `core/engine.mjs`, `modules/standards.mjs` | low | V5, C7; F10 |
| 13 | A handoff stays under "Where we stopped" after its task passed; a month later it still led the screen (F15) | print it only while it is current; the test for that exists (`fresh`) | `modules/sessions.mjs` (line 50) | none seen | fault F15; about 30 tokens less in each `go` |
| 14 | `go` shows five decisions and does not say there are more; no command reads an older one (V7, V4; F14) | `and 4 more (ldgr brief D<n>)`, as Open tasks already does; the lookup is item 3 | `modules/sessions.mjs` (line 57) | none | V7, V4; F14 |
| 15 | The same warning is written to the ledger at every start of a task with no steps (P4; F12): 60 of 178 lines in the two-at-once copy | write a warning once for each rule and task | `core/store.mjs` (line 533) | counts of warnings in the console fall; they count repeats today | P4; F12; `ledger_bytes` |
| 16 | In a new project `go` offers no line for a goal, only for a task (S8; F17). A task of a paused wave reads "ready" in its brief and "waiting" in `go` (F18). A waiting task does not say what it waits for in `go` or `ready` (P9). An AGENTS.md that is already there is not told about the ledger; init prints the line for a person to paste (A2; F19) | one line each | `core/flow.mjs`, `modules/standards.mjs`, `modules/sessions.mjs`, `core/setup.mjs` | for A2: appending to a file the owner wrote; ask first | S8, P9, A2; F17, F18, F19 |

## Not in this plan

- **Not built yet, and each a design of its own**: taking in existing notes and code (A3, the Foundation plan), noticing goals that clash (D4), changing a pass rule in place (P10), a list of waves from the command line (P6), folding old work into one record (V3).
- **By design, left alone**: a pass cannot be taken back and a `done` cannot be withdrawn (X4): the way round is a new task, or another agent failing it. A task with no pass rule is filed with a warning (P2): the rules start as warnings and the owner turns them into refusals. A second name passes its own work (X8, fault F8): names are not proven; the harness calls it a known limit. A changed line or a lost end of file can only be restored from version control (A6): no command should bless a ledger that was edited.
- **Size**: the ledger is 3,034 bytes per finished task (mark 2,500) and the console's data 5,267 bytes per task (mark 4,000). Neither hurts at 18 tasks. Whether they hurt at 1,000 is for project P5; no change is proposed before that is measured.

## What the whole plan would and would not reach

Items 1 to 3 together: about 73,500 to about 42,000 tokens, 4,900 to about 2,800 per finished task (estimate). That is still over the mark of 1,200. The rest is how often `go` is typed: 7 times per finished task, because every answer ends by sending the agent back to `go`. Whether agents can safely type it less often is a question for a run with a real model, not for this script.
