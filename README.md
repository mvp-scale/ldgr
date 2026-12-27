<p align="center"><img src="docs/assets/wordmark.svg" width="320" alt="LDGR"></p>

<h3 align="center">Agents come and go. The work stays.</h3>

<p align="center">LDGR is the ledger your AI agents keep: what was asked, who did it, the proof, and what was learned.<br>One file in your project. No account, no server, nothing to install but Node 20.</p>

<p align="center"><img src="docs/assets/loop.svg" width="900" alt="The LDGR loop, drawn as one ledger page with four columns. Learn: read what is wanted and what others found out. Do: one agent does the work and shows the proof. Grade: a different agent says pass or fail. Repeat: save the lesson, and the next agent starts with it."></p>

## In plain words

Think of a team where people change every day. LDGR is the book they all write in.

1. **Learn.** Before starting, read what is wanted and what earlier people found out.
2. **Do.** One person does the work and shows that it works.
3. **Grade.** Someone else checks, and says pass or fail.
4. **Repeat.** Write down what you learned, so the next person starts ahead.

You say what you want and how you will know you got it. Your AI agents do the rest, and you can open the book at any time to see where things stand.

## Start

```bash
git clone https://github.com/mvp-scale/ldgr                  # once, anywhere
node ldgr/dist/ldgr.mjs init --project ~/my-project          # asks a few questions, then puts LDGR in the project
cd ~/my-project
alias ldgr='node .ledger/ldgr.mjs'                           # optional: this page says ldgr for short
ldgr task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"
ldgr start T1 --who ana
ldgr done T1 --who ana --evidence test:first.test.js
ldgr verdict T1 --result pass --who ben --evidence test:first.test.js
ldgr serve                                                   # the live console, at http://127.0.0.1:18766
```

Then point your agent at the project. `init` leaves it a short `AGENTS.md`, and LDGR prints what comes next after each command.

## One task, start to finish

<p align="center"><img src="docs/assets/run.svg" width="900" alt="One task in the ledger. Ana says it is done, citing a test of short searches. Ben fails it: 88 of 100, long searches are slow. Ana records why, tries again and passes at 97 of 100. She saves the lesson: test long searches as well as short ones."></p>

Ana's first proof looked fine. Ben checked what she had not, and the mistake stopped there. The next agent's brief opens with her lesson. *(The story is made up; the entries are LDGR's own. [Read it in full](docs/how-ldgr-works.md).)*

## Nine commands

| | Command | What it does |
|---|---|---|
| **Goal** | `task` | Says what you want and how it will be judged |
| **Learn** | `go` | Shows what comes next and what is stuck |
| | `brief` | Gives one task its goal, rules and lessons |
| **Do** | `start` | Takes the task, so nobody else does |
| | `done` | Says it is finished. Refused without proof |
| | `block` | Stops, and asks the exact question |
| **Grade** | `verdict` | Pass or fail. Refused on your own work |
| **Repeat** | `lesson` | Saves what the next agent should know |
| **Watch** | `serve` | Opens the console |

There are more for when you need them: [every command, with an example](docs/commands.md).

## Nothing to aim for yet?

A group of tasks, called a wave, pauses until it has a goal you can measure and best practices to hold to:

```text
W1 is paused: no goal that can be measured, and no practices for money
```

A short recon goes first. It asks you up to three questions, looks at what is already known, and proposes a goal and a few practices. They count only once a different agent has passed them. **Best practices go through the same loop as the work.**

## See where it stands

<p align="center"><img src="docs/assets/console.png" width="900" alt="The LDGR console for an example project: progress, what needs attention, what comes next, and what has been spent."></p>

## What it promises, and what it cannot

- **It refuses** finished work without proof, a grade from whoever did the work, and a plan over budget.
- **It shows** a changed or missing line, because each entry is chained to the one before. That catches accidents, not someone set on rewriting it.
- **It cannot tell** whether a proof is any good. That is what the second agent is for.
- **It is early.** It is well tested, but no large project has run on it yet.

## More

[How it works](docs/how-ldgr-works.md) · [Every command](docs/commands.md) · [Reference](docs/reference.md) · [Writing a pass mark](docs/acceptance-criteria.md) · [Working on LDGR](AGENTS.md)
