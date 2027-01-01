# The random guided simulation

A design, with a trial behind it (31 Dec 2026, planner-1, T48). Nothing here is built in the repo yet. The trial is in `/tmp/ldgr-random` (`walk.mjs`, `cover.mjs`).

## What makes a simulation of LDGR good, and what ours had

| A good one | Ours so far |
|---|---|
| Finds what nobody wrote down: it draws moves, and judges by rules that hold in every state | `run.mjs`, `chain.mjs`, the rungs type one story each and check the rows their author foresaw. 28 of 29 failing grades (history.md) were states nobody listed |
| Is trusted only after it catches faults put in on purpose | never done. `sim.mjs` walks at random, but inside the engine, so no screen and no printed command is tried |
| Types the shipped file in its own home, and stops when it is not | `run.mjs` builds inside the repo: its `go` read this repo's ledger (row A1 of v3-ready) and its goals lack the owner's yes. 12 rows changed for those two reasons, not for LDGR's |
| Same seed, same run; a failure is cut to a few commands | seeds exist; nothing is cut down |
| Scripts and real agents go through one harness, so they compare | `real.mjs` and `rung-8.mjs` each have their own; 33 real commands are all we hold |
| Its odds come from real use, and the gap is a number | odds were guessed |

Strong and kept: every move from every state (`moves.mjs`), the chain's "found on a screen" check, the owner's stand-in terminal, the clock, `typed.mjs`, the Replay.

## The walk rides the map

The stations and lines are read from `console/callmap.js` (`STOPS`, `LINES`), a command's station from `callOf` in `sim/route.mjs`, the printed lines from the program itself. No second list of moves.

