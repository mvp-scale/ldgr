# Names: who is who inside a wave

A proposal (T59). The owner decides; nothing here is built yet. Counts are from a search of this repo on 31 Dec and are close, not exact.

**In one line.** A name is a role and a number, `worker-7`. Four roles. Numbers run on through the project and are never used twice. The wave is the team. The model stands beside the name as a code, `worker-7 H1`. LDGR offers the next free name, and never refuses a name.

## What is there today

- **This project's own ledger** (897 lines): captain-1, 28 workers up to worker-31, 35 graders, planner-1 to 3, advisor-2, owner. The names served: 43 did one task, 25 more than one, and "who did T12" always had one answer. One captain led six waves, three of them open at once.
- **The planners and the advisor typed exactly what a worker types** (`start`, `step`, `done`). The role word told the ledger nothing the task's title did not.
- **135 lines are signed "agent"**, the name LDGR fills in when none is given. `docs/intake.md` (P2) already plans to ask instead.
- **"team" is already a word:** `ldgr start T7 --team pod` picks how one task is worked. The pattern files hold three: `solo`, `captain` (one long read, shared with a crew), `pod` (a hard choice, several opinions). So "pod" and "captain team" are taken, and both are about a task, not a wave.
- **The model** is kept apart from the name already (`--model` on `done`, `verdict`, `cost`); the Replay draws it beside the name.
- **Where names show:** `go` ("Running", "Agents W6: 2 working (worker-30 T58, ...)"), `go --who`, `brief`, the Board, Activity, the Overview's "Running now", the Replay.

## 1. The roles

| Role | It may | Its name |
|---|---|---|
| **owner** | sign, decide, approve money, a push or a release | `owner`, no number |
| **captain** | open a wave, file tasks, send agents, join, close the wave; builds nothing | `captain-1` |
| **worker** | take a task, do it, hand it in. Research and planning are work too | `worker-7` |
| **grader** | say pass or fail on work it had no hand in | `grader-3` |

- **Planner and advisor go.** They are workers on a task that researches. Old lines keep their names.
- **"Lead" becomes "captain"** wherever it is used as a name (`--who lead`, 17 files). As a plain word in help ("`ldgr go` to lead") it can stay until that text is next touched.
- **A name is given once and never changes.** It says what the agent was sent to do. If worker-7 later grades T9, it is still worker-7: the ledger's `verdict` line says what it did, and LDGR already refuses a verdict on one's own work whatever the name is. The captain should send a fresh grader all the same.
- **Numbers run on through the whole project and are never used twice:** worker-31, then worker-32, in whatever wave. They do not start again in each wave, because then two agents named worker-1 would be alive at once in two waves, and LDGR, which tells agents apart by name, would take them for one. Starting again would need the wave inside every name (`W6-worker-1`): longer, and a new rule. The wave is already shown beside the task.
- **A cleared agent keeps its name.** The name is the seat; the ledger is the memory. It types `ldgr go --who worker-7` and carries on. A new agent sent for new work takes the next number.
- **Two agents under one name at once** cannot be told apart, so it must not happen: the captain gives each agent its name when sending it, and LDGR offers the next free one (section 4).

## 2. The team inside a wave

**No new word. The wave is the team:** one captain, and the workers and graders it sent. `go` already prints it that way, one line a wave.

Weighed:

| Word | Verdict |
|---|---|
| nothing new | **Recommended.** Six waves, one captain, 60 agents: never once was a second group needed |
| pod | No. Already a team pattern for one task |
| a team name from the pattern files | No. Those say how one task is worked, and a wave may use all three |
| squad | Held back as the one word, if the day comes. Not built now |

**A squad, should it ever be needed,** is one captain and the agents that captain sent, inside a wave that has two or more captains at the same time. It is called by its captain ("captain-2's squad"), so it needs no name of its own. It is not a team (that is a pattern for one task), not a wave (it has no goal or budget of its own), and never part of an agent's name.

**The test:** does this wave have two captains at once, sharing one goal and one budget? If no, there is no squad and the word is never shown. If the two groups have goals of their own, they are two waves: open the second wave.

## 3. How a name is written and shown

Everywhere the same: **`role-number`, small letters, then a space and the model's code.** In the ledger the name is `who` and the model its own field, as now. There is no short form (`w7`): one way to write a name.

The code is one letter and one digit: H Haiku, S Sonnet, O Opus, F Fable; 1 to 5 is low to max effort. A model with no code is shown by its own name; a model not known is left out. The longest likely name, `worker-131 H1`, is 13 letters: about a quarter of a 390-pixel screen.

