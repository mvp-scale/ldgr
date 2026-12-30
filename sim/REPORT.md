# LDGR simulation: report of the first round (29 December 2026)

One project, tip-page, was built from an empty folder through all ten stages: 18 tasks filed, 15 passed, 3 dropped, 616 real `ldgr` commands, five agents and the owner, two releases. LDGR 1.2.0 at commit a727dfb. Nothing in `ldgr/` was changed. No model was called and no money spent.

**Map: 101 rows. 57 passed, 28 failed, 6 not built yet, 10 not tested, 0 not reached. All 50 boxes have a row: in 24 every row passed; 19 have at least one failed row; 6 have passes beside rows not built or not tested; 1 (stage 10, words said once) has no row that could be tested.** Pass marks: 5 of 16 met. Full detail: `MAP.md`, `runs/2026-12-29-095530-baseline/measures.md`. Plan: `IMPROVE.md`.

## What works today

- **The backbone holds.** 151 lines that LDGR printed were typed with their blanks filled; none was refused. Research, building and grading by different agents ran in turn with no refusal.
- **State is right and the same everywhere.** At three checkpoints every task had the same state in the console's data, in its brief and in `go`. After a pretend month every state was unchanged and the work left in hand was marked stalled.
- **A no-memory agent was offered the due move at 9 of 10 stages.**
- **Going wrong is handled:** a failed grade, the reason, a new try; two fails the same way stop a third try and send the question to the owner; a silent agent is flagged after 20 minutes and its work offered to another after 3 days.
- **The owner's part is protected:** an agent typing the yes, the lock or the key as the owner is refused. Locking early is refused. Under the lock a fix can be filed and passed, a new goal cannot; unlock, version two, lock again all worked.
- **Real crashes are safe:** a full disk half way through a line is taken back; a crash between a line and its pin is mended by `ldgr pin-head`. An older build's project upgraded and read the same.
- **Fast:** the middle command took 60 ms, the slowest 339 ms; the console's data came in 7 ms; pages drew in 57 to 155 ms.
- **`go` does not grow with finished work:** 341 tokens with the plan filed, 369 at the end.

## What breaks today, worst first

Each was repeated from a clean project: `node faults.mjs` (19 of 19 still there; output in `runs/2026-12-29-095530-baseline/faults.txt`). Commands below are the shortest; each starts after `ldgr init --yes`.

1. **Proof is never looked at.** A file that does not exist counts, and so does the printed blank.
   `ldgr task T1 "x" --accept "it is true"` · `ldgr start T1 --who ana` · `ldgr done T1 --who ana --evidence test:no/such/file.mjs` · `ldgr verdict T1 --result pass --who ben --evidence "test:<file>"`
2. **A worker can drop its own failed task and count the goal; the project then reads "ready to lock".**
   `ldgr goal "Orders are kept" --measure "orders lost" --target "0 of 10"` · task, start, done as above · `ldgr verdict T1 --result fail --who ben --evidence test:c` · `ldgr drop T1 "too hard" --who ana` · `ldgr goal G1 --now "0 of 10" --evidence test:none.txt --who ana` · `ldgr go`
3. **Any agent can answer a question asked of the owner, and the owner's own answer is then refused.** `go` prints the owner's command on every agent's screen.
   task, start · `ldgr block T1 "May we store names?" --type decision --who ana` · `ldgr answer T1 "Yes, I think so" --who ben` · the owner: `ldgr answer T1 "No names, ever"` gives "already answered by ben"
4. **Work is taken over without a word, and not offered when it should be.** A second `start` takes a task from its holder and tells neither (two at once: both accepted 15 times of 15). After a handoff `go` says the task is next but gives the new agent no line for it.
   task as above · `ldgr start T1 --who ana` · `ldgr start T1 --who ben` — and, in another clean project with tasks T1 and T2 — `ldgr start T1 --who ana` · `ldgr handoff T1 --did "half" --next "the rest" --who ana` · `ldgr go --who dee`
5. **A printed line typed with its blanks left in is written:** task as above · `ldgr start T1 --who "<you>"` · `ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"`
6. **A changed decision or goal is not marked as changed** for the agent holding the work; only a changed tool is ("Started on Pico CSS: check the work against Water.css"). Reopening a decision puts new words under the same ID and drops its area, so no brief shows it.
   task as above · `ldgr decision "Links carry a short code" --area all --evidence file:n.md` · `ldgr decision D1 "Reopened" --for L3 --evidence file:new.md` · `ldgr brief T1`
7. **Shown state and allowed moves disagree in two places.** A task whose need was dropped reads "waiting" with nothing to type, yet `start` works. A task naming a new area inside a wave that has work in hand starts with nothing chosen for that area.
   task T1 as above · `ldgr task T2 "y" --accept "it is true" --needs T1` · `ldgr drop T1 "no"` · `ldgr go` · `ldgr start T2 --who ana`
