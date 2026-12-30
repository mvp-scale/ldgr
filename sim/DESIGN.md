# LDGR: how one ledger runs a whole project (29 December 2026)

Plan only. Nothing is built. Marks: **(V)** checked in the code or by running it, **(E)** estimate, **(A)** assumption.

## Recommendation

1. Keep one loop at three sizes: project, wave, task. The wave is where work is dispatched.
2. Most of what was asked for is already built: agent state, silence, check-ins, token counts, a different grader, the owner's signature. Do not rebuild it.
3. Close four holes first: one holder for each task, a repeated command counts once, only dependent work waits, and the whole cost of a passed task is counted.
4. Then add the task card, the patterns folder inside the contract, and a dispatch line in `ldgr ready`. No new command.
5. The large savings are passing first time, the right model and one shared read. LDGR's own text is the small part.

## The flow

| Step | Who | Reads | Records | Then |
|---|---|---|---|---|
| Start | owner | nothing | `init`, `key` | |
| **Learn**, project | lead drafts, owner signs | the folder, the owner's answers | a research task; the goals, practices and stack it proposes; a second agent grades it; the owner's yes | waves |
| **Learn**, wave | lead | goals, stack, lessons, past records | the wave and its task cards | dispatch. Work whose area lacks research waits. The rest starts |
| Dispatch | lead or owner | `ldgr ready` | nothing: each agent's `start` is the record | agents |
| **Learn**, task | worker | `brief T7`, and the pattern files it names | nothing | |
| **Do** | worker | | `start`, `step --sure`, `done` with proof; tokens and model counted for it | |
| **Grade** | any other agent | the card and the proof | `verdict`; a fail names the rule or practice broken | |
| **Repeat**, task | grader or worker | | pass: a lesson. Fail: why, then a new idea. Twice the same way: ask the owner | |
| **Repeat**, wave | lead | lessons by tag, scores | the wave is closed. A tag seen three times becomes a practice or a new version of a pattern file | next wave |
| **Grade**, project | an agent counts, the owner locks | | each goal's count with proof; the lock | |

Each trip gets cheaper in one way only: what Repeat writes changes what the next Learn reads.

## What I changed in the brief

- **The measure was narrow.** "Tokens per passed task" counted LDGR's printed text. Count every token of every role, in three kinds: fresh, cached, written. A cached read costs about a tenth of a fresh one (Claude API reference, prices dated 10 December). LDGR adds them as equal today (V: `adapters/claude-code.mjs:42`), which hides the captain's saving.
- **Five patterns became three files.** Router is the dispatch rule, read from the record. Judge is the Grade step, already enforced (V: `core/engine.mjs:321`). Files: solo, captain, pod.
- **State is mostly built,** in A2A task format: working, unsure, asking, silent after 15 minutes, ended; a check-in after 30 minutes without a finished step (V: `modules/reports.mjs:14, 117, 184, 211`). Open: the release rule and the names.
- **The patterns folder goes in the contract,** which already has versions, a fingerprint of every file and the owner's signed release (V: `core/store.mjs:151, 237`; `core/setup.mjs:102`).
- **A task names its patterns with `--skill`,** which exists and is printed in the brief (V: `bin/ldgr.mjs:77`, `core/engine.mjs:749`). A lesson's `--pattern` is shown as `--tag`; the old word is still read.
- **The lead's three findings hold** (V). I typed the ten commands twice each: all were written twice.

## What LDGR has, lacks and should remove

| Has (V) | Lacks (V) | Remove |
|---|---|---|
| One file, one lock, a chain (`store.mjs:482, 567`) | One holder: a second `start` takes the task in silence; a late `done` only warns (`engine.mjs:250, 310`) | Research instructions written into code (`standards.mjs:479-492`): they become a skill file |
| Research before work: a wave waits for it (`standards.mjs:174, 360`) | Only that work waits: one area without research held the whole wave (ran it) | Three fixed lines in every `go` |
| Agent state, check-ins, tokens by adapter | Whole cost: only the worker's tokens, on `done`; none for grading | Shared sentences repeated in every brief |
| The owner's signed yes for stack, lock, release | The owner's yes for goals: a typed goal holds at once (ran it). Foundation plans this; use it | The same warning stored at every start |
| Practices scored: judged, first time, broken (`standards.mjs:390, 422`) | Lessons scored: the newest three win (`knowledge.mjs:7, 73`) | |
| Proof that can be run again (`recheck.mjs:158, 172`) | Names: any typed word, or "agent" (`bin/ldgr.mjs:68`) | |
| | Dispatch: `ready` prints ID, area, title (`bin/ldgr.mjs:407`) | |
| | The files a task touches: nowhere | |

