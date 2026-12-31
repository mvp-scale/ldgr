# Asking back, along the whole chain

T52, advisor-2, 31 Dec 2026. A second opinion on `docs/intake.md`. Nothing here is built.

**How it was looked at.** Three Haiku agents, knowing nothing of LDGR, typed every station well and badly on 3.0.0 in scratch projects (`/tmp/t52/a`, `b`, `c`; 109 calls; their ledgers are still there). Two MM3 runs on the calls that were split: MM3-0105 (patterns) and MM3-0106 (beyond single calls). Both came back split, so they are evidence and not a ruling. The rest is my own reading of `console/callmap.js`, `core/flow.mjs` and `modules/patterns.mjs`. Not run: the full tests, any paid chain, any call under the owner's key.

**The answer.** Yes, the pattern is useful, at about half the stations. It pays where a call is *written wrong* today, not where it is refused: a refusal already costs only a round, a wrong line costs the next agent. It should stay out of the calls an agent types when it is stopping.

## Station by station

| Line | Station | Seen on 3.0.0 | Verdict |
|---|---|---|---|
| Loop | `go`, `brief` | bare `brief` answered "which task?" with the form; nothing else to fill | **leave** |
| Loop | `start` | no `--who`: written for "agent", then the real worker refused for 30 minutes, and the fix offered was an owner's exception. All three agents fell in; about 3 rounds each, and it hid later gaps (`block --type` was never reached) | **ask back**: the largest gain in the chain |
| Loop | `step` | wrong flag answered with the whole form | **leave**, but ask for a step the task has not got (P3) |
| Loop | `done` | refused, clear, one round | **ask back**, all gaps in one answer; small gain |
| Loop | `verdict` | the line after `done` already holds every part (MM3-0106 q4 0.76); two refusals when two are missing | **ask back**, both at once (q6 0.99); small gain |
| Loop | `lesson` | no `--pattern`: written, warned | **leave as a warning**: asking would make agents invent a tag (q7 0.67) |
| Plan | `goal` | three refusals, one part each: sentence, measure, target | **ask back**, once |
| Plan | `wave` | no goal: written, paused, and a recon command to copy. The agent went on at once | **leave**: this is the pattern already, and the model for the rest |
| Plan | `task` | no `--accept`: written, warned, shown as ready. `--accept "I do not know how this will be judged"`: written with no warning | **ask back**, and print the `unknown` line beside the form |
| Research | recon task | `--recon` with no value: refused, areas not listed | **ask back** with the areas |
| Research | `decision --pick` | four refusals in a row: evidence, area, the research task not started, a guessed flag. The worst station for rounds | **ask back**, once, the state included ("start T4 first") |
| Research | `foundation yes` | refused; says it is the owner's and what the owner types | **leave**: it is `refused:`, not `asked:` |
| Stop | `note` | no name: written, then told to sign | **leave**, write and warn |
| Stop | `handoff` | bare: refused naming only `did`; `next` came a round later | **name both gaps, but never hold the line back**: an agent out of room would leave no word (q8 0.93) |
| Ask | `block` | good once reached: says who answers and what they type | **ask back** for the question and type only |
| Ask | `answer` | bare: "no-text"; the right form was in the `block` answer | **leave** |
| Failed | `postmortem` | two rounds; a cause that does not exist was written and warned, the list shown after | **ask back**, with the list of causes |
| Finish | `practice` | wrong flag answered with the whole form. Nobody is told when lessons repeat (q2 0.11): two lessons with one tag drew no word | **leave the call; add one line to the lead's `go`**: "3 lessons tagged X: make a rule", with the command. `intake.md` has this under Learning; it is the best reach beyond a single call (q10 0.87) |
| Finish | `ceremony` | bare: **written**, "closed nothing", no wave, no warning. No next line after it (q1 0.15) | **ask back**: which wave, what was learned |
| Finish | `goal --now`, `--lock on` | refused one part at a time; the lock is the owner's | **ask back** for `--now`; **leave** the lock |
| Setup | `init` | not a terminal: refused twice with the same words, which name `--runs` and not the `--yes` that was missing; two install paths printed | **ask back**: one line to copy |
| Every call | bare call | "no-text: every line carries one plain sentence" for `task`, `goal`, `wave`, `lesson`, `decision`, `answer` | **remove** that sentence for a bare call; print the form |

## Beyond single calls

- **A wave opening**: already asks back, by writing and pausing. Keep it, copy its shape.
- **A hand-off**: no. Stopping must always succeed.
- **A grade**: small. The answer after `done` already carries the grader.
- **A lesson becoming a rule**: yes, as one line in the lead's `go`. Counted, no model.
- **A pattern on demand**: yes in a small form, no in the large one, and after the intake and the walk, not with them.
  - Seen: the tool never offers a pattern. Haiku found `module on patterns` only by guessing the word, at command 38 of 40, and then met the owner's release. `task --skill nosuch` is written with no word when no skill is released.
  - Small form, worth building: every pattern file already holds a `use_when` sentence (MM3-0105 q1 0.87), and it can be printed with its start command from what is already read (q2 0.81). When a lead files a wave or a task, print one line a released pattern: `captain: 2 or more tasks need the same long read. ldgr brief T1 --team captain`. With nothing released, print nothing. An unknown name is asked back with the names that exist.
  - Large form, a distraction: `ldgr` deciding "this work looks like X". `use_when` is prose (q5 0.02) and nothing compares it with a task (q4 0.04). That needs a model inside the command line or keywords that will be wrong, and a wrong suggestion printed with authority is worse than none.
  - Does it replace files in every agent's memory? The skill file, yes (`intake.md` already removes it). Patterns, partly: the reader still does the matching, but reads one line when it matters, not a page always.

## What must change in docs/intake.md before it is built

1. Add the stations it did not type: `ceremony` (written empty today), `postmortem`, `decision --pick`, `practice`, `handoff`, `answer`, `init`. Its table stops at the loop and the plan.
2. Say that `note` and `handoff` are never held back, and why.
3. An ask must also say a state that is in the way ("T4 is not started"), not only a missing part. `decision --pick` lost its rounds there.
4. A name-less `start` is the proven harm; build P2 first and say so. The `not-owner` answer should also say how the lock came about.
5. Say what an unknown `--skill`, `--team` or `--workflow` gets (MM3-0105 q9 0.01: not said).
6. A bare call prints the form; "no-text" goes.
7. `--accept` holding "I do not know" in free words should be treated as `unknown`, or at least warned.

## What the random walk should check because of this

- An empty `ceremony` adds no line.
- After a name-less `start` is asked back, the named `start` is accepted first time, and nobody is ever locked out by "agent".
- `note` and `handoff` always add a line, whatever is missing.
- Every refusal or ask of a bare call holds a line that, filled, is accepted (A2, for all 22 stations on the map, not only the loop).
- A pattern line is printed only for a released pattern, and its command is accepted as printed.
- The "make a rule" line comes at the third lesson with one tag, and goes once the practice is written.

## Not sure of

- Haiku was told to type badly; how often it does so unprompted is not measured. The intake's own Haiku comparison answers that.
- Whether a lead reads one more line a pattern (MM3-0105 q10: "one line", 0.60 only). Count it.
- `answer`, `goal --now`, `practice` and `ceremony` typed well, and anything under the owner's key, were not reached.
- Both MM3 runs said the files shown were only part of the picture (scope: partial, 0.59 and 0.60).
