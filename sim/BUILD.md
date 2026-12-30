# To Fable: make the ledger the working memory (29 December 2026)

Plan only. The owner sees the plan before anything is built. Work happens on the branch `ledger-go`.

**Goal:** clear any agent at any time, type `ldgr go`, and the work carries on from the same place, reading only what the current wave needs.

**What LDGR is:** the one place that knows the goal, the work, the decisions and the proof. It keeps agents on track and lets the owner see when one is not. Start, Learn, Do, Grade, Repeat is the product. Agents keep the same eight commands (go, brief, start, step, done, block, verdict, lesson). Every line in `CALLS.md` that works today still works. A task is a real work package in a wave, not a one-function job.

## The work, in this order
**0. Clean ground.** A linter (none today) and its fixes as a separate change. The menu in `CALLS.md` as a test. A test that extensions do not reach into the core. God functions and god files: split only where it makes the coming work simpler or safer, with behaviour unchanged and proven so. The simulation fixed as `PATTERN-PLAN.md` section 5 says: every move from every state, the test's own reading kept out of the count, a check for each `+` line, a new baseline.

**1. `go`, by level.** Lead: goal, this wave, who is running, who is stuck, what needs the owner, what to hand out next. Worker: its own package, or the next it can take. Planner: the whole project, only when planning. A token limit for each, shown to hold as a project grows. Safe to clear: `go` lists what is loose (work in hand with no recent note, open questions, work with no grade). Recording a choice takes one short command; use what exists first.

**2. Honest.** One holder for a task; a repeated command counts once; a restart never erases a question or skips a reason; proof that names a file must exist (a command, commit or address is proof too); work does not start before what it needs, and only dependent work waits; nobody grades work they advised on; the owner's answer wins.

**3. Trouble shown early,** in `go` and the console: going dark, deciding alone, drifting from the goal, claiming it is done, working in isolation, repeating a mistake. For each, what LDGR can detect and what it cannot. Lessons that help come first, not the newest.

**4. Patterns, optional and last.** Five kinds, the owner's decision: teams, skills, workers, tools, workflows. A tool is one command that checks something. A workflow is a fixed order across tasks that LDGR holds, so no agent or skill can skip a step. Files, never code; checked, versioned and approved through the contract. With patterns off, nothing changes and nobody reads more. Skills are read only when a task needs them, and scored so a poor one is improved. This replaces the three kinds in `PATTERN-PLAN.md`; keep the rest of that plan where it still fits.

**5. Extending it.** Three rings: the core (LDGR only), hooks (modules and adapters, one file each), patterns (anyone, no code). Name the hooks that exist and comment each. A dry run for users: the real LDGR with a stand-in agent, showing the calls, what each agent reads, and what happens on a failure. A short guide by "I want to…", with one worked example for each kind. Ports and adapters fit what is there: name and protect the edges, do not restructure for the shape's sake.

## Rules
- Each change names the step of the loop it improves and the agent problem it solves, or it is left out.
- Remove before adding. No new command for agents, no new service, one job for each file. Do not grow `core/engine.mjs` or `core/store.mjs` beyond the lines a rule needs.
- Each fix starts with a failing test. Old ledgers still read the same.
- Two choices still open: when an agent must stop and ask (idea: if it touches the goals, the stack or another package; otherwise record it, carry on, and show it), and when a quiet agent's task may be taken.

## Read
`AGENTS.md`; `research/` first, then only the lines it points to; `CALLS.md`, `PATTERN-PLAN.md`, `CHECK.md`, `IMPROVE.md`; `DESIGN.md` for the flow. `node dev/ask.mjs` finds the rest.

## Hand back: `sim/PLAN.md`, about four pages
1. The three `go` screens, with token counts
2. The work packages in order, by wave. For each: the loop step it improves, the files it alone may change, what it needs, the test that fails first, done when, risk, and the model to build it. Mark which can run side by side and which touch the same file
3. The god functions worth splitting, and those to leave
4. The hooks, and the outline of the guide
5. How each part is proven: the menu test, the clear test, the moves table, and the real-agent test with its cost, not run
6. What to cut, and at most three questions
