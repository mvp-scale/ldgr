# LDGR, call by call (29 December 2026, second version)

Written by the lead, checked by a Fable agent that did not write it; its main faults were typed again by the lead and hold. No mark: works today. `+` is proposed and not built. `…` is shortened.

Typed in order by `test/calls.test.mjs`, which found what the menu leaves out: the owner's yes to a tool is taken only once its recon has passed (T3 is started, done and graded first); T2 is filed by nobody; and the lock needs T2 passed too.

```
START  the owner, once, in their own terminal
  ldgr init
  ldgr key                                        -> approvals are signed from now on

LEARN  the lead plans
  ldgr goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200" --who lead   -> G1
  ldgr standards --start base --who lead          -> S1 to S5
  ldgr wave W1 --title Split --goal "A bill is split" --who lead                                        -> W1
  ldgr task "Split a bill" --accept "0 of 200 bills differ by a cent" --step … --wave W1 --moves G1 --who lead   -> T1
  task … --skill build --touches split.mjs --rerun "<check>"      the card: its pattern, its files, its check
+ owner: ldgr decision "yes to the plan" --approves G1,W1 …       nothing starts before this; later tasks under G1 need no yes
  task, goal, lesson, step sent twice             -> already recorded as T1

LEARN  research, only where an area needs it
  ldgr task "Recon: money" --recon money --wave W1 --accept … --step … --who lead   -> T3
  ldgr decision "why this one" --pick <tool>|none --area money --over "other: why not" --evidence url:<page> --from T3 --who rae
  owner: ldgr foundation yes                                  the tool, and all else that waits
  only tasks in that area, or that need T3, wait
  pod: one agent holds T3, the others add ldgr note T3 "…", an agent outside the pod grades

LEARN  hand out the work: the lead or the owner
  ldgr ready                                      -> T1  -  Split a bill
  patterns released, a graded task with a skill   -> ready says: T5  -  Split a tip · build: 1 of 1 passed first time
+ ldgr ready   -> T1 · build · haiku passed 4 of 5 first time · hand over: ldgr brief T1
+              -> T4 · waits for a grade · hand over: ldgr brief T4
+              -> T5 · a7 silent 31 minutes · when it frees
  ldgr go W1                                      -> a captain's shared read of one wave; then its crew: ldgr brief T1

LEARN  an agent arrives
  ldgr go                                         -> the lead's screen: what needs the owner, who runs, what to hand out
  ldgr go --who ana                               -> the worker's screen: its own work, what to type
  ldgr go all                                     -> to plan: goals, waves, decisions, every open task
  ldgr brief T1 --who ana                         -> everything for one task

DO
  ldgr start T1 --who ana
+ ldgr start T1                                   -> "you are a7": the name is given at the first write, and kept
  start on work in hand                           -> refused: a7 has it
  start on an unanswered question                 -> refused: T1 waits for an answer
  ldgr step T1 1 --who ana --sure high
  ldgr done T1 --who ana --evidence test:split.test.mjs           or command:"npm test", commit:<hash>, url:<address>
  done or verdict naming a test: or file: that is not there       -> refused
  step or done from an agent that lost the task                   -> refused: a8 has it
  stuck:    ldgr block T1 "the exact question" --who ana --type decision
            ldgr answer T1 "the answer" --who owner
  stopping: ldgr note T1 "what is done, what is next" --who ana

GRADE  a different agent; the owner, when there is no other
  ldgr verdict T1 --result pass --who ben --evidence test:check.mjs
  ldgr verdict T1 --result fail --failed 1 --who ben --evidence test:check.mjs "what went wrong"
  ldgr postmortem T1 --cause skill --resolution retry --who ben --evidence test:check.mjs "why it failed"
  start after a fail                              -> refused until the postmortem; then anyone may take it
  a pass, or a fail with its cause                -> scores the skill and the team, at the first grade
+ a pass, or a fail with its cause                -> scores the model

REPEAT
  ldgr lesson "Give odd cents to the first people" --pattern rounding --scope money --who ben   -> K1
  three on one tag: ldgr practice "the one rule" --check … --area money --from K1 --who lead
  wave done:        ldgr ceremony --closes W1 --who lead "what was learned"
  project done:     ldgr goal G1 --now "0 of 200" --evidence test:count.mjs --who cy
                    owner: ldgr foundation yes                      first, if anything waits: nothing is locked unsigned
                    owner: ldgr decision "all goals met" --lock on --evidence test:count.mjs

LEARN  again
  ldgr brief T2 --who cy                          -> holds K1, while it is among the three shown
  the lessons that helped come first, not the newest: a task's first grade scores what its brief held
```

An ordinary agent needs eight: go, brief, start, step, done, block, verdict, lesson. Nothing proposed adds a command.
