# Every LDGR command

There are 50. **Most people need the nine in bold.** `ldgr help` shows those nine, and `ldgr help all` shows every option.

- `T7` is a task. Use your own task's number.
- Add `--who <your name>` to anything you record, so the ledger knows who did what.
- Evidence is written `type:where`, such as `test:search.test.js` or `commit:abc123`. A `test:`, `file:` or `path:` proof must exist, looked for from the project folder (`:12` or `#part` after the path is fine); a command, commit or address is taken as said.
- A few commands need a part of LDGR switched on. The last section says which.

## Set the goal

You, or a lead agent.

| Command | What it does | Example |
|---|---|---|
| **task** | Says what you want and how it will be judged; `--card <file>` names the detail, `--send "who: why"` names who takes it | `ldgr task "Make search fast" --accept "95 of 100 searches finish within 1 second" --step "fix the slow part"` |
| foundation | Shows the five things the project stands on (pitch, domain, journey, goals, stack): not needed yet, missing, proposed or yours, and the next small question once the work needs one. An agent proposes, with where it saw it; the owner signs all that waits, goals and tools too, with one `ldgr foundation yes`, and is shown where each came from. What replaces something signed says `--why`, and lists what it touches. `ldgr foundation still` says nothing changed. With a signed journey, `task --phase` says where work sits | `ldgr foundation pitch "Riders lose no time"` |
| wave | Groups tasks under one goal | `ldgr wave --title "Faster search" --goal "Every search feels instant"` |
| focus | Puts something first, and says why | `ldgr focus --order T7 --evidence file:notes.txt "Customers asked for it first"` |
| goal | Sets a target you can count | `ldgr goal "Customers never lose a cent" --measure "wrong balances" --target "0 of 200"` |
| approach | Says how the work will be done and tested. `--principle`, at most three, is what settles an argument | `ldgr approach "Change one thing at a time" --tests "test first" --confidence new --principle "Boring tools before clever ones"` |
| practice | Adds a rule to hold to, and how to check it | `ldgr practice "Round money once, at the end" --check "look for a second rounding" --area money` |
| budget | Sets the spending limit. The owner's call. With a wave or a task first, moves its budget; the owner signs a wave's raise | `ldgr budget 50 "Enough for the first wave"` |

A task may name its card, the file with the detail, and who to send it, with why: `--card notes/split.md --send "H1: small, every case is in the card"`. The planner's `go` shows who to send each ready task, or that nobody was named.

A task may name the files it touches: add `--touches split.mjs,share.mjs` (a folder covers what is under it). The brief shows them, and taking a task whose files another agent has in hand warns, but never refuses: the list may be out of date.

**Nothing to aim for yet?** Begin with a short recon. It proposes a goal, and for each area what it is built on and its practices; a different agent grades them before they count.

| Step | Example |
|---|---|
| Ask for the recon | `ldgr task "Recon: money" --recon money --accept "one goal, then for each area a tool, its source and at most 7 practices" --step "ask, look, propose"` |
| Propose a goal or a practice while doing it | `ldgr practice "Count money in whole cents" --check "add 0.10 and 0.20" --area money --from T7` |
| Propose what the area is built on, and what was turned down | `ldgr decision "Two shops write at once" --pick Postgres --area database --over "SQLite: one writer at a time" --evidence url:https://example.org/page --from T7` |
| Argue with a practice already held | `ldgr practice "A better rule" --check "how to test it" --area all --supersedes S1 --from T7` |
| Give a wave its focus, for its tasks to draw from | `ldgr wave --title "Prepaid credit" --goal "Customers can pay ahead" --area money --moves G1` |
| Save a lesson for one area | `ldgr lesson "Round once, at the end" --pattern rounding --scope money` |

A task in a wave waits until there is a goal and, for each of its areas, practices and an answer to what it is built on, with the owner's yes to each tool; work in other areas goes on. The owner can let it go ahead: `ldgr exception T7 --rule wave-not-ready --evidence file:notes.txt "Trial only"`.

## Learn

Any agent, before starting. These only read.

| Command | What it does | Example |
|---|---|---|
| **go** | Says where things stand, in the size you need: `ldgr go --who ana` is one worker's task and step, `ldgr go` is the lead's, `ldgr go all` or `ldgr go W1` is for planning. The first line says whether it is safe to clear | `ldgr go` |
| **brief** | Shows everything about one task, with the decisions, lessons and assumptions that apply, and why the last try failed | `ldgr brief T7` |
| ready | Lists the tasks that can be started, in order | `ldgr ready` |
| lessons | Finds what was learned before | `ldgr lessons money` |
| standards | Shows the goals, the approach, the stack and the practices. With `--start` it adds a tested few | `ldgr standards` |
| rules | Prints the ledger's own rules | `ldgr rules` |
| runs | Shows what is running now, and what is late | `ldgr runs` |
| has-source | Says whether a page or file was already collected | `ldgr has-source https://example.org/page` |

## Do

One agent per task.

