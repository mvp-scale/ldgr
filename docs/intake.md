# The intake

A design for 3.1 (T51, planner-2, 31 Dec 2026). Nothing here is built in the repo. The trial is in `/tmp/intake-t51`: `out1.txt` (45 calls typed on 3.0.0), `patch.mjs` (the program patched for `task` and `start`), `out2.txt` (its answers).

**What it is.** The command line checks a call before anything is written. A call with parts missing is answered once, with every gap, who can fill each, and the same command with blanks. No skill file, no MCP tool, no agent, no model. The engine still judges every line, so old ledgers replay as before.

**Three words, one meaning each.** `asked:` a part is missing, nothing is written, fill it in (exit 2). `refused:` this is not yours to do, nothing is written (exit 1). `warned:` it is written.

## What each call needs, today and in 3.1

| Call | Part | 3.0.0, as typed | 3.1 | Who fills it |
|---|---|---|---|---|
| task | title | refused: "add the sentence" | ask | the caller |
| task | `--accept` | **filed, warned** | ask; `unknown` files a recon (P1) | the caller if the request says it; else research or the owner |
| task | `--step` | silent; then `start` warns the worker, who cannot fix it | fill with none, say nothing | nobody |
| task | title too long, flag misspelt | refused, one at a time | ask, with the rest | the caller |
| go | `--who` | filled: the lead's view | fill, as now | nobody |
| brief, start, note, lesson | id or sentence | refused | ask | the caller |
| start, step, done, verdict, block | `--who` | **filled with "agent"**, which then locks the real worker out for 30 minutes | ask; `LDGR_WHO` still fills it (P2) | the caller |
| step | number left out | refused | ask | the caller |
| step | a number the task has not got | **written, warned**; the next answer then says "close step 10" | ask (P3) | the caller |
| done | `--evidence` | refused, up to three rounds: none, wrong shape, no such file | ask once, with all three | the caller |
| verdict | `--result`, `--evidence` | refused, one at a time | ask, both at once | the grader |
| block | the question | refused: "add the sentence" | ask, with the form | the caller |
| block | `--type` | not reached in the trial | fill with `unknown`, a type that exists | nobody |
| lesson | `--pattern` | filed, warned | warn, as now: a filled tag would be invented | the caller |
| goal | `--measure`, `--target` | refused, one at a time | ask, both at once | the owner, or research |
| wave | `--goal` | filed, warned, wave paused, recon command printed | unchanged: this is the cascade already | research |

Not typed: `postmortem`, `answer`, `ceremony`.

**Only what this call needs.** `start` asks for a task and a name, never for steps or a goal: those are the lead's, asked at `task` and `wave`. A task outside a wave needs a title and a pass rule, nothing more, so small work stays at one call.

**Old scripts and projects.** A part is asked back only where its rule is enforced. Parts refused today are asked, all at once: still nothing written, still not exit 0. Parts under a warn rule stay warnings until the owner says otherwise. Three changes of rule need the owner's yes; without it, 3.1 ships the wording only:
- **P1** new projects ask for `--accept` (old projects keep the warning, or the owner enforces `no-acceptance` as today).
- **P2** a call that takes or signs work needs a name. Old scripts set `LDGR_WHO=agent` once. In this repo's own ledger 134 of 787 lines carry no name.
- **P3** a step number the task has not got is asked back, not written.

**"Keep it a warning".** Today `ldgr decision "..." --rule <rule> --mode warn` exists and needs the owner's key, but by my reading of `readyToEnforce` (engine.mjs:961) the rule goes on being listed as ready to enforce. Not run: it needs a key. Settle: a rule whose standing decision says warn is left off that list until the owner replaces the decision. The Rules page offers both commands.

## The answers, word for word

Tokens are characters over 4, as `sim/typed.mjs` counts.

```
$ ldgr task "Make search fast"                                      52 tokens (today 51, and filed with no rule)
asked: task needs --accept, how it is judged. Nothing is written.
type:      ldgr task "Make search fast" --accept "what must be true, max 12 words"
not known: ldgr task "Make search fast" --accept unknown

$ ldgr start T1                                                     28 (today 83, then 52 when the real worker is locked out)
asked: start needs --who, your name, the same on every call. Nothing is written.
type: ldgr start T1 --who <you>

$ ldgr done T2 --who w1                                             38 (today 30, up to three rounds)
asked: done needs --evidence, a file that is there or what you ran. Nothing is written.
type: ldgr done T2 --who w1 --evidence test:<file>

$ ldgr verdict T2 --who g1                                          50 (today 39 over two rounds, and two calls)
asked: verdict needs 2 more parts. Nothing is written.
  --result    pass or fail
  --evidence  what you ran yourself to check
type: ldgr verdict T2 --who g1 --result pass|fail --evidence test:<file>

$ ldgr step T2 9 --who w1                                           25 (today 47, and two wrong lines in the ledger)
asked: T2 has no step 9; its steps are 1 and 2. Nothing is written.
type: ldgr step T2 1 --who w1

$ ldgr start T2 --who w1                                            58 (today 98)
T2 start recorded (L4)
next: Do. Close each step (ldgr step T2 1 --who w1 --sure <high|medium|low>), then ldgr done T2 --who w1 --evidence test:<file>
      stuck: ldgr block T2 · stopping: ldgr note T2 (each asks for what it needs)
```

