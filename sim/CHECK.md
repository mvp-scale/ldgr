# The lead's check of round one (29 December 2026)

Read this beside `REPORT.md` and `IMPROVE.md`. Neither was changed.

**Confirmed**
- A fresh run (`runs/2026-12-29-100657-checked`) matches the baseline: 616 commands, no row, mark or token count differs. Map and marks still match `FROZEN.txt`.
- `faults.mjs`: 19 of 19 still there. Four of the worst typed again by hand: missing proof file, ready to lock, the owner refused, silent take-over.
- Tokens recounted from `calls.jsonl`: 73,507 read; fixed lines 10,198; swap line 1,721.
- MM3-0056 (engine): restart, drop and answer checks are missing. Its overall goal answer said pass, against its own details: not relied on. MM3-0057 (`go`): fixed lines, repeats and the silent cut at five decisions; first cut: drop the fixed lines (0.61). Split, so not proof alone.

**Wrong or missing**
1. Of the seven known gaps, round one found two (1, 6), part of one (4), and missed four (2, 3, 5, 7). `gaps.mjs` shows all seven are real: 8 of 8 checks still there. Rows X1, X3 and F2 passed because they only tried the right order of moves.
2. The token figure is too high. 127 of 323 answers, 29,415 tokens (40%), were read inside the script's own checks, 48 of 105 `go` screens among them. Without them: 44,090 tokens, about 2,900 per finished task, not 4,900. Some real work happens inside checks, so the true figure lies between.
3. So the estimated savings in `IMPROVE.md` are too high in tokens. The order still looks right.

**Before any fix is measured**
- Try every move from every task state, by the holder, another agent and the owner, against a written table of what should happen.
- Mark test reading apart from agent reading, and take a new baseline.
