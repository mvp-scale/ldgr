# Every move, from every state

What LDGR **should** answer once `PLAN.md` is built (its amendments win), for ten states, ten moves and three actors: 300 cells. Written from `AGENTS.md`, `CALLS.md` and the plan before `moves.mjs` was first run. `node sim/moves.mjs` types every cell and compares. A cell that differs is a finding: **the table is never changed to match LDGR.**

A cell is `ok`, `warned <rule>` or `refused <rule>`. `ok` means exit 0 with no warning, including "already recorded".

## The states, each reached from a clean project by the shortest commands

The project is `init --yes` with the owner's key set and the proof file every `--evidence` names. The task under test is T1 (T2 for waiting), with one step, `build it`, never closed on the way to a state.

| state | reached by |
|---|---|
| ready | T1 filed |
| waiting | T1 filed; T2 filed with `--needs T1`; the move is on T2 |
| in hand | ana starts it |
| asked | ana starts it and asks a `decision` question |
| answered | as asked, and cy answers |
| done | ana starts it and says done |
| failed | as done, and cy grades it fail |
| failed with its reason | as failed, and cy writes the postmortem, `retry` |
| passed | as done, and cy grades it pass |
| dropped | ana starts it and drops it |

No time passes and nothing on the way is a note, so LDGR cannot tell whether ana is still there and the 30 minutes have not run.

## The actors

- **holder** is ana: she holds or did the work. In ready and waiting nobody holds the task; ana is simply the agent about to take it, so her cells there equal ben's.
- **another** is ben, who has typed nothing about the task. cy, who answers and grades on the way to a state, is never an actor, so no actor's cell is a repeat.
- **owner** is the owner at their own terminal, `--who owner`, signing if asked.

## Rule names

In use today: `bad-transition`, `needs-unmet`, `steps-unfinished`, `self-verdict`, `bad-answer`, `nothing-to-explain`, `not-owner` (today only a warning). Proposed here, for refusals not yet built: `unanswered` (start on an open question), `unexplained` (start after a fail with no reason). `moves.mjs` counts a different answer as a fault; the same answer under another rule name it only lists.

## Choices: the plan does not settle these

The checker should look at each.

- **C1** The holder typing `start` again on its own work in hand: `ok`. Nothing changes hands, and a cleared agent may type the line it was given.
- **C2** The owner is "anyone else" (2a) for work ana holds: the owner's plain `start`, `step`, `done`, `block` and `drop` are refused. The owner's way past is `exception`, which is not one of these moves.
- **C3** `block` by one who does not hold the work: refused. 2a names `step`, `done` and `drop`; a question from someone else would stop the holder's work just the same.
- **C4** A task with a question, answered or not, is still ana's: only ana takes it up again or drops it.
- **C5** `step`, `done` and `block` while a task waits on a question, answered or not: refused. `start` comes first.
- **C6** `done` with a step still open: `warned steps-unfinished`. The plan makes no refusal of it.
- **C7** `block` on failed work whose reason is written: `ok` for anyone. It is free to take, and `core/flow.mjs` says to ask the owner when the same fail comes twice.
- **C8** `drop` of failed work by ana stays refused after the reason is written: she worked it (2a). ben and the owner may.
- **C9** `postmortem` where nothing failed, or where the reason is already written: `warned nothing-to-explain`. The plan names no change here, and a cell the plan does not name keeps today's answer. A postmortem by someone else, in other words, is not a repeat.
- **C10** `note` is `ok` in every state, passed and dropped too: it claims nothing.
- **C11** `step`, `done` and `verdict` on work that is not in that stage are `bad-transition` for every actor, ahead of who holds it.
- **C12** The owner may take free work and grade done work like any agent.
- **C13** `block` on work nobody has started, or on failed work before its reason is written: refused, as today.
- **C14** The one who asked may not answer the question, as today: the answer is someone else's.
- **C15** Any agent may drop ready or waiting work, as today: nobody holds it.

