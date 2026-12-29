# Simulate LDGR: the brief (29 December 2026). Not sent: waits for the owner's "send"

**Goal:** know that LDGR works, loses nothing and guides an agent correctly, in every situation and at every size, before a real project finds out.

**The one rule: every line in every ledger is written by a real `ldgr` command, following the real flow.** No row is ever made by hand. Only the agents are pretend: a script gives the answer an agent would give. No model is called, so it costs nothing.

## How it works
1. **A pretend agent** types `ldgr go`, reads what LDGR says, picks the line that fits, fills in the blanks and types it. LDGR's answer decides its next move, as with a real agent.
2. **Its answers come from a list** (a mock): titles, pass rules, proof, questions, reasons for failing, costs. They read like real work, in short, normal and longest-allowed lengths.
3. **It behaves in a chosen way:** careful, careless (wrong, missing, too long or strange fields), stuck (asks), failing (is graded down, tries again), silent (stops half way), or cheating (grades itself, uses a second name, skips steps).
4. **A seed number** makes a run repeatable: the same number, the same commands.
5. **A list of situations to reach:** every state of every kind of thing (task, wave, goal, decision, stack piece, run, agent, rule, money, lesson, approval, lock). After a run it says which were reached and which never were. A saved project per situation, so a test can start there at once.

## Sizes
| | Tasks | About how many commands | Way |
|---|---|---|---|
| Small | 10 | 100 | real commands, each run |
| Medium | 200 | 2,000 | real commands, a few minutes |
| Large | 2,000 | 20,000 | real commands, made once and kept |
| Extreme | 20,000 | 200,000 | see below |

Measured: one command takes about 0.08 s on a small ledger (node itself 0.012 s). LDGR reads the whole file each time; the engine alone reads 20,000 small lines (4.9 MB) back in 0.07 s. So one command at a time is too slow for Extreme. Allowed there: run the same command code without starting a new program each time, or grow a kept ledger further. Only after a proof: at Small and Medium, both ways must write the same ledger, apart from times and hashes. If that cannot be shown, stop at Large and say so.

## What is checked after every run
- **Nothing is lost:** each accepted command is in the ledger once, `ldgr check` passes, and commands, console and file agree.
- **The guidance works:** following only LDGR's words, the project finishes. Report dead ends, circles, and advice that is refused when typed.
- **Bad input is refused:** nothing is written, and the fix it prints works when typed.
- **Growth:** file size, time per command, time to open each page, and how much an agent must read, at each size.
- **Two agents typing at once** lose nothing.

## What exists: extend it, do not start again
- `../ldgr/test/harness/play.mjs` and `projects.mjs`: scripted agents that know no command and finish five small projects by following `go`. This is the heart of it. 21 to 67 lines each in the ones looked at.
- `../ldgr/test/harness/careless.mjs`: careless and cheating moves. `../ldgr/test/helpers.mjs`: drives the command, and a stand-in owner at a terminal.
- `sim.mjs`, here: every order of moves for two tasks, in the engine and not through commands. Good for finding a path, no proof of the real flow.
- `../ldgr/examples/fixit`: 127 lines, 40 KB, the largest ledger found.

## Known already: the simulation must find these by itself
1. A task whose need was dropped waits for ever, and `go` says nothing is open.
2. A blocked task can be started again with no answer.
3. A failed task can be tried again, and pass, with no reason given.
4. An agent can drop work another agent has in hand, or work waiting for a grade.
5. A wave can be closed with nothing finished (it warns).
6. An agent can pass its own work under a second name.
7. A failed task is offered again though what it needs has not passed (seen in the engine only).

## Limits
Work in `../ldgr-field/sim`. Change nothing in `../ldgr`; report faults, do not fix them. No model calls, no money, never read `.env`. Kept ledgers stay out of git.

## Steps: show the owner after each
1. Small, all behaviours, the situations reached, and the seven found again.
2. Medium and Large, with growth.
3. Extreme, only if the proof holds.

**Report:** one page, worst first, each problem with the shortest commands that repeat it.

---

# Part two: any size, any age (added 29 December 2026; the owner called it "pretty good")

**Goal:** LDGR stays fast, small and correct however large or old a project gets, and loses nothing. The simulation above is how it is proved.

| Layer | Holds |
|---|---|
| Live ledger | open work, and all that is still true: goals, decisions, lessons, rules, stack, totals. Stays small |
| Archive | finished work, sealed and compressed, one file for each period |
| Index (SQLite) | a fast copy for searching, deleted and rebuilt at will. Only if the numbers call for it |

Consolidating seals old lines into an archive and starts a fresh ledger. Its first line is a summary: what is still true, and the archive's fingerprint, so history cannot be changed quietly.

- The ledger is the truth, never SQLite. Node's own SQLite needs a newer Node than the 20 LDGR asks for.
- LDGR works the summary out from the records. No model writes it.
- It runs when due (a wave closes, or the file is too big), not only weekly.
- Archives are kept for ever, compressed: the lead's advice, not yet confirmed by the owner.

Measured in the engine alone: 200,000 lines (40,000 tasks) are 57 MB, 15 MB compressed, and take 1.3 s to read back. Every command reads the whole file.

**Order**
1. Simulate through real commands, small to extreme, and over a pretend year.
2. Measure where one file becomes too slow or too big.
3. Design the layers on those numbers. Show the owner before building.
4. Prove it: the same project with and without consolidating gives the same pages, commands and answers.
5. Break it: stop half way through consolidating, lose or damage an archive, reopen an old decision, two agents at once.

**Pass marks (suggested):** any command under 0.2 s, the live ledger under 2 MB, any old task found in under 1 s.