8. **Smaller:** an old handoff stays under "Where we stopped" after its task passed; `go` shows 5 decisions and does not say there are more; the same warning is stored at every start; the brief of a failed task prints its rule twice; a new project's `go` offers no line for a goal; a lost end of file can only come back from version control.

Careless and cheating moves refused or caught: 12 of 21.

## How to optimize, biggest saving first

Measured: **73,507 tokens read, 4,900 per finished task (mark 1,200). 42% repeated (mark 25%)**: 17,345 tokens of sentences and 13,197 of how-to lines the same agent session had already been shown. Counted another way, 61% (44,827 tokens) were whole lines already shown to that session. Tokens are characters / 4; no tokenizer was run. Words x 1.33 gives 69,203.

| Saving | Measured today | Change |
|---|---|---|
| 1 | 11,919 tokens, 16%: three lines that never change, in all 105 `go` screens (10,198), and one line with nothing to type (1,721) | take them out of `go` |
| 2 | 7,156 tokens of goal and decision sentences repeated by `go`, and the rest of 17,352 tokens of state lines that had not changed | `go --since <line>`: state and what changed only. This also answers "what changed", which nothing does today |
| 3 | 10,113 tokens repeated by briefs, 6,313 of them the practices | a brief gives shared rules by ID; any ID can be looked up (today only a task can) |
| 4 | 16 sentences copied by the tool into a second record | a verdict stores the rule's number, not its words |

Estimate for 1 to 3 together: 4,900 to about 2,800 tokens per finished task. Still over the mark: `go` is typed 7 times per finished task.

**Against plain notes** of the same facts: with nothing filed LDGR costs more (129 tokens against 39). From the plan on, `go` alone is cheaper (342 to 525 against 811 to 983), but `go` plus one brief is about the same as the notes (761 to 939 against 811 to 983) and dearer after a failure (1,224 against 874). At this size LDGR does not yet read less than notes. Notes grow with every task and `go` does not, so it should win at size; that is not shown yet.

## What this does not prove

- **Only the small project ran.** Medium, large, the joined project, the old one and the pretend year are the 10 rows "not tested". Nothing here says how LDGR behaves at 100 or 1,000 tasks, or when lists need pages: at 12 lessons and 8 decisions the console shows everything and has no search, folding or pages.
- **Scripted agents, not models.** They read what is printed and pick the right line every time. Whether a real model finds the line, or does worse with IDs than with words, is not tested.
- **Tokens are an estimate,** and "repeated" means the same session was shown the same sentence; an agent may need some of it again.
- **The marks are mine,** set before the run from the intent. Three I expected to fail when I set them (M2, M5, M6).
- **One seed, one machine, one day.** Two typing at once was 15 rounds of two commands, not hours of many.
- **The console was checked through its data and five drawn pages,** not by eye for design.
- The six "not built yet" rows are things LDGR does not have: taking in old notes, noticing clashing goals, changing a pass rule, listing waves, folding old work, finding an old decision.

## Choices made with nobody to ask

Each is the one cheapest to undo.

- **Runs are built in `work/` and then moved to `runs/<date>-<time>-<name>/`**, so paths LDGR prints are the same length and token counts are equal. Two runs of the unchanged LDGR: no row, mark, token count or size differed; the middle command moved 2% and the slowest 11% (`runs/compare-baseline-again.txt`). A third run driven by the source gave the same results, 17% slower.
- **`--ldgr <folder>` tests that folder's `dist/ldgr.mjs`; `--source` drives its `bin/ldgr.mjs`.**
- **"Not built yet" is used only where the command does not exist.** Where something exists and falls short, the row is "failed". By that rule P6 and P10 went from failed to not built yet after the first full run.
- **Stage 8 (Decide) is played before stage 7 (Change),** because the owner's yes must come before the page work.
- **The month's pause** is made by a small preload that moves the clock for later commands. LDGR is not changed.
- **I ran the script eight times before the baseline** to fix my own script. No mark and no row's "should happen" was changed (`FROZEN.txt`). Checks I corrected: W13 had passed by accident (it matched "cy" inside the word "dependency"); C2 was too kind; O1 and C1 were too strict in ways the row does not ask for; S7 needed `--yes`; C4 is played in a new wave, with the started wave on a copy; A6 gained the two real crash cases; M6 now counts only copies a command makes, not sentences my script typed twice. One row could not be seen as written: a ring of two needs cannot be typed at all (P5, passed).
- **Files I did not open:** `BRIEF.md`, and `sim.mjs`, `full.txt` and `cli.txt`, which appeared in this folder while I worked. Nor `ldgr/go.md`, nor the `go-*.md` notes in `ldgr-field/`.
- Nothing needed a permission I did not have.
