# LDGR

**Agents come and go. The work stays.**

LDGR is the ledger your AI agents keep. A goal goes in, proven work comes out, and every task goes round the same loop until someone else passes it.

![The ledger loop: a goal goes in, the task goes round Learn, Do, Grade and Repeat, and proven work comes out](docs/assets/ledger-loop.gif)

The last two scenes come from a small lab of nine builds. It tested written practices, not LDGR itself.

## Start

You need Node 20 and nothing else.

```bash
git clone https://github.com/mvp-scale/ldgr
node ldgr/dist/ldgr.mjs install
node ~/.ldgr/ldgr.mjs init --project ~/my-project
```

`install` is typed once, in your own terminal. It puts the one program in `~/.ldgr/`; your projects hold only their ledger.

Coming from 2.0.0? Install, then type `node ~/.ldgr/ldgr.mjs upgrade` in your project: `.ledger/` becomes `.ldgr/`, LDGR's own lines in `AGENTS.md` follow, and the ledger is not rewritten.

Before any agent starts, set your key: in your own terminal, in that folder, type `node ~/.ldgr/ldgr.mjs key`. It signs your approvals, so no agent can approve as you.

Now open your agent in that project and say what you want:

> Use LDGR. I want search to feel fast: 95 of 100 searches should finish within 1 second.

LDGR leaves your agent a short note on how to work, and tells it what comes next after each command.

## The loop

Think of a team where people change every day, and one book they all write in.

1. **Learn.** Read what is wanted, and what others already found out.
2. **Do.** One agent does the work and shows the proof. No proof, not done.
3. **Grade.** A different agent says pass or fail. Nobody passes their own work.
4. **Repeat.** Save the lesson, then go again. The next agent starts with it.

![The four steps, what you type at each one, and what LDGR will not let through](docs/assets/steps.png)

## See it run

Ana finishes. LDGR asks for proof. Ben tests what Ana did not, and the mistake stops there.

![A run in six moments: the commands on the left, the ledger filling in on the right](docs/assets/run.gif)

The commands and replies are real, shortened to fit. The search project is made up. [Read the whole run](docs/how-ldgr-works.md).

## It finds out before it starts

When a group of tasks has no goal to measure, no best practices to hold to, or nothing chosen to build on, LDGR stops it and sends an agent to find out first. The agent recommends a tool; you say yes once. **Best practices go through the same loop as the work.**

![Work with nothing to aim for pauses, gets a short recon, is graded, and then starts](docs/assets/recon.png)

## See where it stands

`ldgr serve` opens a live console: what is running, what needs you, what is left, the stack, and what it has cost, by model and by task.

An agent that is not sure stops and asks. You answer with one line, and it carries on.

![The LDGR console for an example project](docs/assets/console.png)

## One folder, and it is yours

No server to run, no account, no telemetry. `init` adds `.ldgr/`, the ledger, and `AGENTS.md`, a note for your agents: commit both and they travel with your code.

![Your agents write to one folder in your project, and you watch the console](docs/assets/inside.png)

## Drive it by hand

One task, start to finish:

```bash
cd ~/my-project
alias ldgr='node ~/.ldgr/ldgr.mjs'
ldgr task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"
ldgr start T1 --who ana
ldgr step T1 1 --who ana
ldgr step T1 2 --who ana
ldgr done T1 --who ana --evidence command:"npm test"
ldgr verdict T1 --result pass --who ben --evidence command:"npm test"
ldgr serve
```

## What it cannot do

- **Judge a proof.** LDGR makes sure there is one. Whether it is any good is the second agent's job.
- **Stop someone set on rewriting history.** Lines are chained, so accidents and careless edits show. Your key signs approvals, not every line.
- **Show a long track record.** It is well tested, but early: no large project has run on it yet.

## More

- [How it works](docs/how-ldgr-works.md)
- [Every command, with an example](docs/commands.md)
- [Reference](docs/reference.md)
- [Ready-made teams, workflows, skills and tools](docs/patterns.md), and [how to add your own](docs/extend.md)
- [Writing a pass mark](docs/acceptance-criteria.md)
- [Working on LDGR](AGENTS.md)

Licensed under [Apache-2.0](LICENSE).
