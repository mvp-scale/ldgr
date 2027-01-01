# The core patterns

A proposal for the owner to agree to (T61, 1 January 2027). A pattern is a small file, 30 lines at most, that says how a kind of work is done. Core patterns come with LDGR; a project adds its own, and its own wins by the same name (`docs/names.md`, section 6). The code knows how to read a pattern, never which ones exist.

| Kind | Answers | Core set |
|---|---|---|
| **Teams** | Who works together? | solo, captain, pod, scout, relay |
| **Workflows** | In what order? | new-feature, batch-research, release |
| **Skills** | How is it done well? | build, fix, research, review |
| **Tools** | What checks it? | unit-tests, page-render, link-check |
| **Workers** | What does it run on? | claude-code |

**Ready** means a file that ships today. **Drafted** means a file is written, in `sim/patterns-proposed/`, and LDGR's own check accepts its shape; nobody has used it yet.

## Teams: who works together

| Name | What it is | Use when | Not when | Who is in it | State |
|---|---|---|---|---|---|
| **solo** | One agent does one task | one agent can do it alone; the default | never wrong, only slower | 1 worker | ready |
| **captain** | One reads what all need, then shares it with the others | 2 or more tasks of a wave need the same long read | the tasks change the same files | 1 captain, 2 to 5 workers | ready |
| **pod** | Several opinions, one decides | a hard choice one opinion should not settle | a test can settle it | 1 holder, 2 to 3 members | ready |
| **scout** | Light agents read, and hand back a short finding | much must be read before a little is written | the reading is small, or needs judgement | 1 worker, 1 to 3 scouts | drafted |
| **relay** | One agent takes over from another on the same task | the task outlasts one agent's memory, or a try failed | it fits one agent | workers, one at a time | no file: the normal loop does it (`note`, clear, `go`) |

Two rules stand beside the teams and are not teams. **Ladder:** give a task to the lightest model that has passed that kind of work; one step up after a fail. **Side by side:** up to three at once, only on tasks that share no files. Grading is in no pattern: it follows every task, by an agent who had no hand in it.

## Workflows: in what order

The owner's meaning: a process repeated again and again, several tasks done the same way in a set order, with no agent choosing the order. Each task needs the one before, and each is graded.

| Name | What it is | Use when | Not when | Its tasks, in order | State |
|---|---|---|---|---|---|
| **new-feature** | Look, build, then try it as a person would | something new that people will use | one small change: use the skill build | Look first · Build it · Try it | ready as `look-build-try`; renamed, with its skills named |
| **batch-research** | Many like questions sent in bulk, at the lower batch price | much reading, and the answers can wait | under 20 questions, or needed now: use scouts | Write the questions · Ask a few first · Ask them all in bulk · Check and gather | drafted |
| **release** | Finished work goes out to people | others will install it | nobody outside will use it | Check everything · Owner tries it · Send it out | drafted |

**batch-research and scout** both read a lot. Scouts are for now: a few agents, minutes. A batch is for later: many questions, one price, no talking back, so the questions are tried on five first. LDGR does not send the batch: it holds the questions, the cost (`--price batch`) and the grade.

## Skills: how is it done well

| Name | What it is | Use when | Not when | Its steps | State |
|---|---|---|---|---|---|
| **build** | Make something new, with its check first | something new is wanted | it worked once and is broken | a failing check · built, and it passes · every other check still passes | ready |
| **fix** | Mend a fault so that it cannot return | something that worked is broken | it never worked | a check that fails from the fault · mended, and it passes · every other check still passes | ready |
| **research** | Find out before anyone builds | something must be known first | a test can answer it | the question, and what an answer would change · each finding names its source · what is not known is said | drafted |
| **review** | Look for faults in finished work | work is looked at for faults | one pass rule settles it: that is the grade | own cases, not the author's · each fault seen twice, with the way to show it · what was not looked at is said | drafted |

## Tools: what checks it

A tool names one command, which ends with 0 only when the work is right. The command is the project's own: these three are a name, a "use when" and an empty place for it.

| Name | What it checks | Use when | State |
|---|---|---|---|
| **unit-tests** | the tests pass | the work is code with tests | drafted |
| **page-render** | every page draws, wide and on a phone, with no error | a page or screen is changed | drafted |
| **link-check** | no link is broken | pages or documents link to each other | drafted |

`check`, which ships today, is an empty example of the same thing: these replace it.

## Workers: what does it run on

The word for the PROGRAM an agent runs in. (An agent who does work is also called a worker, `worker-3`; the two are kept apart by "runs on".)

| Name | What it is | Its models, light to top | Shares a read by | State |
|---|---|---|---|---|
| **claude-code** | Anthropic's command line | haiku, sonnet, opus, fable | fork | ready |

codex, gemini and local were named on 29 December and never defined. Each needs an adapter, and somebody who uses it: not core yet.

## Left out, and why

| Named | Why it is not in the core |
|---|---|
| router, dispatcher | the captain hands out work, by the ladder rule and `ldgr go` |
| judge | it is the Grade step, and LDGR's own rule |
| bug fix, as a workflow | one task with the skill fix does it |
| squad | a wave has one captain; needed only with two |
| small-change, write, page, links | examples in `docs/extend.md`, for people who write their own |
| debate, panel | the pod |

## For the owner

1. Is this the whole list? Anything missing, or not wanted?
2. Is batch-research what was meant on 27 December: "a lot of reading.. cheaper to kick off a batch process and just get that batch oriented information back"?
3. Three names changed from the files: crew to workers, look-build-try to new-feature, check to three named tools.
