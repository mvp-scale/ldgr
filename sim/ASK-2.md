# To Fable: design how LDGR runs a whole project (29 December 2026)

Review and improve this brief first. Plan only: build nothing.

**Goal:** a project has one ledger, and one or more agents work from it. Every trip round Learn, Do, Grade, Repeat makes the next one better and uses fewer tokens.

## 1. Start with the whole flow
Follow one project from an empty folder to finished: foundation, goals, waves, tasks, dispatch, work, grade, lesson. For each step: who acts, what they read, what they record, what happens next. Everything below fits that flow or is left out.

## 2. Drafting the work
Good tasks are where most of the saving starts. Say how to draft a task so that it has one result, a pass rule and proof; names what it waits for and which files it touches; can run beside others without clashing; and carries only the context it needs, by ID.

## 3. Dispatch
LDGR runs no model and launches nothing: it records, checks and says what fits. A lead agent decides. Give a simple rule for choosing among a few patterns, and say when each costs more than it saves.

| Pattern | Meaning |
|---|---|
| Solo | One agent does the task. The default |
| Captain | One agent reads the shared context; the crew are forks of it and reuse that cached read, so nobody pays to read it again. The saving is the reused read, not the delegating |
| Pod | A few agents argue a hard decision, one decides, the ledger keeps the reasons |
| Router | A cheap check picks the agent type, model and effort |
| Judge | A different agent grades against the pass rule |

## 4. What the ledger must guarantee
- **State:** anyone can see what is happening and whether it is moving forward, not only alive.
- **Identity:** each agent is distinct, each task has one holder, a returning agent keeps its name.
- **Safe repeats:** the same command sent twice counts once; late or simultaneous commands are handled cleanly.
- **Transparency, reproducibility, governance:** who did what, on what proof, with which model; work can be checked again; the owner's yes cannot be faked.

## 5. Learning
Grades must improve what the next agent reads. Lessons that help are kept, repeats merge into one rule, the rest stop being sent.

## 6. Patterns folder (the owner's idea, agreed)
Dispatch and drafting use small pattern files, in two kinds: `agents` (how agents work together; the table above is the first five) and `skills` (how one kind of work is done well, such as research, build, fix, review). A task names its patterns by ID and an agent reads only those. They are instructions, never code.
- Define the fewest fields that work (a starting idea: name, use when, not when, roles, what each reads, done when).
- Say where LDGR's own and a project's patterns live, how a project overrides one, how each is versioned and approved, and how its results are scored (first-try passes, tokens per passed task). A new one earns its place by beating Solo.
- Check first whether the contract, modules, adapters and a task's `skills` already cover part of this. Extend them before adding anything.
- "Pattern" is already the tag on a lesson (`--pattern`). Settle that clash; renaming it to a tag is the first idea.

## Settled by the owner
Agents are started by a lead agent or by the owner, sometimes both at once. All share one folder. An agent drafts goals and the plan; the owner approves. Agents may add tasks under an approved goal. Only work that depends on research waits for it. Any other agent may grade. LDGR gives out agent names.
**Still open:** when a quiet agent's task may be released. "Quiet" may mean working, waiting for the owner, ended, back with no memory, or stuck, and half-made changes stay in the shared folder.

## Found since the simulation, by the lead (check before relying on it)
- Typed twice by one agent, these are recorded twice: goal, a goal's count, wave, task, decision, lesson, step, handoff, postmortem, ceremony.
- Writes queue safely under one lock; a second `start` on held work is accepted by rule, and a late `done` by the old holder only warns.
- Practices are scored (judged, passed first time, broken); lessons are not, and a brief takes the newest three in scope.

## Read, in ldgr/ unless said
`AGENTS.md`; `node dev/ask.mjs` to find your way, then only the lines you need; `sim/CHECK.md` before `sim/REPORT.md` and `sim/IMPROVE.md` (it corrects both); `../ldgr-field/foundation/PLAN.md`; the decisions of the earlier debate in `../ldgr-field/debate/` (posts 43, 45, 46, 47, 54, 55 of `debate.db`; `talk.mjs` reads it), which covered commands, targets, drafting, budget and patterns. Say where you disagree with any of them.

## Hand back: `sim/DESIGN.md`, short, plain words
1. What you changed in this brief, and why
2. The flow, on one page
3. What LDGR has, lacks and should remove
4. The dispatch rule, a model task card, and one worked pattern file of each kind
5. Changes in order, each with its expected saving, risk, and the files it touches
6. How the simulation will prove it: one agent, a captain with a crew, and a pod, measured on first-try passes and tokens per passed task; and what scripted agents cannot prove
7. At most three questions for the owner

## Limits
Few commands, no new service, nothing hardwired. Prefer removing to adding. Mark every estimate as one. Write only `sim/DESIGN.md`; change nothing else. No commits, no other agents, no paid calls. Never read values in `.env`. Leave `_remove_at_restart/` alone.