**Not here: how a hold ends.** Taking over quiet work (after a handoff, after 30 minutes, by the owner's `exception`) needs a clock and is tested in `test/hold.test.mjs` with wave 2. This table alone would pass a hold that never frees.

## The table

### start

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | ok | ok | ok | loop, C12 |
| waiting | refused needs-unmet | refused needs-unmet | refused needs-unmet | 2b |
| in hand | ok | refused not-owner | refused not-owner | 2a, C1, C2 |
| asked | refused unanswered | refused unanswered | refused unanswered | 2e |
| answered | ok | refused not-owner | refused not-owner | amendment 1, C2, C4 |
| done | refused bad-transition | refused bad-transition | refused bad-transition | graded next |
| failed | refused unexplained | refused unexplained | refused unexplained | 2b |
| failed with its reason | ok | ok | ok | CALLS: anyone may take it |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | passed stays passed |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | dropped is over |

### step

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-transition | refused bad-transition | refused bad-transition | not started |
| waiting | refused bad-transition | refused bad-transition | refused bad-transition | not started |
| in hand | ok | refused not-owner | refused not-owner | 2a, C2 |
| asked | refused bad-transition | refused bad-transition | refused bad-transition | C5 |
| answered | refused bad-transition | refused bad-transition | refused bad-transition | C5 |
| done | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| failed | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| failed with its reason | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | C11 |

### done

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-transition | refused bad-transition | refused bad-transition | not started |
| waiting | refused bad-transition | refused bad-transition | refused bad-transition | not started |
| in hand | warned steps-unfinished | refused not-owner | refused not-owner | 2a, C2, C6 |
| asked | refused bad-transition | refused bad-transition | refused bad-transition | C5 |
| answered | refused bad-transition | refused bad-transition | refused bad-transition | C5 |
| done | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| failed | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| failed with its reason | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | C11 |

### block

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-transition | refused bad-transition | refused bad-transition | a question comes from work in hand |
| waiting | refused bad-transition | refused bad-transition | refused bad-transition | the same |
| in hand | ok | refused not-owner | refused not-owner | CALLS, C2, C3 |
| asked | refused bad-transition | refused bad-transition | refused bad-transition | one question at a time |
| answered | refused bad-transition | refused bad-transition | refused bad-transition | C5 |
| done | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| failed | refused bad-transition | refused bad-transition | refused bad-transition | the reason comes first |
| failed with its reason | ok | ok | ok | C7 |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | C11 |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | C11 |

### note

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | ok | ok | ok | C10 |
| waiting | ok | ok | ok | C10 |
| in hand | ok | ok | ok | CALLS: others add notes |
| asked | ok | ok | ok | C10 |
| answered | ok | ok | ok | C10 |
| done | ok | ok | ok | C10 |
| failed | ok | ok | ok | C10 |
| failed with its reason | ok | ok | ok | C10 |
| passed | ok | ok | ok | C10 |
| dropped | ok | ok | ok | C10 |

### drop

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | ok | ok | ok | nobody holds it |
| waiting | ok | ok | ok | nobody holds it |
| in hand | ok | refused not-owner | refused not-owner | 2a, C2 |
| asked | ok | refused not-owner | refused not-owner | 2a, C2, C4 |
| answered | ok | refused not-owner | refused not-owner | 2a, C2, C4 |
| done | refused bad-transition | refused bad-transition | refused bad-transition | 2a: graded, not dropped |
| failed | refused bad-transition | ok | ok | 2a |
| failed with its reason | refused bad-transition | ok | ok | 2a, C8 |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | passed stays passed |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | dropped is over |

### verdict pass

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-transition | refused bad-transition | refused bad-transition | nothing to grade |
| waiting | refused bad-transition | refused bad-transition | refused bad-transition | nothing to grade |
| in hand | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| asked | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| answered | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| done | refused self-verdict | ok | ok | CALLS: a different agent, C12 |
| failed | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| failed with its reason | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | dropped is over |

### verdict fail

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-transition | refused bad-transition | refused bad-transition | nothing to grade |
| waiting | refused bad-transition | refused bad-transition | refused bad-transition | nothing to grade |
| in hand | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| asked | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| answered | refused bad-transition | refused bad-transition | refused bad-transition | not done |
| done | refused self-verdict | ok | ok | CALLS: a different agent, C12 |
| failed | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| failed with its reason | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| passed | refused bad-transition | refused bad-transition | refused bad-transition | graded already |
| dropped | refused bad-transition | refused bad-transition | refused bad-transition | dropped is over |

### postmortem

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| waiting | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| in hand | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| asked | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| answered | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| done | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| failed | ok | ok | ok | 2b: the reason is written |
| failed with its reason | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| passed | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |
| dropped | warned nothing-to-explain | warned nothing-to-explain | warned nothing-to-explain | C9 |

### answer

| state | holder | another | owner | from |
|---|---|---|---|---|
| ready | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| waiting | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| in hand | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| asked | refused bad-answer | ok | ok | who asked does not answer |
| answered | refused bad-answer | refused bad-answer | ok | 2e: the owner's answer wins |
| done | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| failed | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| failed with its reason | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| passed | refused bad-answer | refused bad-answer | refused bad-answer | no question |
| dropped | refused bad-answer | refused bad-answer | refused bad-answer | no question |
