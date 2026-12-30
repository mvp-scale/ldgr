# How LDGR works

**You set the goal. Agents learn, do, grade and repeat.**

LDGR is one file in your project that remembers what was asked, what was done, who checked it and what was learned. Any agent can pick up where the last one stopped.

| | What happens | Who | Command |
|---|---|---|---|
| **Goal** | Say what you want and how it will be judged | You, or a lead agent | `ldgr task` |
| **Learn** | Read what is wanted and what others found out | Any agent | `ldgr go`, `ldgr brief` |
| **Do** | Do the work and show the proof | One agent | `ldgr start`, `ldgr done` |
| **Grade** | Test the proof, then say pass or fail | A different agent | `ldgr verdict` |
| **Repeat** | Save what you learned, then go again | Whoever learned it | `ldgr lesson` |

Stuck? `ldgr block` records the question. Want to watch? `ldgr serve` opens the console. Those nine are all most people need.

## The same loop at every size

| | Learn | Do | Grade | Repeat |
|---|---|---|---|---|
| **Project** | What are we trying to achieve? | Run the waves | Did the goal's number move? | Update goals and practices |
| **Wave** | Pull the goal and practices for this focus | Cut the work, hand it out | Did the wave reach its goal? | Save what the wave learned |
| **Task** | Read the brief | Do the work, show proof | A different agent checks | Save the lesson |

Goals, practices and lessons sit in one pool, the ledger. A wave names its focus, such as money, and its tasks draw only what applies to it.

**Nothing in the pool for that focus?** The wave pauses, and a short recon goes first. It asks the owner up to three questions, looks at what is already known, and proposes a goal, what each area is built on and a few practices. The owner says yes to the tools once. A different agent grades them. A pass puts them in the pool; a fail strikes them. Arguing with a practice already held works the same way.

## One task, all the way round

This is real output, shortened. The first try fails, and the tool says what comes next each time.

The project already has a goal and a few practices. In a new one, LDGR first suggests a short recon.

**Goal.** The lead says what "fast" means before anyone starts.

```
$ ldgr task "Make search fast" --accept "95 of 100 searches finish within 1 second" --step "find and fix the slow part" --who lead
next: Learn. ldgr brief T1, then ldgr start T1 --who <you>
```

**Do.** Ana takes it, does the work and shows a test.

```
$ ldgr start T1 --who ana
$ ldgr step T1 1 --who ana
$ ldgr done T1 --who ana --evidence test:short-searches
next: Grade. A different agent: ldgr verdict T1 --result pass|fail --who <you> --evidence test:<file>
```

**Grade.** Ben tries long searches too, and catches a mistake.

```
$ ldgr verdict T1 --result fail --who ben --evidence test:all-searches "88 of 100, long searches are slow"
next: Repeat. Say why it failed: ldgr postmortem T1 --cause <cause> --resolution retry ...
```

**Repeat.** Ana says why, tries again and passes. Then she saves the lesson.

```
$ ldgr postmortem T1 --cause task-definition --resolution retry --who ana --evidence test:all-searches "Only short searches were tested"
$ ldgr start T1 --who ana
$ ldgr done T1 --who ana --evidence test:all-searches
$ ldgr verdict T1 --result pass --who ben --evidence test:all-searches "97 of 100"
$ ldgr lesson "Test long searches as well as short ones" --pattern real-cases --who ana
```

**Learn, on the next task.** Whoever takes it sees the lesson before starting. That is the point of the loop.

```
$ ldgr brief T2
T2  Make filters fast
lesson   K1 Test long searches as well as short ones
accept   1. 95 of 100 filters finish within 1 second
```
