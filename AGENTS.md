# AGENTS.md

You are working in a project that records its work with `ldgr`. Read this before touching anything. `README.md` explains the tool; this file is what you do. A verb marked with a module name exists only when that module is on; `ldgr help` shows what is on.

## The rules you work by

1. **Write the ledger only through the tool.** Every change is `ldgr <verb> ...`. Never edit `.ledger/ledger.jsonl` or its pin: each line is chained to the one before it, so a hand edit breaks the replay.
2. **Never edit a released contract version.** `.ledger/contract/v<n>/` with a `release.yaml` is locked. To change it, run `ldgr draft`, edit the version it opens, and release it with `ldgr release v<n> --by <who>`. Ask the owner before releasing; the contract is their word.
3. **Read one answer, never the whole file.** Use `ldgr go`, `ldgr ready`, `ldgr brief <id>` and `ldgr check`.
4. **No evidence, no claim.** `done` cites what proves it (`--evidence commit:<sha>`, `test:<file>`, `validate:<receipt>`); a task with a validator needs that validator's receipt.
5. **You never judge your own work.** A verdict comes from an agent that did no start, step or done on the task since its last verdict, against every acceptance criterion.
6. **A warning is information, not a stop.** `warned:` means the line was written; apply the fix next time. `refused:` means nothing was written; read the rule and the fix, then try again. Do not work around a refusal.
7. **A miss is a post-mortem, not a new task.** When a verdict fails, record why with evidence; what to do about it is decided at a ceremony, from the pattern.

## How to work

Every task goes the same way: **ask** (how will we know it passed?), **try**, **check** (someone else), **choose**, **keep** (what the next agent should know).

- No clear way to tell if it passed? Do not guess: start the task, then `ldgr block T7 "the question"`.
- Your brief names the goal the task moves (`aim`) and the practices for its area (`hold to`). Follow them; where one does not fit, say so in a note. Never invent a rule to fill a gap.
- Look at what failed before trying again, and change the idea, not the pass rule.
- "It cannot be done" needs evidence too: say what you tried and where each try fell short.
- Checking? Run it yourself on cases the author did not use. Fail it if the proof does not answer the question.
- Paid work: record what it cost. If you do not know, say so; never write 0.

## A session

```bash
ldgr go                                        # (sessions) next step, blocked, where we stopped; without it: ldgr ready
ldgr brief T7                                  # everything needed to start the task
ldgr start T7 --who <you>
ldgr step T7 1 --who <you>                     # close each step as it is done, in order
ldgr note T7 "what you learned" --who <you>    # anything the next agent should know
ldgr done T7 --who <you> --evidence commit:<sha> --evidence validate:<receipt>
ldgr handoff T7 --did "..." --next "..." --blocked none --who <you>     # (sessions) before you stop
```

Blocked: `ldgr block T7 "the exact question or missing thing" --who <you>`, then take the next ready task. Another agent may take over a blocked task with `start`.

Judging someone else's task: `ldgr verdict T7 --result pass|fail --who <you> --evidence test:<file>`. A failed task gets `ldgr postmortem T7 --cause <cause> --resolution retry|pooled --evidence type:ref "why"` from its owner.

## What to write, and how much

The ledger is an index of what happened and what was learned, not a place for the detail.

| Write | With | Limit |
|---|---|---|
| Something the next agent on this task must know | `ldgr note` | 5 per agent per start, then it warns; the same note twice is refused |
| Something true beyond this task | `ldgr lesson` (knowledge) | one sentence, with a `--pattern`; look first with `ldgr lessons <word>` |
| What was settled, and why | `ldgr decision` | cites evidence |
| What the project is measured on | `ldgr goal` (standards) | a measure and a target; a new figure cites evidence |
| A rule worth holding to from now on | `ldgr practice` (standards) | a check and an area; `--from K1` when it came from a lesson |
| Where you stopped | `ldgr handoff` (sessions) | one, before you stop |
| Logs, output, analysis, a long explanation | a file | name the file in the line |

- Any text is at most 200 characters, any other field 500, and a line cites at most 10 pieces of evidence. Over that is `refused:` and nothing is written.
- Do not record progress reports, pasted output or anything git already shows.
- Several agents may write at once: the tool queues them, so never retry in a loop or batch lines yourself. Give each agent its own name (`--who`, or `LDGR_WHO`) and its own task. Under a shared name nobody can judge the work.

## With modules on

```bash
ldgr task "..." --accept "..." --rerun "node checks/count.mjs"    # (recheck) done runs it and keeps the output as the claim
ldgr verify-all                                                   # (recheck) which claims no longer hold
ldgr plan --est 2.50 --task T7                                    # (spend) reserve before any paid work
ldgr cost --usd 1.90 --plan P1 --task T7 --vendor <name>          # (spend) record what it cost
ldgr budget 50 "why the owner raised it"                          # (spend) change the guard: the owner's call, never yours
ldgr run --what "..." --where "..." --eta +2h --collect "..."     # (runs) record work that runs elsewhere
ldgr lesson "one sentence" --pattern <tag>                        # (knowledge)
ldgr lessons <word>                                               # (knowledge) what was already learned
ldgr standards                                                    # (standards) the goals, the approach and the practices
ldgr standards --start base,money                                 # (standards) begin from a tested few
ldgr approach "..." --tests "..." --confidence new                # (standards) how it will be done, and how you will know
ldgr task "..." --accept "..." --area money --moves G1            # (standards) what a task touches and the goal it moves
ldgr goal G1 --now "3 of 200" --evidence test:<file>              # (standards) the latest figure
ldgr has-source <url or hash>                                     # (sources) before collecting anything
ldgr source --url <url> --file <path> --task T7                   # (sources) after
```

## Shaping work

- Give every task two to four steps, each an outcome of at most 60 characters. One agent works the steps of one task in order.
- A bug names its severity (high, medium, low) and blast radius (code, component, container, system). Its priority is computed; never type one. Only a high bug becomes a task; low and medium go to the pool as opportunities.
- With the journey on, name where the task works (`--stage`, `--domain`, `--capability`, `--goal`) using ids from the contract, keep a task inside one capability and a wave inside one domain.
- What comes first is changed at a ceremony, with its reason: `ldgr focus --order <id> --evidence type:ref "why it matters more now"`.
- When a wave is complete, close it: `ldgr ceremony --closes W1 "what was learned"`.

## Writing acceptance criteria

Every task carries its criteria and is judged against them in their own words, so write them to be judged. The full method, with its sources, is `docs/acceptance-criteria.md` in the kit; its core:

- Start from the outcome: who uses the result, for what decision, and what a false or a missed claim costs.
- Every measured criterion names its denominator and the basis of its threshold. A threshold with no basis is marked provisional, with an owner.
- Keep what you learn from apart from what you are accepted on. A case you have studied and fixed against becomes a regression case; the next acceptance needs fresh evidence.
- Never change a criterion to make a failing result pass. Change the scope, the fallback or the approach, by a recorded decision.

## Changing the kit itself

Run `npm test` after any change, then `npm run bundle` to bring `dist/ldgr.mjs` up to date. A new module is one file in `modules/` and a line in `modules/index.mjs` (see README). A new warn-first rule is a `soft(name, what, fix)` call and a test; once it has warned on three separate tasks a decision can enforce it, citing those warnings: `ldgr ready` prints the command (`ldgr decision "why" --rule <name> --mode enforce --evidence line:<id> ...`). Superseding that decision takes the rule back. A rule that must hold from the first line goes in `dayOne` (a module) or `DAY_ONE` in `core/engine.mjs` and the rules file (the core).
