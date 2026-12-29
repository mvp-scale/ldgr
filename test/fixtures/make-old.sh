#!/usr/bin/env bash
# Writes test/fixtures/old again with the build from before any rule was tightened, taken from git. Every line is written by that tool.
#   bash test/fixtures/make-old.sh
set -u
BEFORE=7009ea2
KIT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
git -C "$KIT" archive "$BEFORE" dist test/tty.mjs | tar -x -C "$WORK" || exit 1
OLD=$WORK/dist/ldgr.mjs
P=$WORK/old-split
TTY=--import=file://$WORK/test/tty.mjs
PASS='four plain words on a shelf'
l() { echo "\$ ldgr $*"; LDGR_WHO= node "$OLD" "$@" --project "$P" 2>&1 | grep -E '^(warned|refused|already)|fix:'; local r=${PIPESTATUS[0]}; [ "$r" = 0 ] || { echo "FAILED ($r): $*"; LDGR_WHO= node "$OLD" "$@" --project "$P"; exit 1; }; }
owner() { echo "\$ (owner) ldgr $*"; NODE_OPTIONS=$TTY LDGR_TYPE="$1" LDGR_WHO= node "$OLD" "${@:2}" --project "$P" >/dev/null 2>"$WORK/owner.err" || { cat "$WORK/owner.err"; exit 1; }; }
task() { local title=$1; shift; l task "$title" --accept "the cents add up" --step "build it" --step "prove it" --who lead "$@"; }

node "$OLD" init --project "$P" --yes --runs agents --recheck no --research yes --journey no >/dev/null || exit 1
owner "[\"$PASS\",\"$PASS\"]" key
l goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200" --who lead
l standards --start base --who lead
l wave W1 --title "Split" --goal "A bill is split" --who lead
l decision "one place for the bills" --pick Postgres --area database --evidence url:https://example.com/postgres --who lead
owner "[\"$PASS\"]" decision "yes, build on it" --approves database --evidence command:"read the notes" --who owner

task "Taken over in hand"        # T1
task "Stepped by another"        # T2
task "Dropped in hand"           # T3
task "Dropped before grading"    # T4
task "Dropped after failing"     # T5
task "Retried with no reason"    # T6
task "Needed first"              # T7
task "Started too early" --needs T7   # T8
task "Left open" --wave W1       # T9
task "Graded by noter" --wave W1 # T10
task "Restarted while asking"    # T11
task "Answered by agent"         # T12
task "Still asking"              # T13
task "Proof not there"           # T14

# 2a one holder
l start T1 --who ana
l start T1 --who ben
l start T2 --who ana
l step T2 1 --who ben
l step T2 2 --who ben
l done T2 --who ben --evidence commit:1a2b3c4
l start T3 --who ana
l drop T3 "not wanted" --who ben
l start T4 --who ana
l done T4 --who ana --evidence command:"npm test"
l drop T4 "not wanted" --who ben
l start T5 --who ana
l done T5 --who ana --evidence test:missing.test.mjs
l verdict T5 --result fail --who ben --evidence test:missing.test.mjs "a cent is lost"
l drop T5 "given up" --who ana

# 2b order
l start T6 --who ana
l done T6 --who ana --evidence test:missing.test.mjs
l verdict T6 --result fail --who ben --evidence test:missing.test.mjs "a cent is lost"
l start T6 --who ana
l done T6 --who ana --evidence test:missing.test.mjs
l verdict T6 --result pass --who ben --evidence test:missing.test.mjs
l postmortem T6 --cause skill --resolution fixed --who ben --evidence test:missing.test.mjs "rounded each share alone"
l start T8 --who ana
l note T10 "give odd cents to the first" --who cy
l start T10 --who ana
l done T10 --who ana --evidence url:https://example.com/page
l verdict T10 --result pass --who cy --evidence test:missing.test.mjs
l ceremony --closes W1 --who lead "closed with one task open"

# 2e questions
l start T11 --who ana
l block T11 "Round half up or to even?" --type decision --who ana
l start T11 --who ben
l start T12 --who ana
l block T12 "Which currency first?" --type decision --who ana
l answer T12 "euros" --who cy
l start T13 --who ana
l block T13 "Who pays the odd cent?" --type decision --who ana

# 2d proof naming a file that is not there
l start T14 --who ana
l done T14 --who ana --evidence file:no/such/notes.md
l verdict T14 --result pass --who ben --evidence test:no/such.test.mjs

# 2f a task in an area nobody researched, begun in a wave already under way
l wave W2 --title "Send" --goal "A share is sent" --who lead
task "First of the wave" --wave W2     # T15
l start T15 --who ana
task "Unresearched area" --wave W2 --area sms   # T16
l start T16 --who cy

# 2c the same thing typed twice
task "Typed twice"
task "Typed twice"
l wave W3 --title "Twice" --goal "Typed twice" --who lead
l wave W4 --title "Twice" --goal "Typed twice" --who lead
l decision "round half to even" --evidence url:https://example.com/rounding --who lead
l decision "round half to even" --evidence url:https://example.com/rounding --who lead
l lesson "Give odd cents to the first people" --pattern rounding --who ben
l lesson "Give odd cents to the first people" --pattern rounding --who ben
l handoff T1 --did "split built" --next "prove it" --who ana
l handoff T1 --did "split built" --next "prove it" --who ana
l goal "Shares are sent" --measure "shares not sent" --target "0 of 50" --who lead
l goal "Shares are sent" --measure "shares not sent" --target "0 of 50" --who lead
# one holder, the other ways round it
task "Asked about by another"      # a question from someone who does not hold it
task "Dropped while asking"
task "Answered, then taken"
task "Step typed twice"
ids() { LDGR_WHO= node "$OLD" view --project "$P" | node -e 'const v = JSON.parse(require("fs").readFileSync(0)); console.log(v.tasks.find((t) => t.title === process.argv[1]).id)' "$1"; }
A=$(ids "Asked about by another"); B=$(ids "Dropped while asking"); C=$(ids "Answered, then taken"); D=$(ids "Step typed twice")
l start "$A" --who ana
l block "$A" "Which rounding?" --type decision --who ben
l start "$B" --who ana
l block "$B" "Which currency?" --type decision --who ana
l drop "$B" "not wanted" --who ben
l start "$C" --who ana
l block "$C" "Who pays first?" --type decision --who ana
l answer "$C" "the host" --who cy
l start "$C" --who ben
l start "$D" --who ana
l step "$D" 1 --who ana
l step "$D" 1 --who ana
l check

# Kept: the ledger and its contract, and what the old build reads from them with its clock stood still.
F=$KIT/test/fixtures/old
STOP='const Real = Date; const at = Real.parse("2027-01-01T00:00:00.000Z"); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };'
printf '%s' "$STOP" > "$WORK/stop.mjs"
for f in config.yaml .gitattributes .gitignore ledger.jsonl ledger.jsonl.head; do cp "$P/.ledger/$f" "$F/.ledger/$f"; done
rm -rf "$F/.ledger/contract" && cp -r "$P/.ledger/contract" "$F/.ledger/contract"
cp -r "$F" "$WORK/old"
NODE_OPTIONS="--import=file://$WORK/stop.mjs" LDGR_WHO= node "$OLD" view --project "$WORK/old" > "$F/view.json"
