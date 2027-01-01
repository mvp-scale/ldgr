# Reference

The detail behind the [README](../README.md). `ldgr` is short for `node ~/.ldgr/ldgr.mjs`, the one installed program (with `LDGR_HOME` set: `node "$LDGR_HOME/ldgr.mjs"`), typed in the project's folder.

## Goals, principles and best practices

They live in the ledger, as lines, because they grow with the work. Every task's brief starts with the ones that apply to it.

| What | Say it once | Then |
|---|---|---|
| **Goal**: what must be true, and how it is counted | `ldgr goal "Customers never lose a cent" --measure "wrong balances" --target "0 of 200"` | `ldgr goal G1 --now "3 of 200" --evidence test:<file>` as it is measured |
| **Approach**: how it will be done and tested, how sure you are, what nobody has decided, and up to three principles that settle arguments | `ldgr approach "..." --tests "test first" --confidence new --unknown "Does credit expire?" --principle "Boring tools before clever ones"` | State it again when it changes |
| **Built on**: what one area is built on, why, and what was turned down. No tool needed is an answer too: `--pick none` | `ldgr decision "Two shops write at once" --pick Postgres --area database --over "SQLite: one writer at a time" --evidence url:https://example.org/page` | The owner says yes once, for as many areas as wait: `ldgr decision "The owner said yes" --approves database --evidence file:notes.txt` |
| **Practice**: a rule, how someone else checks it, and where it applies | `ldgr standards --start base,money` | `ldgr practice "..." --check "..." --area all --from K1` turns a lesson into one |