| Command | What it does | Example |
|---|---|---|
| **start** | Takes the task, so nobody else does | `ldgr start T7 --who <you>` |
| **done** | Says it is finished, with proof. Refused without it. Takes what the work used, once: `--tokens`, `--model`, and with the spend module `--cost`, `--price batch\|realtime`, `--vendor`. An agent's program fills in tokens and model where it can. What is not said is shown as unknown | `ldgr done T7 --who <you> --evidence test:search.test.js` |
| **block** | Stops, and asks the exact question. `--type` says what it is stuck on: decision, access, dependency, defect or unknown. `--wait` returns when it is answered. Use it for a choice that touches a goal, the stack or another package's files; write any other choice as a note | `ldgr block T7 "Which payment provider do we use?" --who <you> --type decision` |
| step | Closes one step of the task. `--sure high\|medium\|low` says how it is going; low means ask and wait | `ldgr step T7 1 --who <you> --sure medium` |
| note | Tells the next agent on this task something: a choice you made, or where you are. Write one before you stop: what was never written cannot be listed | `ldgr note T7 "The slow part is the date filter"` |
| answer | Answers the question a blocked task waits on. Never typed by whoever asked, and never an approval | `ldgr answer T7 "The one we already use" --who sam` |
| handoff | Says where you stopped, for the next session | `ldgr handoff T7 --did "Found the slow part" --next "Fix the date filter"` |
| drop | Gives up on a task, and says why | `ldgr drop T7 "No longer wanted"` |
| run | Records work running somewhere else; say `--state done` when it ends | `ldgr run --what "Nightly import" --eta +2h` |
| source | Records a page or file you collected | `ldgr source --url https://example.org/page --file page.html` |
| plan | Reserves money before spending. Refused over the limit | `ldgr plan --est 2.50 --task T7` |
| cost | Records what was really spent. Takes `--tokens`, `--model`, `--price batch\|realtime` and `--vendor` as well. With `--wave W1` and no `--usd`, the lead records the tokens of what it read for the whole wave; `ldgr go W1` then shows the wave's whole cost | `ldgr cost --usd 1.90 --task T7` |
| exception | Excuses one task from a rule, with a reason | `ldgr exception T7 --rule no-validation --evidence file:notes.txt "The checker is offline"` |

## Grade

Never the agent who did the work.

| Command | What it does | Example |
|---|---|---|
| **verdict** | Says pass or fail, with proof. Refused on your own work. A fail may name what broke: `--failed 1,S6`, a criterion and a practice. Takes `--tokens` and `--model`, for what grading used; an agent's program fills them in where it can | `ldgr verdict T7 --result pass --who ben --evidence test:search.test.js` |
| verify-all | Runs saved checks again, to see if finished work still holds | `ldgr verify-all` |

## Repeat

| Command | What it does | Example |
|---|---|---|
| **lesson** | Saves something true beyond this task | `ldgr lesson "Test long searches as well as short ones" --pattern real-cases` |
| postmortem | Says why a task failed, so it can be tried again | `ldgr postmortem T7 --cause task-definition --resolution retry --evidence test:search.test.js "Only short searches were tested"` |
| decision | Records what was settled, and why. Tasks in its area are told | `ldgr decision "Deposits are 10 percent" --area money --evidence file:notes.txt` |
| decision --pick | Says what one area is built on, and what was turned down. `--pick none` when no tool is needed | `ldgr decision "Our own formula: nothing is bought or installed" --pick none --area formula --evidence file:notes.txt` |
| decision --approves | The owner's yes to the tools alone; `ldgr foundation yes` covers them with the rest. The owner runs it, with their key | `ldgr decision "The owner said yes" --approves database --evidence file:notes.txt` |
| decision --lock | The owner locks the rules (`on`) once every goal is met and nothing proposed is unsigned, or unlocks them (`off`). Work goes on either way. Signed with their key | `ldgr decision "A new market" --lock off --evidence file:notes.txt` |
| assumption | Records something you believe but have not proved | `ldgr assumption "Most searches are short"` |
| opportunity | Saves an idea or small bug for later | `ldgr opportunity --cause tool --from L2 "Show how long each search took"` |
| ceremony | Closes a wave, and says what was learned | `ldgr ceremony --closes W1 "Measure before fixing"` |

## Look after the ledger

People, now and then.

| Command | What it does | Example |
|---|---|---|
| **serve** | Opens the live console in a browser | `ldgr serve` |
| install | Puts this tool in your home, once, for every project | `ldgr install` |
| init | Sets a project up | `ldgr init` |
| module | Lists the parts of LDGR, or switches one on or off | `ldgr module on sources` |
| claude | Adds the Claude Code skill and guard | `ldgr claude on` |
| upgrade | Moves an old `.ledger/` project to `.ldgr/`; the ledger is not rewritten | `ldgr upgrade` |
| check | Confirms the ledger is whole and the rules are unedited | `ldgr check` |
| pin-head | Repairs the ledger after a crash. Use it only when `check` says so | `ldgr pin-head` |
| view | Prints the console's data, for other programs | `ldgr view` |
| draft | Opens a new version of the rules to edit | `ldgr draft` |
| versions | Lists the versions of the rules | `ldgr versions` |
| verify | Confirms released rules are unedited. `check` does this too | `ldgr verify` |
| release | Locks a version of the rules. The owner's call | `ldgr release v1.1 --by owner` |

**Your key.** Before any agent starts, set it once, in your own terminal, in the project's folder: `node ~/.ldgr/ldgr.mjs key`. It asks for a passphrase and signs your approvals, so typing your name is not enough. The help does not list it, because agents read the help.

Two older names also work: `add` is the same as `task`, and `readme` is the same as `rules`.

## What needs switching on

`ldgr init` switches on what your answers call for. Change it later with `ldgr module on <name>`.

| Part | Commands |
|---|---|
| sessions | `go`, `handoff` |
| reports | `answer`, `step --sure`, `block --wait` |
| knowledge | `lesson`, `lessons`, `assumption` |
| foundation | `foundation` |
| standards | `goal`, `approach`, `practice`, `standards` |
| spend | `plan`, `cost`, `budget` |
| runs | `run`, `runs` |
| sources | `source`, `has-source` |
| recheck | `verify-all` |
| watch | none: it adds signs of trouble to `go` and the console |
| patterns | none: it adds `task --workflow`, and `--team` to `start` and `brief`; see [extend.md](extend.md). On unless you switch it off |
| tryout | `try` |

Everything else is always there.