A blank pasted as it stands is already refused today ("is a blank to fill in"). The caller's own name is put in the lines meant for the caller; a line for another agent keeps `<you>`.

**The cascade.** "I don't know" needs no new state. In planning calls (`task`, `goal`, `wave`) it is the word `unknown`, and files a recon. In doing calls it is `block`, as today.

```
$ ldgr task "Make search fast" --accept unknown                     39
T1 recon recorded (L2): "Make search fast" waits for its pass rule
next: Learn. ldgr brief T1. Its last step: ldgr task "Make search fast" --accept "..."
```

Only the recon is filed, and its brief holds the held command as its last step: whoever does it asks or looks, then types it. A task that waits was not chosen: a filed task cannot be changed (`task T1 --accept` is refused), so it would need a new state and an amend command. `unknown` is a word, not `?`, which a shell expands. The same gap from the same name twice running adds one line: `asked twice: stop, do not guess. Type the "not known" line, or ask whoever gave you this work.`

**Over a whole task** (go, brief, start, two steps, done, the grader's go, brief, verdict, lesson) an agent reads 471 tokens today and 431 with the patched `start` alone: 8% less, which is the 7% back on this count. No answer need print the form of a branch not taken: a bare call now answers with its form.

## One list of commands

There is none. A call is described in six places: `LINES` and `READERS` in `bin/ldgr.mjs` (usage, flags), `SHORT` in `core/flow.mjs` (the short form), `FORM` in `core/engine.mjs` (lengths and their words), the fix sentences of the engine's rules, `skillText` in `core/agents.mjs`, `docs/commands.md`. Smallest step: a new `core/calls.mjs`, one entry a verb: its parts, each with flag, blank, rule name, treatment (ask, warn, fill) and who fills it. `SHORT`, the usage lines and the answers are built from it. The engine is not changed; one test types each call without each part and checks the engine names the same rule, so the two cannot drift.

## What can be removed

- `.claude/skills/ldgr/SKILL.md`: 663 tokens, a copy of `ldgr help`. `claude on` keeps the guard only; `upgrade` removes a skill file nobody edited.
- The `no-steps` warning at `start`: told to the one agent who cannot fix it.
- Two of the three `next` lines after `start` (40 tokens a task).
- One-at-a-time refusals for `goal`, `verdict`, `done`.
- `SHORT` and the hand-written usage strings, once built from the table; `docs/commands.md` is then generated.
- The "agent" default on calls that take work.

## Learning, kept small

- **Counted,** in `.ldgr/asked.json`, outside the chain, numbers only: for each call and part, times asked, filled on the next call, answered `unknown`, asked twice. `ldgr rules` shows them.
- **A lesson** when one part is asked on 3 tasks by 2 names: the lead's `go` prints one line with a `ldgr lesson` command to finish. The lead writes the sentence.
- **To the owner** when a warned part reaches 3 tasks (as today), or when a third of 6 or more asks for a part end in `unknown` or a second ask: "too strict?".
- **No loosening:** a rule changes only by a decision under the owner's key (typed on 3.0.0: refused without it). The count file changes no rule.
- **No inventing:** blanks are refused; `unknown` is always printed beside the form; a part filled after an ask is marked on the line, and the grader's brief says "pass rule written after an ask: check it against the request".

## How it is proven

**Without agents,** in the random walk: wrong turns drawn from `core/calls.mjs` (each needed part left out; `unknown`). After every step: A1 an asked call adds no line; A2 the `type:` line with its blanks filled is accepted first time; A3 a second ask never names a part the first left out; A4 after `unknown`, typing the recon's last step puts the task on the board once, with its rule; A5 a third same ask does not come without the stop line; A6 ledgers made by 2.0.0 and 3.0.0 replay to the same state. Pass: no break in 1,000 steps on each of 20 seeds.

**With Haiku,** the same 20 seeds, 3.0.0 against the intake build (paid: the owner's yes first):

| Mark | Pass |
|---|---|
| right first time | no more than 2 points under today |
| fixed in one more call after an ask | 95% |
| calls a task | today's plus 0.3 at most |
| tokens a task, read and typed | no more than today; aim 5% less |
| tasks filed with no pass rule; work held by "agent" | 0 |
| invented answers: a pass rule whose words are not in the request, with no recon or owner before it | 10% at most of tasks whose request gave none |
| asked twice | 2% of asks at most |

## The build, in tasks that share no files

| | Task | Files | Estimate |
|---|---|---|---|
| A | the table, `gaps()`, `answer()`, and the test against the engine | `core/calls.mjs`, `test/calls.test.mjs` (new) | 25 turns |
| B | call it before a line is written; `unknown`; names; exit codes; tests that expect `refused:` for a gap | `bin/ldgr.mjs`, `test/` | 40 turns |
| C | short forms from the table; the shorter `next` after `start` | `core/flow.mjs` | 15 turns |
| D | "keep it a warning"; no `no-steps` at `start`; P3 | `core/engine.mjs` | 20 turns |
| E | no skill file; one line in the project's AGENTS.md for `asked:` | `core/agents.mjs`, `core/setup.mjs`, `core/move.mjs`, `core/gitmove.mjs` | 20 turns |
| F | the walk's wrong turns, A1 to A6, the two-build comparison | `sim/` | 30 turns |

A first; then B, C, D, E together; F after B and after worker-23's walk is in. Then `npm run check` once, after the join.

**Drop it if:** tokens a task rise; invented answers pass 25% (the ask makes agents make rules up, which is worse than an honest warning); right first time falls 5 points; or the table cannot be held to the engine by a test.

**Not known:** which gaps are commonest (a refusal leaves no record today, so the five above come from the trial and the walk's list of wrong turns); how Haiku takes the `unknown` line; how many of the 99 places in `test/` and `sim/` that expect `refused:` are gaps.

## Changed after the look across the chain (T52, `docs/intake-chain.md`): do these with the build

1. **First of all the name rule:** a call that takes work needs a name. All three Haiku agents fell into it.
2. The table also covers `ceremony`, `postmortem`, `decision --pick`, `practice`, `handoff`, `answer` and `init`.
3. `note` and `handoff` are always written, never asked back: an agent out of room must be able to leave a word. `lesson` with no tag stays a warning.
4. An ask names a state in the way too ("start T4 first"), not only a missing part. A bare call prints its form.
5. The lead's `go` says when three lessons share a tag: "make a rule".
6. Patterns: when a lead files a wave or a task, print each released pattern's "use when" line and its start command. `ldgr` never guesses which one fits.
7. The walk checks each of these at all 22 stations.

The owner agreed to the three rule changes on 31 Dec 2026.

## A project already in flight (T54, seen by worker-26 and grader-31 on 3.0.0)

What happens: `go` names the notes and leads to `foundation`; once one piece is filed, handed in and passed, `go` says "nothing is open" and never names the notes again. The other pieces are silently forgotten. `done` takes a proof whose test is red.

Wanted, and said until it is done: "file every piece in notes.md first: done, with its test; half done, with why; wanted", and check the notes against the tests. The pointer to the notes goes only when somebody says they are all filed. A finished piece is filed in one call, with its test as proof, and still graded by another. Judged on the start `inflight` with real agents: match a done piece by its test file, not by its words, and call an unmatched one "unsure".

## The commonest gaps, counted (T57, 1,087 real calls in this project; it answers "not known" above)

28 were refused (2.6%): 9 text over its limit, 4 proof missing, 3 a verb or flag that is not there, 3 a task missing or filed twice, 2 only the owner's, 7 other. So the first answer to build after the name rule is **over-long text**: say the limit, the length, and print the call with the text cut at a word to be mended. These agents were mostly handed their commands: one run of an agent left alone is all we have, so Haiku decides.

## The round without an end (found by the walk on `empty`, seed 4; typed by hand on 3.0.0 and 3.0.1)

A recon that passes without leaving a goal is answered "W1 is still paused ... Another recon: ldgr task ...", every time; the line for a goal comes second. A walker that takes the first line went round more than 60 times. Wanted: after ONE recon that passed and left no goal, the goal line comes first, with what the recon found; a second recon is never offered for the same gap: it is put to the owner. The grader of a recon is told that a recon with no goal has not met its rule. The walk needs a cap on the finishing part, reported as a dead end, so that such a round is a finding and not a hang.
