# Names: patterns, roles, and who is who

A proposal (T59, second version). The owner decides; nothing here is built unless a line says "built". The first version said four roles and "pod and captain are only for one task": both were wrong, and are corrected here.

**In one line.** The pattern a wave, a task or a decision uses is its team. The pattern gives the roles. An agent is its role and a number, with the model beside it: `crew-3 O4`.

## 1. The patterns

Agreed on 29 December (`sim/PATTERNS.md`): solo, captain, pod, scout, ladder, relay. Five are teams. **Ladder is not a team:** it has one role and no steps of its own. It is the rule for handing out work, and stays as that (below the tables).

| Pattern | What it is | For | Use when | Not when | Saves |
|---|---|---|---|---|---|
| **solo** | one agent does one task | a task | one agent can do it alone; the default | never wrong, only slower | extra agents |
| **captain** | one reads what all need, and shares it with a crew | a wave | 2 or more tasks of a wave need the same long read | the tasks change the same files | everyone reading the same thing |
| **pod** | several opinions, one holder decides | a decision | a hard choice one opinion should not settle | a test can settle it | building on a wrong choice |
| **scout** | light agents read and hand back a short finding | a task | much must be read before a little is written | the reading is small, or needs judgement | a strong model reading a lot |
| **relay** | one agent after another on the same task | a long task | the task outlasts one agent's memory, or a try has failed | it fits one agent | one agent dragging a large context |

| Pattern | Roles: strength, how many | Steps, each a ledger call | Built? |
|---|---|---|---|
| **solo** | worker: standard, 1 (the file says "agent") | `brief T1` · `start T1` … `done T1` | Yes: `template/contract-v1.0/patterns/teams/solo.yaml:1` |
| **captain** | captain: strong, 1 · crew: same model as the captain, 2 to 5 | captain `go W1` · captain shares (a fork; no call) · each crew `brief`, `start --team captain` … `done` | Yes: `…/teams/captain.yaml:1`, but only task by task |
| **pod** | holder: strong, 1 · member: standard, 2 to 3 | each member `brief`, `note T1 "what you found"` · holder `brief`, `start` … `decision` … `done` | Yes: `…/teams/pod.yaml:1` |
| **scout** | worker: strong, 1 · scout: light, 1 to 3 | each scout `brief`, `note T1 "what you found"` · worker `brief`, `start` … `done` | No file. Its steps are the pod's four, so it needs no code |
| **relay** | worker: standard, one at a time | worker `start` … `step` · `note T1 "what is done, what is next"` · the next worker `go`, `brief`, `start` … `done` | Yes, but as the loop itself, not a file: `core/flow.mjs:44` and `:52` |

Grading and the lesson are in no pattern: they follow every task (`verdict`, `lesson`). The code that turns a team file into calls is `modules/patterns.mjs:236` (the step words) and `:249` (the rows `brief --team` prints); `start --team` is at `:299`, and the count of first-time passes beside solo at `:182`.

**Ladder, the hand-out rule:** give a task to the lightest model that the record shows has passed that kind of work, and go one strength up after a fail. It applies inside every pattern. On 31 December it was followed by hand: a Haiku grader where a rig counts the result, Sonnet where a wrong pass could lose work.

### Where the pages and the code disagree

