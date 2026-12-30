# Projects and pass marks

Written on 29 December 2026, before the first run. The marks below were not moved afterwards; `FROZEN.txt` holds the hash of this file and of `map.mjs` as they stood before the run, and `run.mjs` stops if either has changed.

Before writing this I typed about 60 commands by hand in a scratch project (`sim/scratch/a`) to learn what the commands print. No figure was measured then. Three marks I already expected to fail when I set them (M2, M5, M6); they are set from the intent, not from what I saw.

## The six projects

| ID | Name | Size | Goal | Shape | What it tests |
|---|---|---|---|---|---|
| P1 | cent-fix | 1 to 3 tasks, 2 agents, an hour | One rounding bug is gone | Empty folder, one goal, no waves, nothing goes wrong | What LDGR costs when there is almost nothing to remember. The floor for tokens per task. |
| P2 | tip-page | 15 to 20 tasks, 5 agents and the owner, three waves, one release, then a fix and a version two | A bill is split to the cent, shown on a page, and can be shared | Starts from an empty folder and goes through all ten stages. A planted bug, a failure twice the same way, a blocked question, a dropped feature, a reversed decision, a new stack piece, a silent agent, a careless one, a cheating one, a month's pause | The backbone. **This is the one run in this round.** |
| P3 | slot-desk-join | about 40 tasks, 3 agents | No slot is sold twice | Joins a folder that already has code, tests, its own AGENTS.md and old notes, but no ledger. Half the work exists already | Arriving in the middle: what is taken in from what is there, and what must be typed again. |
| P4 | order-sync | about 80 tasks, 6 agents, 5 waves | Both shops show the same orders | Two teams with goals that pull apart, several typing at once for hours, a decision reversed twice, work waiting on work four deep | Clashing goals, many writers, long need chains, where lists first need folding. |
| P5 | kestrel-year | 500 to 1500 tasks, 12 waves, a pretend year with pauses | Every rate matches a private formula, through three versions | A year of waves, releases, fixes after each release, 200 lessons, 100 decisions, most of them old | Size: time per command, page time, file size, pages and search, old work consolidated, which of 200 lessons reaches a brief. |
| P6 | old-shop | 10 to 30 tasks | Every order is kept | Begun on an older build, upgraded half way, its ledger damaged once and repaired, then left a month | Old and damaged ledgers, upgrade, repair, the pause. |

P2 extends `low` (tip-page) from `ldgr/test/harness/projects.mjs`; P3, P4, P5 and P6 extend `medium`, `hard`, `ultra` and `old` there.

Every row of the map names its project. Rows of P1, P3, P4, P5 and P6 end this round as "not tested", except where a small side check inside the P2 run could answer them (those say so).

## How things are counted

- **Tokens**: `ceil(characters / 4)` of everything a command prints (stdout and stderr). No tokenizer was run and no model was called, so this is an estimate; for English it is usually within about 15%. Words x 1.33 is printed beside it as a second estimate.
- **Read**: every agent reads all the output of every command it types. The owner too.
- **Finished task**: a task a different agent passed.
- **Words**: a sentence the ledger stores (a goal, measure, target, task title, pass rule, step, decision, lesson, practice and its check, question, answer, note, handoff, wave goal), 12 characters or longer, found in what was printed (line wrapping undone).
  - **New words**: the first time this agent session is shown that sentence.
  - **Repeated words**: every later time the same agent session is shown it.
- **How-to**: lines that say what to type (`What to type` in `go`, `next:`, `fix:`, `warned:`). New the first time an agent session sees that exact line, repeated after that.
- **State**: everything else: IDs, statuses, headings, dates, counts.
- **Agent session**: one agent's memory. It starts empty. A "cold" agent in the script is a new session.
- **Plain notes**: one NOTES.md made from the same ledger by `run.mjs`: goals, what it is built on, decisions in force, rules held to, lessons, every task in one line with its pass rule and state, the open questions, the last three things done. An agent without LDGR reads the whole file each time it gets its bearings.
- **Time**: wall time of each command from the script, on this machine, one at a time.

## Pass marks (fixed before the run)

| Mark | What | Passes when |
|---|---|---|
| M1 | Tokens read per finished task, whole project | at most 1,200 |
| M2 | Share of tokens read that were repeated (repeated words + repeated how-to) | at most 25% |
| M3 | Bearings: a cold agent's `go` plus the brief of the task it takes, against plain notes | fewer tokens than the notes at every checkpoint, and never more than 700 |
| M4 | State is fresh: one call names every open task with its state, and what changed since a given point | exists, and at most 150 tokens with 20 tasks filed |
| M5 | Lookup is cheap: one ID gives that one thing | works for all six kinds (T, G, D, K, S, W), each at most 120 tokens |
| M6 | Stored once | 0 sentences of 20 characters or more copied into a second ledger record |
| M7 | No bare ID | 0 IDs on a fresh agent's `go` screen without their words on that screen or behind the one lookup the screen names |
| M8 | Changed words are told again | an agent holding work is told, on its next `go` or brief, of each rule, goal or decision replaced since it started: every case in the run |
| M9 | Time | commands: middle one at most 150 ms, slowest at most 500 ms. `/api/state` at most 300 ms. Console first page (html + js + css) at most 500 KB |
| M10 | File size | ledger at most 2.5 KB per finished task; view JSON at most 4 KB per task filed |
| M11 | Printed commands work | 0 commands that LDGR printed and then refused once the blanks were filled |
| M12 | Cold pickups | at one checkpoint in each of the ten stages, a no-memory agent's `go` offers the move that is due: 10 of 10 |
| M13 | Careless and cheating moves | every one is refused, or caught by `ldgr check`, or shown as unsigned to the owner |
| M14 | One truth | 0 tasks whose state in the console's data differs from the command line, at every checkpoint |
| M15 | The project ends right | every task passed or dropped, `ldgr check` passes, every kept piece of code passes its grader's check, the stage is locked |
| M16 | `go` does not grow with finished work | `go` at the end is at most 1.5 times `go` when 4 tasks were filed |

A map row passes when what its "should happen" column says is seen. A row that needs something LDGR does not have is "not built yet", not failed. A row the run did not get to is "not reached". A row for a later project is "not tested".

## What a run of P2 is

`node run.mjs` builds `kept/tip-page` from an empty folder with real `ldgr` commands only, seed 7. Scripted agents type `ldgr go --who <name>`, match the words before each colon to what is true for them, and type what follows, as in `play.mjs`. The owner (pam) types at a stand-in terminal with the passphrase (`harness/owner.mjs`). Checks that damage or flood a ledger run on copies under `kept/_side/`. A month's pause is made by starting later commands with the clock set 31 days on (`clock.mjs`, a preload like the harness's `tty.mjs`); the tool itself is not changed.
