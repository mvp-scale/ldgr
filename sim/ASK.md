# Simulate LDGR: the ask to Fable (29 December 2026)

## Prove this
An agent with no memory can open the ledger, know exactly where the project stands, and do the right next thing, while reading less than it would without LDGR. Find where that stops being true, from an empty folder to life after release.

Answer three things: **what works today, what breaks today, and how to optimize it towards that intent.**

## 1. The scenario map (write this first, before running anything)
One row each: ID, stage, situation, how it is reached, what should happen, how it is checked, smallest size that shows it. Take rows from LDGR's own commands and states as well as from this list, so gaps can be seen.

| Stage | Situations |
|---|---|
| 1 Arrive | empty folder; existing code with no ledger; half-done project with old notes; one with a ledger; an old or damaged ledger |
| 2 Set up | install, initialize, agents told how to use it; set up twice; stopped half way |
| 3 Define | clear, vague, several and clashing goals; the stack; what is still unknown |
| 4 Plan | tasks, needs, pass rules, waves; too big, too small, circular |
| 5 Work | start, prove, grade, learn; one agent or several; stop and pick up cold; one agent researching while another runs the ledger; two typing at once |
| 6 Go wrong | failed grades, blocked work, wrong entries; careless, stuck, silent and cheating agents |
| 7 Change | new goal, dropped feature, reversed decision, new stack piece, a month's pause |
| 8 Decide | what needs the owner, what they see, what happens while they are away |
| 9 Finish | goal met, wave closed, release, handover |
| 10 Live on | bugs after release, version two, old work consolidated, an old decision found or reopened |

Five questions at every stage, making 50 boxes. Each needs a scenario, or is marked empty with the reason:
1. Does the agent know where things stand and what to do next?
2. Does the owner see the same truth in the console? (Include: when do long lists need pages, folding or search?)
3. Were words said once, then only IDs and state?
4. What happens when it goes wrong here, and can it be put right?
5. Can a new agent take over from this exact point?

Normal development is the backbone and gets the most runs. Mark what LDGR does not have as "not built yet", not failed. `../ldgr-field/foundation/PLAN.md` describes a planned, unbuilt part covering much of stages 1 to 3.

## 2. Say it once
The ledger stores each sentence once, under its ID; everything else points to the ID. Words rarely change; state does. Test that:
1. Stored once: no command copies a goal, decision, rule or lesson's words into another record.
2. Told once: after an agent has the words, later answers carry only ID and state. Count each repeated sentence and its cost, command by command.
3. State is fresh: one short call says what is done, open, blocked, failed or waiting, and what changed.
4. Lookup is cheap: one ID returns that one thing.
5. Changed words are told again to an agent holding the old ones.
6. An agent that has seen nothing never gets a bare ID it cannot resolve.
7. Humans see the words, with the ID beside them.

An idea to test, not assume: `ldgr go` gives the words once at the start of a session, every other command gives IDs and state, and an agent that lost its context runs `go` again. LDGR then never tracks who has seen what.

LDGR knows only what was recorded. It should say what is missing or out of date, and never guess.

## 3. Projects
Define five or six believable ones, from a small fix to a year-long product, differing in size, complexity and how much goes wrong. Two or three lines each: goal, shape, what it tests. At least one goes through all ten stages; one joins with existing code. Every map row belongs to a project.

## 4. Measures: set pass marks before running
- Main: tokens read per finished task, split into new words, repeated words and state. Say how tokens are estimated.
- What an agent reads to get its bearings, against plain notes of the same facts.
- Command time, page time, file size.

## 5. This round
1. Write the map, the project definitions and the pass marks.
2. Build and run ONE project through all ten stages, at small size (about 10 to 20 tasks), including things going wrong and being corrected.
3. Report, then stop. Medium, large and a pretend year wait for the owner.

Each row ends as passed, failed, not reached, not tested or not built yet, with the shortest commands that repeat it. Leave nothing out quietly. Rows for later projects are "not tested".

## Rules
- Every ledger line comes from a real `ldgr` command, never by hand (deliberate damage to a copy, for that test, is the exception). Scripted agents read what LDGR prints and act on it. Call no model and spend no money.
- Extend what exists in `../ldgr/test/harness/` (`play.mjs`, `projects.mjs`, `careless.mjs`) and `../ldgr/test/helpers.mjs`. Import or copy; do not start again.
- Write only in `ldgr-field/sim`. Change nothing in `../ldgr`: report faults and propose fixes, do not make them. No commits, no pushes.
- Never read values in `.env`. Leave `_remove_at_restart/` alone.
- Do not open `sim/BRIEF.md`, `sim/sim.mjs`, `sim/full.txt`, `sim/cli.txt` or `ldgr/go.md`: they hold known faults, which must be found unaided. If you see their contents by accident, say so.
- A seed makes each run repeatable. Do not overengineer.

## Hand back, in `sim/`
- `MAP.md`: the scenario map with results, and the 50 boxes.
- `PROJECTS.md`: definitions and pass marks.
- The runnable script, and the kept ledger it made.
- `REPORT.md`, one page in plain words: works today, breaks today (worst first, with commands), how to optimize (biggest token saving first, with the measured number), and what this cannot prove.
