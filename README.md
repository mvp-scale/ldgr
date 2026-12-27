# Ledger

**Agents come and go. The work stays.** Ledger is one file in your project that remembers the goal, the plan, the proof and what was learned, so any person or AI agent can pick up where the last one stopped.

It needs Node 20 or later and nothing else: no install, no account, no network.

```bash
git clone https://github.com/mvp-scale/ldgr                  # once, anywhere
node ldgr/dist/ldgr.mjs init --project ~/my-project          # asks a few questions, then puts the tool in the project
cd ~/my-project
alias ldgr='node .ledger/ldgr.mjs'                           # optional: the rest of this page says ldgr for short
ldgr task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"
ldgr start T1 --who ana
ldgr done T1 --who ana --evidence test:first.test.js
ldgr verdict T1 --result pass --who ben --evidence test:first.test.js
ldgr serve                                                   # the live console, at http://127.0.0.1:18766
```

What your project gets:

```
.ledger/
  ldgr.mjs             the tool and the console, in one readable file
  ledger.jsonl         the record: one line for each thing that happened
  ledger.jsonl.head    its pin, which shows if a line was changed or lost
  config.yaml          your settings
  contract/            the rules, locked once released
```

Commit the whole folder. A fresh clone then runs as it is, and the tool and its data always match. A short `AGENTS.md` tells agents how to use it; if you already have one, it is kept and `init` prints the line to add. The console updates by itself while `ldgr serve` is running.

**A newer version:** `git pull` in the clone, then `node ldgr/dist/ldgr.mjs upgrade --project ~/my-project`. Only the tool changes, and only if it can read your ledger.

## How this works

**Nobody says "it works" without showing it, and someone else checks.** Everything here serves that.

You set the goal: `ldgr task "..." --accept "what must be true"`. Then agents go round the same four steps, which are the letters of LDGR:

| Step | In plain words | What the agent types |
|---|---|---|
| **L**earn | Read what is wanted, how it will be judged and what others found out | `ldgr go`, then `ldgr brief T7` |
| **D**o | One agent takes it, does it and shows the proof | `ldgr start T7`, then `ldgr done T7 --evidence test:<file>` |
| **G**rade | A different agent tests that proof and says pass or fail | `ldgr verdict T7 --result pass --who <you> --evidence test:<file>` |
| **R**epeat | Save what the next agent should know, then go again | `ldgr lesson "one sentence" --pattern <tag>` |

After each command the tool prints what comes next. `ldgr help` shows only these few commands; every other one still works, and `ldgr help all` lists them. [Every command, with an example](docs/commands.md).

The agent types a plain command. `ldgr` checks it, builds the JSON record and adds it as one line to `.ledger/ledger.jsonl`. Agents never write JSON themselves; YAML is used only for the settings and the rules.

Then the next task starts, knowing more than the last one did. Lost? `ldgr go` says what comes next. For a walk through it, open `ldgr serve` and choose How it works.

**A big problem is many small ones.** Split it into waves, each with one goal. Split a wave into tasks one agent can finish and one check can prove. Do the riskiest unknown first, while changing course is still cheap. When a wave ends, close it with what was learned: `ldgr ceremony --closes W1 "what was learned"`.

### Goals, principles and best practices

They live in the ledger, as lines, because they grow with the work. Every task's brief starts with the ones that apply to it.

| What | Say it once | Then |
|---|---|---|
| **Goal**: what must be true, and how it is counted | `ldgr goal "Customers never lose a cent" --measure "wrong balances" --target "0 of 200"` | `ldgr goal G1 --now "3 of 200" --evidence test:<file>` as it is measured |
| **Approach**: how it will be done and tested, how sure you are, what nobody has decided | `ldgr approach "..." --tests "test first" --confidence new --unknown "Does credit expire?"` | State it again when it changes |
| **Practice**: a rule, how someone else checks it, and where it applies | `ldgr standards --start base,money` | `ldgr practice "..." --check "..." --area all --from K1` turns a lesson into one |

**No goal or practices yet?** A wave is paused at its first task until it has a measured goal and practices for its area. The tool offers a short recon: `ldgr task "Recon: money" --recon money --accept "one measured goal and at most 7 checkable practices"`. What it proposes with `--from T7` is held once a different agent passes the recon, so best practices go through Learn, Do, Grade, Repeat like any other work.

