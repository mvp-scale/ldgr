# Add your own ways of working

Learn, Do, Grade, Repeat stays as it is. What you add here is optional: until you name one, nothing is said of it. `ldgr` is short for `node ~/.ldgr/ldgr.mjs`, typed in the project's folder.

A **pattern** is a small file that says how a kind of work is done. There are five kinds, and LDGR brings a core set of each: [the list, with when to use each](patterns.md).

Use one by its name: `--team scout` on `brief` or `start`, `--skill fix` or `--workflow release` on `task`. Nothing is switched on for these. A name that is not there is refused, with each one there is and when to use it. Every project has them; `ldgr module off patterns` switches them off.

## Your own

Put a file in `.ldgr/plugins/<kind>/<name>.yaml` and it works at once. A file with a core name takes its place in this project only; another name is added beside them. `go` says when a file is wrong, and `ldgr check` lists every fault. No file changes LDGR's own rules: nobody grades their own work, and `done` needs proof.

## I want to…

### give agents our way to do a kind of task: a skill

```yaml
# .ldgr/plugins/skills/write.yaml
use_when: words that people will read are wanted
not_when: the words are code
steps:
  - who reads it, and what they must do, is written
  - a first try, read aloud once
proof: the page, and what a new reader did after reading it
```

```sh
ldgr task "Write the welcome page" --accept "a new person can sign in" --skill write
ldgr brief T1
ldgr ready
```

The task takes the skill's steps, the brief shows its proof, and `ready` shows how often tasks with this skill passed first time.

### run a wave as a captain with workers: a team

```yaml
# .ldgr/plugins/teams/captain.yaml
use_when: 2 or more tasks of a wave need the same long read
not_when: the tasks change the same files
roles:
  captain: {model: strong, effort: high}
  worker: {model: same, effort: same, count: 2-5}
flow:
  - captain: read wave
  - captain: share worker
  - worker: read task
  - worker: do task
```

A step is `read wave`, `read task`, `share <role>`, `tell task` or `do task`. Grading and the lesson follow every task, so no file says them.

```sh
ldgr brief T1 --team captain
ldgr start T1 --who worker-1 --team captain
```

The brief prints the team as commands. `start` records the team and whose it is, so its first-time passes are counted beside working solo.

### say which model is light or strong here: a worker

```yaml
# .ldgr/plugins/workers/claude-code.yaml
share: fork
share_minutes: 5
models: {light: haiku, standard: sonnet, strong: opus, top: fable}
```

The file is named for the agent program. `share` is how one agent passes what it read to another: `fork`, `prefix` or `none`.

### name a check such tasks must pass: a tool

```yaml
# .ldgr/plugins/tools/links.yaml
use_when: pages link to each other
run: node links.mjs
```

```yaml
# .ldgr/plugins/skills/page.yaml
use_when: a page is added or moved
steps:
  - the page is in place
proof: the link check passes
tool: links
```

The core tools, `unit-tests`, `page-render` and `link-check`, carry no command: a file of yours with that name need hold only `run:`. Until then the brief says what to fill in, and nothing is checked by it. The command prints one line of JSON and ends with 0 only when the work is right:

```js
// links.mjs
console.log(JSON.stringify({ broken: 0 }));
```

```sh
ldgr task "Add the help page" --accept "no link is broken" --skill page
ldgr start T2 --who ben
ldgr step T2 1 --who ben
ldgr done T2 --who ben --evidence test:links.mjs
```

`links.mjs` is the project's own script: it stands in the project's folder, and `done` runs it there. It runs at `done` and `verify-all`, and nowhere else. It needs the `recheck` module (`ldgr module on recheck`).

### keep look before build before try: a workflow

```yaml
# .ldgr/plugins/workflows/small-change.yaml
use_when: a change to one screen
tasks:
  - title: Look
    accept: what to change is written down
    steps: [see it as it is, write what to change]
  - title: Build
    accept: it works, and a check shows it
    skill: build
```

```sh
ldgr task "Share by link" --workflow small-change
ldgr brief T3
```

Each task needs the one before it, so `start` refuses to skip ahead. An `--accept` you type is added to the last task.

### see it play before paying for agents: the dry run

It needs a goal that can be measured, and a wave with work in it:

```sh
ldgr goal "Bills are right" --measure "bills that do not add up" --target "0 of 200"
ldgr wave W1 --title Bills --goal "a bill is split"
ldgr task "Split a bill" --accept "no cent is lost" --wave W1
ldgr module on tryout
ldgr try W1
```

It plays the wave through the real rules in memory with stand-in agents, and writes nothing. It shows what the rules allow and refuse, not what a model would do.

### change a number, such as how long a silent agent keeps its task

Put the number in `.ldgr/plugins/rules.yaml`, under its group, and it works at once:

```yaml
# .ldgr/plugins/rules.yaml
hold:
  free_minutes: 45
```

### add a command, a rule or a line in the brief: a module

A module is one file in LDGR's own source. It changes the tool, so work in a copy of the source and run `npm test`.

```js
// modules/hello.mjs
export default {
  id: 'hello',
  view: () => ({}),
  rules: ['vague-title'],
  check(st, l, { soft }) {
    if (l.kind === 'task' && l.title === 'Fix') soft('vague-title', 'the title does not say what is fixed', 'name the thing');
  },
  brief: (st, t) => [`hello    ${t.id} is one of ${Object.keys(st.tasks).length} tasks`],
  verbs: {
    hello: { usage: 'hello    say how many tasks there are', run: ({ st }) => { console.log(`${Object.keys(st.tasks).length} tasks`); return 0; } },
  },
};
```

Then add it to the list in `modules/index.mjs`, describe it in `dev/words.mjs`, and switch it on in your project with `ldgr module on hello`. What a module may offer is listed in `core/hooks.mjs`; a new hook is named there first.

### support another agent program: an adapter

```js
// adapters/my-program.mjs
export default {
  id: 'my-program',
  callMs: 120000, // the longest it lets one command run
  hooks: () => [{ event: 'AfterTool' }], // the events it has to be told of
  read: (input) => (input?.session ? { kind: 'after', event: 'AfterTool', session: input.session, helper: null, pid: null, command: input.command ?? '', failed: null, output: '', changed: null } : null),
  usage: () => null, // what was spent, or null when it cannot be told
  reply: () => null, // what to hand back to the program
};
```

Then add it to `ADAPTERS` in `modules/reports.mjs`. Its hooks type `ldgr report my-program`, which ends quietly whatever happens.

### change the core: you do not

The core is the ledger file, its one writer, the rules that keep it honest and the commands. Every project's old lines must read the same for ever, so it is not a place to customise. If a module or a pattern cannot do what you need, say what, and why.