## Dispatch rule

1. **A choice nobody can test cheaply, and dear to undo** (a goal, a stack pick): Pod. Otherwise never.
2. **Each task: the cheapest model on record that passed this skill first time here.** No record: show "none", and the lead picks. After a fail: a new idea first; the same fail twice: one model up, or the owner.
3. **Two or more ready tasks in one wave that need the same model, share a large read and touch different files:** Captain. Otherwise Solo.
4. **Always:** another agent grades, on the cheapest model that can run the check.

| Pattern | Costs more than it saves when |
|---|---|
| Solo | several agents each read the same large context |
| Captain | the crew starts after the cache ends (5 minutes, or 1 hour if asked); the crew uses another model or program (a cache belongs to one model); tasks need different context or the same files; a cheaper model could pass them |
| Pod | a test can answer; undoing is cheap; it runs past one round |

Input prices run 1 : 20 : 40 : 80 from Haiku 5.5 to Fable 5.2 (same price list). So rule 2 comes before rule 3: route first, then share a read only among tasks that need that model.

**The dispatch line** (proposed), one for each ready task in `ldgr ready`:

```
T7  build · touches nothing in hand · haiku passed 4 of 5 first time · hand over: ldgr brief T7 --who a7
```

The last part is the whole first prompt for the new agent. `a7` is the name LDGR gives: the next free one, kept for that session where an adapter reports it. The figures are past records, never a forecast.

**A model task card.** Typed once by the lead:

```
ldgr task "Split bill to the cent" --wave W2 --moves G1 --area money --skill build
  --touches src/split.mjs,test/split.test.mjs --needs T4
  --accept "0 of 200 random bills differ by a cent" --validator "node --test test/split.test.mjs"
```

One result. A pass rule with a number, and a command that checks it. What it waits for. The files it touches: the one new field. Steps come from the skill file; the brief gives shared things by ID.

**`patterns/agents/captain.yaml`**

```yaml
id: captain
use_when: 2 or more ready tasks in one wave need the same model and the same large read
not_when: tasks touch the same files, need different models, or the crew cannot start at once
roles:
  captain: {reads: "ldgr brief W2, then the files its cards name", does: "settles shared questions, starts the whole crew at once"}
  crew: {reads: "its own card only", does: "start its task under its own name, follow its skill, done with proof"}
done_when: every crew task is done, or blocked with one question
```

**`patterns/skills/build.yaml`**

```yaml
id: build
use_when: the result is code with a check that can fail
not_when: nobody can say how it is judged (block and ask), or what it is built on (research first)
steps: [write the failing check, make it pass, run every check and cite it]
proof: a test the grader can run; the validator if the card names one
done_when: the pass rule holds on cases you did not tune on
```

Five fields; words, never code. LDGR's own files ship in the template. The copy in a project's contract is the one read, so a project overrides by changing its copy, in a new version the owner releases. Each is scored per version: tasks judged, passed first time, tokens per passed task. A new one must beat Solo on the same skill.

## Changes, in order

