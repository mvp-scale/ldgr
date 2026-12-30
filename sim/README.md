# The LDGR simulation

One made-up project (tip-page, about 18 tasks) is built from an empty folder through all ten stages with real `ldgr` commands. The run fills in the scenario map and measures what every agent read. Run it again after LDGR changes to see what got better.

## Commands

```
cd sim

node run.mjs --name baseline-2                    # this LDGR, about one minute
node run.mjs --ldgr /path/to/changed/ldgr --name after-fix     # a changed copy (uses its dist/ldgr.mjs)
node run.mjs --ldgr /path/to/changed/ldgr --source --name after-fix   # the same, driven by its source (bin/ldgr.mjs), no bundle needed
node run.mjs --seed 11 --name other-seed          # another seed (default 7)

node compare.mjs <baseline-2 run folder> <later run folder>         # what changed: rows, marks, tokens, time, size
node faults.mjs [--ldgr /path] [--source]         # each fault from a clean project, shortest commands: STILL THERE or gone
node gaps.mjs [--ldgr /path]                      # the seven gaps known before round one: STILL THERE or gone
```

After changing LDGR's source, either run `npm run bundle` in that copy or pass `--source`. Without one of these the old `dist/ldgr.mjs` is tested.

## Which `go` is read

A newer LDGR has three screens, chosen by what is typed; an older one has a single `go`. The script tells them apart by the first answer ("What to type" is the older one), so the same script drives both, and on an older LDGR it types the same commands as before.

| Who | Types | In the script |
|---|---|---|
| an agent, also a no-memory arrival | `ldgr go --who <name>` | follows only what this screen prints; counted |
| the lead | `ldgr go` | read where a row asks what only a lead is told: the owner key, the stage, a quiet agent, what needs someone |
| the planner | `ldgr go all` | read where a row asks for the plan: open tasks and states, waves, decisions, a new goal that work will name |

A lead's and a planner's looks are typed as `test`, so they are not counted. Where a row says something is shown to nobody, all three screens are read. A fact that is missing from the screen its reader types leaves the row failed: that is a finding about LDGR, not something to read from a higher screen. An agent keeps a line it was shown once (a step, a lesson), since a newer `go` prints the lesson line only when nothing is open.

A proof the script names is a file that exists, except the two under `no/such/` that the cheating rows name on purpose.

## What a run leaves

Each run is built in `work/` (removed first) and then moved to `runs/<date>-<time>-<name>/`. A run never overwrites another.

| File | Holds |
|---|---|
| `MAP.md` | every map row with its result, what was seen and the shortest commands; the 50 boxes |
| `measures.md` | the pass marks, tokens by command, where the repeats are, bearings against plain notes, time and size |
| `results.json` | the same for `compare.mjs`: results by row, marks, about 70 numbers, which LDGR was tested |
| `calls.jsonl` | every command typed and what it printed, in order; `by` is the agent session that typed it, or `test` for the script's own checks |
| `kept/tip-page/` | the project, with its ledger; `kept/_side/` holds the copies used for checks that damage or flood a ledger |
| `stage<N>-go.txt`, `stage<N>-notes.md` | what a no-memory agent read at that stage, and plain notes of the same facts |
| `console-*.png` | the console as it was drawn |

`MAP.md` in this folder is a copy of the first baseline's.

## Whose reading is counted

Only what an agent's session read. The script types as `test` when it looks only to judge an answer, tries a move that should be refused, or works on a copy of the project; none of that counts.

The first baseline (`runs/2026-12-29-095530-baseline`) and the other runs made before this counted the script's own looks too (22 answers, about 5,400 tokens). They are kept as they were: **their rows compare, their tokens do not**, and `compare.mjs` says "Rows only" when it is given one of them beside a later run. Compare tokens against the `baseline-2` run.

## Reading a comparison

- The same seed types the same commands unless LDGR answers differently. `compare.mjs` says whether the commands were the same.
- Tokens and sizes do not move between two runs of the same LDGR that counted the same reading (shown: `runs/compare-baseline-again.txt`). Any change there comes from LDGR.
- Times move a little each run. Between two runs of the same LDGR the middle command moved 2% and the slowest 11%; treat under 15% as nothing.
- It ends with exit 0 when no row, mark, token count or size changed; with "Rows only", when no row changed.

## Files

| File | Is |
|---|---|
| `ASK.md` | the brief |
| `PROJECTS.md` | the six projects, how things are counted, the pass marks |
| `map.mjs` | the scenario map: 101 rows, with what should happen |
| `MOVES.md`, `moves.mjs` | every move from every state: what should happen, and the script that types all 300 and compares |
| `FROZEN.txt` | hashes of `PROJECTS.md`, `map.mjs` and `MOVES.md`, taken before their first run. `run.mjs` and `moves.mjs` stop if theirs has changed |
| `run.mjs`, `lib.mjs`, `work.mjs`, `clock.mjs` | the run, its helpers, the project's code, the clock for the month's pause |
| `compare.mjs`, `faults.mjs` | compare two runs; repeat each fault |
| `gaps.mjs` | the gaps known before round one |
| `team/run.mjs`, `team/again.mjs` | one wave done by one agent alone and by a captain with forks, with real models (costs money; ask first); `again` works a kept run out again, free |
| `REPORT.md`, `IMPROVE.md`, `CHECK.md` | what was found; the plan, waiting for the owner's yes; the lead's corrections to both |
| `BRIEF.md`, `sim.mjs`, `full.txt`, `cli.txt` | the first idea and the first try, in the engine only |

To change a mark or a row on purpose: edit it, then `{ date -u +%FT%TZ; sha256sum PROJECTS.md map.mjs MOVES.md; } > FROZEN.txt`, and say so. Runs made before and after are then not comparable row for row.

Needs: node 20 or later; Chrome from Playwright for the console pages (without it those checks say "no browser"); git in the LDGR folder for the old-build check (row A5).
