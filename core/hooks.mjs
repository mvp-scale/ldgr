// The names at the edges of the rings. The core is LDGR itself; a module or an adapter adds to it, one file each. Nothing reads this file
// while LDGR runs: a hook is optional and called as m.<name>?.(), so a misspelled one is silently never called. test/rings.test.mjs holds
// the modules and their callers to these names. A new hook is named here first.

/** What a module may offer. The core calls it; the ones said to be called by sessions are called by that module, for its go screens. */
export const HOOKS = [
  // Lines and rules
  'kinds', // the line kinds it owns
  'dayOne', // its rules that are always enforced
  'rules', // its rules that warn until they are switched on
  'advice', // its rules that only ever warn
  'init', // makes its own state
  'check', // refuses or warns about a line
  'commit', // keeps its state from each line, on or off
  'sameStart', // whether a start typed again says the same
  'assignId', // gives its lines their ids
  'repeats', // the id under which one of its own lines is already recorded
  'fill', // what a typed line takes from the released contract before it is judged; never on a line read back
  // Files of its own in the contract
  'core', // on in every project that has not switched it off itself
  'reads', // what it reads from its folder of the released contract, while it is on
  'problems', // every problem in its files of a contract version: a draft is told them, and a release is refused
  'plugins', // what it reads from the project's own .ldgr/plugins/ folder, while it is on
  'plugged', // called by sessions and check: which of the project's plugins are not taken as written, and which are in force
  // The owner
  'needsOwner', // which lines only the owner may write
  'approvalForms', // the one form each of its approval fields takes
  // Commands
  'verbs', // its own commands
  'extend', // more flags on a core command
  'hooked', // what a program's own hooks type, in no help
  'written', // told the lines just written
  // What comes next
  'next', // what to type after a line is written
  'unchosen', // the areas work names that nothing is chosen for yet
  'weighed', // each tool proposed over one the owner approved, the two side by side
  'unsigned', // what was proposed and waits for the owner's yes
  'toward', // whether another round of work can begin
  'onlyLooked', // whether a wave has done only its research
  'stepped', // what closing a step also says
  'used', // what to ask for once, when work is finished
  'moves', // more of what can be typed now
  'lacks', // what work in hand still needs
  'asks', // whether the owner may be asked on a task nobody has begun
  'cannotGrade', // who else may not grade a task, so that they are not offered it
  'filed', // what a new task should name
  'step', // called by sessions: the next step when no task gives one
  // Screens
  'go', // called by sessions: its section of go
  'screen', // a go screen as text, for one who plays it and prints nothing
  'listed', // what stands after a task in ready
  'brief', // its lines in a task's brief
  'whose', // what brief says after a skill's name: whose it is
  'named', // what brief says of one of its own entries, by id
  'failed', // brief lines under a failed task
  'toAnswer', // called by sessions: what stands beside a question that waits
  'stage', // called by sessions: where the project stands
  'attention', // what needs someone
  'running', // called by sessions: each work in hand, and how its agent is
  'loose', // called by sessions: what would be lost or left hanging if the reader were cleared now
  // Order and waiting
  'rank', // the order work is taken in
  'holds', // keeps a task out of the ready work
  'waits', // why a ready task may not start yet
  'heldTo', // what else a failed verdict may name
  'answered', // the answer a blocked task has been given
  'alive', // whether the program of whoever holds a task runs, has ended, or cannot be told
  // The console
  'view', // its part of the view
  'task', // fields added to each task in the view
  'wave', // fields added to each wave in the view
  'places', // the phases and areas work is counted by
  // Setup
  'id', // its name
  'on', // the setup answers that switch it on
  'offer', // the answers under which an older project is told of it, though init never switches it on
  'busy', // why it cannot be switched off now
  'opening', // what is recorded when it is switched on
  'recorded', // the settings a line on record shows, for a config.yaml written again
  'seeds', // the contract files it starts with
  'files', // the small files it keeps beside the ledger
  'agentHooks', // the hooks it needs in an agent program's settings
];

/** What an adapter offers, all of it: how one agent program is heard and answered. */
export const ADAPTER = [
  'id', // the program's name
  'callMs', // the longest it lets one command run
  'hooks', // the events it has to be told of
  'read', // one event, in LDGR's words
  'usage', // what was spent, from the program's own record
  'reply', // what to hand back to the program
];