| # | Change | Expected saving | Risk | Files |
|---|---|---|---|---|
| 1 | Count the whole cost: every role, three kinds of token | None itself. Nothing below can be proven without it | The transcript format changes; then it reads "unknown" | `adapters/claude-code.mjs`, `reports.mjs`, `bin/ldgr.mjs`, `view.mjs` |
| 2 | One holder; a repeat answers "already recorded" | Each doubled task avoided is one whole task (E). How often: unknown | An honest take-over is refused: the owner's `exception` passes it | `engine.mjs`, `reports.mjs`, `standards.mjs`, `knowledge.mjs`, `sessions.mjs` |
| 3 | The task card; only dependent work waits | Each first try that passes saves about one task and a second grade (E) | More to type; a stale file list | `bin/ldgr.mjs`, `standards.mjs`, `engine.mjs` |
| 4 | Patterns in the contract | None alone. Removes hardwired text; 5 and 7 need it | A pattern nobody follows: its score shows it | `template/contract-v1.0/patterns/`, `modules/patterns.mjs` (new), `standards.mjs`, `flow.mjs`, `knowledge.mjs` |
| 5 | The dispatch line; LDGR gives names | Model by record: 20 to 80 times less for a task the cheapest model passes first time; about half if it passes half the time (E, list prices). Captain: 28%, 48%, 65% off the shared read for 2, 3, 5 crew (E) | Few records mislead: show counts, never a guess | `bin/ldgr.mjs`, `engine.mjs`, `reports.mjs`, `patterns.mjs` |
| 6 | Say shared things once: `IMPROVE.md` 1 to 3, and `brief W2` for a captain | LDGR's text from 2,900-4,900 to about 1,700-2,800 a task (E). Perhaps 1 to 2% of the whole (A) | A small model may do worse with IDs | as `IMPROVE.md` |
| 7 | Lessons scored like practices; a tag seen three times merges into one rule | Small in tokens. Aims at first-try passes (E) | Counts on few tasks mislead | `knowledge.mjs`, `standards.mjs` |

**When a quiet task may be taken** (the open item; part of change 2). A `start` on held work is refused, with the state and when it frees.

| LDGR sees | Another agent may take it |
|---|---|
| Asking, waits for an answer | No. It is blocked; the asker takes other work |
| Ended, left a note or handoff | At once |
| Ended, no report | At once, flagged. The taker checks the card's files first |
| Silent, program still running | After 30 minutes (A; a number in the contract) |
| No adapter, no line written | After 60 minutes (A) |
| Same session back with no memory | It is the same agent: it is told its name and task |

## How the simulation proves it

The same project and seed, three times: one agent; a captain with a crew on wave 2; a pod on the stage 8 decision. Measured: first-try passes and tokens per passed task.

- **Scripted agents can prove** the rules: one holder, repeats count once, only dependent work waits, names differ, every dispatch line works when typed, the take-over table, LDGR's own text per task.
- **They cannot prove** that a model follows a pattern file, passes first time more often, saves with a shared read, or copes with IDs. That needs Haiku typing ledger commands, then one small paid run: three tasks with one shared read, solo against captain.

## Where I disagree

- **Debate 46** said no pattern files; the owner has decided for them. I keep its test: files are words, and code only names and scores them. I agree with 45, 47, 54 and 55, and add to 43: the skill is a second key, for patterns only.
- **`IMPROVE.md`** puts LDGR's own text first. I put it sixth: it is the small part (A).
- **Three of the owner's decisions,** each designed as decided. Any other agent grades: a grader forked from the same captain shares its blind spots. LDGR gives names: without an adapter it cannot tell two sessions apart, so a name there is still only a word. One folder: it is why `--touches` and the take-over table are needed.

**Chosen with nobody to ask, each cheap to undo:** the contract as the patterns' home; `--skill` reused; YAML, to match the contract; 30 and 60 minutes, kept in the contract.

## Questions for the owner

1. When a task is taken over, half-made changes are in the folder. Does the new agent go on from them, or must they be put aside first?
2. Does your yes cover the goals only, with tasks added freely, or each wave before it starts as well?
3. May a small, capped sum be spent on the real-model runs? Without them no saving above is proven.

## Not checked

No test suite, console page or model was run. No real token count for a task exists here, so LDGR's share of the whole is an assumption. The other four pattern files are not drafted. Prices and cache rules come from the Claude reference, not from a bill. Whether other agent programs can fork with a shared cache. How Foundation's signing will fit goals. `ldgr-field/drift` and `test/harness` were not opened.