| # | Disagreement | Should win | Why |
|---|---|---|---|
| 1 | Captain is for a **wave** (`PATTERNS.md`, and the file's own words), but `--team` exists only on `brief T1` and `start T1`: a wave cannot name its team, and a captain who holds no task leaves no line | The wave names it | It is the agreed meaning. `start --team` stays, for one task that differs |
| 2 | "**Captain**" in `go.md` leads a wave, sends fresh agents and reads no source ("keep the captain small"). In `captain.yaml` the captain does the long read and forks a crew | **The owner's to settle.** Proposed: the captain always leads the wave; in a captain wave it also does that one read, and is cleared when the wave closes | One word, one seat. Else the pattern's reader needs a second word |
| 3 | "**Worker**" in the pattern files is the program (`workers/claude-code.yaml`); for the owner and `go.md` a worker is an agent | The owner's meaning | It is in every name. The folder keeps its name until the contract is next drafted; in text say "the program" |
| 4 | Solo's role is "**agent**", which is also the name LDGR fills in when none is given (135 lines here) | `worker` | `agent-1` would look like a missing name |
| 5 | **Ladder** is a pattern in `PATTERNS.md` and `go.md`, a hand-out rule in `PATTERN-PLAN.md` | The rule | One role, no steps |
| 6 | **Kinds of file:** five in `PATTERNS.md`, three in `PATTERN-PLAN.md`, five in the code and `docs/extend.md` | The code | It is released. The plan was not followed here; only the page is out of date |
| 7 | The folder: `agents/` in `PATTERNS.md`, `teams/` in the plan and the code | `teams/` | "Agents" already means `AGENTS.md` and every `--who`. So: a pattern of this kind is a team |
| 8 | If the program cannot share: `PATTERNS.md` and the plan fall back to solo (`needs`, `otherwise`); the built file has neither, and the code says "tell crew what you read" (`modules/patterns.mjs:232`) | The code | Simpler, and still a captain wave |
| 9 | `docs/extend.md:62` shows a first name | Role and number | The owner's rule |

## 2. Is the list complete? What was really done on 31 December

In this project's ledger no `start` of 91 carries `--team`: the patterns module is not on here, so every pattern below was done by hand and is counted nowhere.

| What was done | Which pattern | Note |
|---|---|---|
| The captain sends fresh workers, each with a card | **solo**, several times, under a captain | Not the captain pattern: nothing was read once and shared |
| Three agents on three tasks that share no files | **solo** ×3, side by side | "Side by side" is a hand-out rule (`go.md`, "Send"), like ladder |
| A grader on every task (47 of 60 graded so far) | none: the Grade step | Outside every pattern |
| The same grader looks again at its own findings (18 tasks) | none: a rule of grading | A cleared agent keeps its name, so it is the same grader |
| A fresh worker takes over after a fail (7 tasks had two or more) | **relay** | Hence "or a try has failed" in relay's use-when. Unsure: it could also be called only the loop's Repeat |
| Small Haiku readers side by side (T52: three of them, one strong agent writes) | **scout** | The one real use of a pattern with no file |
| A planner designs before a build (T48, T51, T59) | **solo**, on a task that researches | The skill is "design", and the order is the wave's. A skill, not a team |
| A choice between options (11 decisions) | none used; **pod** was free to use | Each was settled by one agent and the owner |

**So:** nothing to add. Nothing to merge: scout and pod share their four steps but differ in who is strong and what comes out (a finding, a decision). One to move: ladder, to the hand-out rules. **Five teams, two hand-out rules (ladder, side by side).**

## 3. The roles, the whole list

| Role | In | What it does |
|---|---|---|
| **owner** | outside | signs, decides, approves money, a push, a release. No number |
| **captain** | every wave | opens the wave, files tasks, sends agents, joins, closes it. In a captain wave it also reads once and shares |
| **grader** | outside | says pass or fail on work it had no hand in. Nobody grades their own work: the engine refuses it |
| **worker** | solo, relay, scout | takes a task, does it, hands it in |
| **crew** | captain | a worker that starts from the captain's read: same model, started within minutes |
| **holder** | pod | reads the members' notes, decides, writes the `decision` |
| **member** | pod | gives one opinion as a note; builds nothing |
| **scout** | scout | reads, hands back a short finding as a note; builds nothing |

Planner and advisor are not roles of any pattern: each was a worker (or a scout's worker) on a task that researches. Old lines keep their names. Unsure: the owner may want `planner` kept, as the worker of a design task.

**What still holds from the first version**
- A name is the role word and a number. Numbers run on through the project for each role and are never used twice (`worker-31`, then `worker-32`, in any wave), because LDGR tells agents apart by name.
- A cleared agent keeps its name: the name is the seat, the ledger is the memory. A new agent takes the next number. A name never changes, whatever the agent later does.
- LDGR offers the next free name when one is missing (or the holder's, if the task is somebody's), and never refuses or warns about a name's shape: old projects and a person's own names keep working.

## 4. How a wave names its pattern, and how agents are shown

`ldgr wave W7 --title "…" --goal "…" --team captain` (to build). With none said, the wave is solo. One task may differ: `ldgr start T65 --team pod`. Shown everywhere the same, in `go`, the Board, "Running now" and the Replay: **the wave's line says `team <name>` and its captain; each agent is `role-number`, a space, the model's code** (H Haiku, S Sonnet, O Opus, F Fable; 1 to 5, low to max). The longest likely name, `worker-131 H1`, is 13 letters.

```
solo      W6 The sim, whole · team solo · captain-1 O4
            worker-32 S2  T60 · step 2 of 4          grader-36 H1  T58 · grading

captain   W7 One read, four pages · team captain · captain-2 O4
            crew-1 O4  T63      crew-2 O4  T64      crew-3 O4  T65      grader-37 S2

pod       W8 Pick the store · team pod · captain-1 O4
            holder-1 O4  T66 · deciding      member-1 S2  member-2 S2  member-3 S2 · noted

scout     W9 Map the old code · team scout · captain-1 O4
            worker-33 O3  T67 · step 1 of 3      scout-1 H1  scout-2 H1  scout-3 H1 · noted

relay     W10 The long move · team relay · captain-1 O4
            worker-35 S2  T68 · step 4 of 9, after worker-34 (steps 1 to 3)

two       W11 Rebuild search · team captain · captain-3 O4
patterns    crew-4 O4  T70      crew-5 O4  T71
            T72 · team pod:  holder-2 O4 · member-4 S2  member-5 S2
```

A wave with two captains at once was never needed; if it is, open a second wave. No "squad", no team names beyond the pattern's.

## 5. What to build, smallest first

| # | What | Estimate |
|---|---|---|
| 1 | **Scout as a file,** and solo's role renamed `worker`, in a draft of the next contract; the owner releases it. No code: scout's steps are words the module already knows | 5 turns |
| 2 | **A wave names its pattern:** `wave --team`, kept on the wave's line, taken by its tasks unless `start --team` says otherwise, printed by `go` and `brief` | 20 turns, and a grade |
| 3 | **The "use when" lines when a wave is opened** (`docs/intake-chain.md:44`): one line for each released team, with its command, and nothing when none is released | 12 turns |
| 4 | **The next free name,** offered by the intake when `--who` is missing | with the intake, 8 turns more |
| 5 | **Team and model shown** on the Board, "Running now" and the Replay | 15 turns; every test that draws a page |
| 6 | **Relay as a file:** adds only its use-when line and its own count; the loop already does the rest | 5 turns, when a lesson asks |

**Renaming the old first names** (about 1,990 mentions in 109 files): now, the files an owner or a visitor sees (`sim/random.mjs`, `sim/starts.mjs`, `sim/RANDOM.md`, `README.md`, `docs/`, `console/`, `core/agents.mjs`, `dev/`: about 70 lines), and `examples/fixit/make-ledger.mjs` as a task of its own (35 lines, 6 tests; the ledger is made again by the script). Only when touched: `test/` (1,300 mentions in 65 files) and the older `sim/` files. Never: `test/fixtures/old/`, `sim/runs/`, any ledger, the released contract, `dist/` by hand. No sweep, since the new names are longer and sort differently: file by file, behind a new test that fails on any first name.

## 6. Core patterns, and a project's own

Settled by the owner: the patterns are core plugins, and a project's own plugins add to them or override them. Not built: today a project gets copies in a draft (`ldgr module on patterns`) and nothing works until the owner releases it.

| Layer | Where | Ready when | Owner's key |
|---|---|---|---|
| **Core** | inside the program, as files (`template/…/patterns/`, built into `ldgr.mjs`) | always, with nothing copied or drafted | No. Installing the program was the yes |
| **Local** | `<project>/.ldgr/plugins/teams/<name>.yaml` | after the owner's release | Yes, for a new one and for an override alike |

- **Local wins over core by the same name.** `go` and `brief` say which is in force: `team captain (local, v1.2)` or `team captain (core 3.0.1)`.
- **No third layer.** `~/.ldgr/plugins/` is not needed between the two as a place LDGR reads: a ledger must replay the same on every machine, and another machine does not have that folder. If it exists at all, it is a shelf a person copies from into a project.
- **What is recorded when a pattern is used:** on the `start` (or the wave's) line its name, where it came from (core or local), its version and a fingerprint of the file. The first time a fingerprint is seen in a project, the file's own words are written into the ledger too, once (a file is at most 30 lines). So an old ledger reads the same after core changes, and "what did captain mean then" has an answer. Today `start --team` records the name and the contract's version only (`modules/patterns.mjs:301`).
- **What an override must keep:** the shape every pattern file passes (the same fields, 30 lines, the five step words, steps that can be followed), and words only, never code. It may change the roles, how many, how strong, the steps and the use-when line.
- **What no file can change,** core or local, because it is LDGR's and not a pattern's: nobody grades their own work; `done` needs proof; money, a release and a signature need the owner; every line names who wrote it. Grading and the lesson are written in no pattern file, so there is nothing there to override.
- **The code knows how to read a pattern, never which ones exist.** Checked: of the pattern names only `solo` is in the code (`modules/patterns.mjs:182`, `186`, `192`, `204`, `205`, `252`), as the word for "no team was said" and as what every other team is counted beside. Proposed: keep that one word, in one place, as the name of the default team, which core always ships; a project may override what solo says, never remove it.
- **Of today's `draft` and `release`:** both stay, unchanged, for local files: any agent may write a draft, `ldgr draft` lists every mistake with its line and fix, and only the owner's `release` puts it in force and fingerprints it. What goes is the copying of examples into a draft before anything works (`core/setup.mjs:111`), and with it the need to switch the module on to get solo, captain and pod.
- **Estimate:** core read with nothing copied, local over core, and the record at use: 25 turns and a grade, with a test that a ledger written before a core change reads the same after it. It comes before item 2 of section 5.

## For the owner

1. **Who is the captain** (disagreement 2): always the wave's lead, who in a captain wave also does the one long read; or two words.
2. **Crew, holder, member and scout as names** (`crew-3`), as here; or every doing agent is `worker-n` and the wave's line alone says the team.
3. **Ladder as a rule,** not a sixth team. If it stays a pattern, it ships as a sixth core file.
4. **Section 6:** the owner's key for every local pattern and override, as proposed; or an agent's own draft may be tried before the owner's yes (`sim/PATTERNS.md` proposed that).

Not checked: no test was run; the counts are from a word search; whether a pod member can still grade the task it advised on (`PATTERN-PLAN.md` found that it could).
