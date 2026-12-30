# Lint and size, measured (29 December 2026)

ESLint recommended rules, plus marks chosen by the lead: complexity over 15, functions over 60 lines or 30 statements, depth over 4, lines over 160 characters. Source only: bin, core, modules, adapters, console.

| Rule | Count |
|---|---|
| max-len | 650 |
| complexity | 45 |
| max-statements | 9 |
| max-lines-per-function | 7 |
| no-unused-vars | 6 |
| no-useless-assignment | 3 |
| no-control-regex | 1 |

## Most complex functions

| Complexity | Where | Function |
|---|---|---|
| 176 | `core/engine.mjs:219` | Function 'check' |
| 131 | `modules/standards.mjs:279` | Method 'check' |
| 117 | `core/engine.mjs:443` | Function 'commit' |
| 78 | `bin/ldgr.mjs:310` | Async function 'main' |
| 76 | `modules/standards.mjs:368` | Method 'commit' |
| 60 | `core/setup.mjs:203` | Async function 'init' |
| 50 | `modules/standards.mjs:532` | Method 'next' |
| 49 | `console/pages/drawer.js:9` | Function 'taskDrawer' |
| 47 | `console/pages/timeline.js:9` | Function 'gantt' |
| 45 | `modules/reports.mjs:145` | Arrow function |
| 42 | `modules/spend.mjs:155` | Method 'check' |
| 40 | `bin/ldgr.mjs:186` | Async function 'writeLine' |
| 33 | `modules/reports.mjs:69` | Function 'note' |
| 29 | `modules/reports.mjs:204` | Arrow function |
| 27 | `modules/journey.mjs:19` | Function 'checkSpace' |
| 27 | `core/engine.mjs:740` | Function 'brief' |
| 27 | `core/agents.mjs:170` | Function 'planClaude' |
| 25 | `modules/spend.mjs:83` | Function 'checkOrigin' |
| 24 | `core/setup.mjs:288` | Arrow function |
| 22 | `modules/standards.mjs:473` | Method 'brief' |
| 22 | `modules/journey.mjs:66` | Method 'check' |
| 21 | `modules/standards.mjs:571` | Method 'moves' |
| 21 | `modules/standards.mjs:214` | Arrow function |
| 21 | `modules/standards.mjs:87` | Arrow function |
| 21 | `modules/spend.mjs:180` | Method 'commit' |
| 21 | `modules/spend.mjs:69` | Function 'origin' |
| 21 | `console/pages/waves.js:12` | Function 'row' |
| 20 | `core/view.mjs:124` | Function 'view' |
| 20 | `core/store.mjs:237` | Function 'releaseHeld' |
| 20 | `console/pages/board.js:8` | Function 'taskCard' |

## Too long, too many statements or too deep

- `bin/ldgr.mjs:186` Async function 'writeLine' has too many statements (31). Maximum allowed is 30.
- `bin/ldgr.mjs:310` Async function 'main' has too many lines (153). Maximum allowed is 60.
- `bin/ldgr.mjs:310` Async function 'main' has too many statements (88). Maximum allowed is 30.
- `console/pages/timeline.js:9` Function 'gantt' has too many lines (79). Maximum allowed is 60.
- `console/pages/timeline.js:9` Function 'gantt' has too many statements (53). Maximum allowed is 30.
- `core/engine.mjs:219` Function 'check' has too many lines (204). Maximum allowed is 60.
- `core/engine.mjs:219` Function 'check' has too many statements (72). Maximum allowed is 30.
- `core/engine.mjs:443` Function 'commit' has too many lines (123). Maximum allowed is 60.
- `core/setup.mjs:203` Async function 'init' has too many lines (73). Maximum allowed is 60.
- `core/setup.mjs:203` Async function 'init' has too many statements (50). Maximum allowed is 30.
- `modules/reports.mjs:69` Function 'note' has too many statements (32). Maximum allowed is 30.
- `modules/reports.mjs:122` Function 'hear' has too many lines (76). Maximum allowed is 60.
- `modules/reports.mjs:145` Arrow function has too many statements (36). Maximum allowed is 30.
- `modules/standards.mjs:279` Method 'check' has too many lines (89). Maximum allowed is 60.
- `modules/standards.mjs:279` Method 'check' has too many statements (67). Maximum allowed is 30.
- `modules/standards.mjs:368` Method 'commit' has too many statements (37). Maximum allowed is 30.

## Rule breaks to fix

- `bin/ldgr.mjs:21` no-control-regex: Unexpected control character(s) in regular expression: \x00, \x08, \x0b, \x1f.
- `console/pages/how.js:2` no-unused-vars: 'on' is defined but never used.
- `console/pages/overview.js:31` no-unused-vars: 'ui' is defined but never used.
- `console/render.js:2` no-unused-vars: 'needs' is defined but never used.
- `core/owner.mjs:36` no-unused-vars: 'sig' is assigned a value but never used.
- `core/setup.mjs:3` no-unused-vars: 'readFileSync' is defined but never used.
- `core/store.mjs:57` no-useless-assignment: The value assigned to 's' is not used in subsequent statements.
- `core/store.mjs:261` no-useless-assignment: The value assigned to 'r' is not used in subsequent statements.
- `core/view.mjs:134` no-useless-assignment: The value assigned to 'altered' is not used in subsequent statements.
- `modules/standards.mjs:606` no-unused-vars: 'filed' is defined but never used.

## Lines over 160 characters, by file

- `modules/standards.mjs` 104
- `core/engine.mjs` 75
- `console/pages/standards.js` 44
- `bin/ldgr.mjs` 42
- `modules/spend.mjs` 34
- `console/pages/overview.js` 30
- `modules/reports.mjs` 29
- `console/pages/timeline.js` 27
- `core/store.mjs` 23
- `console/pages/how.js` 21
- `console/pages/spend.js` 16
- `console/lib.js` 15
- `console/pages/drawer.js` 13
- `core/flow.mjs` 13
- `console/pages/waves.js` 12
- `core/view.mjs` 12
- `console/pages/journey.js` 11
- `console/pages/rules.js` 11
- `console/render.js` 11
- `modules/journey.mjs` 11
- `core/setup.mjs` 10
- `console/pages/board.js` 9
- `console/pages/decisions.js` 9
- `console/pages/lessons.js` 9
- `modules/runs.mjs` 9
- `core/agents.mjs` 7
- `console/app.js` 6
- `modules/recheck.mjs` 6
- `adapters/claude-code.mjs` 5
- `modules/knowledge.mjs` 5
- `modules/sessions.mjs` 5
- `console/pages/activity.js` 4
- `core/owner.mjs` 4
- `modules/sources.mjs` 3
- `core/serve.mjs` 2
- `console/pages/pitch.js` 1
- `core/assets.mjs` 1
- `eslint.config.mjs` 1