A task says what it touches, or takes it from its wave: `ldgr task "..." --accept "..." --area money --moves G1`. Each practice keeps a score: how many tasks started with it, and how many of those passed their first check. Replace the ones that do not help with `--supersedes`. `ldgr standards` shows them all, and so does Goals & practices in the console.

### If you lead the work

| You want to know | Look at |
|---|---|
| What is next, and what is stuck? | `ldgr go` |
| How far along are we? | `ldgr serve`: every wave and task, in a browser |
| What does it cost? | `ldgr plan --est 2.50 --task T7` reserves money first, and is refused over budget. `ldgr go` shows the total |
| Is finished work still true? | `ldgr verify-all` runs the proofs again |
| Are we learning? | `ldgr go` names the lessons that keep repeating. Fix the cause of those first |

### What the tool does, and what it leaves to you

- **It refuses** finished work without evidence, a verdict from whoever did the work, planned spending over budget, and long text.
- **It only warns** about a task with no pass rule, no steps, or too many notes, until you decide to enforce the rule.
- **It cannot know** whether the evidence is good, or what a job cost if nobody recorded it. A good checker and honest cost lines still matter.

Money, reruns and lessons come with modules, which `init` turns on from your answers.

## The questions

| Question | Answer | Turns on |
|---|---|---|
| What is this project called? | default: the folder name | |
| What runs here? (pick any; default `agents`) | `agents` | sessions, knowledge, standards |
| | `people` | nothing extra |
| | `jobs` | runs |
| | `paid-models` | spend, runs |
| Spending limit in USD? (only with `paid-models`; default none) | a figure | the spend guard |
| Can finished work be checked again by a command? (default yes) | yes | recheck |
| Does the work collect outside pages or documents? (default no) | yes | sources |
| Do you want work tied to a customer journey? (default no) | yes | journey |
| Add the Claude Code skill and guard? (only if `.claude/` exists; default no) | yes | the skill, one hook |

Without a terminal, pass `--yes` with flags (`--runs agents,jobs --research yes`) or `--answers answers.yaml`. `--dry-run` shows what would be created. Change your mind later with `ldgr module on|off <id>`; it is recorded as a decision. Add the Claude Code skill and guard later, or bring them up to date, with `ldgr claude on`.

The settings file is changed in one place only (the hook is added to the text; nothing else is rewritten), links are written through and permissions kept. Every file is checked for writing before the first one is written.

## What is always on

Waves, tasks and steps; bugs with a computed priority; block and drop; done with evidence; an independent verdict; post-mortems, opportunities, ceremonies and decisions; focus; rules that warn first and can be promoted to refuse; a hash chain with a head pin; contracts that are locked once released. `ldgr help all` lists every verb in your project.

| Module | What it adds |
|---|---|
| sessions | `handoff`, and `go`: one screen to restart from |
| recheck | `task --rerun "<command>"`; `done` runs it and keeps the output; `verify-all` shows what changed |
| spend | `cost`, `plan` and `budget`; a project guard, wave and task budgets; a plan over budget is refused |
| runs | `run`: what is running where, when it is due, how to collect it |
| knowledge | `lesson` and `assumption`, superseded rather than edited; repeats are counted; `lessons [word]` finds them |
| standards | `goal`, `approach` and `practice`; every task's brief shows the ones that apply; `standards` lists them all |
| sources | `source` and `has-source`: nothing is collected twice |
| journey | stages, domains, capabilities and people from the contract; tasks name where they work |

Rerun commands run only from `done` and `verify-all`, in the project folder, without a shell (no pipes; use `sh -c "..."` if you need them). The console never runs anything. A rerun command must exit 0 and print exactly one line holding a JSON object. The time limit is 300 seconds (`rerun_timeout_s` in `config.yaml`). Whatever the command started in its process group is stopped when it finishes, fails, runs out of time or `ldgr` is interrupted; a program that starts its own session escapes this. Inside a rerun `LDGR_IN_RERUN` is set, and `done` and `verify-all` are refused.

`verify-all` runs commands recorded in the ledger, so read them before running it on a ledger you did not write.

## Spending

Which task and wave a cost belongs to follows from the plan it settles, the run it names or the task; a different wave or task is refused. A cost is always recorded, since the money is gone, and warns when it takes a task, wave or the project over budget.

The guard is `budget` in `config.yaml`, and the ledger records it. Change it with `ldgr budget <usd|none> "why"`, which saves both. If the file is edited by hand the two disagree and every new plan is refused until `ldgr budget` records the right figure. This puts a change on the record; it does not stop whoever can run `ldgr` from making one.