```
One agent alone      worker-1 S2            (its grader, when it comes: grader-1 H1)

One wave             W6 The sim, whole · captain-1 O4
                       worker-32 H1  T60 · step 2 of 4
                       worker-33 H1  T61 · step 1 of 3
                       worker-34 S2  T62 · step 3 of 3
                       grader-36 H1  T58 · grading
                       grader-37 S3  T57 · grading

Two squads           W7 · captain-2 O4: worker-35 H1 T63, worker-36 H1 T64, grader-38 H1
(only if ever        W7 · captain-3 O4: worker-37 S2 T65, worker-38 S2 T66, grader-39 S3
built)

Six waves at once    Agents W4: captain-1 · 0 working
                     Agents W5: captain-1 · 1 working (worker-31 T53)
                     Agents W6: captain-1 · 2 working (worker-32 T60, worker-33 T61)
                     Agents W7: captain-2 · 3 working (worker-34 T62, ...)
                     ... one line a wave, as `go` prints today, with the captain added
```

The Board, Activity, "Running now" and the Replay show the same `worker-32 H1`, never a longer or shorter form.

## 4. What LDGR does itself

- **A call that takes or signs work with no name is asked, once,** as `docs/intake.md` plans, and the answer holds a name ready to type:
  - the task is already somebody's: `T58 is worker-30's. If that is you: ldgr step T58 2 --who worker-30`
  - `start`, with nobody on the task: the next free worker, `ldgr start T60 --who worker-32`
  - `verdict`: the next free grader; `wave`, `task`: the captain there is, or `captain-1`
- **"Next free"** is one more than the highest number of that role anywhere in the ledger.
- **LDGR never refuses a name, and does not warn about its shape.** An old project's names keep working, and a person's own project may name its agents as it likes. LDGR's own examples, help and suggestions use role and number: that is the whole push.
- **One new warning is worth weighing, not more:** a name that has a task in hand and starts a second one within minutes may be two agents under one name ("worker-32 is on T60. A second agent? Take worker-33"). Not checked: whether a rule today already covers this.
- A name is compared as now: capitals and spaces do not count (`Worker-7` is `worker-7`); `worker7` is another name.

## 5. What changes where

First names found: about 1,990 mentions in 109 files, not counting recorded runs. ("tim" was not found; the ones in use are ana, ben, cy, dee and eight rarer ones.)

| When | Where | About | How |
|---|---|---|---|
| **Now** | `sim/random.mjs` (the list of four agents, and `lead`), `sim/starts.mjs`, `sim/RANDOM.md` | 19 lines | Seen in the Replay. Their two tests (`random`, `starts`) change in the same patch: only the name, no assertion loosened |
| **Now** | `README.md`, `docs/commands.md`, `docs/how-ldgr-works.md`, `docs/extend.md`, `docs/reference.md`, `docs/index.html` | 32 lines | Text only |
| **Now** | `console/pages/how.js`, `console/callmap.js`, `console/pages/spend.js`, `core/agents.mjs`, `dev/` (3 files) | about 20 lines | What visitors and agents read. Run every test that draws a page, and look in a browser |
| **Now, as its own task** | `examples/fixit/make-ledger.mjs` | 35 lines, 6 tests | Worth it: fixit is the project every visitor and screenshot sees. Change the script and let it make the ledger again; never edit the ledger |
| **When touched** | `test/` | 1,300 mentions, 65 of 80 files | No sweep. Rename a file's names only when that file is opened for another reason |
| **When touched** | `sim/run.mjs` (125), `sim/MAP.md` (35), the rest of `sim/` | about 290 | Older rungs, not shown to the owner |
| **Never** | `test/fixtures/old/` (218), `.ldgr/old/`, `sim/runs/` (294 files), any `ledger.jsonl`, `template/contract-v1.0/`, `dist/` by hand | | Records and a released contract. The old fixture is the proof that old names still work |
| nothing to do | `sim/planted/` | 0 | |

**To do it safely**

1. One map, written down first, by what each name first did: who works becomes `worker-n`, who only grades becomes `grader-n`, `lead` becomes `captain-1`.
2. No search-and-replace across the repo. The new names are longer and sort differently (`grader-1` now comes before `worker-1`), so padded columns, wrapped lines and sorted lists move. File by file, the file's own test before and after, read from its `N pass, 0 fail` line.
3. First, a test that fails when a first name is given to an agent in `sim/`, `examples/`, `docs/`, `README.md`, `console/`, `core/` or `dev/`, with the files not yet renamed listed in it by name. The list only gets shorter, and a new first name is caught by itself.
4. One full run at the join, then `npm run bundle`.

## For the owner to decide

1. **Four roles, with planner and advisor gone,** or keep `planner` because it tells you at a glance that an agent builds nothing.
2. **Numbers that run on (worker-32), as recommended,** or numbers that start again in each wave with the wave in the name (`W6-worker-1`).
3. **No team word now, "squad" held back,** or build squads now.