**Nothing to aim for, hold to or build on yet?** A task in a wave waits until there is a measured goal and, for each of its areas (its own, or else its wave's), practices and an answer to what it is built on; work in other areas goes on. A tool also needs the owner's yes; no tool needed does not. `ldgr go` says which of these a wave waits for, and offers one short recon for all its bare areas: `ldgr task "Recon: money" --recon money --accept "one goal, then for each area a tool, its source and at most 7 practices"`. What it proposes with `--from T7` is held once a different agent passes the recon, so best practices and the stack go through Learn, Do, Grade, Repeat like any other work. A recon recommends; the owner picks the tool, and only the owner swaps one: a new pick with `--supersedes` and the old one's id.

One answer stands for each area, so two tools for two needs are two areas. A pick or a yes is replaced by a new one with `--supersedes`, never reopened under its old id. A recon may weigh another tool over one the owner approved (`--supersedes D1 --from T7`): `ldgr foundation` shows the two side by side, and the approved one holds until the owner signs. A tool's name of several words goes in quotes: `--pick "GitHub Actions"`. Work outside a wave is never paused, and an area is judged once for a wave: after its work there has begun it is never held again. A locked project refuses a pick, a swap and a yes, and keeps the standards module on; before the lock, `ldgr go` asks once for any area nothing was chosen for.

A task says what it touches, or takes it from its wave: `ldgr task "..." --accept "..." --area money --moves G1`. One that names no goal is held to every goal in force, as its brief shows; with more than one goal, name it. Each practice keeps a score: how many tasks started with it, and how many of those passed their first check. Replace the ones that do not help with `--supersedes`. A grader may name the practice a failure broke, beside the criteria: `--failed 1,S6`. `ldgr standards` shows them all, and so do Goals and Stack in the console.

## If you lead the work

| You want to know | Look at |
|---|---|
| What is next, and what is stuck? | `ldgr go` |
| How far along are we? | `ldgr serve`: every wave and task, in a browser |
| What does it cost? | `ldgr plan --est 2.50 --task T7` reserves money first, and is refused over budget. `ldgr go` shows the total |
| Is finished work still true? | `ldgr verify-all` runs the proofs again |
| Are we learning? | `ldgr go` names the lessons that keep repeating. Fix the cause of those first |

## What the tool does, and what it leaves to you

- **It refuses** finished work without evidence, a verdict from whoever did the work, planned spending over budget, and long text.
- **It only warns** about a task with no pass rule, no steps, or too many notes, until you decide to enforce the rule. The Rules page of the console gives you the command once a rule is ready.
- **It cannot know** whether the evidence is good, or what a job cost if nobody recorded it. A good checker and honest cost lines still matter.

Money, reruns and lessons come with modules, which `init` turns on from your answers.

## The owner's signature

Set a key once, in your own terminal, in the project's folder: `node ~/.ldgr/ldgr.mjs key`. It asks for a passphrase of at least 6 characters, keeps it nowhere, and has no reset. To change it while you still know it: `node ~/.ldgr/ldgr.mjs key --change`. Never type it in a chat with an agent.

Nothing can be approved without it. These need your passphrase, asked for when you run the command yourself: a decision that sets a rule, saying yes to tools, replacing what you approved or signed, lock and unlock, raising the spending limit or taking it away, exceptions, and releasing a contract. To approve, type the command the console shows or the refusal prints, such as `node ~/.ldgr/ldgr.mjs decision "yes, use it" --approves database --evidence file:notes.txt`. An agent that types one is refused and told the command for you to run. Ordinary work never needs the key.

An older project with no key reads as before, and `go` says approvals are not protected; the key is asked for at its next approval. What was approved before the key stays and is marked not signed. `ldgr check` prints the key's fingerprint, when it was set and by whom.

It stops an agent approving as you through `ldgr`. It does not stop someone who edits the ledger file by hand, or a program that attacks your own machine under your account. An agent that fakes a terminal could set the first key before you do, so set yours at setup, before any agent starts. If a key is there that you did not set, typing the same key command again says when it was set and by whom, and how to put it right.

A module stays on while it holds the spending limit or a yes you signed; take that back first. An answer to a question is not an approval: beside an answer to a `decision` question, a project with a key says it is not signed.

## What a block is stuck on

decision, access, dependency, defect or unknown. A project can name its own list as `block_types` in its contract's `rules/ledger.yaml`.

## A newer version

Run `git pull` in the clone, then, in your own terminal, `node ldgr/dist/ldgr.mjs install`. One program serves every project, so this updates them all. Only the program changes: typed in a project, `install` refuses if it cannot read that project's ledger, and it keeps the program before it as `ldgr.before.mjs`.

A project made by an older LDGR keeps its work in `.ledger/`, with its own copy of the program. It is still read through all of 3.x. To move it, install the program, then type `node ~/.ldgr/ldgr.mjs upgrade` in that project: the folder becomes `.ldgr/`, its hooks run the installed program, its copy of the program goes (one behind a linked `.ledger`, or one that is not LDGR's, stays), and the ledger is not rewritten. It prints how to go back and, where git holds the ledger, what to commit.

## The questions

| Question | Answer | Turns on |
|---|---|---|
| What is this project called? | default: the folder name | |
| What runs here? (pick any; default `agents`) | `agents` | sessions, knowledge, standards, reports |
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

Waves, tasks and steps; bugs with a computed priority; block and drop; done with evidence, where a `test:`, `file:` or `path:` proof must be there; an independent verdict; post-mortems, opportunities, ceremonies and decisions; focus; rules that warn first and can be promoted to refuse; a hash chain with a head pin; contracts that are locked once released. `ldgr help all` lists every verb in your project.

What a block can be stuck on is `decision`, `access`, `dependency`, `defect` or `unknown`. A project that needs its own list puts `block_types: [money, legal]` in `rules/ledger.yaml` of its contract (see [The contract](#the-contract)).

## Agents report, ask and wait

With the `reports` module on (it is, when agents run here), `.ldgr/now.json` holds one current state for each agent, in A2A 1.0's task format with LDGR's own facts in `metadata`. It is replaced, never appended, git ignores it, and it is not part of the record. It never holds a command, its output, an error or what was written to a file. The only file names in it are those a task's `--touches` lists and, where a program is heard, the last few files it changed outside that list.

An agent's state is written when it starts, at each step (`ldgr step T7 1 --who <you> --sure medium`, or `high` or `low`), when it stops to ask and when its work ends. Unsure, it asks one question and waits, by adding `--wait` to `block`: it returns when somebody else types `ldgr answer T7 "the one we use" --who sam`, or gives up at its limit with the question saved. An answer is what its writer typed, never an approval. It names who gave it. A question of type `decision` is offered only to the owner. An agent that writes a `note` or `handoff` and then ends has reported; one that ends without either is flagged. A program's session is bound to a task only by the `start` it typed itself.

A task in hand has an expected end: `ldgr start T7 --who <you> --eta +45m`, or 30 minutes when none is said; `--eta` on a `step` or a `note` moves it. It is `+45m`, `+2h`, `+1d` or a date-time ahead; anything else is refused. `go` and the card on the board say the time against it (`6 of 30 min`), and `late by 12 min` once it is past, worked out when somebody reads, so an agent that crashed is seen. Each step and note leaves a tick in `now.json`, the newest over the last, and `brief` shows it. Where hooks are on, a tick is also left when a command ends two minutes or more after the last, with the tokens used and how many files changed since; an agent that is heard and writes no line for half its time reads `alive, no progress`.

In Claude Code, `ldgr claude on` adds hooks that also count tool calls and tokens, name a file changed outside the task's `--touches`, notice the same failure twice or a long time without a step, and see a session end. Any other program that can type a command can do all of the rest; with no hooks, only silence shows that it has gone, and its tokens are unknown. Cost is never taken from a program's own estimate. A new program is one file in `adapters/`.

A project may hold its own numbers in the contract's `rules/ledger.yaml`:

```yaml
reports:
  silent_minutes: 15      # no word for this long: silent
  every_calls: 10         # tool calls between counts of tokens
  checkin_minutes: 30     # no step for this long: told to check in
  wait_seconds: 540       # how long block --wait waits
  eta_minutes: 30         # how long a task is expected to take when its start gives no --eta
```

## Early warning

With the `watch` module on (it is, when agents run here), trouble with an agent is told early: a lead reads it in `go` under `Signs`, a worker reads the signs on its own work, and the console's first page lists each under `Next`. Each leads with its name and ends with what to type. A sign refuses nothing.

| Sign | What LDGR saw | What it cannot see |
|---|---|---|
| Going dark | no line from the holder; with an agent program, no tool call either, or the program ended with no note | with no program, a busy agent looks the same as a gone one |
| In isolation | work in hand and nothing written since it was taken | what happens between two lines |
| Deciding alone | a step closed `--sure low` with no question after; a decision written mid-task; with a program, many tool calls and no note | a choice nobody wrote down |
| Drifting | no step closed for a while; a step closed out of order; with a program, a file changed that the task's `--touches` does not name | whether the work serves its goal: only the grade says |
| Claiming done | done and not graded; two agents looked and neither graded it; steps still open; a `test:` or `file:` proof that is gone; a `verify-all` that no longer gives the claim | a proof that exists and proves nothing |
| Repeating | failed twice the same way; two tasks of a wave failed from one cause; a fail whose words name the tag of a lesson the brief held | a mistake that passes its grade |

With no hooks only ledger lines are known, and a sign then says `line` where it would say `word`. A changed file is seen only where Claude Code's own edit tools changed it (`Edit`, `Write`, `NotebookEdit`), not where a command did; if the program's format changes, that sign says nothing. A `handoff` as the holder's last line passes the work on, so nobody is said to have gone quiet. A task carries one sign of lost time at most. Each sign has one number in the contract's `rules/ledger.yaml`; a contract without them uses these:

```yaml
watch:
  going_dark: 30          # minutes with no line, and no tool call
  in_isolation: 30        # minutes in hand with nothing written
  drifting: 30            # minutes with no step closed
  deciding_alone: 80      # tool calls since the last note or question
  claiming_done: 60       # minutes done and not graded
  repeating: 2            # tasks of one wave failed from one cause
```

An older project does not get the module by itself: `ldgr upgrade` says that it is off, and `ldgr module on watch` turns it on.

## One holder

Work in hand is its holder's until it frees. Another agent's `start`, `step`, `done`, `block` or `drop` on it is refused (`not-owner`), and the refusal says when it frees: at once when the holder's program is known to have ended or the holder's last line is a `handoff`; after a `note`, once the holder has been quiet for the silence limit (15 minutes, `reports.silent_minutes`), since a note in the middle of work does not pass it on; otherwise after 30 minutes with no line from the holder. An agent known to be running is never taken over. The owner frees it whenever they like: `ldgr exception T1 --rule not-owner --evidence command:why "why it is taken"`. Once it is free another agent may `start` it (or `drop` it); `step`, `done` and `block` stay with whoever holds it. A project may hold its own number in the contract's `rules/ledger.yaml`, apart from the one that says when an agent is silent:

```yaml
hold:
  free_minutes: 30
```

| Module | What it adds |
|---|---|
| sessions | `handoff`, and `go`: the screens to restart from |
| recheck | `task --rerun "<command>"`; `done` runs it and keeps the output; `verify-all` shows what changed |
| spend | `cost`, `plan` and `budget`; a project guard, wave and task budgets; a plan over budget is refused |
| runs | `run`: what is running where, when it is due, how to collect it |
| reports | where each agent stands; `answer`, `step --sure`, `block --wait` |
| knowledge | `lesson` and `assumption`, superseded rather than edited; repeats are counted; `lessons [word]` finds them |
| watch | the signs of an agent in trouble, in `go` and on the console's first page |
| foundation | `foundation`: pitch, domain, journey, goals and stack, each not needed yet, missing, proposed or yours; one small question at a time, once the work needs it; an agent proposes and the owner signs |
| standards | `goal`, `approach` and `practice`; `decision --pick` and `--approves` for what each area is built on; every task's brief shows the ones that apply; `standards` lists them all |
| sources | `source` and `has-source`: nothing is collected twice |
| patterns | `--team`, `--workflow` and `--skill`, with a core set ready and your own beside it: see [patterns.md](patterns.md) and [extend.md](extend.md). On in every project until `ldgr module off patterns` |
| tryout | `try W1`: play a wave with stand-in agents, writing nothing. Off until `ldgr module on tryout` |
| journey | stages, domains, capabilities and people from the contract; tasks name where they work |

Rerun commands run only from `done` and `verify-all`, in the project folder, without a shell (no pipes; use `sh -c "..."` if you need them). The console never runs anything. A rerun command must exit 0 and print exactly one line holding a JSON object. The time limit is 300 seconds (`rerun_timeout_s` in `config.yaml`). Whatever the command started in its process group is stopped when it finishes, fails, runs out of time or `ldgr` is interrupted; a program that starts its own session escapes this. Inside a rerun `LDGR_IN_RERUN` is set, and `done` and `verify-all` are refused.

`verify-all` runs commands recorded in the ledger, so read them before running it on a ledger you did not write.

## Spending

Which task and wave a cost belongs to follows from the plan it settles, the run it names or the task; a different wave or task is refused. A cost is always recorded, since the money is gone, and warns when it takes a task, wave or the project over budget. Those warnings only warn: no decision can make them refuse. A plan is the step that refuses, before money goes.

A cost is asked for when a task finishes: `ldgr done T7 --who <you> --evidence test:x --cost 0.40`. A `done` with a cost releases what a plan held for the task; a run's own plan waits for the run's cost. A finished task with no recorded cost is shown as unknown, never as $0; where no cost at all is recorded, the totals read unknown too. The Spend page groups what was recorded by vendor, wave, model, batch or real time, and task. The prices are `batch` and `realtime`; a project that needs its own list puts `prices: [batch, realtime, flex]` in `rules/ledger.yaml` of its contract.

The guard is `budget` in `config.yaml`, and the ledger records it. Change it with `ldgr budget <usd|none> "why"`, which saves both. If the file is edited by hand the two disagree and every new plan is refused until `ldgr budget` records the right figure. This puts a change on the record; it does not stop whoever can run `ldgr` from making one.

## What is left

The Timeline (with `runs` or a journey) shows tasks and steps done and left, by phase and area of the journey; an area with no tasks says "not planned". A typical finished task is the middle value of what passed tasks recorded for attempts, time, tokens and cost, with how many recorded it. Nothing is estimated. More than three closed waves are one row, in both views of the Timeline, until it is opened.

The `runs` module stays on while a run is still running.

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

- `git checkout`, `git restore`, `git reset --hard` and `git stash` roll the ledger back together with its pin, so lines that were never committed are gone and `check` still passes. Commit `.ldgr/` often, and before any of these.
- Two branches that both add lines cannot be merged: each line is chained to the one before it. Keep one branch writing the ledger, or take one side's `.ldgr/` whole and record the other side's work again.

## The contract

`.ldgr/contract/v<n>/` holds what is true: the rules, and with the journey, the north star, journey, capabilities and experience. A released version is never edited. To change it, run `ldgr draft` (it copies the newest version to the next number), edit that, and `ldgr release v1.1 --by <who>`. With the journey on, `init` leaves placeholders in an unreleased `v1.1/` for you to fill in first; placeholders left as they were are not released.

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
  attention: (st) => [],                                    // [{type, tone: 'stop'|'warn'|'info', why, href, id}]  type: Blocked, Approve, Grade, Fix, Late or Note (not counted); owner: true when only the owner can settle it
};
```

A verb has `line(...)` to write one line, or `run({ project, args, flag, st, config, who, evidence, append, reconfigure })` to do something else. Optional hooks: `extend` (flags on core verbs, and work before `done`), `task`, `wave`, `brief`, `go`, `next` (what to say after a line is written), `busy` (why it cannot be switched off now), `holds`, `rank`, `assignId`, `opening` (settings to record when switched on), `seeds` (contract files to draft).

Rules for a module: `commit` runs even when the module is off, so switching it back on loses nothing; `check` must not depend on today's settings when `replay` is true; history must always read back. A console page for it goes in `console/`.

## Working on LDGR itself

The source is split into small files; a project never sees them.

```
bin/  core/  modules/     the tool
adapters/                 one file for each agent program that reports by itself
console/  template/       what it carries: the live view, and the starting rules
dist/ldgr.mjs             all of it folded into one file, which is what install puts in your home
examples/fixit/           a finished example: node bin/ldgr.mjs serve --project examples/fixit
```

`npm install` once, then `npm test`. After any change run `npm run bundle`; a test fails while `dist/` is behind the source. `npm run test:built` runs the same tests against the one file. Before you call a change done, `npm run check` runs all of it, plays five practice projects through and opens every page; it takes about two minutes, costs nothing, and says so when it had no browser. `npm run check:proof` puts five old faults back in a copy to show the tests notice.
