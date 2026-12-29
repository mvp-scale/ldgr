# To Fable: the pattern language, and what the simulation must become (29 December 2026)

The owner thinks this is the missing link. Review, improve and plan. Write no code, and change nothing in LDGR.

**Goal:** a lead can pick the right way to work from the registry, each agent reads only its own part, and the ledger shows whether it was worth it. The loop stays Learn, Do, Grade, Repeat.

## Read, in this order
`AGENTS.md`; `sim/PATTERNS.md` (the concept under review); `sim/CALLS.md` (the calls it rests on); `sim/DESIGN.md` (the flow, an earlier and thinner pattern idea); `sim/CHECK.md` and `sim/README.md` (what the simulation does and got wrong). `node dev/ask.mjs` finds your way in the source.

## 1. Is the concept right?
- Are five kinds right? Which overlap, and is anything missing? The likely weak seams: `agents` against `workflows` (both hold steps), and `tools` against the stack's tools, `--validator` and `--rerun`.
- Walk three real jobs through it, call by call: fix a bug alone; build a wave with a captain and crew; decide something with a pod. Then the same wave on a worker that cannot fork.
- Does every step map to a ledger call? Where it does not, say what LDGR would fail to see.
- What in LDGR's contract, modules, adapters, `--skill` and signing already does part of this? Cite file and line.

## 2. The language, on one page
The fewest fields and words that work, the allowed values of each, and who uses each: LDGR, the lead or the worker. Drop any that nobody uses. Then the five checks as exact rules, each with one bad file and the message it should give. Keep it easy to write by hand and quick to check. It must be real YAML.

## 3. The registry
How it is built, how a match is found, what one line holds, what `ready` and `brief` print from it and about how many tokens that costs, how a version is kept with a task, and how a pattern goes from trial to active to retired. Prefer no new command; if one is needed, say why.

## 4. The simulation, enhanced
- How it stops testing only the right order: every move, from every task state, by the holder, another agent and the owner, against a table of expected answers.
- How it keeps the test's own reading out of the token count.
- How it tests patterns: good and bad files, each pattern on each worker (works, falls back or refused), mixed teams, a crew member dying, a changed version, a retired pattern.
- How each `+` line in `CALLS.md` becomes a check that fails today.
- What scripts cannot prove, and the smallest real-agent run that could, with its likely cost. Do not run it.
- What to keep, change and remove in `sim/`. The baseline run stays comparable or is honestly replaced.

## 5. The order of work
Small rounds, each with what it proves, the files it touches and its risk. Say what should be cut.

## Rules
Write only `sim/PATTERN-PLAN.md`: about three pages, plain short words, the recommendation first. Provider facts: use official documents, cite them, and mark anything unproven. Mark each claim as checked, estimated or assumed. No commits, no other agents, no paid model calls; never read values in `.env`. No absolute paths in the file: a test refuses them. Nobody can answer questions: choose what is cheapest to undo, and note it. At most three questions for the owner.
