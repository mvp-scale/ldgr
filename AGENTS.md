# Working on LDGR

LDGR is a ledger for AI agents: one file in a project that remembers the plan, the proof and what was learned, so any agent can pick up where the last one stopped. This repo is the tool itself.

## What it must do

You set the goal with `ldgr task`. Then agents go round four steps, the letters of LDGR:

| Step | It types | What it is for |
|---|---|---|
| **Learn** | `ldgr go`, then `ldgr brief T7` | what is wanted, and what others found out |
| **Do** | `ldgr start T7 --who <you>`, then `ldgr done T7 --who <you> --evidence test:<file>` | the work, with proof |
| **Grade** | `ldgr verdict T7 --result pass --who <you> --evidence test:<file>` | a different agent says pass or fail |
| **Repeat** | `ldgr lesson "one sentence" --pattern <tag>` | what the next agent should know |

Every other command keeps working, but agents are shown only the few. `core/flow.mjs` says where each one belongs.

Judge every change by this: does it make those steps clearer to an agent? If not, leave it out.

## How to work here

1. **Remove before you add.** Few commands, short words, detail folded away.
2. **Say how you will know it worked** before you start, then show it: a test, a run or a screenshot.
3. **Bugs start with a failing test.** Never change a test only to make it pass.
4. **Keep the console's design.** Look at it in a browser before calling it done.
5. **Report what happened,** including what failed and what you did not check.

## Commands

```
npm install           # once
npm test              # the source
npm run bundle        # after changing the source: rebuilds dist/ldgr.mjs
npm run test:built    # the same tests on the built file
npm run check         # everything, before you call it done: tests, five practice projects, every page
node dist/ldgr.mjs serve --project examples/fixit    # the console
```

## Where things are

| Path | Holds |
|---|---|
| `core/`, `bin/` | the engine and the command line |
| `modules/` | optional features, one file each |
| `console/` | the live view |
| `core/flow.mjs` | the four steps, the short help and what comes next after each command |
| `core/agents.mjs` | what agents are told in projects that use LDGR |
| `sim/` | a pretend project run through every stage: `sim/README.md` |
| `docs/acceptance-criteria.md` | how to write a pass rule |
| `docs/extend.md` | how to add your own patterns, modules and adapters |
| `dev/` | how the source fits together: `node dev/ask.mjs`, or `node bin/ldgr.mjs serve --dev --project examples/fixit` |

## Never

- Edit `dist/`, a `ledger.jsonl` or a released contract by hand.
- Print or read the values in `.env`; key names only.
- Commit, push, spend money or change who can see the repo without the owner's yes.