- **A move is a station.** One agent session, cleared first: `go --who <name>`, then, at a drawn rate, the brief, then one command. Sometimes it is not cleared and follows the answer's own `next:` line.
- **A flow is a route.** The next station is drawn among those the screen just printed for this agent (blanks filled, wrapped lines joined).
- **A mistake is a wrong turn:** a station the screen did not print (another's task, own work graded, a name in capitals, no proof, a step that is not there, a note with no task, a misspelt flag, the same command twice, a post-mortem before any fail, two starts at once, more work taken by one who holds some).
- **A scenario** says which lines are open (Plan, Research, Stop, Ask, Failed, Finish), how likely each branch is, who is there, and where it starts.
- Beside agents: the owner (answers, raises a budget, signs), the lead (files work, closes a wave), the clock (5 to 60 minutes pass), a cost line.

| Start | Made by (the same every time) | Matters |
|---|---|---|
| a. empty folder | `init`, then the Plan and Research lines are ridden too | 2nd |
| b. in flight, no LDGR | a script writes code, tests, 3 commits and notes that say what is done, half done and wanted | 1st: untested since 2.0 |
| c. mid-wave | the walk's own state after N steps of a fixed seed, copied; one holder silent for 45 minutes | free: every walk passes through it |
| d. just upgraded | a ledger made by the kept 2.0.0 build (`rung-4` has the way), then `upgrade` | 3rd |

Count four starts, not five: `inflight` types the same as `empty`, so the walk learns nothing more from it. Real joined projects are covered by `sim/inflight.mjs` and `test/starts.test.mjs`.

`examples/fixit` stays as it is: tests and the README lean on it. **(b) adapted well** when: every piece the notes call done is on record as passed, or as "to grade", and never offered as ready; no half-done piece is handed in without a start by someone; `init` changed no file it did not make; the first accepted `start` or `done` comes within 6 commands of the first `go`. Typed by hand on 3.0.0: `go` names NOTES.md and sends to `ldgr foundation`, which says how to file what works and what is half done; AGENTS.md is kept and the line to add is printed. It reads no test, commit or note itself: each finished piece costs four commands by two agents, and nothing stops an agent filing it as new work.

## The odds, from real use

| Draw | Trial | From |
|---|---|---|
| follows a printed line | 70% | real pilot 3: 32 of 33; this project's transcripts: about 80% taken (841 calls, tests mixed in) |
| reads the brief after `go` | 70% | pilot 3: 8 of 8 |
| a grade fails | 45% | `.ldgr/ledger.jsonl`: 33 of 71 |
| a cost line after a hand-in | 60% | ledger: 96 costs to 71 hand-ins |
| steps, notes, post-mortems per hand-in | to set | ledger: 1.7, 0.9, 0.45 |

`sim/odds.mjs` (new, small) rebuilds this table from `sim/runs/real-*/typed.json`, the kept `calls.jsonl`, the ledger and `typedIn` over this project's transcripts. `typed.mjs` must first also match a bare `ldgr <verb>`: it misses 194 such calls today.

## What must always hold, after every step

| | Check, computed | Trial |
|---|---|---|
| I0 | no crash text, an answer within 30 s | held |
| I1 | `view` says the chain is whole and counts the file's lines; `check` passes every 25 steps | held |
| I2 | the ledger only grows; a taken command writes its line; a read writes nothing; a refusal writes nothing but a warning | held |
| I3 | each task's state agrees in three places: the harness's own reading of the lines, `view` (and `/api/state` from one kept `serve`), `go all` | held, after 3 mistakes in my own reading |
| I4 | a line printed for this reader, with no "when", is accepted when typed | **2 true faults** |
| I5 | no verdict by a name that started or handed in that try, capitals and spaces ignored | held |
| I6 | cost lines = the board's tasks = each wave = the lead's `Spend:` | held |
| I7 | whoever holds work is shown it by `go --who` | held |
| I8 | two starts at once leave one holder and no lost line | held |
| I9 | from where the walk stops, agents, lead and owner who type only what their screens print finish every task | not proven: my trial had no lead |
| I10 | a wrong turn gets the answer `MOVES.md` gives for that cell | not built |

**Planted faults** keep the checks honest: `sim/planted/` holds one small patch for each check. Each must be caught within 2,000 steps or the check is too weak. Trial: grading own work allowed, caught by 1 seed of 2; a printed verdict line with a wrong flag, 2 of 2; costs under 20 cents left out, 0 of 2, then 2 of 2 once cost lines were drawn as often as real agents write them.

## With agents, the same harness

The session is one function, `(name, screen) -> commands`. Free: the draw above, about 5 steps a second for one process on a busy machine, 6 at once. With agents: `claude -p`, Haiku, low effort, told only its name and "type ldgr go", cleared each session (taken from `real.mjs`); the draw still picks who comes, the clock, the owner and where a session is cut. Pilot 3 cost $0.021 for 8 sessions. A run of 40 sessions: about $0.10, stopped at $0.50. Ten seeds: about $1, stopped at $5. The owner types it; the same ten seeds run free beside it.

## Kept so the Replay plays it

One folder a run, `sim/runs/random-<date>-<name>/`, in the chain's format: `results.json` (`checks`, `runs[].sessions[]` with `who`, `model`, `title`, `say`, `typed[]`) and `run-1/` with the ledger. `routeOf` then plays it as it plays the chain. To add: one name pattern and one row in `results.mjs`, one label in `sims.js`, a `broke` field on the session whose check failed (drawn as the red state, as `gap` is today), and the player opening at that scene. A batch keeps only its failing runs, cut down, and one sample. My trial's record cannot be played: it lacks titles, what LDGR said, tokens, line ids and the kept folder.

Live: `/dev/sims.json` is rebuilt from the files at each request, so writing `results.json` after every session and asking again every 2 seconds follows a run (about 10 lines in `sims.js`). Worth it with agents (a session takes 15 seconds). A free run is over in a minute: play it afterwards.

## Coverage and alignment, as numbers

| Number | Trial (4 seeds, 1,346 commands) | Mark |
|---|---|---|
| stations ridden | 12 of 22: Plan, Research and Finish were shut in my one scenario | 22 of 22 over a batch |
| tracks ridden, counted for each task (mine counted for each session: 5 of 26, too low) | to measure | 24 of 26 |
| off the map | 61 commands: cost 51, drop 5, budget 5 | listed, not judged |
| map against program | printed with no station: cost, ready, budget, exception. 32 of 51 verbs have no station. Never printed here: 10 stations | 0 printed in the loop without a station, or the owner says it stays off |
| drift from real, by station share (0 same, 100 apart) | 25 (the chain: 38), against only 33 real commands | under 20, once 300 real commands are held |
| refused share, simulated against real agents | free 70% of wrong turns refused; real unknown | within 5 points |
| with agents: where they left the map, first-time-right | not run | 90 of 100 (rung 8's mark) |

## Pass marks, set now

Free: 10 seeds of 2,000 steps on each of 4 starts, I0 to I10 all hold, every planted fault caught, in under 10 minutes. With agents: 10 seeds, no check broken, 90 of 100 moves right first time, under $5. A run that fails is kept, cut down, and opens in the Replay.

## Removed

Replaced by the new script and removed once it has repeated what each found: `sim.mjs`, `run.mjs` with `map.mjs`, `work.mjs`, `compare.mjs`, `faults.mjs`, `gaps.mjs` and `FROZEN.txt` (stale, and unsafe in the repo: stop running it now), `real.mjs`, `stand-in.mjs`, `haiku.mjs`, `rung-8.mjs`, `rung-3.mjs`, `rung-4.mjs`, `rung-5.mjs`, `rung-7.mjs`, `lock.mjs`: 16 of 29. Kept: `moves.mjs`, `chain.mjs` (counts G2), `install.mjs` (counts G1), `rung-1`, `rung-6` and `year.mjs` (size), `typed.mjs`, `route.mjs`, `results.mjs`, `lib.mjs`, `clock.mjs`, `rung.mjs`, `pages-size.mjs`, `team/`. Kept runs stay as history.

## The build: tasks that share no files

| Task | Files | Estimate |
|---|---|---|
| 1. The walk, checks I0 to I9, cutting down | `sim/random.mjs`, `test/random.test.mjs` | Sonnet, 2 h, $4 |
| 2. Four starts and their odds | `sim/starts.mjs` | Sonnet, 1.5 h, $3 |
| 3. Planted faults and their runner | `sim/planted/` | Haiku, 1 h, $1 |
| 4. Odds and drift from real use; bare `ldgr` in transcripts | `sim/odds.mjs`, `sim/typed.mjs` | Sonnet, 1 h, $2 |
| 5. Agents through the harness | `sim/agents.mjs` | Sonnet, 1.5 h, $3, then $1 a batch |
| 6. Replay: the record, opening at the break, live | `sim/results.mjs`, `dev/sims.js`, `dev/replay.js`, `sim/route.mjs` | Sonnet, 1.5 h, $3 |
| 7. I10 from `MOVES.md`; coverage by task | `sim/cover.mjs` | Haiku, 1 h, $1 |
| 8. Remove the 16, mend README and the Simulations rows | `sim/README.md`, the removed files | Haiku, 0.5 h, $0.5 |

Tasks 1 to 4 can go at once; 5, 6 and 7 need 1; 8 is last.

## Found in LDGR 3.0.0 by the trial

1. **A post-mortem typed before the grade leaves work that cannot be started.** `start T5 --who ben`, `done T5 --who ben --evidence test:proof.test.mjs`, `postmortem T5 --cause skill --resolution retry --who ben --evidence test:proof.test.mjs "it slipped"` (taken, with two warnings), `verdict T5 --result fail --who dee --evidence test:proof.test.mjs "one cent is lost"`. Then `go --who cy` says "failed, try again" and "You take T5", `brief T5` says "Before any work: ldgr start T5", and `start T5 --who cy` is refused: unexplained. The refusal names the way out.
2. **A warning's fix is always refused.** `start T4`, `done T4` with a step open prints "fix: close it before done (ldgr step T4 1 --who <you>)"; typed, it is refused: the work is already handed in.
3. To decide, not a fault by any rule I found: with a wave over budget its tasks read "waiting", a worker's `go` gives no reason and nothing to type, yet `start` on one is taken.
