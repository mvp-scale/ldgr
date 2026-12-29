# The pattern language (29 December 2026)

Agreed in conversation with the owner. A concept: nothing here is built or tested. `CALLS.md` is the menu of ledger calls it rests on; `DESIGN.md` is the flow.

**LDGR has one small language for repeatable work. Every pattern is a short file of a known kind. It passes a check before it enters the registry, and agents use only what is in the registry. New kinds of work are added as files, not code.**

## Five kinds

| Folder | Answers | Examples |
|---|---|---|
| `agents/` | Who works together? | solo, captain, pod, scout, ladder, relay |
| `skills/` | How is this work done well? | research, build, fix, review |
| `workers/` | What does it run on? | claude, codex, gemini, local |
| `tools/` | What checks or helps it? | unit tests, page render, link check |
| `workflows/` | In what order? | new feature, bug fix, release |

- Only a workflow points to the other kinds. No other nesting.
- A pattern never names a provider. Roles ask for a model by strength (light, standard, strong, top) and an effort; the worker file says what that is, and what it can share.
- Router and Judge are not files: routing happens at hand-out, judging is the Grade step.

| Agents pattern | Used for | Waste it removes |
|---|---|---|
| Solo | a task | extra agents; the default |
| Captain | a wave | everyone reading the same thing |
| Pod | a decision | building on a wrong choice |
| Scout | a task | a strong model reading a lot; a light one reads and hands back a short finding |
| Ladder | a task | a strong model too early; start light only where the record shows light has passed |
| Relay | a long task | one agent dragging a large context; hand over at a finished step |

## Every step is a ledger call

| Word | Call | Loop |
|---|---|---|
| read | `brief` | Learn |
| do | `start` … `done` | Do |
| ask | `block` | Do |
| grade | `verdict` | Grade |
| learn | `lesson` | Repeat |

`share` is the exception: the worker does it (fork, or a reused prefix), under the worker's limits. If a worker cannot share, the pattern falls back to the one it names.

## Files, first ideas

```yaml
kind: workflow
id: fix-bug
version: 1
purpose: fix a fault so it cannot return
use_when: something that worked is broken
not_when: it never worked; use new-feature
steps:
  - do: reproduce it    # a failing check comes first
    agent: solo
    skill: fix
    tool: unit-tests
    expect: fail
  - do: repair it
    agent: solo
    skill: fix
    tool: unit-tests
    expect: pass
  - grade: check it
    skill: review
  - learn: say what would have caught it
```

```yaml
kind: agents
id: captain
version: 1
purpose: read shared context once, then share it with a crew
use_when: ready tasks need the same large read
not_when: they share little
needs: {tasks: 2+, touches: separate, share: [fork, prefix]}
otherwise: solo
roles:
  captain: {model: strong, effort: high}
  crew:    {model: same, effort: same, count: 2-5}
flow:
  - captain: read wave
  - captain: settle shared questions
  - share: captain to crew
  - crew: do each task
  - grade: each task
```

```yaml
kind: workers
id: claude
version: 1
program: claude-code
share: fork
share_limits: [same model, same effort]
models: {light: haiku-5.5, standard: sonnet-5.6, strong: opus-5.6, top: fable-5.2}
effort: [low, medium, high, xhigh, max]
```

Every kind starts with the same block: kind, id, version, purpose, use_when, not_when. One screen at most.

## Five checks before the registry

1. **Shape:** the right fields, known words, one screen.
2. **Links:** every agent, skill, tool and ledger call it names exists.
3. **Sense:** it can finish, every failure leads somewhere, nobody grades their own work.
4. **Trial run:** the simulation plays it from start to finish, including one failure.
5. **Difference:** it is not a copy of one already there.

A failure is refused, with the line and the fix.

## The registry

Built by LDGR from the files, never edited by hand. One line each: id, kind, version, use_when, state (trial, active, retired), record (tasks judged, first-try passes, tokens per passed task).

- The lead sees one line for each match, never whole files. `brief T1` gives an agent only the parts its task names.
- Each version has a fingerprint; a task remembers the version it used. The contract already does versions, fingerprints and the owner's yes.
- Same waste three times in the lessons: a pattern is suggested. Draft, trial, compared with solo, active; retired when it stops beating solo.
- Tools run commands; the other kinds are words. A tool file names one command, says what passing proves, and hides no script.
- Proposed, waiting for the owner: agents may add a trial of an agents, skills or workflows file once it passes the checks, and active needs the owner's yes; tools and workers need it from the start.

## What providers can share (official documents, 29 December 2026)

Claude Code forks a helper with its context, on the same model; caches belong to one model. Codex can fork a saved session (how helpers inherit context: not confirmed). OpenAI, Gemini and vLLM reuse a repeated opening: Gemini with no guarantee, vLLM only on the same server with prefix caching on. LDGR has an adapter for Claude Code only. None of the savings is measured here.