## What a line may hold

The ledger is an index, not a store: a line says one thing and names the file that holds the detail.

| Limit | Value | Over it |
|---|---|---|
| Text in your own words (note, lesson, reason, handoff field) | 200 characters | refused |
| Any other field (address, command, criterion) | 500 characters | refused |
| Evidence on one line | 10 pointers | refused |
| The same note on the same task | once | refused |
| Notes by one agent on a task since it was started | 5 | warned |

Lines written before these limits still read back. The output kept by `rerun` has its own limit of 4,000 characters. Any number of agents may write: one at a time holds the lock and the rest wait up to 60 seconds.

## When the ledger is refused

`ldgr check` names the problem. A line edited, removed or moved, a blank or cut-off line, or a missing pin is refused: restore the file from version control. The one repair is `ldgr pin-head`, for a crash between writing a line and pinning it; it adopts only the line the writer recorded it was about to write. A missing pin takes `ldgr pin-head --adopt` after you have checked the history; it says when git could not confirm it. A write that fails (a full disk) is cut back off the file.

The hash chain and pin detect accidents and careless edits. They are not a signature: someone who can write the files can rewrite both. Commit the ledger so history has a second witness.

## The ledger and git

- `git checkout`, `git restore`, `git reset --hard` and `git stash` roll the ledger back together with its pin, so lines that were never committed are gone and `check` still passes. Commit `.ledger/` often, and before any of these.
- Two branches that both add lines cannot be merged: each line is chained to the one before it. Keep one branch writing the ledger, or take one side's `.ledger/` whole and record the other side's work again.

## The contract

`.ledger/contract/v<n>/` holds what is true: the rules, and with the journey, the north star, journey, capabilities and experience. A released version is never edited. To change it, run `ldgr draft` (it copies the newest version to the next number), edit that, and `ldgr release v1.1 --by <who>`. With the journey on, `init` leaves placeholders in an unreleased `v1.1/` for you to fill in first; placeholders left as they were are not released.

Each release is also written into the ledger with the fingerprint of every file, and `check` compares against that record, so a removed `release.yaml`, an edit or a deleted folder shows. A version released before this record existed is added to it with `ldgr release v1.0 --by <who>`.

The Claude guard blocks hand edits of the ledger and released versions, and shell commands that would write, remove or roll them back. It reads the command, not what an interpreter such as `python -c` does, so it stops accidents only.

## Add a module

Put one file in `modules/`, named after the module, and add it to `modules/index.mjs`. The core never names one.

```js
export default {
  id: 'risks',
  on: { runs: ['agents'] },        // which setup answers switch it on
  kinds: ['risk'],                 // line kinds it owns
  dayOne: ['bad-risk'],            // rules always enforced;  rules: [...] for warn-first ones
  init: () => ({ risks: [] }),     // its state, st.mod.risks
  check(st, line, { bad, soft, config, replay }) {},   // refuse with bad(rule, why, fix); warn with soft(...)
  commit(st, line) { if (line.kind === 'risk') st.mod.risks.risks.push(line); },
  verbs: { risk: { usage: 'risk "what"', flags: [], line: ({ who, text }) => ({ kind: 'risk', who, text }) } },
  view: (st) => ({ total: st.mod.risks.risks.length }),     // view.modules.risks
  attention: (st) => [],                                    // [{tone: 'stop'|'warn'|'info', why, href, id}]
};
```

A verb has `line(...)` to write one line, or `run({ project, args, flag, st, config, who, evidence, append, reconfigure })` to do something else. Optional hooks: `extend` (flags on core verbs, and work before `done`), `task`, `wave`, `brief`, `go`, `next` (what to say after a line is written), `holds`, `rank`, `assignId`, `opening` (settings to record when switched on), `seeds` (contract files to draft).

Rules for a module: `commit` runs even when the module is off, so switching it back on loses nothing; `check` must not depend on today's settings when `replay` is true; history must always read back. A console page for it goes in `console/`.

## Working on Ledger itself

The source is split into small files; a project never sees them.

```
bin/  core/  modules/     the tool
console/  template/       what it carries: the live view, and the starting rules
dist/ldgr.mjs             all of it folded into one file, which is what projects get
examples/fixit/           a finished example: node bin/ldgr.mjs serve --project examples/fixit
```

`npm install` once, then `npm test`. After any change run `npm run bundle`; a test fails while `dist/` is behind the source. `npm run test:built` runs the same tests against the one file.
