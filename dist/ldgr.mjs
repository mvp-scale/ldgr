#!/usr/bin/env node
// ldgr 3.0.1
// Ledger, in one file. Built by scripts/bundle.mjs: change the source, not this. Put a newer one in place with its "upgrade".
var __defProp = Object.defineProperty;
var __export = (target, all2) => {
  for (var name in all2)
    __defProp(target, name, { get: all2[name], enumerable: true });
};

// bin/ldgr.mjs
import { randomBytes as randomBytes2 } from "node:crypto";
import { readFileSync as readFileSync9 } from "node:fs";
import { createInterface } from "node:readline/promises";

// core/engine.mjs
import { createHash as createHash2 } from "node:crypto";

// core/owner.mjs
import { createHash, createPrivateKey, createPublicKey, randomBytes, scryptSync, sign, verify } from "node:crypto";
var PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
var COST = { N: 2 ** 17, r: 8, p: 1 };
var privateOf = (passphrase, k) => createPrivateKey({
  format: "der",
  type: "pkcs8",
  key: Buffer.concat([PKCS8, scryptSync(passphrase.normalize("NFKC"), Buffer.from(k.salt, "hex"), 32, { N: k.N, r: k.r, p: k.p, maxmem: 256 * 1024 * 1024 })])
});
var publicOf = (key) => createPublicKey(key).export({ format: "der", type: "spki" }).toString("base64");
var signer = (key) => (bytes) => sign(null, bytes, key).toString("base64");
var METHODS = [{
  id: "passphrase",
  /** The least length of a passphrase. No other rule. */
  min: 6,
  /** A new key: what its line holds, and how to sign with it. */
  create(passphrase) {
    const k = { salt: randomBytes(16).toString("hex"), ...COST }, key = privateOf(passphrase, k);
    return { fields: { ...k, public: publicOf(key) }, sign: signer(key) };
  },
  /** How to sign with the key on a line, or null when the passphrase does not open it. */
  open(line, passphrase) {
    const key = privateOf(passphrase, line);
    return publicOf(key) === line.public ? signer(key) : null;
  },
  verify: (line, bytes, value) => verify(null, bytes, createPublicKey({ format: "der", type: "spki", key: Buffer.from(line.public, "base64") }), Buffer.from(value, "base64"))
}];
var methodOf = (id) => METHODS.find((m) => m.id === id) ?? null;
var sorted = (x) => Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x;
function signedBytes(project, line) {
  const { sig, ...rest } = line;
  return Buffer.from(`ldgr-owner-v1
${project}
${JSON.stringify(sorted(rest))}`);
}
function signedBy(key, project, line) {
  try {
    return typeof line.sig?.value === "string" && Boolean(methodOf(key.method)?.verify(key, signedBytes(project, line), line.sig.value));
  } catch {
    return false;
  }
}
var fingerprintOf = (key) => createHash("sha256").update(String(key.public ?? JSON.stringify(sorted(key)))).digest("hex").slice(0, 16);

// core/tokens.mjs
var KINDS = ["fresh", "written", "cached", "output"];
var byKind = (of) => Object.fromEntries(KINDS.map((k) => [k, of(k)]));
var sum = (counts) => KINDS.reduce((n, k) => n + counts[k], 0);
var isCount = (n) => Number.isInteger(n) && n >= 0;
var NOTHING = { tokens: 0, counts: byKind(() => 0) };
var kindsOf = (counts, tokens) => counts && Object.keys(counts).length === KINDS.length && KINDS.every((k) => isCount(counts[k])) && sum(counts) === tokens ? counts : null;
var plus = (a, b) => ({ tokens: a.tokens + b.tokens, counts: a.counts && b.counts ? byKind((k) => a.counts[k] + b.counts[k]) : null });
function less(a, b) {
  const counts = a.counts && b.counts ? byKind((k) => Math.max(0, a.counts[k] - b.counts[k])) : null;
  return { tokens: counts ? sum(counts) : Math.max(0, a.tokens - b.tokens), counts };
}
var within = (a, b) => less(a, less(a, b));
var together = (figures2) => figures2.length ? figures2.reduce(plus) : null;
var many = (n) => n.toLocaleString("en-US");
var kindsSaid = (counts) => counts ? KINDS.map((k) => `${many(counts[k])} ${k}`).join(", ") : "kinds unknown";
var PART = { done: () => "work", verdict: () => "grading", cost: (l) => l.task ? "work" : "shared" };
function useOf(l, wave) {
  const said2 = isCount(l.tokens);
  if (!Object.hasOwn(PART, l.kind) || l.kind === "cost" && !said2) return null;
  return { part: PART[l.kind](l), kind: l.kind, task: l.task ?? null, wave: wave ?? null, tokens: said2 ? l.tokens : null, counts: said2 ? kindsOf(l.counts, l.tokens) : null };
}
function added(uses, part2) {
  const own2 = uses.filter((u) => u.part === part2), said2 = own2.filter((u) => u.tokens !== null);
  const paid = new Set(said2.filter((u) => u.kind === "cost").map((u) => u.task));
  return { used: together(said2), unknown: [...new Set(own2.filter((u) => u.tokens === null && !paid.has(u.task)).map((u) => u.task))] };
}

// core/engine.mjs
var CAUSES = ["skill", "tool", "task-definition", "grouping", "language", "source", "budget", "evidence-gap", "other"];
var CORE_KINDS = [
  "wave",
  "task",
  "step",
  "start",
  "block",
  "done",
  "verdict",
  "postmortem",
  "opportunity",
  "decision",
  "ceremony",
  "drop",
  "note",
  "focus",
  "exception",
  "warning",
  "release",
  "key"
];
var RESOLUTIONS = ["fixed", "retry", "pooled", "dropped"];
var SEVERITIES = ["high", "medium", "low"];
var BLASTS = ["code", "component", "container", "system"];
var number = (core2, floor, ceiling) => ({ core: core2, floor, ceiling });
var SETTINGS = {
  "hold.free_minutes": number(30, 5, 1440),
  // minutes with no line from the holder before held work frees
  "reports.silent_minutes": number(15, 5, 1440),
  // minutes without a word before an agent counts as silent
  "reports.every_calls": number(10, 1, 100),
  // tool calls between two counts of what an agent used
  "reports.checkin_minutes": number(30, 5, 1440),
  // minutes without a step before an agent is asked to check in
  "reports.wait_seconds": number(540, 10, 3600),
  // seconds `block --wait` waits
  "watch.going_dark": number(30, 5, 1440),
  // minutes with no line, and no tool call, from the holder
  "watch.in_isolation": number(30, 5, 1440),
  // minutes in hand with nothing written since it was taken
  "watch.drifting": number(30, 5, 1440),
  // minutes with no step closed
  "watch.deciding_alone": number(80, 10, 1e3),
  // tool calls since the holder's last note or question
  "watch.claiming_done": number(60, 5, 1440),
  // minutes done and not graded
  "watch.repeating": number(2, 2, 10),
  // tasks of one wave failed from one cause
  "stale.window_hours": number(48, 1, 720),
  // hours in hand with no new line before it is said
  block_types: { core: ["decision", "access", "dependency", "defect", "unknown"] },
  prices: { core: ["batch", "realtime"] }
};
var BLOCK_TYPES = SETTINGS.block_types.core;
var PRICES = SETTINGS.prices.core;
function setting(from, key) {
  const { core: core2 } = SETTINGS[key], released4 = key.split(".").reduce((at, part2) => at?.[part2], from.contract?.rules?.ledger), mine2 = from.own?.set[key];
  if (Array.isArray(core2)) {
    const before = Array.isArray(released4) && released4.length ? released4.map(String) : core2;
    return mine2 ? [.../* @__PURE__ */ new Set([...core2, ...before, ...mine2])] : before;
  }
  if (mine2 !== void 0) return mine2;
  if (key === "stale.window_hours") return released4 ?? core2;
  return Number(released4) > 0 ? Number(released4) : core2;
}
var blockTypes = (from) => setting(from, "block_types");
var prices = (from) => setting(from, "prices");
var OWN_FILE = "plugins/rules.yaml";
var isGroup = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var GROUPS = [...new Set(Object.keys(SETTINGS).map((key) => key.split(".")[0]))];
var isNames = (v) => Array.isArray(v) && v.length > 0 && v.length <= 8 && v.every((x) => typeof x === "string" && /^[a-z][a-z0-9_-]{0,19}$/.test(x));
function told(value) {
  if (value === null) return "has no value";
  if (typeof value === "number" && !Number.isFinite(value)) return "is not a number";
  return `is ${JSON.stringify(value).slice(0, 20)}`;
}
function unfit(key, value) {
  const { floor, ceiling } = SETTINGS[key], [group, name] = key.split(".");
  if (floor === void 0) return isNames(value) ? null : [`${key} is not a list of names`, `write ${key} as 1 to 8 names in small letters, as [one, two]`];
  if (Number.isInteger(value) && value >= floor && value <= ceiling) return null;
  return [`${key} ${told(value)}`, `under ${group}: write ${name} as a whole number from ${floor} to ${ceiling}`];
}
var namesIn = (group) => Object.keys(SETTINGS).filter((key) => key.startsWith(`${group}.`)).map((key) => key.split(".")[1]).join(", ");
var meant = (written3) => Object.keys(SETTINGS).find((key) => key === written3 || key.split(".")[1] === written3);
var placeOf = (name) => {
  const at = Object.keys(SETTINGS).findIndex((key) => key === name || key.startsWith(`${name}.`));
  return at < 0 ? Infinity : at;
};
function notYours(key) {
  const named3 = key.replace(/\s+/g, " ").slice(0, 40), group = GROUPS.find((g) => key.startsWith(`${g}.`));
  return [`${named3} is core's and cannot be set here`, group ? `under ${group}: a project sets only ${namesIn(group)}` : `take it out; a project sets only ${GROUPS.join(", ")}`];
}
function misplaced(written3, key, value) {
  const [group, name] = key.split("."), { floor, ceiling } = SETTINGS[key], wrong = unfit(key, value);
  if (!name) return [`${written3} goes at the top`, `at the top, put ${wrong ? "1 to 8 names" : value.join(", ")} in ${key}:`];
  return [`${written3} goes under ${group}:`, `under ${group}: write ${name}: ${wrong ? `${floor} to ${ceiling}` : value}`];
}
function ownSettings(said2) {
  const set2 = {}, found2 = [];
  const pass = ([why2, fix], at = Infinity) => found2.push({ at, fault: { file: OWN_FILE, why: why2, fix } });
  const judge2 = (parent, name, value) => {
    const key = parent ? `${parent}.${name}` : name;
    if (Object.hasOwn(SETTINGS, key) && (parent || !name.includes("."))) {
      const wrong = unfit(key, value);
      if (wrong) pass(wrong, placeOf(key));
      else set2[key] = value;
    } else if (meant(name)) pass(misplaced(name.includes(".") ? name : key, meant(name), value), placeOf(meant(name)));
    else pass(notYours(key));
  };
  if (said2 !== null && said2 !== void 0 && !isGroup(said2)) pass(["not a map of settings", "write it as hold: then free_minutes: 45 under it"]);
  else for (const [name, value] of Object.entries(said2 ?? {})) {
    const group = GROUPS.includes(name) && !Object.hasOwn(SETTINGS, name);
    if (!group) judge2(null, name, value);
    else if (isGroup(value)) for (const [key, x] of Object.entries(value)) judge2(name, key, x);
    else pass([`${name} holds no settings`, `under ${name}: write ${namesIn(name)}`], placeOf(name));
  }
  return { set: set2, faults: found2.sort((a, b) => a.at === b.at ? 0 : a.at - b.at).map((x) => x.fault) };
}
function warnedRows(faults) {
  if (!faults.length) return [];
  const most = faults.slice(0, 3), more = faults.length - most.length;
  const said2 = most.map((f, i) => f.file === most[i - 1]?.file ? f.why : `${f.file}: ${f.why}`);
  return [`warned: ${said2.join("; ")}${more ? `; and ${more} more` : ""}`, `  fix: ${[...new Set(most.map((f) => f.fix))].join("; ")}`];
}
function ownRows({ own: own2 }) {
  if (!own2) return [];
  const set2 = Object.entries(SETTINGS).filter(([key]) => Object.hasOwn(own2.set, key)).flatMap(([key, { core: core2 }]) => {
    if (!Array.isArray(core2)) return [`${key} ${own2.set[key]}`];
    const added2 = own2.set[key].filter((word) => !core2.includes(word));
    return added2.length ? [`${key} adds ${added2.join(", ")}`] : [];
  }), more = set2.length - 4;
  return [...set2.length ? [`Yours, from ${OWN_FILE}: ${set2.slice(0, 4).join(" · ")}${more > 0 ? ` · and ${more} more` : ""}`] : [], ...warnedRows(own2.faults)];
}
var LIMITS = { title: 50, goal: 90, criterion: 90, criteria: 6, steps: 4, step: 60, width: 80, model: 60, text: 200, field: 500, evidence: 10, notes: 5 };
var PROSE = /* @__PURE__ */ new Set(["text", "why", "did", "next", "blocked", "what", "where", "scope", "pattern", "over", "principles"]);
var FORM = {
  title: [LIMITS.title, "2-5 words"],
  goal: [LIMITS.goal, "max 12 words"],
  acceptance: [LIMITS.criterion, "max 12 words"],
  steps: [LIMITS.step, "max 8 words"],
  measure: [80, "max 8 words"],
  target: [30, "a number, like 0 of 200"],
  check: [90, "max 12 words"],
  tests: [100, "max 12 words"],
  over: [100, "max 12 words"],
  principles: [60, "max 8 words"],
  why: [110, "max 15 words"],
  send: [110, "max 15 words"],
  model: [LIMITS.model, "one name"],
  area: [30, "1 or 2 words"],
  areas: [30, "1 or 2 words"],
  pattern: [30, "1 or 2 words"],
  scope: [30, "1 or 2 words"],
  who: [40, "one name"]
};
var SENTENCE = [110, "max 15 words"];
var BRIEF = /* @__PURE__ */ new Set(["aim", "approach", "practice", "decision", "lesson", "assumption", "block", "postmortem", "exception", "opportunity"]);
var roomFor = (l, field) => field === "text" && BRIEF.has(l.kind) ? SENTENCE : FORM[field] ?? [PROSE.has(field) || field === "text" ? LIMITS.text : LIMITS.field, "one or two sentences"];
var TOOL_WRITTEN = /* @__PURE__ */ new Set(["claim", "criteria"]);
var TALLY = { total: (t) => t.status !== "dropped", passed: (t) => t.status === "passed" };
var tallied = (tasks) => ({ passed: tasks.filter((t) => TALLY.passed(t)).length, total: tasks.filter((t) => TALLY.total(t)).length });
var needsSomeone = (a) => a.type !== "Note";
var AGENTS_CLEAR = ["dependency", "defect"];
var NEEDS_YOU = { id: "needs_you", says: "What only the owner can settle: a yes, an answer, or money and records at risk.", of: (a) => a.owner ?? ["Approve", "Blocked"].includes(a.type) };
var LANES = [
  { id: "needs", title: "Stuck", holds: ["blocked", "failed"], says: "Tasks that are blocked, or failed and not yet explained." },
  { id: "open", title: "Open", holds: ["ready", "waiting", "retry"], says: "Tasks nobody is working on: ready, waiting, or to be tried again." },
  { id: "in_progress", title: "In progress", holds: ["in_progress"], says: "Tasks an agent is working on." },
  { id: "awaiting", title: "To grade", holds: ["completed"], says: "Tasks done and waiting for a different agent to grade them." },
  { id: "passed", title: "Passed", holds: ["passed"], says: "Tasks a different agent passed." }
];
var ID = { wave: /^W\d+$/, task: /^[TB]\d+$/, opportunity: /^I\d+$/, decision: /^D\d+$/, ceremony: /^C\d+$/ };
var SHAPE = { wave: "W<number>", task: "T<number> (work) or B<number> (bug)", opportunity: "I<number>", decision: "D<number>", ceremony: "C<number>" };
var ID_FIELD = { wave: "wave", task: "task", opportunity: "opp", decision: "decision", ceremony: "ceremony" };
var DAY_ONE = /* @__PURE__ */ new Set([
  "bad-kind",
  "module-off",
  "no-who",
  "no-text",
  "no-ts",
  "bad-id",
  "duplicate-wave",
  "duplicate-task",
  "duplicate-opportunity",
  "duplicate-ceremony",
  "unknown-task",
  "unknown-wave",
  "unknown-need",
  "unknown-decision",
  "bad-transition",
  "chain-broken",
  "no-evidence",
  "self-verdict",
  "bad-result",
  "no-criteria",
  "verdict-inconsistent",
  "no-validation",
  "settled",
  "no-new-evidence",
  "bad-mode",
  "bad-block-type",
  "no-order",
  "no-rule",
  "too-long",
  "duplicate-note",
  "bad-release",
  "duplicate-release",
  "unknown-rule",
  "unproven-rule",
  "bad-used"
]);
var CORE_ADVICE = { "shared-files": "a card's list of files may be out of date", "over-agents": "the most agents of a wave is guidance" };
var WARN_RULES = /* @__PURE__ */ new Set([
  "bad-skills",
  "no-title",
  "title-too-long",
  "no-goal",
  "goal-too-long",
  "no-acceptance",
  "acceptance-too-long",
  "bad-steps",
  "shared-files",
  "no-severity",
  "no-blast",
  "bug-no-evidence",
  "bug-not-pooled",
  "bad-source",
  "step-order",
  "no-steps",
  "steps-unfinished",
  "verdict-missing-criteria",
  "too-many-notes",
  "nothing-to-explain",
  "bad-cause",
  "bad-resolution",
  "resolution-mismatch",
  "no-source",
  "pattern-mismatch",
  "pattern-count",
  "bad-retire",
  "no-block-type"
]);
var READY_AFTER = 3;
var Violation = class extends Error {
  constructor(rule, message, fix) {
    super(message);
    this.rule = rule;
    this.fix = fix;
  }
};
var bad = (rule, message, fix) => {
  throw new Violation(rule, message, fix);
};
var hashOf = (raw) => createHash2("sha256").update(raw).digest("hex");
var normWho = (w) => String(w ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{C}\p{Z}]+/gu, "");
var isAmount = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
var toNumber = (s) => typeof s === "string" && /^(\d+(\.\d*)?|\.\d+)$/.test(s.trim()) ? Number(s) : s;
var modeOf = (st, rule) => st.dayOne.has(rule) || st.modes[rule] === "enforce" && !st.advice.has(rule) ? "enforce" : "warn";
var hasEvidence = (e, strict = true) => Array.isArray(e) && e.length > 0 && e.every((x) => x && [x.type, x.ref].every((v) => typeof v === "string" && (strict ? v.trim() : v) !== ""));
var bare = () => /* @__PURE__ */ Object.create(null);
var refs = (e) => new Set((e ?? []).map((x) => `${x.type}:${x.ref}`));
function priorityOf(severity, blast) {
  const wide = ["container", "system"].includes(blast);
  if (severity === "high" && wide) return blast === "system" ? "P0" : "P1";
  if (severity === "high" || severity === "medium" && wide) return "P2";
  return "P3";
}
function nextId(prefix, ids) {
  let max = 0;
  for (const id of ids) {
    if (typeof id === "string" && id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length))) max = Math.max(max, Number(id.slice(prefix.length)));
  }
  return `${prefix}${max + 1}`;
}
function empty({ modules = [], enabled = [], modes = {}, config = {}, contract: contract2 = null, plugins: plugins2 = null, own: own2 = null } = {}) {
  const st = {
    n: 0,
    last: null,
    lines: /* @__PURE__ */ new Map(),
    tasks: bare(),
    waves: bare(),
    opps: bare(),
    decisions: bare(),
    releases: bare(),
    decisionLog: [],
    ceremonies: [],
    postmortemIds: [],
    warnings: [],
    exceptions: [],
    failures: [],
    uses: [],
    focus: [],
    focusText: "",
    pending: [],
    modes: { ...modes },
    baseModes: { ...modes },
    all: modules,
    on: modules.filter((m) => enabled.includes(m.id)),
    dayOne: new Set(DAY_ONE),
    advice: /* @__PURE__ */ new Set([...Object.keys(CORE_ADVICE), ...modules.flatMap((m) => m.advice ?? [])]),
    mod: {},
    config,
    contract: contract2,
    plugins: plugins2,
    own: own2,
    // The owner's key once there is one, and every approval on record, signed or not.
    owner: null,
    approvals: [],
    // The last line each writer wrote: what says whether work it holds has been passed on, or left quiet.
    said: /* @__PURE__ */ new Map()
  };
  for (const m of modules) {
    for (const r of m.dayOne ?? []) st.dayOne.add(r);
    st.mod[m.id] = m.init ? m.init({ config, contract: contract2 }) : {};
  }
  return st;
}
var owner = (st, kind) => st.all.find((m) => (m.kinds ?? []).includes(kind));
function ruleIsOff(st, rule) {
  const owns = (m) => (m.dayOne ?? []).includes(rule) || (m.rules ?? []).includes(rule);
  return st.all.some(owns) && !st.on.some(owns);
}
function waveStatus(st, w) {
  if (st.waves[w]?.closed) return "closed";
  const members2 = membersOf(st, w);
  return members2.length > 0 && members2.every(settled) ? "completed" : "open";
}
var onlyLooked = (st, w) => st.on.some((m) => m.onlyLooked?.(st, w));
var membersOf = (st, w) => Object.values(st.tasks).filter((t) => t.wave === w);
var settled = (t) => (t.status === "passed" || t.status === "dropped" || t.status === "failed" && !t.pendingRetry) && t.unexplained === 0;
function notDone(st, w) {
  if (st.waves[w].closed) return [`wave ${w} is closed already`, "see where things stand: ldgr ready"];
  const t = membersOf(st, w).find((x) => !settled(x));
  if (!t) return [`wave ${w} has no work yet`, `file some: ldgr task "..." --accept "what must be true" --wave ${w}`];
  const fix = t.status === "passed" ? `write why it failed first: ldgr postmortem ${t.id} --cause <cause> --resolution fixed --who <you> --evidence test:<file> "why, max 15 words"` : `finish or drop it first: ldgr brief ${t.id}`;
  return [`wave ${w} still has ${t.id} open`, fix];
}
function checkSize(l) {
  if (l.kind === "warning") return;
  for (const [field, value] of Object.entries(l)) {
    if (TOOL_WRITTEN.has(field)) continue;
    const [max, words4] = roomFor(l, field);
    for (const v of [value].flat()) {
      for (const s of v && typeof v === "object" ? Object.values(v) : [v]) {
        if (typeof s === "string" && s.length > max) bad("too-long", `${field} is ${s.length} characters, limit ${max}`, `say it in ${words4}; put the detail in a file and name that file`);
      }
    }
  }
  if (Array.isArray(l.evidence) && l.evidence.length > LIMITS.evidence) bad("too-long", `${l.evidence.length} evidence pointers, limit ${LIMITS.evidence}`, "cite the few that prove it, or one file that lists the rest");
}
var sameText = (a, b) => normWho(a) === normWho(b);
function stuck(st, id) {
  const [a, b] = st.failures.filter((f) => f.task === id).slice(-2), kind = (f) => `${f.because?.cause}|${f.unmet.join("|")}`;
  return st.tasks[id].status === "failed" && st.tasks[id].pendingRetry && Boolean(b?.because) && kind(a) === kind(b);
}
var failedOut = (st, t) => t.status === "failed" && t.fails >= 3 && !stuck(st, t.id) ? `${t.id} failed ${t.fails} times running: rewrite its card or drop it` : null;
var holderOf = (t) => t.status === "in_progress" || t.status === "blocked" && !t.asked ? t.who : null;
var handedOff = (last, t) => last.kind === "handoff" && [t.id, null].includes(last.task);
var quietLimit = (st, last, t) => {
  const free = setting(st, "hold.free_minutes");
  return last.kind === "note" && last.task === t.id ? Math.min(setting(st, "reports.silent_minutes"), free) : free;
};
function holdOf(st, t, now2) {
  const who = holderOf(t);
  if (!who) return null;
  const alive3 = st.on.map((m) => m.alive?.(st, t)).find((x) => x !== void 0);
  if (alive3 && !t.freed) return { who, running: true };
  const last = st.said.get(normWho(who));
  if (t.freed || alive3 === false || handedOff(last, t)) return { who, free: true };
  const minutes3 = Math.ceil((Date.parse(last.ts) - Date.parse(now2)) / 6e4) + quietLimit(st, last, t);
  return minutes3 > 0 ? { who, minutes: minutes3, handoff: st.on.some((m) => m.kinds?.includes("handoff")) } : { who, free: true };
}
var DAY = 864e5;
function leftBehind(st, t, now2) {
  if (!holdOf(st, t, now2)?.free) return false;
  const last = st.said.get(normWho(t.who));
  return handedOff(last, t) || Date.parse(now2) - Date.parse(last.ts) >= DAY;
}
var whenFree = (hold) => `it frees in ${hold.minutes} min${hold.handoff ? `, or at once with ${hold.who}'s handoff` : ""}`;
var WRITERS = /* @__PURE__ */ new Set(["id", "ts", "prev", "sig"]);
function alike(line, on) {
  const given = ID_FIELD[line.kind] ?? line.kind;
  const said2 = (l, k) => JSON.stringify(k === "who" ? normWho(l[k]) : l[k]);
  return [.../* @__PURE__ */ new Set([...Object.keys(line), ...Object.keys(on)])].filter((k) => !WRITERS.has(k) && !(k === given && line[k] === void 0)).every((k) => said2(line, k) === said2(on, k));
}
var onRecordAs = (st, line, stands = () => true) => [...st.lines.values()].findLast((x) => x.kind === line.kind && alike(line, x) && stands(x));
function standing(st, on) {
  const nth = [...st.lines.values()].filter((l) => l.kind === "decision").indexOf(on);
  return !st.decisionLog[nth].superseded;
}
var FILED = {
  task: (st, on) => !["passed", "dropped"].includes(st.tasks[on.task].status),
  wave: (st, on) => !st.waves[on.wave].closed,
  decision: standing
};
function closedAlready(st, l) {
  const t = st.tasks[l.task];
  if (t?.status !== "in_progress" || normWho(l.who) !== normWho(t.who)) return false;
  const past = [...st.lines.values()].filter((x) => x.task === l.task);
  return past.slice(past.findLastIndex((x) => x.kind === "verdict") + 1).some((x) => x.kind === "step" && alike(l, x));
}
function repeatOf(st, l) {
  if (l.imported) return null;
  const t = st.tasks[l.task];
  if (l.kind === "start") {
    const same4 = t?.status === "in_progress" && normWho(l.who) === normWho(t.who) && st.on.every((m) => m.sameStart?.(st, l) ?? true);
    return same4 ? { id: t.id } : null;
  }
  if (needsOwner(st, l)) return null;
  if (l.kind === "step") return closedAlready(st, l) ? { id: t.id } : null;
  if (!Object.hasOwn(FILED, l.kind)) return st.on.map((m) => m.repeats?.(st, l)).find(Boolean) ?? null;
  const on = onRecordAs(st, l, (x) => FILED[l.kind](st, x));
  return on ? { id: on[ID_FIELD[l.kind]], line: on } : null;
}
var onlyArgues = (l, d) => l.pick !== void 0 && /^[TB]\d+$/.test(l.from ?? "") && Boolean(d.approved);
var displaced = (st, l) => st.decisionLog.filter((d) => !d.superseded && !onlyArgues(l, d) && (d.id === l.decision || (l.supersedes ?? []).includes(d.id)));
function coreNeeds(st, l) {
  if (l.kind === "exception") return [`let ${l.task} past the rule ${l.rule}`];
  if (l.kind === "release") return [`release contract ${l.version} (${hashOf(JSON.stringify(l.files ?? {})).slice(0, 12)})`];
  if (l.kind !== "decision") return [];
  const out = l.rule === void 0 ? [] : [l.mode === "enforce" ? `enforce the rule ${l.rule}` : `set the rule ${l.rule} to warn only`];
  const theirs2 = (d) => d.signed || d.rule || d.approves.length || d.approved;
  for (const d of displaced(st, l).filter(theirs2)) out.push(`replace ${d.id}, ${d.approved ? `the approved pick of ${d.pick}` : d.approves.length ? "the owner's yes" : d.rule ? `which set ${d.rule}` : "which the owner signed"}`);
  return out;
}
function needsOwner(st, l) {
  const said2 = [...coreNeeds(st, l), ...st.all.map((m) => m.needsOwner?.(st, l))].filter(Boolean);
  if (!said2.length) return null;
  if (l.supersedes?.length) said2.push(`replacing ${l.supersedes.join(", ")}`);
  return `${said2.join("; ")}: "${l.text}"`;
}
function checkKey(st, l) {
  const had = st.owner;
  if (!methodOf(l.method) || typeof l.key !== "string" || typeof l.project !== "string" || !l.project || had && l.project !== had.project) bad("bad-key", "a key line names this project, the key and a known way of signing", "the owner runs ldgr key in their own terminal");
  if (!signedBy(had?.key ?? l, l.project, l)) bad("bad-key", had ? "a new key counts only when signed by the key before it" : "a key line is signed by its own key", "the owner keeps the key that is there");
}
var listOfWords = (x) => Array.isArray(x) && x.every((s) => typeof s === "string" && s !== "");
var CORE_FORMS = {
  rule: (v, l) => ["decision", "exception", "warning"].includes(l.kind) && typeof v === "string" && v !== "",
  mode: (v, l) => l.kind === "decision" && ["warn", "enforce"].includes(v),
  supersedes: listOfWords
};
function checkSignature(st, l, replay2) {
  if (l.sig !== void 0 && !(st.owner && signedBy(st.owner.key, st.owner.project, l))) bad("bad-signature", `the signature on ${l.id} does not match it: it was copied, or the line or the history before it changed`, "restore the ledger from version control");
  if (st.owner) for (const [field, ok] of [CORE_FORMS, ...st.all.map((m) => m.approvalForms ?? {})].flatMap(Object.entries)) {
    if (l[field] !== void 0 && !ok(l[field], l)) bad("bad-approval", `line ${l.id}: "${field}" is not in the form an approval takes`, "restore the ledger from version control");
  }
  const asked = l.sig === void 0 ? needsOwner(st, l) : null;
  if (!asked) return;
  if (st.owner) bad("needs-owner", `this needs the owner: ${asked}`, "the owner runs it in their own terminal");
  if (!replay2 && !(l.kind === "release" && st.n === 0)) bad("no-key", `this needs the owner, and no owner key is set: ${asked}`, `the owner sets one, once, in their own terminal: ${RUN} key`);
}
function judging(st, l, replay2) {
  const soft = (rule, message, fix) => {
    if (modeOf(st, rule) === "enforce" && !l.imported) bad(rule, message, fix);
    if (!l.imported) st.pending.push({ rule, text: message, fix });
  };
  const evidenceRule = (rule, message, fix) => l.imported ? void 0 : bad(rule, message, fix);
  const proven2 = (e) => hasEvidence(e, !replay2);
  const idOk = (kind, id) => {
    if (!ID[kind].test(id ?? "") || !replay2 && id.length > 8) bad("bad-id", `${kind} id "${id}"`, `${kind} ids look like ${SHAPE[kind]}`);
  };
  const short = (field, max) => {
    const s = l[field];
    if (typeof s !== "string" || !s.trim()) soft(`no-${field}`, `a ${l.kind} line needs a ${field}`, `add a ${field} (at most ${max} characters)`);
    else if (s.length > max) soft(`${field}-too-long`, `${field} is ${s.length} characters, limit ${max}`, "shorten it; detail belongs in the acceptance criteria");
  };
  const t = l.task ? st.tasks[l.task] : void 0;
  const mustTask = () => {
    if (!t) bad("unknown-task", `no task "${l.task}"`, `file the task first (ldgr task ${l.task ?? "<id>"} ...)`);
    return t;
  };
  const moveFrom = (...ok) => {
    mustTask();
    if (l.kind === "start" && t.status === "in_progress") return;
    if (!ok.includes(t.status) && t.status === "completed") bad("bad-transition", `${l.kind}: ${l.task} is done and waits for a different agent to grade it`, "nothing more to record: tell the owner if nobody else can");
    if (!ok.includes(t.status) && t.status === "passed") bad("bad-transition", `${l.kind}: ${l.task} has passed, and passed work stays passed`, 'file the new work: ldgr task "..." --accept "what must be true"');
    if (!ok.includes(t.status)) bad("bad-transition", `${l.kind} on ${l.task} while ${t.status}`, `${l.kind} is allowed only from: ${ok.join(", ")}`);
  };
  return { st, l, t, replay: replay2, soft, evidenceRule, proven: proven2, idOk, short, mustTask, moveFrom };
}
function checkEnvelope(st, l, mod, replay2) {
  if (!CORE_KINDS.includes(l.kind) && !mod) bad("bad-kind", `unknown kind "${l.kind}"`, `use one of: ${CORE_KINDS.join(", ")}`);
  if (mod && !replay2 && !st.on.includes(mod)) bad("module-off", `a ${l.kind} line belongs to the ${mod.id} module, which is off`, `ldgr module on ${mod.id}`);
  if (typeof l.who !== "string" || !normWho(l.who)) bad("no-who", "every line names who wrote it", "name the writer with --who");
  if (!l.text && !l.title) bad("no-text", "every line carries one plain sentence", "add the sentence");
  if (!l.ts || Number.isNaN(Date.parse(l.ts))) bad("no-ts", "every line carries a UTC timestamp", 'add "ts"');
  if (l.prev !== void 0 && l.prev !== st.last) bad("chain-broken", `line ${l.id} does not follow the line before it`, "a line is never edited, removed or moved; restore the file from version control, then append a correcting line");
}
function checkWave({ st, l, idOk, short, soft }) {
  idOk("wave", l.wave);
  if (st.waves[l.wave]) bad("duplicate-wave", `wave "${l.wave}" already exists`, "use a new wave id");
  short("title", LIMITS.title);
  short("goal", LIMITS.goal);
  if (l.skills != null && (!Array.isArray(l.skills) || l.skills.some((s) => typeof s !== "string"))) soft("bad-skills", "skills is a list of skill names", "give each skill its own --skill");
}
function checkAcceptance({ l, soft }) {
  if (!Array.isArray(l.acceptance) || !l.acceptance.length || l.acceptance.length > LIMITS.criteria || l.acceptance.some((a) => typeof a !== "string" || !a)) {
    soft("no-acceptance", `a task lists 1 to ${LIMITS.criteria} acceptance criteria`, 'add --accept "what must be true", once per criterion');
  } else if (l.acceptance.some((a) => a.length > LIMITS.criterion)) soft("acceptance-too-long", `a criterion is over ${LIMITS.criterion} characters`, "split it into two criteria");
}
function elsewhere(st) {
  const open2 = Object.keys(st.waves).findLast((w) => !st.waves[w].closed);
  return open2 ? `file it in the open wave: ldgr task "title, 2-5 words" --accept "what must be true, max 12 words" --wave ${open2}` : 'open a new wave first: ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>';
}
var openIt = (id) => `open it first: ldgr wave ${ID.wave.test(id) && id.length <= 8 ? `${id} ` : ""}--title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>`;
function checkTaskWave({ st, l, replay: replay2 }) {
  if (!st.waves[l.wave]) bad("unknown-wave", `no wave "${l.wave}"`, openIt(l.wave));
  if (st.waves[l.wave].closed && !replay2 && !l.imported) bad("wave-closed", `wave ${l.wave} is closed by a ceremony`, elsewhere(st));
}
function checkSteps({ l, soft }) {
  if (l.steps != null && (!Array.isArray(l.steps) || l.steps.length < 1 || l.steps.length > LIMITS.steps || l.steps.some((s) => typeof s !== "string" || !s || s.length > LIMITS.step))) {
    soft("bad-steps", `steps are 1 to ${LIMITS.steps} outcomes of at most ${LIMITS.step} characters`, "shorten or split the steps");
  }
}
function checkBug({ l, soft, proven: proven2 }) {
  if (!SEVERITIES.includes(l.severity)) soft("no-severity", "a bug states its severity first", `add --severity ${SEVERITIES.join(" | ")}`);
  if (!BLASTS.includes(l.blast)) soft("no-blast", "a bug states its blast radius", `add --blast ${BLASTS.join(" | ")}`);
  if (!proven2(l.evidence)) soft("bug-no-evidence", "a bug cites the evidence that it fails", "add --evidence (the failing test, command output or file:line)");
  if (["low", "medium"].includes(l.severity)) soft("bug-not-pooled", `a ${l.severity} bug goes to the pool, not the work`, "file it as an opportunity; only a high bug becomes a task");
}
function checkSend({ l, replay: replay2 }) {
  if (replay2 || l.send === void 0) return;
  if (!l.send.who || l.send.who.length > 20 || !l.send.why) bad("bad-send", "--send says who and why", 'ldgr task "title, 2-5 words" --accept "..." --send "H1: small, every case is in the card"');
}
function checkTask(line) {
  const { st, l, idOk, short, soft } = line;
  checkSend(line);
  idOk("task", l.task);
  if (st.tasks[l.task]) bad("duplicate-task", `task "${l.task}" already exists`, "use a new task id; to retry a task, start it again");
  short("title", LIMITS.title);
  checkAcceptance(line);
  for (const n of l.needs ?? []) if (!st.tasks[n]) bad("unknown-need", `needs ${n}, which does not exist`, `file the task ${n} first (this also makes a dependency cycle impossible)`);
  if (l.wave) checkTaskWave(line);
  checkSteps(line);
  if (/^B\d+$/.test(l.task)) checkBug(line);
  if (l.from && st.opps[l.from]?.status !== "pooled") soft("bad-source", `opportunity "${l.from}" is not pooled`, "promote only a pooled opportunity");
}
function checkStep({ l, t, soft, moveFrom }) {
  moveFrom("in_progress");
  if (!Number.isInteger(l.step) || l.step < 1 || l.step > t.steps.length) soft("step-order", `${l.task} has no step ${l.step}`, `steps run from 1 to ${t.steps.length}`);
  else if (l.step !== t.step + 1 && !(t.attempts > 1 && l.step <= t.step)) soft("step-order", `${l.task} closes step ${l.step} after step ${t.step}`, `close step ${t.step + 1} next`);
}
var plainPath = (path) => path.replace(/^(\.\/)+/, "");
var filesOf = (named3) => Array.isArray(named3) ? named3.filter((x) => typeof x === "string").map(plainPath).filter(Boolean) : [];
function covers(named3, file) {
  const name = plainPath(named3).replace(/\/+$/, ""), path = plainPath(file);
  return path === name || path.startsWith(`${name}/`);
}
var fewOf = (files) => `${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}`;
var sharedFiles = (t, other) => t.touches.filter((mine2) => other.touches.some((theirs2) => covers(mine2, theirs2) || covers(theirs2, mine2)));
function sharedWith(st, t, but) {
  return Object.values(st.tasks).flatMap((other) => {
    const who = other.id === t.id ? null : holderOf(other);
    if (!who || but !== void 0 && normWho(who) === normWho(but)) return [];
    const files = sharedFiles(t, other);
    return files.length ? [{ id: other.id, who, files }] : [];
  });
}
function warnShared({ st, l, t, soft }) {
  const overlaps = sharedWith(st, t, l.who);
  if (!overlaps.length) return;
  const [{ id, who, files }, ...more] = overlaps;
  soft(
    "shared-files",
    `${t.id} shares ${fewOf(files)} with ${id}, which ${who} has in hand${more.length ? `, and with ${more.length} more` : ""}`,
    `see where it stands before you change them: ldgr brief ${id}`
  );
}
function checkNewTry(st, t) {
  if (t.status === "failed" && t.unexplained) bad("unexplained", `${t.id} failed, and why is not written`, `write it first: ldgr postmortem ${t.id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why, max 15 words"`);
  const [need] = unmet(st, t);
  if (need) bad("needs-unmet", `${t.id} needs ${need}, which has not passed`, `it starts once ${need} has passed: ldgr brief ${need}`);
}
function checkStart(line) {
  const { st, l, t, replay: replay2, soft, moveFrom } = line;
  moveFrom("open", "failed", "blocked");
  if (!replay2 && !l.imported && !holderOf(t)) checkNewTry(st, t);
  if (!t.steps.length && !l.imported) soft("no-steps", `${l.task} starts with no steps`, 'when you file work, name its parts: --step "an outcome"');
  if (!replay2) warnShared(line);
}
function checkBlock({ st, l, t, replay: replay2, soft, moveFrom }) {
  if (!(t?.status === "failed" && t.unexplained === 0) && !(t?.status === "open" && st.on.some((m) => m.asks?.(st, t, l)))) moveFrom("in_progress");
  if (replay2) return;
  const types = blockTypes(st);
  if (l.type === void 0) soft("no-block-type", "a block says what it is stuck on", `add --type ${types.join(" | ")}`);
  else if (!types.includes(l.type)) bad("bad-block-type", `"${l.type}" is not a type of block`, `use one of: ${types.join(", ")}`);
}
function checkValidation({ st, l, t, evidenceRule }) {
  if (t.validator && !(l.evidence ?? []).some((e) => e?.type === "validate") && !st.exceptions.some((x) => x.task === l.task && x.rule === "no-validation")) {
    evidenceRule("no-validation", `${l.task} names the validator ${t.validator} and its done cites no validate receipt`, "run the validator and cite --evidence validate:<receipt>, or record an exception with the reason and evidence");
  }
}
function checkDone(line) {
  const { l, t, soft, evidenceRule, proven: proven2, moveFrom } = line;
  moveFrom("in_progress");
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "completed needs evidence", "add --evidence type:ref (commit, test, file, command or validate)");
  checkValidation(line);
  if (t.steps.length && t.step < t.steps.length && !l.imported) soft("steps-unfinished", `${l.task} is done with step ${t.step + 1} of ${t.steps.length} still open`, leftOpen(line.st, l, t));
}
var leftOpen = (st, l, t) => modeOf(st, "steps-unfinished") === "enforce" ? `close it before done: ldgr step ${l.task} ${t.step + 1} --who <you>` : `say why it was left: ldgr note ${l.task} "why the step was left, max 15 words" --who <you>`;
function checkBroken({ st, l, replay: replay2 }) {
  for (const id of replay2 ? [] : l.broke ?? []) {
    if (!st.on.some((m) => m.heldTo?.(st, l.task).includes(id))) bad("bad-result", `${id} is not a criterion number, or a practice ${l.task} was held to`, `use 1 to ${l.criteria?.length ?? 1}, or an id from ldgr brief ${l.task}`);
    if (l.result === "pass") bad("verdict-inconsistent", "a pass names nothing broken", `use --result fail, or leave --failed ${l.broke.join(",")} out`);
  }
}
function checkVerdict(line) {
  const { l, t, replay: replay2, soft, evidenceRule, proven: proven2, moveFrom } = line;
  moveFrom("completed");
  if (t.workers.has(normWho(l.who)) || normWho(l.who) === normWho(t.who)) bad("self-verdict", "the Evaluator cannot be an agent that did the work", "have a different agent give the verdict");
  if (!replay2 && !l.imported && t.writers.has(normWho(l.who))) bad("self-verdict", `${l.who} wrote a note on ${l.task}, so cannot grade it`, `another agent grades it: ldgr brief ${l.task}`);
  if (!["pass", "fail"].includes(l.result)) bad("bad-result", "result is pass or fail", "add --result pass | fail");
  checkBroken(line);
  if (!Array.isArray(l.criteria) || !l.criteria.length || l.criteria.some((c) => !c?.criterion || !["pass", "fail"].includes(c.result))) {
    bad("no-criteria", "a verdict lists each acceptance criterion with its result", "judge a task that has acceptance criteria");
  }
  const missing3 = t.acceptance.filter((a) => !l.criteria.some((c) => c.criterion === a));
  if (missing3.length) soft("verdict-missing-criteria", `no result for: ${missing3.join("; ")}`, "judge every acceptance criterion the task listed, using its exact words");
  if (l.result === "pass" !== l.criteria.every((c) => c.result === "pass")) bad("verdict-inconsistent", "pass requires every criterion to pass", "fix the result or the criteria");
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "a verdict needs evidence", "add --evidence type:ref");
}
function checkPostmortem({ l, t, soft, evidenceRule, proven: proven2, mustTask }) {
  mustTask();
  if (!(t.fails > 0 && t.unexplained > 0)) soft("nothing-to-explain", `${l.task} has no unexplained failed verdict`, "a post-mortem follows a failed verdict, once");
  if (!CAUSES.includes(l.cause)) soft("bad-cause", `cause "${l.cause}"`, `use one of: ${CAUSES.join(", ")}`);
  if (!RESOLUTIONS.includes(l.resolution)) soft("bad-resolution", `resolution "${l.resolution}"`, `use one of: ${RESOLUTIONS.join(", ")}`);
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "a post-mortem records why, with evidence", "add --evidence type:ref");
  if (l.resolution === "fixed" && t.status !== "passed") soft("resolution-mismatch", '"fixed" means the task now passed', `status is ${t.status}; use "retry" or "pooled"`);
  if (l.resolution === "retry" && t.status !== "failed") soft("resolution-mismatch", '"retry" applies to a failed task', `status is ${t.status}`);
}
function checkNote({ l, t, replay: replay2, soft, mustTask }) {
  if (replay2) return;
  mustTask();
  if (l.imported) return;
  if (t.notes.some((n) => sameText(n, l.text))) bad("duplicate-note", `${l.task} already has this note`, "nothing to do: it is recorded");
  if ((t.noted.get(normWho(l.who)) ?? 0) >= LIMITS.notes) soft("too-many-notes", `${l.who} has written ${LIMITS.notes} notes on ${l.task} since it was started`, "note only what changes what the next agent does; put a running log in a file and cite it");
}
function checkDrop({ l, t, replay: replay2, mustTask }) {
  mustTask();
  if (t.status === "passed" || t.status === "dropped") bad("bad-transition", `cannot drop a ${t.status} task`, "passed work stays passed");
  if (replay2 || l.imported) return;
  if (t.status === "completed") bad("bad-transition", `${l.task} is done and waits for a grade, so it is not dropped`, `a different agent grades it: ldgr brief ${l.task}`);
  if ((t.status === "failed" || t.asked) && t.tried.has(normWho(l.who))) bad("bad-transition", `${l.task} failed on work of ${l.who}, who therefore does not drop it`, "another agent or the owner drops it; take other work: ldgr ready");
}
function checkOpportunity({ st, l, idOk, soft }) {
  idOk("opportunity", l.opp);
  if (st.opps[l.opp]) bad("duplicate-opportunity", `opportunity "${l.opp}" exists`, "use a new id");
  if (!CAUSES.includes(l.cause)) soft("bad-cause", `cause "${l.cause}"`, `use one of: ${CAUSES.join(", ")}`);
  if (!Array.isArray(l.from) || !l.from.length || l.from.some((id) => !st.postmortemIds.includes(id) && !st.lines.has(id))) soft("no-source", "an opportunity cites at least one post-mortem or bug line", "add --from <line id>");
}
function checkDecision({ st, l, replay: replay2, evidenceRule, proven: proven2, idOk }) {
  idOk("decision", l.decision);
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "a decision without evidence is a guess", "add --evidence type:ref");
  const prior = st.decisions[l.decision];
  if (prior) {
    if (l.for !== prior.id) bad("settled", `${l.decision} is settled`, `to reopen it, name the line it reopens (--for ${prior.id}) and cite new evidence`);
    const seen = refs(prior.evidence);
    if (![...refs(l.evidence)].some((r) => !seen.has(r))) bad("no-new-evidence", "reopening needs evidence not already cited", "add a new evidence pointer");
  }
  for (const d of l.supersedes ?? []) if (!st.decisions[d]) bad("unknown-decision", `no decision "${d}" to supersede`, "name an existing decision id");
  if (l.rule !== void 0 && !["warn", "enforce"].includes(l.mode)) bad("bad-mode", `mode "${l.mode}"`, "a decision on a rule sets --mode warn | enforce");
  if (l.rule !== void 0 && !replay2) checkRule(st, l);
}
function checkRelease({ st, l }) {
  if (!/^v\d+\.\d+$/.test(l.version) || !l.files || typeof l.files !== "object" || Array.isArray(l.files)) bad("bad-release", "a release line names the version and the fingerprint of every file", "run ldgr release --by <who>");
  if (st.releases[l.version]) bad("duplicate-release", `${l.version} was released on ${String(st.releases[l.version].ts).slice(0, 10)}; a change is a new version, never an edit`, "run ldgr draft, change that, release it");
}
function checkClosedWaves({ st, l, replay: replay2 }) {
  for (const w of l.closes ?? []) {
    if (!st.waves[w]) bad("unknown-wave", `no wave "${w}"`, "close only existing waves");
    if (!replay2 && !l.imported && waveStatus(st, w) !== "completed") bad("wave-not-complete", ...notDone(st, w));
  }
}
function checkPatterns({ st, l, soft }) {
  for (const p of l.patterns ?? []) {
    const ids = p.opportunities ?? [];
    if (!CAUSES.includes(p.cause) || ids.some((id) => st.opps[id]?.cause !== p.cause)) soft("pattern-mismatch", `pattern "${p.cause}" cites an opportunity of another cause or an unknown one`, "list only opportunities with that cause");
    if (p.count !== ids.length) soft("pattern-count", `count ${p.count} but ${ids.length} opportunities listed`, "count must equal the list");
  }
}
function checkCeremony(line) {
  const { st, l, idOk, soft } = line;
  idOk("ceremony", l.ceremony);
  if (st.ceremonies.some((c) => c.ceremony === l.ceremony)) bad("duplicate-ceremony", "ceremony id used", "use a new id");
  checkClosedWaves(line);
  checkPatterns(line);
  for (const id of l.retires ?? []) if (st.opps[id]?.status !== "pooled") soft("bad-retire", `${id} is not pooled`, "retire only pooled opportunities");
}
function checkFocus({ st, l, replay: replay2, evidenceRule, proven: proven2 }) {
  if (!Array.isArray(l.order) || !l.order.length) bad("no-order", "a focus line lists what comes first", "add --order <id>, first first");
  const gone2 = replay2 || l.imported ? null : l.order.find((x) => /^[TBW]\d+$/i.test(x) && !st.tasks[x] && !st.waves[x]);
  if (gone2) {
    const what = /^w/i.test(gone2) ? "wave" : "task";
    bad(`unknown-${what}`, `${gone2} is not a ${what}`, "the order in force stays; see what is filed: ldgr go all");
  }
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "a change of focus says why, with evidence", "add --evidence type:ref");
}
function checkException({ l, evidenceRule, proven: proven2, mustTask }) {
  mustTask();
  if (!l.rule) bad("no-rule", "an exception names the rule it excepts", "add --rule <name>");
  if (!proven2(l.evidence)) evidenceRule("no-evidence", "an exception gives its reason with evidence", "add --evidence type:ref");
}
function checkWarning({ l }) {
  if (!l.rule) bad("no-rule", "a warning names its rule", 'add "rule"');
}
var KIND_CHECKS = Object.assign(bare(), {
  wave: checkWave,
  task: checkTask,
  step: checkStep,
  start: checkStart,
  block: checkBlock,
  done: checkDone,
  verdict: checkVerdict,
  postmortem: checkPostmortem,
  note: checkNote,
  drop: checkDrop,
  opportunity: checkOpportunity,
  decision: checkDecision,
  release: checkRelease,
  ceremony: checkCeremony,
  focus: checkFocus,
  exception: checkException,
  warning: checkWarning,
  key: ({ st, l }) => checkKey(st, l)
});
function checkUsed(st, l, replay2) {
  if (replay2) return;
  if (["done", "verdict"].includes(l.kind) && l.tokens !== void 0 && !isCount(l.tokens)) bad("bad-used", `tokens must be a whole number, not ${JSON.stringify(l.tokens)}`, "give --tokens as a count, or leave it out");
  if (l.counts !== void 0 && !kindsOf(l.counts, l.tokens)) bad("bad-used", "the four counts do not add up to the tokens", "leave the counts out: the program fills them in");
  if (l.price !== void 0 && !prices(st).includes(l.price)) bad("bad-used", `"${l.price}" is not a price`, `use one of: ${prices(st).join(", ")}; or leave it out`);
}
function checkByModules(st, l, { mod, replay: replay2, soft }) {
  const ctx = { bad, config: st.config, contract: st.contract, replay: replay2, soft: replay2 ? () => {
  } : soft };
  for (const m of replay2 ? mod ? [mod] : [] : st.on) m.check?.(st, l, ctx);
}
var TAKES = ["start", "drop"];
var HOLDERS = [...TAKES, "step", "done", "block"];
function checkHeld({ st, l, t, replay: replay2 }) {
  if (replay2 || l.imported || !t || !HOLDERS.includes(l.kind)) return;
  const hold = holdOf(st, t, l.ts);
  if (!hold || normWho(l.who) === normWho(hold.who) || hold.free && TAKES.includes(l.kind)) return;
  if (hold.free) bad("not-owner", `${hold.who} has ${l.task}, and it is free to take`, spentOut(st, t) ? `nothing to take: ${spentOut(st, t)}` : `take it first: ldgr start ${l.task} --who <you>`);
  bad(
    "not-owner",
    hold.running ? `${hold.who} has ${l.task} and is running: it is not taken over` : `${hold.who} has ${l.task}: ${whenFree(hold)}`,
    `the owner can free it now: ldgr exception ${l.task} --rule not-owner --evidence command:why "why it is taken" --who owner`
  );
}
function check(st, l, { replay: replay2 = false } = {}) {
  const mod = owner(st, l.kind);
  checkEnvelope(st, l, mod, replay2);
  const line = judging(st, l, replay2);
  KIND_CHECKS[l.kind]?.(line);
  checkUsed(st, l, replay2);
  checkByModules(st, l, { mod, replay: replay2, soft: line.soft });
  checkHeld(line);
  if (!replay2 && !l.imported) checkSize(l);
  if (l.kind !== "key") checkSignature(st, l, replay2);
}
var settable = (st, rule) => WARN_RULES.has(rule) || st.all.some((m) => (m.rules ?? []).includes(rule));
function checkRule(st, l) {
  if (st.dayOne.has(l.rule)) bad("unknown-rule", `"${l.rule}" is always enforced; no decision changes it`, "leave the rule out of the decision");
  if (st.advice.has(l.rule) && l.mode === "enforce") bad("unknown-rule", `"${l.rule}" only warns: ${CORE_ADVICE[l.rule] ?? "money already spent is recorded, whatever it costs"}`, "leave the rule out of the decision");
  if (!settable(st, l.rule)) bad("unknown-rule", `there is no rule "${l.rule}"`, 'copy the name from a "warned:" message or from ldgr ready');
  if (l.mode !== "enforce") return;
  const from = /* @__PURE__ */ new Set();
  for (const e of l.evidence ?? []) {
    if (e.type !== "line") continue;
    const w = st.warnings.find((x) => x.id === e.ref && x.rule === l.rule);
    if (!w) bad("unproven-rule", `line ${e.ref} is not a warning of "${l.rule}"`, "cite the warning lines the Rules page of ldgr serve gives");
    from.add(w.task ?? w.about ?? w.id);
  }
  if (from.size < READY_AFTER) bad("unproven-rule", `enforcing "${l.rule}" cites its warnings from ${READY_AFTER} different tasks; this cites ${from.size}`, "the Rules page of ldgr serve gives the command once the rule is ready");
}
var turnedDown = (s) => {
  const at = String(s).indexOf(":");
  return at < 0 ? { name: String(s).trim(), why: "" } : { name: String(s).slice(0, at).trim(), why: String(s).slice(at + 1).trim() };
};
function heard(st, l, t) {
  if (l.kind !== "warning") st.said.set(normWho(l.who), { kind: l.kind, task: l.task ?? null, ts: l.ts });
  const use = useOf(l, t ? t.wave : l.wave);
  if (use) st.uses.push(use);
  if (!t) return;
  t.lastTs = l.ts;
  if (l.kind === "verdict") [t.tried, t.writers] = [t.workers, /* @__PURE__ */ new Set()];
  if (["note", "handoff"].includes(l.kind) && t.status !== "completed") t.writers.add(normWho(l.who));
  if (l.kind === "start") t.freed = false;
  if (l.kind === "exception" && l.rule === "not-owner") t.freed = true;
}
function commit(st, l) {
  const t = l.task ? st.tasks[l.task] : void 0;
  heard(st, l, t);
  if (t && (l.kind === "done" || l.kind === "cost")) {
    if (Number.isInteger(l.tokens) && l.tokens >= 0) t.used.tokens = (t.used.tokens ?? 0) + l.tokens;
    if (typeof l.model === "string" && l.model) t.used.model = l.model;
    if (typeof l.price === "string" && l.price) t.used.price = l.price;
  }
  switch (l.kind) {
    case "wave":
      st.waves[l.wave] = {
        id: l.wave,
        title: l.title ?? "",
        goal: l.goal ?? "",
        skills: l.skills ?? [],
        budget: l.budget ?? null,
        closed: false,
        closedBy: null,
        stage: l.stage ?? null,
        domain: l.domain ?? null
      };
      break;
    case "task":
      st.tasks[l.task] = {
        id: l.task,
        seq: st.n,
        title: l.title ?? "",
        why: l.why ?? "",
        acceptance: l.acceptance ?? [],
        skills: l.skills ?? [],
        severity: l.severity ?? null,
        blast: l.blast ?? null,
        priority: /^B\d+$/.test(l.task) ? priorityOf(l.severity, l.blast) : null,
        status: "open",
        needs: l.needs ?? [],
        wave: l.wave ?? null,
        budget: l.budget ?? null,
        attempts: 0,
        fails: 0,
        unexplained: 0,
        pendingRetry: false,
        who: null,
        workers: /* @__PURE__ */ new Set(),
        writers: /* @__PURE__ */ new Set(),
        evidence: l.evidence ?? [],
        verdict: null,
        steps: l.steps ?? [],
        step: 0,
        failed: null,
        validator: l.validator ?? null,
        notes: [],
        noted: /* @__PURE__ */ new Map(),
        lastTs: l.ts,
        tried: /* @__PURE__ */ new Set(),
        freed: false,
        used: { tokens: null, model: null, price: null },
        stage: l.stage ?? null,
        domain: l.domain ?? null,
        capability: l.capability ?? null,
        goal: l.goal ?? null,
        touches: filesOf(l.touches),
        card: l.card ?? null,
        send: l.send ?? null
      };
      if (l.from && st.opps[l.from]) st.opps[l.from].status = "promoted";
      break;
    case "step":
      if (Number.isInteger(l.step)) t.step = Math.max(t.step, l.step);
      t.workers.add(normWho(l.who));
      break;
    case "start":
      if (!["blocked", "in_progress"].includes(t.status) || t.status === "blocked" && t.asked) t.attempts += 1;
      t.asked = false;
      t.status = "in_progress";
      t.noted = /* @__PURE__ */ new Map();
      t.who = l.who;
      t.pendingRetry = false;
      t.workers.add(normWho(l.who));
      break;
    case "block":
      t.asked = t.status === "failed";
      t.status = "blocked";
      t.blockedBy = l.text;
      t.blockType = l.type ?? "unknown";
      break;
    case "done":
      t.status = "completed";
      t.evidence = l.evidence ?? [];
      t.workers.add(normWho(l.who));
      break;
    case "verdict":
      t.status = l.result === "pass" ? "passed" : "failed";
      t.verdict = { result: l.result, who: l.who, ts: l.ts };
      [t.workers, t.pendingRetry] = [/* @__PURE__ */ new Set(), false];
      if (l.result === "fail") {
        t.fails += 1;
        t.unexplained += 1;
      }
      t.failed = l.result === "pass" ? null : {
        text: l.text === `${l.task} fail` ? `see ${(l.evidence ?? []).map((e) => `${e.type}:${e.ref}`).join(", ")}` : l.text,
        unmet: (l.criteria ?? []).flatMap((c, i) => c.result === "fail" ? [`${i + 1}. ${c.criterion}`] : []),
        broke: l.broke ?? [],
        because: null
      };
      if (t.failed) st.failures.push({ id: l.id, task: l.task, ts: l.ts, who: l.who, text: t.failed.text, unmet: t.failed.unmet, broke: t.failed.broke, evidence: l.evidence ?? [], because: null });
      break;
    case "postmortem":
      t.unexplained = 0;
      if (t.failed) t.failed.because = `${l.text} (${l.cause})`;
      for (const f of st.failures) if (f.task === l.task) f.because ??= { id: l.id, ts: l.ts, who: l.who, text: l.text, cause: l.cause, resolution: l.resolution };
      t.pendingRetry = l.resolution === "retry";
      st.postmortemIds.push(l.id);
      break;
    case "drop":
      t.status = "dropped";
      t.pendingRetry = false;
      break;
    case "opportunity":
      st.opps[l.opp] = { id: l.opp, status: "pooled", cause: l.cause, area: l.capability ?? l.area ?? null, from: l.from, text: l.text };
      break;
    case "decision":
      for (const d of displaced(st, l)) Object.assign(d, { superseded: true, replaced_by: l.decision });
      st.decisions[l.decision] = { id: l.id, evidence: l.evidence, rule: l.rule ?? null, mode: l.mode ?? null };
      st.decisionLog.push({
        id: l.decision,
        ts: l.ts,
        who: l.who,
        text: l.text ?? "",
        evidence: l.evidence ?? [],
        rule: l.rule ?? null,
        mode: l.mode ?? null,
        areas: l.areas ?? [],
        superseded: false,
        pick: l.pick ?? null,
        over: (l.over ?? []).map(turnedDown),
        from: l.from ?? null,
        proposed: null,
        approves: l.approves ?? [],
        approved: null,
        replaces: l.supersedes ?? [],
        replaced_by: null
      });
      st.modes = { ...st.baseModes };
      for (const d of st.decisionLog) if (d.rule && !d.superseded) st.modes[d.rule] = d.mode;
      break;
    case "release":
      st.releases[l.version] = { files: l.files, ts: l.ts, who: l.who };
      break;
    case "ceremony":
      for (const w of l.closes ?? []) {
        st.waves[w].closed = true;
        st.waves[w].closedBy = l.ceremony;
      }
      for (const id of l.retires ?? []) if (st.opps[id]) st.opps[id].status = "retired";
      st.ceremonies.push(l);
      break;
    case "focus":
      st.focus = l.order;
      st.focusText = l.text ?? "";
      break;
    case "exception":
      st.exceptions.push({ task: l.task, rule: l.rule, id: l.id, text: l.text, who: l.who, ts: l.ts, evidence: l.evidence ?? [] });
      break;
    case "warning":
      st.warnings.push({ id: l.id, rule: l.rule, about: l.about ?? null, task: l.task ?? null, text: l.text ?? "", fix: l.fix ?? "", ts: l.ts });
      break;
    case "key":
      st.owner = { project: l.project, key: l, who: st.owner?.who ?? l.who, since: l.ts };
      for (const a of st.approvals) if (a.row) a.row.signed ??= false;
      break;
    case "note":
      if (t) {
        t.notes.push(l.text);
        t.noted.set(normWho(l.who), (t.noted.get(normWho(l.who)) ?? 0) + 1);
      }
      break;
  }
  for (const m of st.all) m.commit?.(st, l, { config: st.config });
}
function withIds(st, line) {
  const l = { ...line, id: line.id ?? `L${st.n + 1}` };
  const field = ID_FIELD[l.kind];
  if (field && !l[field]) {
    const used = {
      wave: () => Object.keys(st.waves),
      task: () => Object.keys(st.tasks),
      opportunity: () => Object.keys(st.opps),
      decision: () => Object.keys(st.decisions),
      ceremony: () => st.ceremonies.map((c) => c.ceremony)
    }[l.kind]();
    const prefix = { wave: "W", task: l.severity ? "B" : "T", opportunity: "I", decision: "D", ceremony: "C" }[l.kind];
    l[field] = nextId(prefix, used);
  }
  owner(st, l.kind)?.assignId?.(st, l);
  return l;
}
function approved(st, l, said2) {
  const row = l.kind === "decision" ? st.decisionLog.at(-1) : l.kind === "exception" ? st.exceptions.at(-1) : l.kind === "release" ? st.releases[l.version] : null;
  st.approvals.push({ id: l.id, who: l.who, said: said2, row });
  if (st.owner && row) row.signed = l.sig !== void 0;
}
function take(st, l, raw) {
  const said2 = l.kind === "key" ? null : needsOwner(st, l);
  st.n += 1;
  st.lines.set(l.id, l);
  st.last = hashOf(raw);
  commit(st, l);
  if (said2 && !(l.kind === "release" && st.n === 1)) approved(st, l, said2);
}
function refusal(st, line, ts = (/* @__PURE__ */ new Date()).toISOString()) {
  const { pending } = st;
  st.pending = [];
  try {
    check(st, withIds(st, { ts, ...line }));
    return null;
  } catch (e) {
    if (e instanceof Violation) return e;
    throw e;
  } finally {
    st.pending = pending;
  }
}
function apply(st, line) {
  const l = withIds(st, line);
  st.pending = [];
  check(st, l);
  take(st, l, JSON.stringify(l));
  const warnings = st.pending;
  st.pending = [];
  return { line: l, warnings };
}
function replay(text2, opts = {}) {
  const st = empty(opts);
  const rows = text2.split("\n");
  if (rows.at(-1) === "") rows.pop();
  rows.forEach((raw, i) => {
    try {
      if (!raw.trim()) bad("chain-broken", `line ${i + 1} is empty; the writer never leaves one`, "restore the ledger from version control");
      let l = null;
      try {
        l = JSON.parse(raw);
      } catch {
      }
      if (!l || typeof l !== "object" || Array.isArray(l)) bad("chain-broken", `line ${i + 1} is not one complete JSON record`, "restore the ledger from version control");
      if (l.prev === void 0) bad("chain-broken", `line ${i + 1} has no prev`, "every line names the hash of the line before it");
      st.pending = [];
      check(st, l, { replay: true });
      take(st, l, raw);
    } catch (e) {
      if (e instanceof Violation) e.line = i + 1;
      throw e;
    }
  });
  st.pending = [];
  return st;
}
function serialise(st, line) {
  return JSON.stringify({ ...withIds(st, line), prev: st.last });
}
var unmet = (st, t) => t.needs.filter((n) => !["passed", "dropped"].includes(st.tasks[n].status));
var shown = (st, t) => t.status === "open" ? unmet(st, t).length ? "waiting" : "ready" : t.status === "failed" && t.pendingRetry ? "retry" : t.status;
var setAside = (t) => t.status === "failed" && !t.pendingRetry && t.unexplained === 0;
var laneOf = (st, t) => {
  if (setAside(t) || answered(st, t)) return "open";
  const state = shown(st, t);
  return LANES.find((l) => l.holds.includes(state))?.id ?? state;
};
var spentOut = (st, t) => st.on.map((m) => m.holds?.(st, t)).find(Boolean) ?? null;
function heldBy(st, t) {
  const state = shown(st, t), free = ["ready", "retry"].includes(state) || setAside(t);
  return (state === "ready" ? st.on.map((m) => m.waits?.(st, t)).find(Boolean) : null) ?? (free ? spentOut(st, t) ?? failedOut(st, t) : null);
}
var stateNow = (st, t) => heldBy(st, t) ? "waiting" : shown(st, t);
var PRIORITIES = ["P0", "P1", "P2", "P3"];
var urgency = (t) => PRIORITIES.indexOf(t.priority ?? "P2");
function orderKey(st, t) {
  const f = [t.id, t.wave, t.capability, t.domain].map((x) => x ? st.focus.indexOf(x) : -1).filter((i) => i >= 0);
  const ranks = st.on.map((m) => m.rank?.(st, t)).filter((r) => Number.isFinite(r));
  return [f.length ? Math.min(...f) : st.focus.length, urgency(t), ranks.length ? ranks[0] : Number.MAX_SAFE_INTEGER, t.seq];
}
var byOrder = (st) => (a, b) => {
  const x = orderKey(st, a), y = orderKey(st, b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3];
};
var ready = (st) => Object.values(st.tasks).filter((t) => ["ready", "retry"].includes(shown(st, t)) && !unmet(st, t).length && !heldBy(st, t)).sort(byOrder(st)).map((t) => ({ task: t.id, title: t.title, wave: t.wave, capability: t.capability, attempts: t.attempts }));
var stale = (st, now2, hours = 48) => Object.values(st.tasks).filter((t) => t.status === "in_progress" && (Date.parse(now2) - Date.parse(t.lastTs)) / 36e5 > hours).map((t) => t.id);
var staleHours = (st) => setting(st, "stale.window_hours");
function readyToEnforce(st) {
  const by = bare();
  for (const w of st.warnings) if (modeOf(st, w.rule) === "warn" && settable(st, w.rule) && !st.advice.has(w.rule) && !ruleIsOff(st, w.rule)) (by[w.rule] ??= /* @__PURE__ */ new Set()).add(w.task ?? w.about ?? w.id);
  return Object.entries(by).filter(([, s]) => s.size >= READY_AFTER).map(([rule, s]) => ({ rule, runs: s.size, warnings: st.warnings.filter((w) => w.rule === rule).map((w) => w.id) }));
}
var PRINTED = { in_progress: "in progress", completed: "to grade", retry: "failed, try again" };
var stateSaid = (state) => PRINTED[state] ?? state;
var retrySaid = (st, t) => {
  const held = heldBy(st, t);
  return held ? { tone: "quiet", label: "Failed, on hold", detail: held } : { tone: "stop", label: "Failed, try again", detail: "" };
};
function say(st, t, staleIds = []) {
  const s = shown(st, t);
  if (staleIds.includes(t.id)) return { tone: "warn", label: "No update", detail: `since ${String(t.lastTs).slice(0, 10)}` };
  if (s === "in_progress") return { tone: "live", label: "In progress", detail: t.steps.length ? `${t.step} of ${t.steps.length} steps done` : "no steps set" };
  if (s === "blocked") return answered(st, t) ? { tone: "ready", label: "Answered, ready to carry on", detail: "" } : { tone: "stop", label: "Blocked", detail: t.blockedBy ?? "" };
  if (s === "completed") return { tone: "warn", label: "To grade", detail: "done, not graded yet" };
  if (s === "passed") return { tone: "good", label: "Passed", detail: "" };
  if (s === "retry") return retrySaid(st, t);
  if (s === "failed") return setAside(t) ? { tone: "quiet", label: "Failed, set aside", detail: t.failed?.because ?? "" } : { tone: "stop", label: "Failed", detail: "" };
  if (s === "waiting") return { tone: "quiet", label: "Waiting", detail: `on ${unmet(st, t).join(", ")}` };
  if (s === "dropped") return { tone: "quiet", label: "Dropped", detail: "" };
  const held = heldBy(st, t);
  return held ? { tone: "quiet", label: "Waiting", detail: held } : { tone: "ready", label: "Ready", detail: "" };
}
var answered = (st, t) => st.on.map((m) => m.answered?.(st, t)).find(Boolean) ?? null;
var INSTALLED = ((home) => {
  if (!home?.startsWith("/")) return "node ~/.ldgr/ldgr.mjs";
  const file = `${home.replace(/\/+$/, "")}/ldgr.mjs`;
  return `node ${/^[\w@%+=:,./-]+$/.test(file) ? file : `'${file.replace(/'/g, `'\\''`)}'`}`;
})(process.env.LDGR_HOME);
var RUN = INSTALLED;
var runsBy = (own2) => {
  RUN = own2 ?? INSTALLED;
};
var answerMark = (st, type) => st.owner && type === "decision" ? " (not signed)" : "";
var ANSWERED = "answered, ready to carry on";
function attention(st, { now: now2 = (/* @__PURE__ */ new Date()).toISOString() } = {}) {
  const tasks = Object.values(st.tasks);
  const item2 = (type, tone, why2, href, id) => ({ type, tone, why: why2, href, id });
  const task = (t, type, tone, why2, stands) => ({ ...item2(type, tone, why2, `#/task/${t.id}`, t.id), ...stands ? { stands } : {} });
  const late2 = stale(st, now2, staleHours(st));
  const out = [
    ...tasks.filter((t) => t.status === "blocked" && !answered(st, t)).map((t) => task(t, "Blocked", "stop", `${t.id} is blocked (${t.blockType}): ${t.blockedBy}`)).map((a) => AGENTS_CLEAR.includes(st.tasks[a.id].blockType) ? { ...a, owner: false } : a),
    ...tasks.filter((t) => t.status === "failed" && t.unexplained > 0).map((t) => task(t, "Fix", "warn", `${t.id} failed and has no post-mortem`)),
    ...tasks.filter((t) => t.status === "completed").map((t) => task(t, "Grade", "warn", `${t.id} is done, waiting for another agent's verdict`, "grade")),
    ...tasks.filter((t) => late2.includes(t.id)).map((t) => task(t, "Late", "warn", `${t.id} has had no update since ${String(t.lastTs).slice(0, 10)}`, "stalled")),
    ...readyToEnforce(st).map((r) => item2("Approve", "warn", `${r.rule} has warned on ${r.runs} tasks: ready to enforce if the owner approves`, "#/rules", r.rule)),
    ...Object.keys(st.waves).filter((w) => waveStatus(st, w) === "completed" && !onlyLooked(st, w)).map((w) => item2("Note", "info", `Wave ${w} is complete: hold its ceremony`, `#/timeline/${w}`, w)),
    ...st.on.flatMap((m) => m.attention?.(st, { config: st.config, now: now2 }) ?? []).map((a) => ({ id: "", type: "Untyped", ...a }))
  ];
  const rank = { stop: 0, warn: 1, info: 2 };
  return unsaidTwice(out).sort((a, b) => rank[a.tone] - rank[b.tone]);
}
function unsaidTwice(items) {
  const taken2 = new Set(items.flatMap((a) => (a.over ?? []).map((what) => `${what} ${a.id}`)));
  return items.filter((a) => !taken2.has(`${a.stands} ${a.id}`));
}
var fit = (s, w) => s.length <= w ? s : `${s.slice(0, w - 1)}…`;
function wrapped(label, text2, most = LIMITS.text) {
  const room = LIMITS.width - 9;
  const out = [];
  let cur = "";
  for (let word of fit(String(text2), most).split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > room) {
      out.push(cur);
      cur = "";
    }
    while (word.length > room) {
      out.push(word.slice(0, room));
      word = word.slice(room);
    }
    cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  return out.map((s, i) => `${(i ? "" : label).padEnd(9)}${s}`);
}
var touchRows = (t) => t.touches.length ? wrapped("touches", t.touches.join(", "), LIMITS.field) : [];
var cardRows = (t) => [...t.card ? wrapped("card", t.card, LIMITS.field) : [], ...t.send ? wrapped("send", `${t.send.who}: ${t.send.why}`, LIMITS.field) : []];
function replaced(st, id) {
  const held = st.decisionLog.filter((d) => d.id === id);
  return held.length ? held.every((d) => d.superseded) : st.on.some((m) => m.named?.(st, id)?.superseded);
}
function noteRows(st, t) {
  const gone2 = t.notes.map((note2) => (String(note2).match(/\b[DGS]\d+\b/g) ?? []).filter((id) => replaced(st, id)));
  const kept3 = t.notes.filter((_, i) => !gone2[i].length).slice(-3), left2 = gone2.filter((ids) => ids.length).length;
  const said2 = left2 ? wrapped("note", `${left2} left out: ${left2 > 1 ? "they name" : "it names"} ${[...new Set(gone2.flat())].join(" and ")}, since replaced.`) : [];
  return [...kept3.flatMap((note2) => wrapped("note", note2)), ...said2];
}
var hadAHand = (t, who) => Boolean(who) && (normWho(who) === normWho(t.who) || t.workers.has(normWho(who)) || t.writers.has(normWho(who)));
var lastRows = (st, t, who) => [
  ...noteRows(st, t),
  ...t.status === "completed" && !hadAHand(t, who) ? wrapped("to fail", `Say why: ldgr verdict ${t.id} "why, max 15 words" --result fail --who <you> --evidence test:<file>`) : [],
  ...t.status === "in_progress" ? wrapped("yours", "Whoever has it closes every step and types done, with their own test. Only then does another agent grade it.") : [],
  ...t.status === "completed" ? wrapped("grade", `${t.who} did the work. Anyone who had no hand in it may grade it, whoever a note names.`) : [],
  ...t.status === "completed" ? wrapped("check", `Your own cases go in a new file in this project. If you cannot check it: ldgr note ${t.id} "what stops you"`) : []
];
function brief(st, id, asked, who) {
  const t = st.tasks[id];
  if (!t) bad("unknown-task", `no task "${id}"`, "run ldgr ready to see task ids");
  const wv = t.wave ? st.waves[t.wave] : null;
  const skills = [.../* @__PURE__ */ new Set([...wv?.skills ?? [], ...t.skills])];
  const out = [`${t.id}  ${t.title}${wv ? `   (wave ${wv.id}: ${wv.title})` : ""}`];
  t.acceptance.forEach((a, i) => out.push(...wrapped(i === 0 ? "accept" : "", `${i + 1}. ${a}`, LIMITS.field)));
  const where = [t.stage, t.domain, t.capability, t.goal].filter(Boolean).join(" › ");
  if (where) out.push(`space    ${where}`);
  if (wv) out.push(`goal     ${wv.goal}`);
  if (skills.length) out.push(`skills   ${skills.map((s) => s + st.on.map((m) => m.whose?.(st, s) ?? "").join("")).join(", ")}`);
  if (t.validator) out.push(`validate ${t.validator}`);
  out.push(...touchRows(t), ...cardRows(t));
  const told3 = answered(st, t);
  out.push(`state    ${told3 ? ANSWERED : stateSaid(stateNow(st, t))} · attempt ${t.attempts}${t.priority ? ` · ${t.priority} (${t.severity}, ${t.blast})` : ""}`);
  if (t.status === "blocked") out.push(...told3 ? [] : [`blocker  ${t.blockType}`], ...wrapped(told3 ? "asked" : "waits on", t.blockedBy));
  if (t.failed) {
    out.push(...wrapped("failed", t.failed.text));
    if (t.failed.unmet.length) out.push(...wrapped("", `not met: ${t.failed.unmet.join("; ")}`, LIMITS.criterion * LIMITS.criteria * 2));
    for (const m of st.on) out.push(...m.failed?.(st, t) ?? []);
    if (t.failed.because) out.push(...wrapped("because", t.failed.because, LIMITS.field));
  }
  for (const m of st.on) out.push(...m.brief?.(st, t, asked, who) ?? []);
  if (t.why) out.push(`why      ${fit(t.why, LIMITS.width - 9)}`);
  t.steps.forEach((s, i) => out.push(`${i === 0 ? "steps  " : "       "}  ${i + 1}. ${s}${i < t.step ? "  done" : ""}`));
  if (!t.needs.length) out.push("needs    none");
  t.needs.forEach((n, i) => {
    const d = st.tasks[n];
    const proof = d.status === "open" ? null : d.evidence[0];
    out.push(`${i === 0 ? "needs  " : "       "}  ${n} ${stateSaid(stateNow(st, d))}${proof ? `  ${proof.type}:${String(proof.ref).slice(0, 12)}` : ""}  ${fit(d.title, 30)}`);
  });
  out.push(...lastRows(st, t, who));
  return out.join("\n");
}

// core/store.mjs
import { accessSync, chmodSync, closeSync, constants, existsSync as existsSync4, fsyncSync, realpathSync as realpathSync3, linkSync, lstatSync, openSync, readFileSync as readFileSync5, readdirSync as readdirSync5, readlinkSync, renameSync, rmSync, statSync as statSync2, truncateSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash as createHash6 } from "node:crypto";
import { basename as basename3, dirname as dirname5, isAbsolute as isAbsolute3, join as join6, relative as relative2, resolve as resolve5, sep as sep4 } from "node:path";

// node_modules/yaml/browser/dist/index.js
var dist_exports = {};
__export(dist_exports, {
  Alias: () => Alias,
  CST: () => cst_exports,
  Composer: () => Composer,
  Document: () => Document,
  Lexer: () => Lexer,
  LineCounter: () => LineCounter,
  Pair: () => Pair,
  Parser: () => Parser,
  Scalar: () => Scalar,
  Schema: () => Schema,
  YAMLError: () => YAMLError,
  YAMLMap: () => YAMLMap,
  YAMLParseError: () => YAMLParseError,
  YAMLSeq: () => YAMLSeq,
  YAMLWarning: () => YAMLWarning,
  isAlias: () => isAlias,
  isCollection: () => isCollection,
  isDocument: () => isDocument,
  isMap: () => isMap,
  isNode: () => isNode,
  isPair: () => isPair,
  isScalar: () => isScalar,
  isSeq: () => isSeq,
  parse: () => parse,
  parseAllDocuments: () => parseAllDocuments,
  parseDocument: () => parseDocument,
  stringify: () => stringify3,
  visit: () => visit,
  visitAsync: () => visitAsync
});

// node_modules/yaml/browser/dist/nodes/identity.js
var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
function isCollection(node) {
  if (node && typeof node === "object")
    switch (node[NODE_TYPE]) {
      case MAP:
      case SEQ:
        return true;
    }
  return false;
}
function isNode(node) {
  if (node && typeof node === "object")
    switch (node[NODE_TYPE]) {
      case ALIAS:
      case MAP:
      case SCALAR:
      case SEQ:
        return true;
    }
  return false;
}
var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;

// node_modules/yaml/browser/dist/visit.js
var BREAK = /* @__PURE__ */ Symbol("break visit");
var SKIP = /* @__PURE__ */ Symbol("skip children");
var REMOVE = /* @__PURE__ */ Symbol("remove node");
function visit(node, visitor) {
  const visitor_ = initVisitor(visitor);
  if (isDocument(node)) {
    const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
    if (cd === REMOVE)
      node.contents = null;
  } else
    visit_(null, node, visitor_, Object.freeze([]));
}
visit.BREAK = BREAK;
visit.SKIP = SKIP;
visit.REMOVE = REMOVE;
function visit_(key, node, visitor, path) {
  const ctrl = callVisitor(key, node, visitor, path);
  if (isNode(ctrl) || isPair(ctrl)) {
    replaceNode(key, path, ctrl);
    return visit_(key, ctrl, visitor, path);
  }
  if (typeof ctrl !== "symbol") {
    if (isCollection(node)) {
      path = Object.freeze(path.concat(node));
      for (let i = 0; i < node.items.length; ++i) {
        const ci = visit_(i, node.items[i], visitor, path);
        if (typeof ci === "number")
          i = ci - 1;
        else if (ci === BREAK)
          return BREAK;
        else if (ci === REMOVE) {
          node.items.splice(i, 1);
          i -= 1;
        }
      }
    } else if (isPair(node)) {
      path = Object.freeze(path.concat(node));
      const ck = visit_("key", node.key, visitor, path);
      if (ck === BREAK)
        return BREAK;
      else if (ck === REMOVE)
        node.key = null;
      const cv = visit_("value", node.value, visitor, path);
      if (cv === BREAK)
        return BREAK;
      else if (cv === REMOVE)
        node.value = null;
    }
  }
  return ctrl;
}
async function visitAsync(node, visitor) {
  const visitor_ = initVisitor(visitor);
  if (isDocument(node)) {
    const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
    if (cd === REMOVE)
      node.contents = null;
  } else
    await visitAsync_(null, node, visitor_, Object.freeze([]));
}
visitAsync.BREAK = BREAK;
visitAsync.SKIP = SKIP;
visitAsync.REMOVE = REMOVE;
async function visitAsync_(key, node, visitor, path) {
  const ctrl = await callVisitor(key, node, visitor, path);
  if (isNode(ctrl) || isPair(ctrl)) {
    replaceNode(key, path, ctrl);
    return visitAsync_(key, ctrl, visitor, path);
  }
  if (typeof ctrl !== "symbol") {
    if (isCollection(node)) {
      path = Object.freeze(path.concat(node));
      for (let i = 0; i < node.items.length; ++i) {
        const ci = await visitAsync_(i, node.items[i], visitor, path);
        if (typeof ci === "number")
          i = ci - 1;
        else if (ci === BREAK)
          return BREAK;
        else if (ci === REMOVE) {
          node.items.splice(i, 1);
          i -= 1;
        }
      }
    } else if (isPair(node)) {
      path = Object.freeze(path.concat(node));
      const ck = await visitAsync_("key", node.key, visitor, path);
      if (ck === BREAK)
        return BREAK;
      else if (ck === REMOVE)
        node.key = null;
      const cv = await visitAsync_("value", node.value, visitor, path);
      if (cv === BREAK)
        return BREAK;
      else if (cv === REMOVE)
        node.value = null;
    }
  }
  return ctrl;
}
function initVisitor(visitor) {
  if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
    return Object.assign({
      Alias: visitor.Node,
      Map: visitor.Node,
      Scalar: visitor.Node,
      Seq: visitor.Node
    }, visitor.Value && {
      Map: visitor.Value,
      Scalar: visitor.Value,
      Seq: visitor.Value
    }, visitor.Collection && {
      Map: visitor.Collection,
      Seq: visitor.Collection
    }, visitor);
  }
  return visitor;
}
function callVisitor(key, node, visitor, path) {
  if (typeof visitor === "function")
    return visitor(key, node, path);
  if (isMap(node))
    return visitor.Map?.(key, node, path);
  if (isSeq(node))
    return visitor.Seq?.(key, node, path);
  if (isPair(node))
    return visitor.Pair?.(key, node, path);
  if (isScalar(node))
    return visitor.Scalar?.(key, node, path);
  if (isAlias(node))
    return visitor.Alias?.(key, node, path);
  return void 0;
}
function replaceNode(key, path, node) {
  const parent = path[path.length - 1];
  if (isCollection(parent)) {
    parent.items[key] = node;
  } else if (isPair(parent)) {
    if (key === "key")
      parent.key = node;
    else
      parent.value = node;
  } else if (isDocument(parent)) {
    parent.contents = node;
  } else {
    const pt = isAlias(parent) ? "alias" : "scalar";
    throw new Error(`Cannot replace node with ${pt} parent`);
  }
}

// node_modules/yaml/browser/dist/doc/directives.js
var escapeChars = {
  "!": "%21",
  ",": "%2C",
  "[": "%5B",
  "]": "%5D",
  "{": "%7B",
  "}": "%7D"
};
var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
var Directives = class _Directives {
  constructor(yaml, tags) {
    this.docStart = null;
    this.docEnd = false;
    this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
    this.tags = Object.assign({}, _Directives.defaultTags, tags);
  }
  clone() {
    const copy = new _Directives(this.yaml, this.tags);
    copy.docStart = this.docStart;
    return copy;
  }
  /**
   * During parsing, get a Directives instance for the current document and
   * update the stream state according to the current version's spec.
   */
  atDocument() {
    const res = new _Directives(this.yaml, this.tags);
    switch (this.yaml.version) {
      case "1.1":
        this.atNextDocument = true;
        break;
      case "1.2":
        this.atNextDocument = false;
        this.yaml = {
          explicit: _Directives.defaultYaml.explicit,
          version: "1.2"
        };
        this.tags = Object.assign({}, _Directives.defaultTags);
        break;
    }
    return res;
  }
  /**
   * @param onError - May be called even if the action was successful
   * @returns `true` on success
   */
  add(line, onError) {
    if (this.atNextDocument) {
      this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
      this.tags = Object.assign({}, _Directives.defaultTags);
      this.atNextDocument = false;
    }
    const parts3 = line.trim().split(/[ \t]+/);
    const name = parts3.shift();
    switch (name) {
      case "%TAG": {
        if (parts3.length !== 2) {
          onError(0, "%TAG directive should contain exactly two parts");
          if (parts3.length < 2)
            return false;
        }
        const [handle, prefix] = parts3;
        this.tags[handle] = prefix;
        return true;
      }
      case "%YAML": {
        this.yaml.explicit = true;
        if (parts3.length !== 1) {
          onError(0, "%YAML directive should contain exactly one part");
          return false;
        }
        const [version] = parts3;
        if (version === "1.1" || version === "1.2") {
          this.yaml.version = version;
          return true;
        } else {
          const isValid = /^\d+\.\d+$/.test(version);
          onError(6, `Unsupported YAML version ${version}`, isValid);
          return false;
        }
      }
      default:
        onError(0, `Unknown directive ${name}`, true);
        return false;
    }
  }
  /**
   * Resolves a tag, matching handles to those defined in %TAG directives.
   *
   * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
   *   `'!local'` tag, or `null` if unresolvable.
   */
  tagName(source2, onError) {
    if (source2 === "!")
      return "!";
    if (source2[0] !== "!") {
      onError(`Not a valid tag: ${source2}`);
      return null;
    }
    if (source2[1] === "<") {
      const verbatim = source2.slice(2, -1);
      if (verbatim === "!" || verbatim === "!!") {
        onError(`Verbatim tags aren't resolved, so ${source2} is invalid.`);
        return null;
      }
      if (source2[source2.length - 1] !== ">")
        onError("Verbatim tags must end with a >");
      return verbatim;
    }
    const [, handle, suffix] = source2.match(/^(.*!)([^!]*)$/s);
    if (!suffix)
      onError(`The ${source2} tag has no suffix`);
    const prefix = this.tags[handle];
    if (prefix) {
      try {
        return prefix + decodeURIComponent(suffix);
      } catch (error) {
        onError(String(error));
        return null;
      }
    }
    if (handle === "!")
      return source2;
    onError(`Could not resolve tag: ${source2}`);
    return null;
  }
  /**
   * Given a fully resolved tag, returns its printable string form,
   * taking into account current tag prefixes and defaults.
   */
  tagString(tag) {
    for (const [handle, prefix] of Object.entries(this.tags)) {
      if (tag.startsWith(prefix))
        return handle + escapeTagName(tag.substring(prefix.length));
    }
    return tag[0] === "!" ? tag : `!<${tag}>`;
  }
  toString(doc) {
    const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
    const tagEntries = Object.entries(this.tags);
    let tagNames;
    if (doc && tagEntries.length > 0 && isNode(doc.contents)) {
      const tags = {};
      visit(doc.contents, (_key, node) => {
        if (isNode(node) && node.tag)
          tags[node.tag] = true;
      });
      tagNames = Object.keys(tags);
    } else
      tagNames = [];
    for (const [handle, prefix] of tagEntries) {
      if (handle === "!!" && prefix === "tag:yaml.org,2002:")
        continue;
      if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
        lines.push(`%TAG ${handle} ${prefix}`);
    }
    return lines.join("\n");
  }
};
Directives.defaultYaml = { explicit: false, version: "1.2" };
Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };

// node_modules/yaml/browser/dist/doc/anchors.js
function anchorIsValid(anchor) {
  if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
    const sa = JSON.stringify(anchor);
    const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
    throw new Error(msg);
  }
  return true;
}
function anchorNames(root) {
  const anchors = /* @__PURE__ */ new Set();
  visit(root, {
    Value(_key, node) {
      if (node.anchor)
        anchors.add(node.anchor);
    }
  });
  return anchors;
}
function findNewAnchor(prefix, exclude) {
  for (let i = 1; true; ++i) {
    const name = `${prefix}${i}`;
    if (!exclude.has(name))
      return name;
  }
}
function createNodeAnchors(doc, prefix) {
  const aliasObjects = [];
  const sourceObjects = /* @__PURE__ */ new Map();
  let prevAnchors = null;
  return {
    onAnchor: (source2) => {
      aliasObjects.push(source2);
      prevAnchors ?? (prevAnchors = anchorNames(doc));
      const anchor = findNewAnchor(prefix, prevAnchors);
      prevAnchors.add(anchor);
      return anchor;
    },
    /**
     * With circular references, the source node is only resolved after all
     * of its child nodes are. This is why anchors are set only after all of
     * the nodes have been created.
     */
    setAnchors: () => {
      for (const source2 of aliasObjects) {
        const ref = sourceObjects.get(source2);
        if (typeof ref === "object" && ref.anchor && (isScalar(ref.node) || isCollection(ref.node))) {
          ref.node.anchor = ref.anchor;
        } else {
          const error = new Error("Failed to resolve repeated object (this should not happen)");
          error.source = source2;
          throw error;
        }
      }
    },
    sourceObjects
  };
}

// node_modules/yaml/browser/dist/doc/applyReviver.js
function applyReviver(reviver, obj, key, val) {
  if (val && typeof val === "object") {
    if (Array.isArray(val)) {
      for (let i = 0, len = val.length; i < len; ++i) {
        const v0 = val[i];
        const v1 = applyReviver(reviver, val, String(i), v0);
        if (v1 === void 0)
          delete val[i];
        else if (v1 !== v0)
          val[i] = v1;
      }
    } else if (val instanceof Map) {
      for (const k of Array.from(val.keys())) {
        const v0 = val.get(k);
        const v1 = applyReviver(reviver, val, k, v0);
        if (v1 === void 0)
          val.delete(k);
        else if (v1 !== v0)
          val.set(k, v1);
      }
    } else if (val instanceof Set) {
      for (const v0 of Array.from(val)) {
        const v1 = applyReviver(reviver, val, v0, v0);
        if (v1 === void 0)
          val.delete(v0);
        else if (v1 !== v0) {
          val.delete(v0);
          val.add(v1);
        }
      }
    } else {
      for (const [k, v0] of Object.entries(val)) {
        const v1 = applyReviver(reviver, val, k, v0);
        if (v1 === void 0)
          delete val[k];
        else if (v1 !== v0)
          val[k] = v1;
      }
    }
  }
  return reviver.call(obj, key, val);
}

// node_modules/yaml/browser/dist/nodes/toJS.js
function toJS(value, arg, ctx) {
  if (Array.isArray(value))
    return value.map((v, i) => toJS(v, String(i), ctx));
  if (value && typeof value.toJSON === "function") {
    if (!ctx || !hasAnchor(value))
      return value.toJSON(arg, ctx);
    const data = { aliasCount: 0, count: 1, res: void 0 };
    ctx.anchors.set(value, data);
    ctx.onCreate = (res2) => {
      data.res = res2;
      delete ctx.onCreate;
    };
    const res = value.toJSON(arg, ctx);
    if (ctx.onCreate)
      ctx.onCreate(res);
    return res;
  }
  if (typeof value === "bigint" && !ctx?.keep)
    return Number(value);
  return value;
}

// node_modules/yaml/browser/dist/nodes/Node.js
var NodeBase = class {
  constructor(type) {
    Object.defineProperty(this, NODE_TYPE, { value: type });
  }
  /** Create a copy of this node.  */
  clone() {
    const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
    if (this.range)
      copy.range = this.range.slice();
    return copy;
  }
  /** A plain JavaScript representation of this node. */
  toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
    if (!isDocument(doc))
      throw new TypeError("A document argument is required");
    const ctx = {
      anchors: /* @__PURE__ */ new Map(),
      doc,
      keep: true,
      mapAsMap: mapAsMap === true,
      mapKeyWarned: false,
      maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
    };
    const res = toJS(this, "", ctx);
    if (typeof onAnchor === "function")
      for (const { count: count2, res: res2 } of ctx.anchors.values())
        onAnchor(res2, count2);
    return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
  }
};

// node_modules/yaml/browser/dist/nodes/Alias.js
var Alias = class extends NodeBase {
  constructor(source2) {
    super(ALIAS);
    this.source = source2;
    Object.defineProperty(this, "tag", {
      set() {
        throw new Error("Alias nodes cannot have tags");
      }
    });
  }
  /**
   * Resolve the value of this alias within `doc`, finding the last
   * instance of the `source` anchor before this node.
   */
  resolve(doc, ctx) {
    if (ctx?.maxAliasCount === 0)
      throw new ReferenceError("Alias resolution is disabled");
    let nodes;
    if (ctx?.aliasResolveCache) {
      nodes = ctx.aliasResolveCache;
    } else {
      nodes = [];
      visit(doc, {
        Node: (_key, node) => {
          if (isAlias(node) || hasAnchor(node))
            nodes.push(node);
        }
      });
      if (ctx)
        ctx.aliasResolveCache = nodes;
    }
    let found2 = void 0;
    for (const node of nodes) {
      if (node === this)
        break;
      if (node.anchor === this.source)
        found2 = node;
    }
    if (found2 && ctx) {
      const { anchors, doc: doc2, maxAliasCount } = ctx;
      let data = anchors.get(found2);
      if (!data) {
        toJS(found2, null, ctx);
        data = anchors.get(found2);
      }
      if (data?.res === void 0) {
        const msg = "This should not happen: Alias anchor was not resolved?";
        throw new ReferenceError(msg);
      }
      if (maxAliasCount >= 0) {
        data.count += 1;
        if (data.aliasCount === 0)
          data.aliasCount = getAliasCount(doc2, found2, anchors);
        if (data.count * data.aliasCount > maxAliasCount) {
          const msg = "Excessive alias count indicates a resource exhaustion attack";
          throw new ReferenceError(msg);
        }
      }
    }
    return found2;
  }
  toJSON(_arg, ctx) {
    if (!ctx)
      return { source: this.source };
    const source2 = this.resolve(ctx.doc, ctx);
    if (!source2) {
      const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
      throw new ReferenceError(msg);
    }
    return ctx.anchors.get(source2).res;
  }
  toString(ctx, _onComment, _onChompKeep) {
    const src = `*${this.source}`;
    if (ctx) {
      anchorIsValid(this.source);
      if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
        const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
        throw new Error(msg);
      }
      if (ctx.implicitKey)
        return `${src} `;
    }
    return src;
  }
};
function getAliasCount(doc, node, anchors) {
  if (isAlias(node)) {
    const source2 = node.resolve(doc);
    const anchor = anchors && source2 && anchors.get(source2);
    return anchor ? anchor.count * anchor.aliasCount : 0;
  } else if (isCollection(node)) {
    let count2 = 0;
    for (const item2 of node.items) {
      const c = getAliasCount(doc, item2, anchors);
      if (c > count2)
        count2 = c;
    }
    return count2;
  } else if (isPair(node)) {
    const kc = getAliasCount(doc, node.key, anchors);
    const vc = getAliasCount(doc, node.value, anchors);
    return Math.max(kc, vc);
  }
  return 1;
}

// node_modules/yaml/browser/dist/nodes/Scalar.js
var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
var Scalar = class extends NodeBase {
  constructor(value) {
    super(SCALAR);
    this.value = value;
  }
  toJSON(arg, ctx) {
    return ctx?.keep ? this.value : toJS(this.value, arg, ctx);
  }
  toString() {
    return String(this.value);
  }
};
Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
Scalar.PLAIN = "PLAIN";
Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";

// node_modules/yaml/browser/dist/doc/createNode.js
var defaultTagPrefix = "tag:yaml.org,2002:";
function findTagObject(value, tagName, tags) {
  if (tagName) {
    const match = tags.filter((t) => t.tag === tagName);
    const tagObj = match.find((t) => !t.format) ?? match[0];
    if (!tagObj)
      throw new Error(`Tag ${tagName} not found`);
    return tagObj;
  }
  return tags.find((t) => t.identify?.(value) && !t.format);
}
function createNode(value, tagName, ctx) {
  if (isDocument(value))
    value = value.contents;
  if (isNode(value))
    return value;
  if (isPair(value)) {
    const map2 = ctx.schema[MAP].createNode?.(ctx.schema, null, ctx);
    map2.items.push(value);
    return map2;
  }
  if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
    value = value.valueOf();
  }
  const { aliasDuplicateObjects, onAnchor, onTagObj, schema: schema4, sourceObjects } = ctx;
  let ref = void 0;
  if (aliasDuplicateObjects && value && typeof value === "object") {
    ref = sourceObjects.get(value);
    if (ref) {
      ref.anchor ?? (ref.anchor = onAnchor(value));
      return new Alias(ref.anchor);
    } else {
      ref = { anchor: null, node: null };
      sourceObjects.set(value, ref);
    }
  }
  if (tagName?.startsWith("!!"))
    tagName = defaultTagPrefix + tagName.slice(2);
  let tagObj = findTagObject(value, tagName, schema4.tags);
  if (!tagObj) {
    if (value && typeof value.toJSON === "function") {
      value = value.toJSON();
    }
    if (!value || typeof value !== "object") {
      const node2 = new Scalar(value);
      if (ref)
        ref.node = node2;
      return node2;
    }
    tagObj = value instanceof Map ? schema4[MAP] : Symbol.iterator in Object(value) ? schema4[SEQ] : schema4[MAP];
  }
  if (onTagObj) {
    onTagObj(tagObj);
    delete ctx.onTagObj;
  }
  const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar(value);
  if (tagName)
    node.tag = tagName;
  else if (!tagObj.default)
    node.tag = tagObj.tag;
  if (ref)
    ref.node = node;
  return node;
}

// node_modules/yaml/browser/dist/nodes/Collection.js
function collectionFromPath(schema4, path, value) {
  let v = value;
  for (let i = path.length - 1; i >= 0; --i) {
    const k = path[i];
    if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
      const a = [];
      a[k] = v;
      v = a;
    } else {
      v = /* @__PURE__ */ new Map([[k, v]]);
    }
  }
  return createNode(v, void 0, {
    aliasDuplicateObjects: false,
    keepUndefined: false,
    onAnchor: () => {
      throw new Error("This should not happen, please report a bug.");
    },
    schema: schema4,
    sourceObjects: /* @__PURE__ */ new Map()
  });
}
var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
var Collection = class extends NodeBase {
  constructor(type, schema4) {
    super(type);
    Object.defineProperty(this, "schema", {
      value: schema4,
      configurable: true,
      enumerable: false,
      writable: true
    });
  }
  /**
   * Create a copy of this collection.
   *
   * @param schema - If defined, overwrites the original's schema
   */
  clone(schema4) {
    const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
    if (schema4)
      copy.schema = schema4;
    copy.items = copy.items.map((it) => isNode(it) || isPair(it) ? it.clone(schema4) : it);
    if (this.range)
      copy.range = this.range.slice();
    return copy;
  }
  /**
   * Adds a value to the collection. For `!!map` and `!!omap` the value must
   * be a Pair instance or a `{ key, value }` object, which may not have a key
   * that already exists in the map.
   */
  addIn(path, value) {
    if (isEmptyPath(path))
      this.add(value);
    else {
      const [key, ...rest] = path;
      const node = this.get(key, true);
      if (isCollection(node))
        node.addIn(rest, value);
      else if (node === void 0 && this.schema)
        this.set(key, collectionFromPath(this.schema, rest, value));
      else
        throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
    }
  }
  /**
   * Removes a value from the collection.
   * @returns `true` if the item was found and removed.
   */
  deleteIn(path) {
    const [key, ...rest] = path;
    if (rest.length === 0)
      return this.delete(key);
    const node = this.get(key, true);
    if (isCollection(node))
      return node.deleteIn(rest);
    else
      throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
  }
  /**
   * Returns item at `key`, or `undefined` if not found. By default unwraps
   * scalar values from their surrounding node; to disable set `keepScalar` to
   * `true` (collections are always returned intact).
   */
  getIn(path, keepScalar) {
    const [key, ...rest] = path;
    const node = this.get(key, true);
    if (rest.length === 0)
      return !keepScalar && isScalar(node) ? node.value : node;
    else
      return isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
  }
  hasAllNullValues(allowScalar) {
    return this.items.every((node) => {
      if (!isPair(node))
        return false;
      const n = node.value;
      return n == null || allowScalar && isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
    });
  }
  /**
   * Checks if the collection includes a value with the key `key`.
   */
  hasIn(path) {
    const [key, ...rest] = path;
    if (rest.length === 0)
      return this.has(key);
    const node = this.get(key, true);
    return isCollection(node) ? node.hasIn(rest) : false;
  }
  /**
   * Sets a value in this collection. For `!!set`, `value` needs to be a
   * boolean to add/remove the item from the set.
   */
  setIn(path, value) {
    const [key, ...rest] = path;
    if (rest.length === 0) {
      this.set(key, value);
    } else {
      const node = this.get(key, true);
      if (isCollection(node))
        node.setIn(rest, value);
      else if (node === void 0 && this.schema)
        this.set(key, collectionFromPath(this.schema, rest, value));
      else
        throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
    }
  }
};

// node_modules/yaml/browser/dist/stringify/stringifyComment.js
var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
function indentComment(comment, indent) {
  if (/^\n+$/.test(comment))
    return comment.substring(1);
  return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
}
var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;

// node_modules/yaml/browser/dist/stringify/foldFlowLines.js
var FOLD_FLOW = "flow";
var FOLD_BLOCK = "block";
var FOLD_QUOTED = "quoted";
function foldFlowLines(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
  if (!lineWidth || lineWidth < 0)
    return text2;
  if (lineWidth < minContentWidth)
    minContentWidth = 0;
  const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
  if (text2.length <= endStep)
    return text2;
  const folds = [];
  const escapedFolds = {};
  let end = lineWidth - indent.length;
  if (typeof indentAtStart === "number") {
    if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
      folds.push(0);
    else
      end = lineWidth - indentAtStart;
  }
  let split2 = void 0;
  let prev = void 0;
  let overflow = false;
  let i = -1;
  let escStart = -1;
  let escEnd = -1;
  if (mode === FOLD_BLOCK) {
    i = consumeMoreIndentedLines(text2, i, indent.length);
    if (i !== -1)
      end = i + endStep;
  }
  for (let ch; ch = text2[i += 1]; ) {
    if (mode === FOLD_QUOTED && ch === "\\") {
      escStart = i;
      switch (text2[i + 1]) {
        case "x":
          i += 3;
          break;
        case "u":
          i += 5;
          break;
        case "U":
          i += 9;
          break;
        default:
          i += 1;
      }
      escEnd = i;
    }
    if (ch === "\n") {
      if (mode === FOLD_BLOCK)
        i = consumeMoreIndentedLines(text2, i, indent.length);
      end = i + indent.length + endStep;
      split2 = void 0;
    } else {
      if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
        const next = text2[i + 1];
        if (next && next !== " " && next !== "\n" && next !== "	")
          split2 = i;
      }
      if (i >= end) {
        if (split2) {
          folds.push(split2);
          end = split2 + endStep;
          split2 = void 0;
        } else if (mode === FOLD_QUOTED) {
          while (prev === " " || prev === "	") {
            prev = ch;
            ch = text2[i += 1];
            overflow = true;
          }
          const j = i > escEnd + 1 ? i - 2 : escStart - 1;
          if (escapedFolds[j])
            return text2;
          folds.push(j);
          escapedFolds[j] = true;
          end = j + endStep;
          split2 = void 0;
        } else {
          overflow = true;
        }
      }
    }
    prev = ch;
  }
  if (overflow && onOverflow)
    onOverflow();
  if (folds.length === 0)
    return text2;
  if (onFold)
    onFold();
  let res = text2.slice(0, folds[0]);
  for (let i2 = 0; i2 < folds.length; ++i2) {
    const fold = folds[i2];
    const end2 = folds[i2 + 1] || text2.length;
    if (fold === 0)
      res = `
${indent}${text2.slice(0, end2)}`;
    else {
      if (mode === FOLD_QUOTED && escapedFolds[fold])
        res += `${text2[fold]}\\`;
      res += `
${indent}${text2.slice(fold + 1, end2)}`;
    }
  }
  return res;
}
function consumeMoreIndentedLines(text2, i, indent) {
  let end = i;
  let start2 = i + 1;
  let ch = text2[start2];
  while (ch === " " || ch === "	") {
    if (i < start2 + indent) {
      ch = text2[++i];
    } else {
      do {
        ch = text2[++i];
      } while (ch && ch !== "\n");
      end = i;
      start2 = i + 1;
      ch = text2[start2];
    }
  }
  return end;
}

// node_modules/yaml/browser/dist/stringify/stringifyString.js
var getFoldOptions = (ctx, isBlock2) => ({
  indentAtStart: isBlock2 ? ctx.indent.length : ctx.indentAtStart,
  lineWidth: ctx.options.lineWidth,
  minContentWidth: ctx.options.minContentWidth
});
var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
function lineLengthOverLimit(str, lineWidth, indentLength) {
  if (!lineWidth || lineWidth < 0)
    return false;
  const limit = lineWidth - indentLength;
  const strLen = str.length;
  if (strLen <= limit)
    return false;
  for (let i = 0, start2 = 0; i < strLen; ++i) {
    if (str[i] === "\n") {
      if (i - start2 > limit)
        return true;
      start2 = i + 1;
      if (strLen - start2 <= limit)
        return false;
    }
  }
  return true;
}
function doubleQuotedString(value, ctx) {
  const json = JSON.stringify(value);
  if (ctx.options.doubleQuotedAsJSON)
    return json;
  const { implicitKey } = ctx;
  const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
  const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
  let str = "";
  let start2 = 0;
  for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
    if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
      str += json.slice(start2, i) + "\\ ";
      i += 1;
      start2 = i;
      ch = "\\";
    }
    if (ch === "\\")
      switch (json[i + 1]) {
        case "u":
          {
            str += json.slice(start2, i);
            const code = json.substr(i + 2, 4);
            switch (code) {
              case "0000":
                str += "\\0";
                break;
              case "0007":
                str += "\\a";
                break;
              case "000b":
                str += "\\v";
                break;
              case "001b":
                str += "\\e";
                break;
              case "0085":
                str += "\\N";
                break;
              case "00a0":
                str += "\\_";
                break;
              case "2028":
                str += "\\L";
                break;
              case "2029":
                str += "\\P";
                break;
              default:
                if (code.substr(0, 2) === "00")
                  str += "\\x" + code.substr(2);
                else
                  str += json.substr(i, 6);
            }
            i += 5;
            start2 = i + 1;
          }
          break;
        case "n":
          if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
            i += 1;
          } else {
            str += json.slice(start2, i) + "\n\n";
            while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
              str += "\n";
              i += 2;
            }
            str += indent;
            if (json[i + 2] === " ")
              str += "\\";
            i += 1;
            start2 = i + 1;
          }
          break;
        default:
          i += 1;
      }
  }
  str = start2 ? str + json.slice(start2) : json;
  return implicitKey ? str : foldFlowLines(str, indent, FOLD_QUOTED, getFoldOptions(ctx, false));
}
function singleQuotedString(value, ctx) {
  if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
    return doubleQuotedString(value, ctx);
  const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
  const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
  return ctx.implicitKey ? res : foldFlowLines(res, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function quotedString(value, ctx) {
  const { singleQuote } = ctx.options;
  let qs;
  if (singleQuote === false)
    qs = doubleQuotedString;
  else {
    const hasDouble = value.includes('"');
    const hasSingle = value.includes("'");
    if (hasDouble && !hasSingle)
      qs = singleQuotedString;
    else if (hasSingle && !hasDouble)
      qs = doubleQuotedString;
    else
      qs = singleQuote ? singleQuotedString : doubleQuotedString;
  }
  return qs(value, ctx);
}
var blockEndNewlines;
try {
  blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
} catch {
  blockEndNewlines = /\n+(?!\n|$)/g;
}
function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
  const { blockQuote, commentString, lineWidth } = ctx.options;
  if (!blockQuote || /\n[\t ]+$/.test(value)) {
    return quotedString(value, ctx);
  }
  const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
  const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.BLOCK_FOLDED ? false : type === Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
  if (!value)
    return literal ? "|\n" : ">\n";
  let chomp;
  let endStart;
  for (endStart = value.length; endStart > 0; --endStart) {
    const ch = value[endStart - 1];
    if (ch !== "\n" && ch !== "	" && ch !== " ")
      break;
  }
  let end = value.substring(endStart);
  const endNlPos = end.indexOf("\n");
  if (endNlPos === -1) {
    chomp = "-";
  } else if (value === end || endNlPos !== end.length - 1) {
    chomp = "+";
    if (onChompKeep)
      onChompKeep();
  } else {
    chomp = "";
  }
  if (end) {
    value = value.slice(0, -end.length);
    if (end[end.length - 1] === "\n")
      end = end.slice(0, -1);
    end = end.replace(blockEndNewlines, `$&${indent}`);
  }
  let startWithSpace = false;
  let startEnd;
  let startNlPos = -1;
  for (startEnd = 0; startEnd < value.length; ++startEnd) {
    const ch = value[startEnd];
    if (ch === " ")
      startWithSpace = true;
    else if (ch === "\n")
      startNlPos = startEnd;
    else
      break;
  }
  let start2 = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
  if (start2) {
    value = value.substring(start2.length);
    start2 = start2.replace(/\n+/g, `$&${indent}`);
  }
  const indentSize = indent ? "2" : "1";
  let header = (startWithSpace ? indentSize : "") + chomp;
  if (comment) {
    header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
    if (onComment)
      onComment();
  }
  if (!literal) {
    const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
    let literalFallback = false;
    const foldOptions = getFoldOptions(ctx, true);
    if (blockQuote !== "folded" && type !== Scalar.BLOCK_FOLDED) {
      foldOptions.onOverflow = () => {
        literalFallback = true;
      };
    }
    const body = foldFlowLines(`${start2}${foldedValue}${end}`, indent, FOLD_BLOCK, foldOptions);
    if (!literalFallback)
      return `>${header}
${indent}${body}`;
  }
  value = value.replace(/\n+/g, `$&${indent}`);
  return `|${header}
${indent}${start2}${value}${end}`;
}
function plainString(item2, ctx, onComment, onChompKeep) {
  const { type, value } = item2;
  const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
  if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
    return quotedString(value, ctx);
  }
  if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
    return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item2, ctx, onComment, onChompKeep);
  }
  if (!implicitKey && !inFlow && type !== Scalar.PLAIN && value.includes("\n")) {
    return blockString(item2, ctx, onComment, onChompKeep);
  }
  if (containsDocumentMarker(value)) {
    if (indent === "") {
      ctx.forceBlockIndent = true;
      return blockString(item2, ctx, onComment, onChompKeep);
    } else if (implicitKey && indent === indentStep) {
      return quotedString(value, ctx);
    }
  }
  const str = value.replace(/\n+/g, `$&
${indent}`);
  if (actualString) {
    const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
    const { compat, tags } = ctx.doc.schema;
    if (tags.some(test) || compat?.some(test))
      return quotedString(value, ctx);
  }
  return implicitKey ? str : foldFlowLines(str, indent, FOLD_FLOW, getFoldOptions(ctx, false));
}
function stringifyString(item2, ctx, onComment, onChompKeep) {
  const { implicitKey, inFlow } = ctx;
  const ss = typeof item2.value === "string" ? item2 : Object.assign({}, item2, { value: String(item2.value) });
  let { type } = item2;
  if (type !== Scalar.QUOTE_DOUBLE) {
    if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
      type = Scalar.QUOTE_DOUBLE;
  }
  const _stringify = (_type) => {
    switch (_type) {
      case Scalar.BLOCK_FOLDED:
      case Scalar.BLOCK_LITERAL:
        return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
      case Scalar.QUOTE_DOUBLE:
        return doubleQuotedString(ss.value, ctx);
      case Scalar.QUOTE_SINGLE:
        return singleQuotedString(ss.value, ctx);
      case Scalar.PLAIN:
        return plainString(ss, ctx, onComment, onChompKeep);
      default:
        return null;
    }
  };
  let res = _stringify(type);
  if (res === null) {
    const { defaultKeyType, defaultStringType } = ctx.options;
    const t = implicitKey && defaultKeyType || defaultStringType;
    res = _stringify(t);
    if (res === null)
      throw new Error(`Unsupported default string type ${t}`);
  }
  return res;
}

// node_modules/yaml/browser/dist/stringify/stringify.js
function createStringifyContext(doc, options) {
  const opt = Object.assign({
    blockQuote: true,
    commentString: stringifyComment,
    defaultKeyType: null,
    defaultStringType: "PLAIN",
    directives: null,
    doubleQuotedAsJSON: false,
    doubleQuotedMinMultiLineLength: 40,
    falseStr: "false",
    flowCollectionPadding: true,
    indentSeq: true,
    lineWidth: 80,
    minContentWidth: 20,
    nullStr: "null",
    simpleKeys: false,
    singleQuote: null,
    trailingComma: false,
    trueStr: "true",
    verifyAliasOrder: true
  }, doc.schema.toStringOptions, options);
  let inFlow;
  switch (opt.collectionStyle) {
    case "block":
      inFlow = false;
      break;
    case "flow":
      inFlow = true;
      break;
    default:
      inFlow = null;
  }
  return {
    anchors: /* @__PURE__ */ new Set(),
    doc,
    flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
    indent: "",
    indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
    inFlow,
    options: opt
  };
}
function getTagObject(tags, item2) {
  if (item2.tag) {
    const match = tags.filter((t) => t.tag === item2.tag);
    if (match.length > 0)
      return match.find((t) => t.format === item2.format) ?? match[0];
  }
  let tagObj = void 0;
  let obj;
  if (isScalar(item2)) {
    obj = item2.value;
    let match = tags.filter((t) => t.identify?.(obj));
    if (match.length > 1) {
      const testMatch = match.filter((t) => t.test);
      if (testMatch.length > 0)
        match = testMatch;
    }
    tagObj = match.find((t) => t.format === item2.format) ?? match.find((t) => !t.format);
  } else {
    obj = item2;
    tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
  }
  if (!tagObj) {
    const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
    throw new Error(`Tag not resolved for ${name} value`);
  }
  return tagObj;
}
function stringifyProps(node, tagObj, { anchors, doc }) {
  if (!doc.directives)
    return "";
  const props = [];
  const anchor = (isScalar(node) || isCollection(node)) && node.anchor;
  if (anchor && anchorIsValid(anchor)) {
    anchors.add(anchor);
    props.push(`&${anchor}`);
  }
  const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
  if (tag)
    props.push(doc.directives.tagString(tag));
  return props.join(" ");
}
function stringify(item2, ctx, onComment, onChompKeep) {
  if (isPair(item2))
    return item2.toString(ctx, onComment, onChompKeep);
  if (isAlias(item2)) {
    if (ctx.doc.directives)
      return item2.toString(ctx);
    if (ctx.resolvedAliases?.has(item2)) {
      throw new TypeError(`Cannot stringify circular structure without alias nodes`);
    } else {
      if (ctx.resolvedAliases)
        ctx.resolvedAliases.add(item2);
      else
        ctx.resolvedAliases = /* @__PURE__ */ new Set([item2]);
      item2 = item2.resolve(ctx.doc);
    }
  }
  let tagObj = void 0;
  const node = isNode(item2) ? item2 : ctx.doc.createNode(item2, { onTagObj: (o) => tagObj = o });
  tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
  const props = stringifyProps(node, tagObj, ctx);
  if (props.length > 0)
    ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
  const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : isScalar(node) ? stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
  if (!props)
    return str;
  return isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
}

// node_modules/yaml/browser/dist/stringify/stringifyPair.js
function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
  const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
  let keyComment = isNode(key) && key.comment || null;
  if (simpleKeys) {
    if (keyComment) {
      throw new Error("With simple keys, key nodes cannot have comments");
    }
    if (isCollection(key) || !isNode(key) && typeof key === "object") {
      const msg = "With simple keys, collection cannot be used as a key value";
      throw new Error(msg);
    }
  }
  let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || isCollection(key) || (isScalar(key) ? key.type === Scalar.BLOCK_FOLDED || key.type === Scalar.BLOCK_LITERAL : typeof key === "object"));
  ctx = Object.assign({}, ctx, {
    allNullValues: false,
    implicitKey: !explicitKey && (simpleKeys || !allNullValues),
    indent: indent + indentStep
  });
  let keyCommentDone = false;
  let chompKeep = false;
  let str = stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
  if (!explicitKey && !ctx.inFlow && str.length > 1024) {
    if (simpleKeys)
      throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
    explicitKey = true;
  }
  if (ctx.inFlow) {
    if (allNullValues || value == null) {
      if (keyCommentDone && onComment)
        onComment();
      return str === "" ? "?" : explicitKey ? `? ${str}` : str;
    }
  } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
    str = `? ${str}`;
    if (keyComment && !keyCommentDone) {
      str += lineComment(str, ctx.indent, commentString(keyComment));
    } else if (chompKeep && onChompKeep)
      onChompKeep();
    return str;
  }
  if (keyCommentDone)
    keyComment = null;
  if (explicitKey) {
    if (keyComment)
      str += lineComment(str, ctx.indent, commentString(keyComment));
    str = `? ${str}
${indent}:`;
  } else {
    str = `${str}:`;
    if (keyComment)
      str += lineComment(str, ctx.indent, commentString(keyComment));
  }
  let vsb, vcb, valueComment;
  if (isNode(value)) {
    vsb = !!value.spaceBefore;
    vcb = value.commentBefore;
    valueComment = value.comment;
  } else {
    vsb = false;
    vcb = null;
    valueComment = null;
    if (value && typeof value === "object")
      value = doc.createNode(value);
  }
  ctx.implicitKey = false;
  if (!explicitKey && !keyComment && isScalar(value))
    ctx.indentAtStart = str.length + 1;
  chompKeep = false;
  if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && isSeq(value) && !value.flow && !value.tag && !value.anchor) {
    ctx.indent = ctx.indent.substring(2);
  }
  let valueCommentDone = false;
  const valueStr = stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
  let ws = " ";
  if (keyComment || vsb || vcb) {
    ws = vsb ? "\n" : "";
    if (vcb) {
      const cs = commentString(vcb);
      ws += `
${indentComment(cs, ctx.indent)}`;
    }
    if (valueStr === "" && !ctx.inFlow) {
      if (ws === "\n" && valueComment)
        ws = "\n\n";
    } else {
      ws += `
${ctx.indent}`;
    }
  } else if (!explicitKey && isCollection(value)) {
    const vs0 = valueStr[0];
    const nl0 = valueStr.indexOf("\n");
    const hasNewline = nl0 !== -1;
    const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
    if (hasNewline || !flow) {
      let hasPropsLine = false;
      if (hasNewline && (vs0 === "&" || vs0 === "!")) {
        let sp0 = valueStr.indexOf(" ");
        if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
          sp0 = valueStr.indexOf(" ", sp0 + 1);
        }
        if (sp0 === -1 || nl0 < sp0)
          hasPropsLine = true;
      }
      if (!hasPropsLine)
        ws = `
${ctx.indent}`;
    }
  } else if (valueStr === "" || valueStr[0] === "\n") {
    ws = "";
  }
  str += ws + valueStr;
  if (ctx.inFlow) {
    if (valueCommentDone && onComment)
      onComment();
  } else if (valueComment && !valueCommentDone) {
    str += lineComment(str, ctx.indent, commentString(valueComment));
  } else if (chompKeep && onChompKeep) {
    onChompKeep();
  }
  return str;
}

// node_modules/yaml/browser/dist/log.js
function warn(logLevel, warning) {
  if (logLevel === "debug" || logLevel === "warn") {
    console.warn(warning);
  }
}

// node_modules/yaml/browser/dist/schema/yaml-1.1/merge.js
var MERGE_KEY = "<<";
var merge = {
  identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
  default: "key",
  tag: "tag:yaml.org,2002:merge",
  test: /^<<$/,
  resolve: () => Object.assign(new Scalar(Symbol(MERGE_KEY)), {
    addToJSMap: addMergeToJSMap
  }),
  stringify: () => MERGE_KEY
};
var isMergeKey = (ctx, key) => (merge.identify(key) || isScalar(key) && (!key.type || key.type === Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
function addMergeToJSMap(ctx, map2, value) {
  const source2 = resolveAliasValue(ctx, value);
  if (isSeq(source2))
    for (const it of source2.items)
      mergeValue(ctx, map2, it);
  else if (Array.isArray(source2))
    for (const it of source2)
      mergeValue(ctx, map2, it);
  else
    mergeValue(ctx, map2, source2);
}
function mergeValue(ctx, map2, value) {
  const source2 = resolveAliasValue(ctx, value);
  if (!isMap(source2))
    throw new Error("Merge sources must be maps or map aliases");
  const srcMap = source2.toJSON(null, ctx, Map);
  for (const [key, value2] of srcMap) {
    if (map2 instanceof Map) {
      if (!map2.has(key))
        map2.set(key, value2);
    } else if (map2 instanceof Set) {
      map2.add(key);
    } else if (!Object.prototype.hasOwnProperty.call(map2, key)) {
      Object.defineProperty(map2, key, {
        value: value2,
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
  }
  return map2;
}
function resolveAliasValue(ctx, value) {
  return ctx && isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
}

// node_modules/yaml/browser/dist/nodes/addPairToJSMap.js
function addPairToJSMap(ctx, map2, { key, value }) {
  if (isNode(key) && key.addToJSMap)
    key.addToJSMap(ctx, map2, value);
  else if (isMergeKey(ctx, key))
    addMergeToJSMap(ctx, map2, value);
  else {
    const jsKey = toJS(key, "", ctx);
    if (map2 instanceof Map) {
      map2.set(jsKey, toJS(value, jsKey, ctx));
    } else if (map2 instanceof Set) {
      map2.add(jsKey);
    } else {
      const stringKey = stringifyKey(key, jsKey, ctx);
      const jsValue = toJS(value, stringKey, ctx);
      if (stringKey in map2)
        Object.defineProperty(map2, stringKey, {
          value: jsValue,
          writable: true,
          enumerable: true,
          configurable: true
        });
      else
        map2[stringKey] = jsValue;
    }
  }
  return map2;
}
function stringifyKey(key, jsKey, ctx) {
  if (jsKey === null)
    return "";
  if (typeof jsKey !== "object")
    return String(jsKey);
  if (isNode(key) && ctx?.doc) {
    const strCtx = createStringifyContext(ctx.doc, {});
    strCtx.anchors = /* @__PURE__ */ new Set();
    for (const node of ctx.anchors.keys())
      strCtx.anchors.add(node.anchor);
    strCtx.inFlow = true;
    strCtx.inStringifyKey = true;
    const strKey = key.toString(strCtx);
    if (!ctx.mapKeyWarned) {
      let jsonStr = JSON.stringify(strKey);
      if (jsonStr.length > 40)
        jsonStr = jsonStr.substring(0, 36) + '..."';
      warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
      ctx.mapKeyWarned = true;
    }
    return strKey;
  }
  return JSON.stringify(jsKey);
}

// node_modules/yaml/browser/dist/nodes/Pair.js
function createPair(key, value, ctx) {
  const k = createNode(key, void 0, ctx);
  const v = createNode(value, void 0, ctx);
  return new Pair(k, v);
}
var Pair = class _Pair {
  constructor(key, value = null) {
    Object.defineProperty(this, NODE_TYPE, { value: PAIR });
    this.key = key;
    this.value = value;
  }
  clone(schema4) {
    let { key, value } = this;
    if (isNode(key))
      key = key.clone(schema4);
    if (isNode(value))
      value = value.clone(schema4);
    return new _Pair(key, value);
  }
  toJSON(_, ctx) {
    const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
    return addPairToJSMap(ctx, pair, this);
  }
  toString(ctx, onComment, onChompKeep) {
    return ctx?.doc ? stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
  }
};

// node_modules/yaml/browser/dist/stringify/stringifyCollection.js
function stringifyCollection(collection, ctx, options) {
  const flow = ctx.inFlow ?? collection.flow;
  const stringify4 = flow ? stringifyFlowCollection : stringifyBlockCollection;
  return stringify4(collection, ctx, options);
}
function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
  const { indent, options: { commentString } } = ctx;
  const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
  let chompKeep = false;
  const lines = [];
  for (let i = 0; i < items.length; ++i) {
    const item2 = items[i];
    let comment2 = null;
    if (isNode(item2)) {
      if (!chompKeep && item2.spaceBefore)
        lines.push("");
      addCommentBefore(ctx, lines, item2.commentBefore, chompKeep);
      if (item2.comment)
        comment2 = item2.comment;
    } else if (isPair(item2)) {
      const ik = isNode(item2.key) ? item2.key : null;
      if (ik) {
        if (!chompKeep && ik.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
      }
    }
    chompKeep = false;
    let str2 = stringify(item2, itemCtx, () => comment2 = null, () => chompKeep = true);
    if (comment2)
      str2 += lineComment(str2, itemIndent, commentString(comment2));
    if (chompKeep && comment2)
      chompKeep = false;
    lines.push(blockItemPrefix + str2);
  }
  let str;
  if (lines.length === 0) {
    str = flowChars.start + flowChars.end;
  } else {
    str = lines[0];
    for (let i = 1; i < lines.length; ++i) {
      const line = lines[i];
      str += line ? `
${indent}${line}` : "\n";
    }
  }
  if (comment) {
    str += "\n" + indentComment(commentString(comment), indent);
    if (onComment)
      onComment();
  } else if (chompKeep && onChompKeep)
    onChompKeep();
  return str;
}
function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
  const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
  itemIndent += indentStep;
  const itemCtx = Object.assign({}, ctx, {
    indent: itemIndent,
    inFlow: true,
    type: null
  });
  let reqNewline = false;
  let linesAtValue = 0;
  const lines = [];
  for (let i = 0; i < items.length; ++i) {
    const item2 = items[i];
    let comment = null;
    if (isNode(item2)) {
      if (item2.spaceBefore)
        lines.push("");
      addCommentBefore(ctx, lines, item2.commentBefore, false);
      if (item2.comment)
        comment = item2.comment;
    } else if (isPair(item2)) {
      const ik = isNode(item2.key) ? item2.key : null;
      if (ik) {
        if (ik.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, ik.commentBefore, false);
        if (ik.comment)
          reqNewline = true;
      }
      const iv = isNode(item2.value) ? item2.value : null;
      if (iv) {
        if (iv.comment)
          comment = iv.comment;
        if (iv.commentBefore)
          reqNewline = true;
      } else if (item2.value == null && ik?.comment) {
        comment = ik.comment;
      }
    }
    if (comment)
      reqNewline = true;
    let str = stringify(item2, itemCtx, () => comment = null);
    reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
    if (i < items.length - 1) {
      str += ",";
    } else if (ctx.options.trailingComma) {
      if (ctx.options.lineWidth > 0) {
        reqNewline || (reqNewline = lines.reduce((sum2, line) => sum2 + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
      }
      if (reqNewline) {
        str += ",";
      }
    }
    if (comment)
      str += lineComment(str, itemIndent, commentString(comment));
    lines.push(str);
    linesAtValue = lines.length;
  }
  const { start: start2, end } = flowChars;
  if (lines.length === 0) {
    return start2 + end;
  } else {
    if (!reqNewline) {
      const len = lines.reduce((sum2, line) => sum2 + line.length + 2, 2);
      reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
    }
    if (reqNewline) {
      let str = start2;
      for (const line of lines)
        str += line ? `
${indentStep}${indent}${line}` : "\n";
      return `${str}
${indent}${end}`;
    } else {
      return `${start2}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
    }
  }
}
function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
  if (comment && chompKeep)
    comment = comment.replace(/^\n+/, "");
  if (comment) {
    const ic = indentComment(commentString(comment), indent);
    lines.push(ic.trimStart());
  }
}

// node_modules/yaml/browser/dist/nodes/YAMLMap.js
function findPair(items, key) {
  const k = isScalar(key) ? key.value : key;
  for (const it of items) {
    if (isPair(it)) {
      if (it.key === key || it.key === k)
        return it;
      if (isScalar(it.key) && it.key.value === k)
        return it;
    }
  }
  return void 0;
}
var YAMLMap = class extends Collection {
  static get tagName() {
    return "tag:yaml.org,2002:map";
  }
  constructor(schema4) {
    super(MAP, schema4);
    this.items = [];
  }
  /**
   * A generic collection parsing method that can be extended
   * to other node classes that inherit from YAMLMap
   */
  static from(schema4, obj, ctx) {
    const { keepUndefined, replacer } = ctx;
    const map2 = new this(schema4);
    const add = (key, value) => {
      if (typeof replacer === "function")
        value = replacer.call(obj, key, value);
      else if (Array.isArray(replacer) && !replacer.includes(key))
        return;
      if (value !== void 0 || keepUndefined)
        map2.items.push(createPair(key, value, ctx));
    };
    if (obj instanceof Map) {
      for (const [key, value] of obj)
        add(key, value);
    } else if (obj && typeof obj === "object") {
      for (const key of Object.keys(obj))
        add(key, obj[key]);
    }
    if (typeof schema4.sortMapEntries === "function") {
      map2.items.sort(schema4.sortMapEntries);
    }
    return map2;
  }
  /**
   * Adds a value to the collection.
   *
   * @param overwrite - If not set `true`, using a key that is already in the
   *   collection will throw. Otherwise, overwrites the previous value.
   */
  add(pair, overwrite) {
    let _pair;
    if (isPair(pair))
      _pair = pair;
    else if (!pair || typeof pair !== "object" || !("key" in pair)) {
      _pair = new Pair(pair, pair?.value);
    } else
      _pair = new Pair(pair.key, pair.value);
    const prev = findPair(this.items, _pair.key);
    const sortEntries = this.schema?.sortMapEntries;
    if (prev) {
      if (!overwrite)
        throw new Error(`Key ${_pair.key} already set`);
      if (isScalar(prev.value) && isScalarValue(_pair.value))
        prev.value.value = _pair.value;
      else
        prev.value = _pair.value;
    } else if (sortEntries) {
      const i = this.items.findIndex((item2) => sortEntries(_pair, item2) < 0);
      if (i === -1)
        this.items.push(_pair);
      else
        this.items.splice(i, 0, _pair);
    } else {
      this.items.push(_pair);
    }
  }
  delete(key) {
    const it = findPair(this.items, key);
    if (!it)
      return false;
    const del = this.items.splice(this.items.indexOf(it), 1);
    return del.length > 0;
  }
  get(key, keepScalar) {
    const it = findPair(this.items, key);
    const node = it?.value;
    return (!keepScalar && isScalar(node) ? node.value : node) ?? void 0;
  }
  has(key) {
    return !!findPair(this.items, key);
  }
  set(key, value) {
    this.add(new Pair(key, value), true);
  }
  /**
   * @param ctx - Conversion context, originally set in Document#toJS()
   * @param {Class} Type - If set, forces the returned collection type
   * @returns Instance of Type, Map, or Object
   */
  toJSON(_, ctx, Type) {
    const map2 = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
    if (ctx?.onCreate)
      ctx.onCreate(map2);
    for (const item2 of this.items)
      addPairToJSMap(ctx, map2, item2);
    return map2;
  }
  toString(ctx, onComment, onChompKeep) {
    if (!ctx)
      return JSON.stringify(this);
    for (const item2 of this.items) {
      if (!isPair(item2))
        throw new Error(`Map items must all be pairs; found ${JSON.stringify(item2)} instead`);
    }
    if (!ctx.allNullValues && this.hasAllNullValues(false))
      ctx = Object.assign({}, ctx, { allNullValues: true });
    return stringifyCollection(this, ctx, {
      blockItemPrefix: "",
      flowChars: { start: "{", end: "}" },
      itemIndent: ctx.indent || "",
      onChompKeep,
      onComment
    });
  }
};

// node_modules/yaml/browser/dist/schema/common/map.js
var map = {
  collection: "map",
  default: true,
  nodeClass: YAMLMap,
  tag: "tag:yaml.org,2002:map",
  resolve(map2, onError) {
    if (!isMap(map2))
      onError("Expected a mapping for this tag");
    return map2;
  },
  createNode: (schema4, obj, ctx) => YAMLMap.from(schema4, obj, ctx)
};

// node_modules/yaml/browser/dist/nodes/YAMLSeq.js
var YAMLSeq = class extends Collection {
  static get tagName() {
    return "tag:yaml.org,2002:seq";
  }
  constructor(schema4) {
    super(SEQ, schema4);
    this.items = [];
  }
  add(value) {
    this.items.push(value);
  }
  /**
   * Removes a value from the collection.
   *
   * `key` must contain a representation of an integer for this to succeed.
   * It may be wrapped in a `Scalar`.
   *
   * @returns `true` if the item was found and removed.
   */
  delete(key) {
    const idx = asItemIndex(key);
    if (typeof idx !== "number")
      return false;
    const del = this.items.splice(idx, 1);
    return del.length > 0;
  }
  get(key, keepScalar) {
    const idx = asItemIndex(key);
    if (typeof idx !== "number")
      return void 0;
    const it = this.items[idx];
    return !keepScalar && isScalar(it) ? it.value : it;
  }
  /**
   * Checks if the collection includes a value with the key `key`.
   *
   * `key` must contain a representation of an integer for this to succeed.
   * It may be wrapped in a `Scalar`.
   */
  has(key) {
    const idx = asItemIndex(key);
    return typeof idx === "number" && idx < this.items.length;
  }
  /**
   * Sets a value in this collection. For `!!set`, `value` needs to be a
   * boolean to add/remove the item from the set.
   *
   * If `key` does not contain a representation of an integer, this will throw.
   * It may be wrapped in a `Scalar`.
   */
  set(key, value) {
    const idx = asItemIndex(key);
    if (typeof idx !== "number")
      throw new Error(`Expected a valid index, not ${key}.`);
    const prev = this.items[idx];
    if (isScalar(prev) && isScalarValue(value))
      prev.value = value;
    else
      this.items[idx] = value;
  }
  toJSON(_, ctx) {
    const seq2 = [];
    if (ctx?.onCreate)
      ctx.onCreate(seq2);
    let i = 0;
    for (const item2 of this.items)
      seq2.push(toJS(item2, String(i++), ctx));
    return seq2;
  }
  toString(ctx, onComment, onChompKeep) {
    if (!ctx)
      return JSON.stringify(this);
    return stringifyCollection(this, ctx, {
      blockItemPrefix: "- ",
      flowChars: { start: "[", end: "]" },
      itemIndent: (ctx.indent || "") + "  ",
      onChompKeep,
      onComment
    });
  }
  static from(schema4, obj, ctx) {
    const { replacer } = ctx;
    const seq2 = new this(schema4);
    if (obj && Symbol.iterator in Object(obj)) {
      let i = 0;
      for (let it of obj) {
        if (typeof replacer === "function") {
          const key = obj instanceof Set ? it : String(i++);
          it = replacer.call(obj, key, it);
        }
        seq2.items.push(createNode(it, void 0, ctx));
      }
    }
    return seq2;
  }
};
function asItemIndex(key) {
  let idx = isScalar(key) ? key.value : key;
  if (idx && typeof idx === "string")
    idx = Number(idx);
  return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
}

// node_modules/yaml/browser/dist/schema/common/seq.js
var seq = {
  collection: "seq",
  default: true,
  nodeClass: YAMLSeq,
  tag: "tag:yaml.org,2002:seq",
  resolve(seq2, onError) {
    if (!isSeq(seq2))
      onError("Expected a sequence for this tag");
    return seq2;
  },
  createNode: (schema4, obj, ctx) => YAMLSeq.from(schema4, obj, ctx)
};

// node_modules/yaml/browser/dist/schema/common/string.js
var string = {
  identify: (value) => typeof value === "string",
  default: true,
  tag: "tag:yaml.org,2002:str",
  resolve: (str) => str,
  stringify(item2, ctx, onComment, onChompKeep) {
    ctx = Object.assign({ actualString: true }, ctx);
    return stringifyString(item2, ctx, onComment, onChompKeep);
  }
};

// node_modules/yaml/browser/dist/schema/common/null.js
var nullTag = {
  identify: (value) => value == null,
  createNode: () => new Scalar(null),
  default: true,
  tag: "tag:yaml.org,2002:null",
  test: /^(?:~|[Nn]ull|NULL)?$/,
  resolve: () => new Scalar(null),
  stringify: ({ source: source2 }, ctx) => typeof source2 === "string" && nullTag.test.test(source2) ? source2 : ctx.options.nullStr
};

// node_modules/yaml/browser/dist/schema/core/bool.js
var boolTag = {
  identify: (value) => typeof value === "boolean",
  default: true,
  tag: "tag:yaml.org,2002:bool",
  test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
  resolve: (str) => new Scalar(str[0] === "t" || str[0] === "T"),
  stringify({ source: source2, value }, ctx) {
    if (source2 && boolTag.test.test(source2)) {
      const sv = source2[0] === "t" || source2[0] === "T";
      if (value === sv)
        return source2;
    }
    return value ? ctx.options.trueStr : ctx.options.falseStr;
  }
};

// node_modules/yaml/browser/dist/stringify/stringifyNumber.js
function stringifyNumber({ format, minFractionDigits, tag, value }) {
  if (typeof value === "bigint")
    return String(value);
  const num = typeof value === "number" ? value : Number(value);
  if (!isFinite(num))
    return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
  let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
  if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
    let i = n.indexOf(".");
    if (i < 0) {
      i = n.length;
      n += ".";
    }
    let d = minFractionDigits - (n.length - i - 1);
    while (d-- > 0)
      n += "0";
  }
  return n;
}

// node_modules/yaml/browser/dist/schema/core/float.js
var floatNaN = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
  resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
  stringify: stringifyNumber
};
var floatExp = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  format: "EXP",
  test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
  resolve: (str) => parseFloat(str),
  stringify(node) {
    const num = Number(node.value);
    return isFinite(num) ? num.toExponential() : stringifyNumber(node);
  }
};
var float = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
  resolve(str) {
    const node = new Scalar(parseFloat(str));
    const dot = str.indexOf(".");
    if (dot !== -1 && str[str.length - 1] === "0")
      node.minFractionDigits = str.length - dot - 1;
    return node;
  },
  stringify: stringifyNumber
};

// node_modules/yaml/browser/dist/schema/core/int.js
var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
function intStringify(node, radix, prefix) {
  const { value } = node;
  if (intIdentify(value) && value >= 0)
    return prefix + value.toString(radix);
  return stringifyNumber(node);
}
var intOct = {
  identify: (value) => intIdentify(value) && value >= 0,
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "OCT",
  test: /^0o[0-7]+$/,
  resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
  stringify: (node) => intStringify(node, 8, "0o")
};
var int = {
  identify: intIdentify,
  default: true,
  tag: "tag:yaml.org,2002:int",
  test: /^[-+]?[0-9]+$/,
  resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
  stringify: stringifyNumber
};
var intHex = {
  identify: (value) => intIdentify(value) && value >= 0,
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "HEX",
  test: /^0x[0-9a-fA-F]+$/,
  resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
  stringify: (node) => intStringify(node, 16, "0x")
};

// node_modules/yaml/browser/dist/schema/core/schema.js
var schema = [
  map,
  seq,
  string,
  nullTag,
  boolTag,
  intOct,
  int,
  intHex,
  floatNaN,
  floatExp,
  float
];

// node_modules/yaml/browser/dist/schema/json/schema.js
function intIdentify2(value) {
  return typeof value === "bigint" || Number.isInteger(value);
}
var stringifyJSON = ({ value }) => JSON.stringify(value);
var jsonScalars = [
  {
    identify: (value) => typeof value === "string",
    default: true,
    tag: "tag:yaml.org,2002:str",
    resolve: (str) => str,
    stringify: stringifyJSON
  },
  {
    identify: (value) => value == null,
    createNode: () => new Scalar(null),
    default: true,
    tag: "tag:yaml.org,2002:null",
    test: /^null$/,
    resolve: () => null,
    stringify: stringifyJSON
  },
  {
    identify: (value) => typeof value === "boolean",
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^true$|^false$/,
    resolve: (str) => str === "true",
    stringify: stringifyJSON
  },
  {
    identify: intIdentify2,
    default: true,
    tag: "tag:yaml.org,2002:int",
    test: /^-?(?:0|[1-9][0-9]*)$/,
    resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
    stringify: ({ value }) => intIdentify2(value) ? value.toString() : JSON.stringify(value)
  },
  {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
    resolve: (str) => parseFloat(str),
    stringify: stringifyJSON
  }
];
var jsonError = {
  default: true,
  tag: "",
  test: /^/,
  resolve(str, onError) {
    onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
    return str;
  }
};
var schema2 = [map, seq].concat(jsonScalars, jsonError);

// node_modules/yaml/browser/dist/schema/yaml-1.1/binary.js
var binary = {
  identify: (value) => value instanceof Uint8Array,
  // Buffer inherits from Uint8Array
  default: false,
  tag: "tag:yaml.org,2002:binary",
  /**
   * Returns a Buffer in node and an Uint8Array in browsers
   *
   * To use the resulting buffer as an image, you'll want to do something like:
   *
   *   const blob = new Blob([buffer], { type: 'image/jpeg' })
   *   document.querySelector('#photo').src = URL.createObjectURL(blob)
   */
  resolve(src, onError) {
    if (typeof atob === "function") {
      const str = atob(src.replace(/[\n\r]/g, ""));
      const buffer = new Uint8Array(str.length);
      for (let i = 0; i < str.length; ++i)
        buffer[i] = str.charCodeAt(i);
      return buffer;
    } else {
      onError("This environment does not support reading binary tags; either Buffer or atob is required");
      return src;
    }
  },
  stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
    if (!value)
      return "";
    const buf = value;
    let str;
    if (typeof btoa === "function") {
      let s = "";
      for (let i = 0; i < buf.length; ++i)
        s += String.fromCharCode(buf[i]);
      str = btoa(s);
    } else {
      throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
    }
    type ?? (type = Scalar.BLOCK_LITERAL);
    if (type !== Scalar.QUOTE_DOUBLE) {
      const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
      const n = Math.ceil(str.length / lineWidth);
      const lines = new Array(n);
      for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
        lines[i] = str.substr(o, lineWidth);
      }
      str = lines.join(type === Scalar.BLOCK_LITERAL ? "\n" : " ");
    }
    return stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
  }
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/pairs.js
function resolvePairs(seq2, onError) {
  if (isSeq(seq2)) {
    for (let i = 0; i < seq2.items.length; ++i) {
      let item2 = seq2.items[i];
      if (isPair(item2))
        continue;
      else if (isMap(item2)) {
        if (item2.items.length > 1)
          onError("Each pair must have its own sequence indicator");
        const pair = item2.items[0] || new Pair(new Scalar(null));
        if (item2.commentBefore)
          pair.key.commentBefore = pair.key.commentBefore ? `${item2.commentBefore}
${pair.key.commentBefore}` : item2.commentBefore;
        if (item2.comment) {
          const cn = pair.value ?? pair.key;
          cn.comment = cn.comment ? `${item2.comment}
${cn.comment}` : item2.comment;
        }
        item2 = pair;
      }
      seq2.items[i] = isPair(item2) ? item2 : new Pair(item2);
    }
  } else
    onError("Expected a sequence for this tag");
  return seq2;
}
function createPairs(schema4, iterable, ctx) {
  const { replacer } = ctx;
  const pairs2 = new YAMLSeq(schema4);
  pairs2.tag = "tag:yaml.org,2002:pairs";
  let i = 0;
  if (iterable && Symbol.iterator in Object(iterable))
    for (let it of iterable) {
      if (typeof replacer === "function")
        it = replacer.call(iterable, String(i++), it);
      let key, value;
      if (Array.isArray(it)) {
        if (it.length === 2) {
          key = it[0];
          value = it[1];
        } else
          throw new TypeError(`Expected [key, value] tuple: ${it}`);
      } else if (it && it instanceof Object) {
        const keys = Object.keys(it);
        if (keys.length === 1) {
          key = keys[0];
          value = it[key];
        } else {
          throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
        }
      } else {
        key = it;
      }
      pairs2.items.push(createPair(key, value, ctx));
    }
  return pairs2;
}
var pairs = {
  collection: "seq",
  default: false,
  tag: "tag:yaml.org,2002:pairs",
  resolve: resolvePairs,
  createNode: createPairs
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/omap.js
var YAMLOMap = class _YAMLOMap extends YAMLSeq {
  constructor() {
    super();
    this.add = YAMLMap.prototype.add.bind(this);
    this.delete = YAMLMap.prototype.delete.bind(this);
    this.get = YAMLMap.prototype.get.bind(this);
    this.has = YAMLMap.prototype.has.bind(this);
    this.set = YAMLMap.prototype.set.bind(this);
    this.tag = _YAMLOMap.tag;
  }
  /**
   * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
   * but TypeScript won't allow widening the signature of a child method.
   */
  toJSON(_, ctx) {
    if (!ctx)
      return super.toJSON(_);
    const map2 = /* @__PURE__ */ new Map();
    if (ctx?.onCreate)
      ctx.onCreate(map2);
    for (const pair of this.items) {
      let key, value;
      if (isPair(pair)) {
        key = toJS(pair.key, "", ctx);
        value = toJS(pair.value, key, ctx);
      } else {
        key = toJS(pair, "", ctx);
      }
      if (map2.has(key))
        throw new Error("Ordered maps must not include duplicate keys");
      map2.set(key, value);
    }
    return map2;
  }
  static from(schema4, iterable, ctx) {
    const pairs2 = createPairs(schema4, iterable, ctx);
    const omap2 = new this();
    omap2.items = pairs2.items;
    return omap2;
  }
};
YAMLOMap.tag = "tag:yaml.org,2002:omap";
var omap = {
  collection: "seq",
  identify: (value) => value instanceof Map,
  nodeClass: YAMLOMap,
  default: false,
  tag: "tag:yaml.org,2002:omap",
  resolve(seq2, onError) {
    const pairs2 = resolvePairs(seq2, onError);
    const seenKeys = [];
    for (const { key } of pairs2.items) {
      if (isScalar(key)) {
        if (seenKeys.includes(key.value)) {
          onError(`Ordered maps must not include duplicate keys: ${key.value}`);
        } else {
          seenKeys.push(key.value);
        }
      }
    }
    return Object.assign(new YAMLOMap(), pairs2);
  },
  createNode: (schema4, iterable, ctx) => YAMLOMap.from(schema4, iterable, ctx)
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/bool.js
function boolStringify({ value, source: source2 }, ctx) {
  const boolObj = value ? trueTag : falseTag;
  if (source2 && boolObj.test.test(source2))
    return source2;
  return value ? ctx.options.trueStr : ctx.options.falseStr;
}
var trueTag = {
  identify: (value) => value === true,
  default: true,
  tag: "tag:yaml.org,2002:bool",
  test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
  resolve: () => new Scalar(true),
  stringify: boolStringify
};
var falseTag = {
  identify: (value) => value === false,
  default: true,
  tag: "tag:yaml.org,2002:bool",
  test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
  resolve: () => new Scalar(false),
  stringify: boolStringify
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/float.js
var floatNaN2 = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
  resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
  stringify: stringifyNumber
};
var floatExp2 = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  format: "EXP",
  test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
  resolve: (str) => parseFloat(str.replace(/_/g, "")),
  stringify(node) {
    const num = Number(node.value);
    return isFinite(num) ? num.toExponential() : stringifyNumber(node);
  }
};
var float2 = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
  resolve(str) {
    const node = new Scalar(parseFloat(str.replace(/_/g, "")));
    const dot = str.indexOf(".");
    if (dot !== -1) {
      const f = str.substring(dot + 1).replace(/_/g, "");
      if (f[f.length - 1] === "0")
        node.minFractionDigits = f.length;
    }
    return node;
  },
  stringify: stringifyNumber
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/int.js
var intIdentify3 = (value) => typeof value === "bigint" || Number.isInteger(value);
function intResolve2(str, offset, radix, { intAsBigInt }) {
  const sign4 = str[0];
  if (sign4 === "-" || sign4 === "+")
    offset += 1;
  str = str.substring(offset).replace(/_/g, "");
  if (intAsBigInt) {
    switch (radix) {
      case 2:
        str = `0b${str}`;
        break;
      case 8:
        str = `0o${str}`;
        break;
      case 16:
        str = `0x${str}`;
        break;
    }
    const n2 = BigInt(str);
    return sign4 === "-" ? BigInt(-1) * n2 : n2;
  }
  const n = parseInt(str, radix);
  return sign4 === "-" ? -1 * n : n;
}
function intStringify2(node, radix, prefix) {
  const { value } = node;
  if (intIdentify3(value)) {
    const str = value.toString(radix);
    return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
  }
  return stringifyNumber(node);
}
var intBin = {
  identify: intIdentify3,
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "BIN",
  test: /^[-+]?0b[0-1_]+$/,
  resolve: (str, _onError, opt) => intResolve2(str, 2, 2, opt),
  stringify: (node) => intStringify2(node, 2, "0b")
};
var intOct2 = {
  identify: intIdentify3,
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "OCT",
  test: /^[-+]?0[0-7_]+$/,
  resolve: (str, _onError, opt) => intResolve2(str, 1, 8, opt),
  stringify: (node) => intStringify2(node, 8, "0")
};
var int2 = {
  identify: intIdentify3,
  default: true,
  tag: "tag:yaml.org,2002:int",
  test: /^[-+]?[0-9][0-9_]*$/,
  resolve: (str, _onError, opt) => intResolve2(str, 0, 10, opt),
  stringify: stringifyNumber
};
var intHex2 = {
  identify: intIdentify3,
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "HEX",
  test: /^[-+]?0x[0-9a-fA-F_]+$/,
  resolve: (str, _onError, opt) => intResolve2(str, 2, 16, opt),
  stringify: (node) => intStringify2(node, 16, "0x")
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/set.js
var YAMLSet = class _YAMLSet extends YAMLMap {
  constructor(schema4) {
    super(schema4);
    this.tag = _YAMLSet.tag;
  }
  add(key) {
    let pair;
    if (isPair(key))
      pair = key;
    else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
      pair = new Pair(key.key, null);
    else
      pair = new Pair(key, null);
    const prev = findPair(this.items, pair.key);
    if (!prev)
      this.items.push(pair);
  }
  /**
   * If `keepPair` is `true`, returns the Pair matching `key`.
   * Otherwise, returns the value of that Pair's key.
   */
  get(key, keepPair) {
    const pair = findPair(this.items, key);
    return !keepPair && isPair(pair) ? isScalar(pair.key) ? pair.key.value : pair.key : pair;
  }
  set(key, value) {
    if (typeof value !== "boolean")
      throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
    const prev = findPair(this.items, key);
    if (prev && !value) {
      this.items.splice(this.items.indexOf(prev), 1);
    } else if (!prev && value) {
      this.items.push(new Pair(key));
    }
  }
  toJSON(_, ctx) {
    return super.toJSON(_, ctx, Set);
  }
  toString(ctx, onComment, onChompKeep) {
    if (!ctx)
      return JSON.stringify(this);
    if (this.hasAllNullValues(true))
      return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
    else
      throw new Error("Set items must all have null values");
  }
  static from(schema4, iterable, ctx) {
    const { replacer } = ctx;
    const set2 = new this(schema4);
    if (iterable && Symbol.iterator in Object(iterable))
      for (let value of iterable) {
        if (typeof replacer === "function")
          value = replacer.call(iterable, value, value);
        set2.items.push(createPair(value, null, ctx));
      }
    return set2;
  }
};
YAMLSet.tag = "tag:yaml.org,2002:set";
var set = {
  collection: "map",
  identify: (value) => value instanceof Set,
  nodeClass: YAMLSet,
  default: false,
  tag: "tag:yaml.org,2002:set",
  createNode: (schema4, iterable, ctx) => YAMLSet.from(schema4, iterable, ctx),
  resolve(map2, onError) {
    if (isMap(map2)) {
      if (map2.hasAllNullValues(true))
        return Object.assign(new YAMLSet(), map2);
      else
        onError("Set items must all have null values");
    } else
      onError("Expected a mapping for this tag");
    return map2;
  }
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/timestamp.js
function parseSexagesimal(str, asBigInt) {
  const sign4 = str[0];
  const parts3 = sign4 === "-" || sign4 === "+" ? str.substring(1) : str;
  const num = (n) => asBigInt ? BigInt(n) : Number(n);
  const res = parts3.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
  return sign4 === "-" ? num(-1) * res : res;
}
function stringifySexagesimal(node) {
  let { value } = node;
  let num = (n) => n;
  if (typeof value === "bigint")
    num = (n) => BigInt(n);
  else if (isNaN(value) || !isFinite(value))
    return stringifyNumber(node);
  let sign4 = "";
  if (value < 0) {
    sign4 = "-";
    value *= num(-1);
  }
  const _60 = num(60);
  const parts3 = [value % _60];
  if (value < 60) {
    parts3.unshift(0);
  } else {
    value = (value - parts3[0]) / _60;
    parts3.unshift(value % _60);
    if (value >= 60) {
      value = (value - parts3[0]) / _60;
      parts3.unshift(value);
    }
  }
  return sign4 + parts3.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
}
var intTime = {
  identify: (value) => typeof value === "bigint" || Number.isInteger(value),
  default: true,
  tag: "tag:yaml.org,2002:int",
  format: "TIME",
  test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
  resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
  stringify: stringifySexagesimal
};
var floatTime = {
  identify: (value) => typeof value === "number",
  default: true,
  tag: "tag:yaml.org,2002:float",
  format: "TIME",
  test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
  resolve: (str) => parseSexagesimal(str, false),
  stringify: stringifySexagesimal
};
var timestamp = {
  identify: (value) => value instanceof Date,
  default: true,
  tag: "tag:yaml.org,2002:timestamp",
  // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
  // may be omitted altogether, resulting in a date format. In such a case, the time part is
  // assumed to be 00:00:00Z (start of day, UTC).
  test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
  resolve(str) {
    const match = str.match(timestamp.test);
    if (!match)
      throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
    const [, year, month, day2, hour, minute, second] = match.map(Number);
    const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
    let date = Date.UTC(year, month - 1, day2, hour || 0, minute || 0, second || 0, millisec);
    const tz = match[8];
    if (tz && tz !== "Z") {
      let d = parseSexagesimal(tz, false);
      if (Math.abs(d) < 30)
        d *= 60;
      date -= 6e4 * d;
    }
    return new Date(date);
  },
  stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
};

// node_modules/yaml/browser/dist/schema/yaml-1.1/schema.js
var schema3 = [
  map,
  seq,
  string,
  nullTag,
  trueTag,
  falseTag,
  intBin,
  intOct2,
  int2,
  intHex2,
  floatNaN2,
  floatExp2,
  float2,
  binary,
  merge,
  omap,
  pairs,
  set,
  intTime,
  floatTime,
  timestamp
];

// node_modules/yaml/browser/dist/schema/tags.js
var schemas = /* @__PURE__ */ new Map([
  ["core", schema],
  ["failsafe", [map, seq, string]],
  ["json", schema2],
  ["yaml11", schema3],
  ["yaml-1.1", schema3]
]);
var tagsByName = {
  binary,
  bool: boolTag,
  float,
  floatExp,
  floatNaN,
  floatTime,
  int,
  intHex,
  intOct,
  intTime,
  map,
  merge,
  null: nullTag,
  omap,
  pairs,
  seq,
  set,
  timestamp
};
var coreKnownTags = {
  "tag:yaml.org,2002:binary": binary,
  "tag:yaml.org,2002:merge": merge,
  "tag:yaml.org,2002:omap": omap,
  "tag:yaml.org,2002:pairs": pairs,
  "tag:yaml.org,2002:set": set,
  "tag:yaml.org,2002:timestamp": timestamp
};
function getTags(customTags, schemaName, addMergeTag) {
  const schemaTags = schemas.get(schemaName);
  if (schemaTags && !customTags) {
    return addMergeTag && !schemaTags.includes(merge) ? schemaTags.concat(merge) : schemaTags.slice();
  }
  let tags = schemaTags;
  if (!tags) {
    if (Array.isArray(customTags))
      tags = [];
    else {
      const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
      throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
    }
  }
  if (Array.isArray(customTags)) {
    for (const tag of customTags)
      tags = tags.concat(tag);
  } else if (typeof customTags === "function") {
    tags = customTags(tags.slice());
  }
  if (addMergeTag)
    tags = tags.concat(merge);
  return tags.reduce((tags2, tag) => {
    const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
    if (!tagObj) {
      const tagName = JSON.stringify(tag);
      const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
      throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
    }
    if (!tags2.includes(tagObj))
      tags2.push(tagObj);
    return tags2;
  }, []);
}

// node_modules/yaml/browser/dist/schema/Schema.js
var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
var Schema = class _Schema {
  constructor({ compat, customTags, merge: merge2, resolveKnownTags, schema: schema4, sortMapEntries, toStringDefaults }) {
    this.compat = Array.isArray(compat) ? getTags(compat, "compat") : compat ? getTags(null, compat) : null;
    this.name = typeof schema4 === "string" && schema4 || "core";
    this.knownTags = resolveKnownTags ? coreKnownTags : {};
    this.tags = getTags(customTags, this.name, merge2);
    this.toStringOptions = toStringDefaults ?? null;
    Object.defineProperty(this, MAP, { value: map });
    Object.defineProperty(this, SCALAR, { value: string });
    Object.defineProperty(this, SEQ, { value: seq });
    this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
  }
  clone() {
    const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
    copy.tags = this.tags.slice();
    return copy;
  }
};

// node_modules/yaml/browser/dist/stringify/stringifyDocument.js
function stringifyDocument(doc, options) {
  const lines = [];
  let hasDirectives = options.directives === true;
  if (options.directives !== false && doc.directives) {
    const dir = doc.directives.toString(doc);
    if (dir) {
      lines.push(dir);
      hasDirectives = true;
    } else if (doc.directives.docStart)
      hasDirectives = true;
  }
  if (hasDirectives)
    lines.push("---");
  const ctx = createStringifyContext(doc, options);
  const { commentString } = ctx.options;
  if (doc.commentBefore) {
    if (lines.length !== 1)
      lines.unshift("");
    const cs = commentString(doc.commentBefore);
    lines.unshift(indentComment(cs, ""));
  }
  let chompKeep = false;
  let contentComment = null;
  if (doc.contents) {
    if (isNode(doc.contents)) {
      if (doc.contents.spaceBefore && hasDirectives)
        lines.push("");
      if (doc.contents.commentBefore) {
        const cs = commentString(doc.contents.commentBefore);
        lines.push(indentComment(cs, ""));
      }
      ctx.forceBlockIndent = !!doc.comment;
      contentComment = doc.contents.comment;
    }
    const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
    let body = stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
    if (contentComment)
      body += lineComment(body, "", commentString(contentComment));
    if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
      lines[lines.length - 1] = `--- ${body}`;
    } else
      lines.push(body);
  } else {
    lines.push(stringify(doc.contents, ctx));
  }
  if (doc.directives?.docEnd) {
    if (doc.comment) {
      const cs = commentString(doc.comment);
      if (cs.includes("\n")) {
        lines.push("...");
        lines.push(indentComment(cs, ""));
      } else {
        lines.push(`... ${cs}`);
      }
    } else {
      lines.push("...");
    }
  } else {
    let dc = doc.comment;
    if (dc && chompKeep)
      dc = dc.replace(/^\n+/, "");
    if (dc) {
      if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
        lines.push("");
      lines.push(indentComment(commentString(dc), ""));
    }
  }
  return lines.join("\n") + "\n";
}

// node_modules/yaml/browser/dist/doc/Document.js
var Document = class _Document {
  constructor(value, replacer, options) {
    this.commentBefore = null;
    this.comment = null;
    this.errors = [];
    this.warnings = [];
    Object.defineProperty(this, NODE_TYPE, { value: DOC });
    let _replacer = null;
    if (typeof replacer === "function" || Array.isArray(replacer)) {
      _replacer = replacer;
    } else if (options === void 0 && replacer) {
      options = replacer;
      replacer = void 0;
    }
    const opt = Object.assign({
      intAsBigInt: false,
      keepSourceTokens: false,
      logLevel: "warn",
      prettyErrors: true,
      strict: true,
      stringKeys: false,
      uniqueKeys: true,
      version: "1.2"
    }, options);
    this.options = opt;
    let { version } = opt;
    if (options?._directives) {
      this.directives = options._directives.atDocument();
      if (this.directives.yaml.explicit)
        version = this.directives.yaml.version;
    } else
      this.directives = new Directives({ version });
    this.setSchema(version, options);
    this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
  }
  /**
   * Create a deep copy of this Document and its contents.
   *
   * Custom Node values that inherit from `Object` still refer to their original instances.
   */
  clone() {
    const copy = Object.create(_Document.prototype, {
      [NODE_TYPE]: { value: DOC }
    });
    copy.commentBefore = this.commentBefore;
    copy.comment = this.comment;
    copy.errors = this.errors.slice();
    copy.warnings = this.warnings.slice();
    copy.options = Object.assign({}, this.options);
    if (this.directives)
      copy.directives = this.directives.clone();
    copy.schema = this.schema.clone();
    copy.contents = isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
    if (this.range)
      copy.range = this.range.slice();
    return copy;
  }
  /** Adds a value to the document. */
  add(value) {
    if (assertCollection(this.contents))
      this.contents.add(value);
  }
  /** Adds a value to the document. */
  addIn(path, value) {
    if (assertCollection(this.contents))
      this.contents.addIn(path, value);
  }
  /**
   * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
   *
   * If `node` already has an anchor, `name` is ignored.
   * Otherwise, the `node.anchor` value will be set to `name`,
   * or if an anchor with that name is already present in the document,
   * `name` will be used as a prefix for a new unique anchor.
   * If `name` is undefined, the generated anchor will use 'a' as a prefix.
   */
  createAlias(node, name) {
    if (!node.anchor) {
      const prev = anchorNames(this);
      node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
      !name || prev.has(name) ? findNewAnchor(name || "a", prev) : name;
    }
    return new Alias(node.anchor);
  }
  createNode(value, replacer, options) {
    let _replacer = void 0;
    if (typeof replacer === "function") {
      value = replacer.call({ "": value }, "", value);
      _replacer = replacer;
    } else if (Array.isArray(replacer)) {
      const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
      const asStr = replacer.filter(keyToStr).map(String);
      if (asStr.length > 0)
        replacer = replacer.concat(asStr);
      _replacer = replacer;
    } else if (options === void 0 && replacer) {
      options = replacer;
      replacer = void 0;
    }
    const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
    const { onAnchor, setAnchors, sourceObjects } = createNodeAnchors(
      this,
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
      anchorPrefix || "a"
    );
    const ctx = {
      aliasDuplicateObjects: aliasDuplicateObjects ?? true,
      keepUndefined: keepUndefined ?? false,
      onAnchor,
      onTagObj,
      replacer: _replacer,
      schema: this.schema,
      sourceObjects
    };
    const node = createNode(value, tag, ctx);
    if (flow && isCollection(node))
      node.flow = true;
    setAnchors();
    return node;
  }
  /**
   * Convert a key and a value into a `Pair` using the current schema,
   * recursively wrapping all values as `Scalar` or `Collection` nodes.
   */
  createPair(key, value, options = {}) {
    const k = this.createNode(key, null, options);
    const v = this.createNode(value, null, options);
    return new Pair(k, v);
  }
  /**
   * Removes a value from the document.
   * @returns `true` if the item was found and removed.
   */
  delete(key) {
    return assertCollection(this.contents) ? this.contents.delete(key) : false;
  }
  /**
   * Removes a value from the document.
   * @returns `true` if the item was found and removed.
   */
  deleteIn(path) {
    if (isEmptyPath(path)) {
      if (this.contents == null)
        return false;
      this.contents = null;
      return true;
    }
    return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
  }
  /**
   * Returns item at `key`, or `undefined` if not found. By default unwraps
   * scalar values from their surrounding node; to disable set `keepScalar` to
   * `true` (collections are always returned intact).
   */
  get(key, keepScalar) {
    return isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
  }
  /**
   * Returns item at `path`, or `undefined` if not found. By default unwraps
   * scalar values from their surrounding node; to disable set `keepScalar` to
   * `true` (collections are always returned intact).
   */
  getIn(path, keepScalar) {
    if (isEmptyPath(path))
      return !keepScalar && isScalar(this.contents) ? this.contents.value : this.contents;
    return isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
  }
  /**
   * Checks if the document includes a value with the key `key`.
   */
  has(key) {
    return isCollection(this.contents) ? this.contents.has(key) : false;
  }
  /**
   * Checks if the document includes a value at `path`.
   */
  hasIn(path) {
    if (isEmptyPath(path))
      return this.contents !== void 0;
    return isCollection(this.contents) ? this.contents.hasIn(path) : false;
  }
  /**
   * Sets a value in this document. For `!!set`, `value` needs to be a
   * boolean to add/remove the item from the set.
   */
  set(key, value) {
    if (this.contents == null) {
      this.contents = collectionFromPath(this.schema, [key], value);
    } else if (assertCollection(this.contents)) {
      this.contents.set(key, value);
    }
  }
  /**
   * Sets a value in this document. For `!!set`, `value` needs to be a
   * boolean to add/remove the item from the set.
   */
  setIn(path, value) {
    if (isEmptyPath(path)) {
      this.contents = value;
    } else if (this.contents == null) {
      this.contents = collectionFromPath(this.schema, Array.from(path), value);
    } else if (assertCollection(this.contents)) {
      this.contents.setIn(path, value);
    }
  }
  /**
   * Change the YAML version and schema used by the document.
   * A `null` version disables support for directives, explicit tags, anchors, and aliases.
   * It also requires the `schema` option to be given as a `Schema` instance value.
   *
   * Overrides all previously set schema options.
   */
  setSchema(version, options = {}) {
    if (typeof version === "number")
      version = String(version);
    let opt;
    switch (version) {
      case "1.1":
        if (this.directives)
          this.directives.yaml.version = "1.1";
        else
          this.directives = new Directives({ version: "1.1" });
        opt = { resolveKnownTags: false, schema: "yaml-1.1" };
        break;
      case "1.2":
      case "next":
        if (this.directives)
          this.directives.yaml.version = version;
        else
          this.directives = new Directives({ version });
        opt = { resolveKnownTags: true, schema: "core" };
        break;
      case null:
        if (this.directives)
          delete this.directives;
        opt = null;
        break;
      default: {
        const sv = JSON.stringify(version);
        throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
      }
    }
    if (options.schema instanceof Object)
      this.schema = options.schema;
    else if (opt)
      this.schema = new Schema(Object.assign(opt, options));
    else
      throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
  }
  // json & jsonArg are only used from toJSON()
  toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
    const ctx = {
      anchors: /* @__PURE__ */ new Map(),
      doc: this,
      keep: !json,
      mapAsMap: mapAsMap === true,
      mapKeyWarned: false,
      maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
    };
    const res = toJS(this.contents, jsonArg ?? "", ctx);
    if (typeof onAnchor === "function")
      for (const { count: count2, res: res2 } of ctx.anchors.values())
        onAnchor(res2, count2);
    return typeof reviver === "function" ? applyReviver(reviver, { "": res }, "", res) : res;
  }
  /**
   * A JSON representation of the document `contents`.
   *
   * @param jsonArg Used by `JSON.stringify` to indicate the array index or
   *   property name.
   */
  toJSON(jsonArg, onAnchor) {
    return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
  }
  /** A YAML representation of the document. */
  toString(options = {}) {
    if (this.errors.length > 0)
      throw new Error("Document with errors cannot be stringified");
    if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
      const s = JSON.stringify(options.indent);
      throw new Error(`"indent" option must be a positive integer, not ${s}`);
    }
    return stringifyDocument(this, options);
  }
};
function assertCollection(contents) {
  if (isCollection(contents))
    return true;
  throw new Error("Expected a YAML collection as document contents");
}

// node_modules/yaml/browser/dist/errors.js
var YAMLError = class extends Error {
  constructor(name, pos, code, message) {
    super();
    this.name = name;
    this.code = code;
    this.message = message;
    this.pos = pos;
  }
};
var YAMLParseError = class extends YAMLError {
  constructor(pos, code, message) {
    super("YAMLParseError", pos, code, message);
  }
};
var YAMLWarning = class extends YAMLError {
  constructor(pos, code, message) {
    super("YAMLWarning", pos, code, message);
  }
};
var prettifyError = (src, lc) => (error) => {
  if (error.pos[0] === -1)
    return;
  error.linePos = error.pos.map((pos) => lc.linePos(pos));
  const { line, col } = error.linePos[0];
  error.message += ` at line ${line}, column ${col}`;
  let ci = col - 1;
  let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
  if (ci >= 60 && lineStr.length > 80) {
    const trimStart = Math.min(ci - 39, lineStr.length - 79);
    lineStr = "…" + lineStr.substring(trimStart);
    ci -= trimStart - 1;
  }
  if (lineStr.length > 80)
    lineStr = lineStr.substring(0, 79) + "…";
  if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
    let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
    if (prev.length > 80)
      prev = prev.substring(0, 79) + "…\n";
    lineStr = prev + lineStr;
  }
  if (/[^ ]/.test(lineStr)) {
    let count2 = 1;
    const end = error.linePos[1];
    if (end?.line === line && end.col > col) {
      count2 = Math.max(1, Math.min(end.col - col, 80 - ci));
    }
    const pointer2 = " ".repeat(ci) + "^".repeat(count2);
    error.message += `:

${lineStr}
${pointer2}
`;
  }
};

// node_modules/yaml/browser/dist/compose/resolve-props.js
function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
  let spaceBefore = false;
  let atNewline = startOnNewline;
  let hasSpace = startOnNewline;
  let comment = "";
  let commentSep = "";
  let hasNewline = false;
  let reqSpace = false;
  let tab = null;
  let anchor = null;
  let tag = null;
  let newlineAfterProp = null;
  let comma = null;
  let found2 = null;
  let start2 = null;
  for (const token of tokens) {
    if (reqSpace) {
      if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
        onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      reqSpace = false;
    }
    if (tab) {
      if (atNewline && token.type !== "comment" && token.type !== "newline") {
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      }
      tab = null;
    }
    switch (token.type) {
      case "space":
        if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
          tab = token;
        }
        hasSpace = true;
        break;
      case "comment": {
        if (!hasSpace)
          onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
        const cb = token.source.substring(1) || " ";
        if (!comment)
          comment = cb;
        else
          comment += commentSep + cb;
        commentSep = "";
        atNewline = false;
        break;
      }
      case "newline":
        if (atNewline) {
          if (comment)
            comment += token.source;
          else if (!found2 || indicator !== "seq-item-ind")
            spaceBefore = true;
        } else
          commentSep += token.source;
        atNewline = true;
        hasNewline = true;
        if (anchor || tag)
          newlineAfterProp = token;
        hasSpace = true;
        break;
      case "anchor":
        if (anchor)
          onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
        if (token.source.endsWith(":"))
          onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
        anchor = token;
        start2 ?? (start2 = token.offset);
        atNewline = false;
        hasSpace = false;
        reqSpace = true;
        break;
      case "tag": {
        if (tag)
          onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
        tag = token;
        start2 ?? (start2 = token.offset);
        atNewline = false;
        hasSpace = false;
        reqSpace = true;
        break;
      }
      case indicator:
        if (anchor || tag)
          onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
        if (found2)
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
        found2 = token;
        atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
        hasSpace = false;
        break;
      case "comma":
        if (flow) {
          if (comma)
            onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
          comma = token;
          atNewline = false;
          hasSpace = false;
          break;
        }
      // else fallthrough
      default:
        onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
        atNewline = false;
        hasSpace = false;
    }
  }
  const last = tokens[tokens.length - 1];
  const end = last ? last.offset + last.source.length : offset;
  if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
    onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
  }
  if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
    onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
  return {
    comma,
    found: found2,
    spaceBefore,
    comment,
    hasNewline,
    anchor,
    tag,
    newlineAfterProp,
    end,
    start: start2 ?? end
  };
}

// node_modules/yaml/browser/dist/compose/util-contains-newline.js
function containsNewline(key) {
  if (!key)
    return null;
  switch (key.type) {
    case "alias":
    case "scalar":
    case "double-quoted-scalar":
    case "single-quoted-scalar":
      if (key.source.includes("\n"))
        return true;
      if (key.end) {
        for (const st of key.end)
          if (st.type === "newline")
            return true;
      }
      return false;
    case "flow-collection":
      for (const it of key.items) {
        for (const st of it.start)
          if (st.type === "newline")
            return true;
        if (it.sep) {
          for (const st of it.sep)
            if (st.type === "newline")
              return true;
        }
        if (containsNewline(it.key) || containsNewline(it.value))
          return true;
      }
      return false;
    default:
      return true;
  }
}

// node_modules/yaml/browser/dist/compose/util-flow-indent-check.js
function flowIndentCheck(indent, fc, onError) {
  if (fc?.type === "flow-collection") {
    const end = fc.end[0];
    if (end.indent === indent && (end.source === "]" || end.source === "}") && containsNewline(fc)) {
      const msg = "Flow end indicator should be more indented than parent";
      onError(end, "BAD_INDENT", msg, true);
    }
  }
}

// node_modules/yaml/browser/dist/compose/util-map-includes.js
function mapIncludes(ctx, items, search) {
  const { uniqueKeys } = ctx.options;
  if (uniqueKeys === false)
    return false;
  const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || isScalar(a) && isScalar(b) && a.value === b.value;
  return items.some((pair) => isEqual(pair.key, search));
}

// node_modules/yaml/browser/dist/compose/resolve-block-map.js
var startColMsg = "All mapping items must start at the same column";
function resolveBlockMap({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, bm, onError, tag) {
  const NodeClass = tag?.nodeClass ?? YAMLMap;
  const map2 = new NodeClass(ctx.schema);
  if (ctx.atRoot)
    ctx.atRoot = false;
  let offset = bm.offset;
  let commentEnd = null;
  for (const collItem of bm.items) {
    const { start: start2, key, sep: sep8, value } = collItem;
    const keyProps = resolveProps(start2, {
      indicator: "explicit-key-ind",
      next: key ?? sep8?.[0],
      offset,
      onError,
      parentIndent: bm.indent,
      startOnNewline: true
    });
    const implicitKey = !keyProps.found;
    if (implicitKey) {
      if (key) {
        if (key.type === "block-seq")
          onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
        else if ("indent" in key && key.indent !== bm.indent)
          onError(offset, "BAD_INDENT", startColMsg);
      }
      if (!keyProps.anchor && !keyProps.tag && !sep8) {
        commentEnd = keyProps.end;
        if (keyProps.comment) {
          if (map2.comment)
            map2.comment += "\n" + keyProps.comment;
          else
            map2.comment = keyProps.comment;
        }
        continue;
      }
      if (keyProps.newlineAfterProp || containsNewline(key)) {
        onError(key ?? start2[start2.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
      }
    } else if (keyProps.found?.indent !== bm.indent) {
      onError(offset, "BAD_INDENT", startColMsg);
    }
    ctx.atKey = true;
    const keyStart = keyProps.end;
    const keyNode = key ? composeNode2(ctx, key, keyProps, onError) : composeEmptyNode2(ctx, keyStart, start2, null, keyProps, onError);
    if (ctx.schema.compat)
      flowIndentCheck(bm.indent, key, onError);
    ctx.atKey = false;
    if (mapIncludes(ctx, map2.items, keyNode))
      onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
    const valueProps = resolveProps(sep8 ?? [], {
      indicator: "map-value-ind",
      next: value,
      offset: keyNode.range[2],
      onError,
      parentIndent: bm.indent,
      startOnNewline: !key || key.type === "block-scalar"
    });
    offset = valueProps.end;
    if (valueProps.found) {
      if (implicitKey) {
        if (value?.type === "block-map" && !valueProps.hasNewline)
          onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
        if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
          onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
      }
      const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : composeEmptyNode2(ctx, offset, sep8, null, valueProps, onError);
      if (ctx.schema.compat)
        flowIndentCheck(bm.indent, value, onError);
      offset = valueNode.range[2];
      const pair = new Pair(keyNode, valueNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      map2.items.push(pair);
    } else {
      if (implicitKey)
        onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
      if (valueProps.comment) {
        if (keyNode.comment)
          keyNode.comment += "\n" + valueProps.comment;
        else
          keyNode.comment = valueProps.comment;
      }
      const pair = new Pair(keyNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      map2.items.push(pair);
    }
  }
  if (commentEnd && commentEnd < offset)
    onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
  map2.range = [bm.offset, offset, commentEnd ?? offset];
  return map2;
}

// node_modules/yaml/browser/dist/compose/resolve-block-seq.js
function resolveBlockSeq({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, bs, onError, tag) {
  const NodeClass = tag?.nodeClass ?? YAMLSeq;
  const seq2 = new NodeClass(ctx.schema);
  if (ctx.atRoot)
    ctx.atRoot = false;
  if (ctx.atKey)
    ctx.atKey = false;
  let offset = bs.offset;
  let commentEnd = null;
  for (const { start: start2, value } of bs.items) {
    const props = resolveProps(start2, {
      indicator: "seq-item-ind",
      next: value,
      offset,
      onError,
      parentIndent: bs.indent,
      startOnNewline: true
    });
    if (!props.found) {
      if (props.anchor || props.tag || value) {
        if (value?.type === "block-seq")
          onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
        else
          onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
      } else {
        commentEnd = props.end;
        if (props.comment)
          seq2.comment = props.comment;
        continue;
      }
    }
    const node = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode2(ctx, props.end, start2, null, props, onError);
    if (ctx.schema.compat)
      flowIndentCheck(bs.indent, value, onError);
    offset = node.range[2];
    seq2.items.push(node);
  }
  seq2.range = [bs.offset, offset, commentEnd ?? offset];
  return seq2;
}

// node_modules/yaml/browser/dist/compose/resolve-end.js
function resolveEnd(end, offset, reqSpace, onError) {
  let comment = "";
  if (end) {
    let hasSpace = false;
    let sep8 = "";
    for (const token of end) {
      const { source: source2, type } = token;
      switch (type) {
        case "space":
          hasSpace = true;
          break;
        case "comment": {
          if (reqSpace && !hasSpace)
            onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
          const cb = source2.substring(1) || " ";
          if (!comment)
            comment = cb;
          else
            comment += sep8 + cb;
          sep8 = "";
          break;
        }
        case "newline":
          if (comment)
            sep8 += source2;
          hasSpace = true;
          break;
        default:
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
      }
      offset += source2.length;
    }
  }
  return { comment, offset };
}

// node_modules/yaml/browser/dist/compose/resolve-flow-collection.js
var blockMsg = "Block collections are not allowed within flow collections";
var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
function resolveFlowCollection({ composeNode: composeNode2, composeEmptyNode: composeEmptyNode2 }, ctx, fc, onError, tag) {
  const isMap3 = fc.start.source === "{";
  const fcName = isMap3 ? "flow map" : "flow sequence";
  const NodeClass = tag?.nodeClass ?? (isMap3 ? YAMLMap : YAMLSeq);
  const coll = new NodeClass(ctx.schema);
  coll.flow = true;
  const atRoot = ctx.atRoot;
  if (atRoot)
    ctx.atRoot = false;
  if (ctx.atKey)
    ctx.atKey = false;
  let offset = fc.offset + fc.start.source.length;
  for (let i = 0; i < fc.items.length; ++i) {
    const collItem = fc.items[i];
    const { start: start2, key, sep: sep8, value } = collItem;
    const props = resolveProps(start2, {
      flow: fcName,
      indicator: "explicit-key-ind",
      next: key ?? sep8?.[0],
      offset,
      onError,
      parentIndent: fc.indent,
      startOnNewline: false
    });
    if (!props.found) {
      if (!props.anchor && !props.tag && !sep8 && !value) {
        if (i === 0 && props.comma)
          onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        else if (i < fc.items.length - 1)
          onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
        if (props.comment) {
          if (coll.comment)
            coll.comment += "\n" + props.comment;
          else
            coll.comment = props.comment;
        }
        offset = props.end;
        continue;
      }
      if (!isMap3 && ctx.options.strict && containsNewline(key))
        onError(
          key,
          // checked by containsNewline()
          "MULTILINE_IMPLICIT_KEY",
          "Implicit keys of flow sequence pairs need to be on a single line"
        );
    }
    if (i === 0) {
      if (props.comma)
        onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
    } else {
      if (!props.comma)
        onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
      if (props.comment) {
        let prevItemComment = "";
        loop: for (const st of start2) {
          switch (st.type) {
            case "comma":
            case "space":
              break;
            case "comment":
              prevItemComment = st.source.substring(1);
              break loop;
            default:
              break loop;
          }
        }
        if (prevItemComment) {
          let prev = coll.items[coll.items.length - 1];
          if (isPair(prev))
            prev = prev.value ?? prev.key;
          if (prev.comment)
            prev.comment += "\n" + prevItemComment;
          else
            prev.comment = prevItemComment;
          props.comment = props.comment.substring(prevItemComment.length + 1);
        }
      }
    }
    if (!isMap3 && !sep8 && !props.found) {
      const valueNode = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode2(ctx, props.end, sep8, null, props, onError);
      coll.items.push(valueNode);
      offset = valueNode.range[2];
      if (isBlock(value))
        onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
    } else {
      ctx.atKey = true;
      const keyStart = props.end;
      const keyNode = key ? composeNode2(ctx, key, props, onError) : composeEmptyNode2(ctx, keyStart, start2, null, props, onError);
      if (isBlock(key))
        onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
      ctx.atKey = false;
      const valueProps = resolveProps(sep8 ?? [], {
        flow: fcName,
        indicator: "map-value-ind",
        next: value,
        offset: keyNode.range[2],
        onError,
        parentIndent: fc.indent,
        startOnNewline: false
      });
      if (valueProps.found) {
        if (!isMap3 && !props.found && ctx.options.strict) {
          if (sep8)
            for (const st of sep8) {
              if (st === valueProps.found)
                break;
              if (st.type === "newline") {
                onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                break;
              }
            }
          if (props.start < valueProps.found.offset - 1024)
            onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
        }
      } else if (value) {
        if ("source" in value && value.source?.[0] === ":")
          onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
        else
          onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
      }
      const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode2(ctx, valueProps.end, sep8, null, valueProps, onError) : null;
      if (valueNode) {
        if (isBlock(value))
          onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
      } else if (valueProps.comment) {
        if (keyNode.comment)
          keyNode.comment += "\n" + valueProps.comment;
        else
          keyNode.comment = valueProps.comment;
      }
      const pair = new Pair(keyNode, valueNode);
      if (ctx.options.keepSourceTokens)
        pair.srcToken = collItem;
      if (isMap3) {
        const map2 = coll;
        if (mapIncludes(ctx, map2.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        map2.items.push(pair);
      } else {
        const map2 = new YAMLMap(ctx.schema);
        map2.flow = true;
        map2.items.push(pair);
        const endRange = (valueNode ?? keyNode).range;
        map2.range = [keyNode.range[0], endRange[1], endRange[2]];
        coll.items.push(map2);
      }
      offset = valueNode ? valueNode.range[2] : valueProps.end;
    }
  }
  const expectedEnd = isMap3 ? "}" : "]";
  const [ce, ...ee] = fc.end;
  let cePos = offset;
  if (ce?.source === expectedEnd)
    cePos = ce.offset + ce.source.length;
  else {
    const name = fcName[0].toUpperCase() + fcName.substring(1);
    const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
    onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
    if (ce && ce.source.length !== 1)
      ee.unshift(ce);
  }
  if (ee.length > 0) {
    const end = resolveEnd(ee, cePos, ctx.options.strict, onError);
    if (end.comment) {
      if (coll.comment)
        coll.comment += "\n" + end.comment;
      else
        coll.comment = end.comment;
    }
    coll.range = [fc.offset, cePos, end.offset];
  } else {
    coll.range = [fc.offset, cePos, cePos];
  }
  return coll;
}

// node_modules/yaml/browser/dist/compose/compose-collection.js
function resolveCollection(CN2, ctx, token, onError, tagName, tag) {
  const coll = token.type === "block-map" ? resolveBlockMap(CN2, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq(CN2, ctx, token, onError, tag) : resolveFlowCollection(CN2, ctx, token, onError, tag);
  const Coll = coll.constructor;
  if (tagName === "!" || tagName === Coll.tagName) {
    coll.tag = Coll.tagName;
    return coll;
  }
  if (tagName)
    coll.tag = tagName;
  return coll;
}
function composeCollection(CN2, ctx, token, props, onError) {
  const tagToken = props.tag;
  const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
  if (token.type === "block-seq") {
    const { anchor, newlineAfterProp: nl } = props;
    const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
    if (lastProp && (!nl || nl.offset < lastProp.offset)) {
      const message = "Missing newline after block sequence props";
      onError(lastProp, "MISSING_CHAR", message);
    }
  }
  const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
  if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.tagName && expType === "seq") {
    return resolveCollection(CN2, ctx, token, onError, tagName);
  }
  let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
  if (!tag) {
    const kt = ctx.schema.knownTags[tagName];
    if (kt?.collection === expType) {
      ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
      tag = kt;
    } else {
      if (kt) {
        onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
      } else {
        onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
      }
      return resolveCollection(CN2, ctx, token, onError, tagName);
    }
  }
  const coll = resolveCollection(CN2, ctx, token, onError, tagName, tag);
  const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
  const node = isNode(res) ? res : new Scalar(res);
  node.range = coll.range;
  node.tag = tagName;
  if (tag?.format)
    node.format = tag.format;
  return node;
}

// node_modules/yaml/browser/dist/compose/resolve-block-scalar.js
function resolveBlockScalar(ctx, scalar, onError) {
  const start2 = scalar.offset;
  const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
  if (!header)
    return { value: "", type: null, comment: "", range: [start2, start2, start2] };
  const type = header.mode === ">" ? Scalar.BLOCK_FOLDED : Scalar.BLOCK_LITERAL;
  const lines = scalar.source ? splitLines(scalar.source) : [];
  let chompStart = lines.length;
  for (let i = lines.length - 1; i >= 0; --i) {
    const content = lines[i][1];
    if (content === "" || content === "\r")
      chompStart = i;
    else
      break;
  }
  if (chompStart === 0) {
    const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
    let end2 = start2 + header.length;
    if (scalar.source)
      end2 += scalar.source.length;
    return { value: value2, type, comment: header.comment, range: [start2, end2, end2] };
  }
  let trimIndent = scalar.indent + header.indent;
  let offset = scalar.offset + header.length;
  let contentStart = 0;
  for (let i = 0; i < chompStart; ++i) {
    const [indent, content] = lines[i];
    if (content === "" || content === "\r") {
      if (header.indent === 0 && indent.length > trimIndent)
        trimIndent = indent.length;
    } else {
      if (indent.length < trimIndent) {
        const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
        onError(offset + indent.length, "MISSING_CHAR", message);
      }
      if (header.indent === 0)
        trimIndent = indent.length;
      contentStart = i;
      if (trimIndent === 0 && !ctx.atRoot) {
        const message = "Block scalar values in collections must be indented";
        onError(offset, "BAD_INDENT", message);
      }
      break;
    }
    offset += indent.length + content.length + 1;
  }
  for (let i = lines.length - 1; i >= chompStart; --i) {
    if (lines[i][0].length > trimIndent)
      chompStart = i + 1;
  }
  let value = "";
  let sep8 = "";
  let prevMoreIndented = false;
  for (let i = 0; i < contentStart; ++i)
    value += lines[i][0].slice(trimIndent) + "\n";
  for (let i = contentStart; i < chompStart; ++i) {
    let [indent, content] = lines[i];
    offset += indent.length + content.length + 1;
    const crlf = content[content.length - 1] === "\r";
    if (crlf)
      content = content.slice(0, -1);
    if (content && indent.length < trimIndent) {
      const src = header.indent ? "explicit indentation indicator" : "first line";
      const message = `Block scalar lines must not be less indented than their ${src}`;
      onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
      indent = "";
    }
    if (type === Scalar.BLOCK_LITERAL) {
      value += sep8 + indent.slice(trimIndent) + content;
      sep8 = "\n";
    } else if (indent.length > trimIndent || content[0] === "	") {
      if (sep8 === " ")
        sep8 = "\n";
      else if (!prevMoreIndented && sep8 === "\n")
        sep8 = "\n\n";
      value += sep8 + indent.slice(trimIndent) + content;
      sep8 = "\n";
      prevMoreIndented = true;
    } else if (content === "") {
      if (sep8 === "\n")
        value += "\n";
      else
        sep8 = "\n";
    } else {
      value += sep8 + content;
      sep8 = " ";
      prevMoreIndented = false;
    }
  }
  switch (header.chomp) {
    case "-":
      break;
    case "+":
      for (let i = chompStart; i < lines.length; ++i)
        value += "\n" + lines[i][0].slice(trimIndent);
      if (value[value.length - 1] !== "\n")
        value += "\n";
      break;
    default:
      value += "\n";
  }
  const end = start2 + header.length + scalar.source.length;
  return { value, type, comment: header.comment, range: [start2, end, end] };
}
function parseBlockScalarHeader({ offset, props }, strict, onError) {
  if (props[0].type !== "block-scalar-header") {
    onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
    return null;
  }
  const { source: source2 } = props[0];
  const mode = source2[0];
  let indent = 0;
  let chomp = "";
  let error = -1;
  for (let i = 1; i < source2.length; ++i) {
    const ch = source2[i];
    if (!chomp && (ch === "-" || ch === "+"))
      chomp = ch;
    else {
      const n = Number(ch);
      if (!indent && n)
        indent = n;
      else if (error === -1)
        error = offset + i;
    }
  }
  if (error !== -1)
    onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source2}`);
  let hasSpace = false;
  let comment = "";
  let length = source2.length;
  for (let i = 1; i < props.length; ++i) {
    const token = props[i];
    switch (token.type) {
      case "space":
        hasSpace = true;
      // fallthrough
      case "newline":
        length += token.source.length;
        break;
      case "comment":
        if (strict && !hasSpace) {
          const message = "Comments must be separated from other tokens by white space characters";
          onError(token, "MISSING_CHAR", message);
        }
        length += token.source.length;
        comment = token.source.substring(1);
        break;
      case "error":
        onError(token, "UNEXPECTED_TOKEN", token.message);
        length += token.source.length;
        break;
      /* istanbul ignore next should not happen */
      default: {
        const message = `Unexpected token in block scalar header: ${token.type}`;
        onError(token, "UNEXPECTED_TOKEN", message);
        const ts = token.source;
        if (ts && typeof ts === "string")
          length += ts.length;
      }
    }
  }
  return { mode, indent, chomp, comment, length };
}
function splitLines(source2) {
  const split2 = source2.split(/\n( *)/);
  const first2 = split2[0];
  const m = first2.match(/^( *)/);
  const line0 = m?.[1] ? [m[1], first2.slice(m[1].length)] : ["", first2];
  const lines = [line0];
  for (let i = 1; i < split2.length; i += 2)
    lines.push([split2[i], split2[i + 1]]);
  return lines;
}

// node_modules/yaml/browser/dist/compose/resolve-flow-scalar.js
function resolveFlowScalar(scalar, strict, onError) {
  const { offset, type, source: source2, end } = scalar;
  let _type;
  let value;
  const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
  switch (type) {
    case "scalar":
      _type = Scalar.PLAIN;
      value = plainValue(source2, _onError);
      break;
    case "single-quoted-scalar":
      _type = Scalar.QUOTE_SINGLE;
      value = singleQuotedValue(source2, _onError);
      break;
    case "double-quoted-scalar":
      _type = Scalar.QUOTE_DOUBLE;
      value = doubleQuotedValue(source2, _onError);
      break;
    /* istanbul ignore next should not happen */
    default:
      onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
      return {
        value: "",
        type: null,
        comment: "",
        range: [offset, offset + source2.length, offset + source2.length]
      };
  }
  const valueEnd = offset + source2.length;
  const re = resolveEnd(end, valueEnd, strict, onError);
  return {
    value,
    type: _type,
    comment: re.comment,
    range: [offset, valueEnd, re.offset]
  };
}
function plainValue(source2, onError) {
  let badChar = "";
  switch (source2[0]) {
    /* istanbul ignore next should not happen */
    case "	":
      badChar = "a tab character";
      break;
    case ",":
      badChar = "flow indicator character ,";
      break;
    case "%":
      badChar = "directive indicator character %";
      break;
    case "|":
    case ">": {
      badChar = `block scalar indicator ${source2[0]}`;
      break;
    }
    case "@":
    case "`": {
      badChar = `reserved character ${source2[0]}`;
      break;
    }
  }
  if (badChar)
    onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
  return unfoldLines(source2);
}
function singleQuotedValue(source2, onError) {
  if (source2[source2.length - 1] !== "'" || source2.length === 1)
    onError(source2.length, "MISSING_CHAR", "Missing closing 'quote");
  return unfoldLines(source2.slice(1, -1)).replace(/''/g, "'");
}
function unfoldLines(source2) {
  const line = /(.*?)\r?\n/sy;
  let match = line.exec(source2);
  if (!match)
    return source2;
  let trimEnd, trimBoth;
  try {
    trimEnd = new RegExp("(?<![ 	])[ 	]+$");
    trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
  } catch {
    trimEnd = /[ \t]+$/;
    trimBoth = /^[ \t]+|[ \t]+$/g;
  }
  let res = match[1].replace(trimEnd, "");
  let sep8 = " ";
  let pos = line.lastIndex;
  while (match = line.exec(source2)) {
    const lm = match[1].replace(trimBoth, "");
    if (lm === "") {
      if (sep8 === "\n")
        res += sep8;
      else
        sep8 = "\n";
    } else {
      res += sep8 + lm;
      sep8 = " ";
    }
    pos = line.lastIndex;
  }
  const last = /[ \t]*(.*)/sy;
  last.lastIndex = pos;
  match = last.exec(source2);
  return res + sep8 + (match?.[1] ?? "");
}
function doubleQuotedValue(source2, onError) {
  let res = "";
  for (let i = 1; i < source2.length - 1; ++i) {
    const ch = source2[i];
    if (ch === "\r" && source2[i + 1] === "\n")
      continue;
    if (ch === "\n") {
      const { fold, offset } = foldNewline(source2, i);
      res += fold;
      i = offset;
    } else if (ch === "\\") {
      let next = source2[++i];
      const cc = escapeCodes[next];
      if (cc)
        res += cc;
      else if (next === "\n") {
        next = source2[i + 1];
        while (next === " " || next === "	")
          next = source2[++i + 1];
      } else if (next === "\r" && source2[i + 1] === "\n") {
        next = source2[++i + 1];
        while (next === " " || next === "	")
          next = source2[++i + 1];
      } else if (next === "x" || next === "u" || next === "U") {
        const length = next === "x" ? 2 : next === "u" ? 4 : 8;
        res += parseCharCode(source2, i + 1, length, onError);
        i += length;
      } else {
        const raw = source2.substr(i - 1, 2);
        onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        res += raw;
      }
    } else if (ch === " " || ch === "	") {
      const wsStart = i;
      let next = source2[i + 1];
      while (next === " " || next === "	")
        next = source2[++i + 1];
      if (next !== "\n" && !(next === "\r" && source2[i + 2] === "\n"))
        res += i > wsStart ? source2.slice(wsStart, i + 1) : ch;
    } else {
      res += ch;
    }
  }
  if (source2[source2.length - 1] !== '"' || source2.length === 1)
    onError(source2.length, "MISSING_CHAR", 'Missing closing "quote');
  return res;
}
function foldNewline(source2, offset) {
  let fold = "";
  let ch = source2[offset + 1];
  while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
    if (ch === "\r" && source2[offset + 2] !== "\n")
      break;
    if (ch === "\n")
      fold += "\n";
    offset += 1;
    ch = source2[offset + 1];
  }
  if (!fold)
    fold = " ";
  return { fold, offset };
}
var escapeCodes = {
  "0": "\0",
  // null character
  a: "\x07",
  // bell character
  b: "\b",
  // backspace
  e: "\x1B",
  // escape character
  f: "\f",
  // form feed
  n: "\n",
  // line feed
  r: "\r",
  // carriage return
  t: "	",
  // horizontal tab
  v: "\v",
  // vertical tab
  N: "",
  // Unicode next line
  _: " ",
  // Unicode non-breaking space
  L: "\u2028",
  // Unicode line separator
  P: "\u2029",
  // Unicode paragraph separator
  " ": " ",
  '"': '"',
  "/": "/",
  "\\": "\\",
  "	": "	"
};
function parseCharCode(source2, offset, length, onError) {
  const cc = source2.substr(offset, length);
  const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
  const code = ok ? parseInt(cc, 16) : NaN;
  try {
    return String.fromCodePoint(code);
  } catch {
    const raw = source2.substr(offset - 2, length + 2);
    onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
    return raw;
  }
}

// node_modules/yaml/browser/dist/compose/compose-scalar.js
function composeScalar(ctx, token, tagToken, onError) {
  const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar(ctx, token, onError) : resolveFlowScalar(token, ctx.options.strict, onError);
  const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
  let tag;
  if (ctx.options.stringKeys && ctx.atKey) {
    tag = ctx.schema[SCALAR];
  } else if (tagName)
    tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
  else if (token.type === "scalar")
    tag = findScalarTagByTest(ctx, value, token, onError);
  else
    tag = ctx.schema[SCALAR];
  let scalar;
  try {
    const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
    scalar = isScalar(res) ? res : new Scalar(res);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
    scalar = new Scalar(value);
  }
  scalar.range = range;
  scalar.source = value;
  if (type)
    scalar.type = type;
  if (tagName)
    scalar.tag = tagName;
  if (tag.format)
    scalar.format = tag.format;
  if (comment)
    scalar.comment = comment;
  return scalar;
}
function findScalarTagByName(schema4, value, tagName, tagToken, onError) {
  if (tagName === "!")
    return schema4[SCALAR];
  const matchWithTest = [];
  for (const tag of schema4.tags) {
    if (!tag.collection && tag.tag === tagName) {
      if (tag.default && tag.test)
        matchWithTest.push(tag);
      else
        return tag;
    }
  }
  for (const tag of matchWithTest)
    if (tag.test?.test(value))
      return tag;
  const kt = schema4.knownTags[tagName];
  if (kt && !kt.collection) {
    schema4.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
    return kt;
  }
  onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
  return schema4[SCALAR];
}
function findScalarTagByTest({ atKey, directives, schema: schema4 }, value, token, onError) {
  const tag = schema4.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema4[SCALAR];
  if (schema4.compat) {
    const compat = schema4.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema4[SCALAR];
    if (tag.tag !== compat.tag) {
      const ts = directives.tagString(tag.tag);
      const cs = directives.tagString(compat.tag);
      const msg = `Value may be parsed as either ${ts} or ${cs}`;
      onError(token, "TAG_RESOLVE_FAILED", msg, true);
    }
  }
  return tag;
}

// node_modules/yaml/browser/dist/compose/util-empty-scalar-position.js
function emptyScalarPosition(offset, before, pos) {
  if (before) {
    pos ?? (pos = before.length);
    for (let i = pos - 1; i >= 0; --i) {
      let st = before[i];
      switch (st.type) {
        case "space":
        case "comment":
        case "newline":
          offset -= st.source.length;
          continue;
      }
      st = before[++i];
      while (st?.type === "space") {
        offset += st.source.length;
        st = before[++i];
      }
      break;
    }
  }
  return offset;
}

// node_modules/yaml/browser/dist/compose/compose-node.js
var CN = { composeNode, composeEmptyNode };
function composeNode(ctx, token, props, onError) {
  const atKey = ctx.atKey;
  const { spaceBefore, comment, anchor, tag } = props;
  let node;
  let isSrcToken = true;
  switch (token.type) {
    case "alias":
      node = composeAlias(ctx, token, onError);
      if (anchor || tag)
        onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
      break;
    case "scalar":
    case "single-quoted-scalar":
    case "double-quoted-scalar":
    case "block-scalar":
      node = composeScalar(ctx, token, tag, onError);
      if (anchor)
        node.anchor = anchor.source.substring(1);
      break;
    case "block-map":
    case "block-seq":
    case "flow-collection":
      try {
        node = composeCollection(CN, ctx, token, props, onError);
        if (anchor)
          node.anchor = anchor.source.substring(1);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        onError(token, "RESOURCE_EXHAUSTION", message);
      }
      break;
    default: {
      const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
      onError(token, "UNEXPECTED_TOKEN", message);
      isSrcToken = false;
    }
  }
  node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
  if (anchor && node.anchor === "")
    onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
  if (atKey && ctx.options.stringKeys && (!isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
    const msg = "With stringKeys, all keys must be strings";
    onError(tag ?? token, "NON_STRING_KEY", msg);
  }
  if (spaceBefore)
    node.spaceBefore = true;
  if (comment) {
    if (token.type === "scalar" && token.source === "")
      node.comment = comment;
    else
      node.commentBefore = comment;
  }
  if (ctx.options.keepSourceTokens && isSrcToken)
    node.srcToken = token;
  return node;
}
function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
  const token = {
    type: "scalar",
    offset: emptyScalarPosition(offset, before, pos),
    indent: -1,
    source: ""
  };
  const node = composeScalar(ctx, token, tag, onError);
  if (anchor) {
    node.anchor = anchor.source.substring(1);
    if (node.anchor === "")
      onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
  }
  if (spaceBefore)
    node.spaceBefore = true;
  if (comment) {
    node.comment = comment;
    node.range[2] = end;
  }
  return node;
}
function composeAlias({ options }, { offset, source: source2, end }, onError) {
  const alias = new Alias(source2.substring(1));
  if (alias.source === "")
    onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
  if (alias.source.endsWith(":"))
    onError(offset + source2.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
  const valueEnd = offset + source2.length;
  const re = resolveEnd(end, valueEnd, options.strict, onError);
  alias.range = [offset, valueEnd, re.offset];
  if (re.comment)
    alias.comment = re.comment;
  return alias;
}

// node_modules/yaml/browser/dist/compose/compose-doc.js
function composeDoc(options, directives, { offset, start: start2, value, end }, onError) {
  const opts = Object.assign({ _directives: directives }, options);
  const doc = new Document(void 0, opts);
  const ctx = {
    atKey: false,
    atRoot: true,
    directives: doc.directives,
    options: doc.options,
    schema: doc.schema
  };
  const props = resolveProps(start2, {
    indicator: "doc-start",
    next: value ?? end?.[0],
    offset,
    onError,
    parentIndent: 0,
    startOnNewline: true
  });
  if (props.found) {
    doc.directives.docStart = true;
    if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
      onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
  }
  doc.contents = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start2, null, props, onError);
  const contentEnd = doc.contents.range[2];
  const re = resolveEnd(end, contentEnd, false, onError);
  if (re.comment)
    doc.comment = re.comment;
  doc.range = [offset, contentEnd, re.offset];
  return doc;
}

// node_modules/yaml/browser/dist/compose/composer.js
function getErrorPos(src) {
  if (typeof src === "number")
    return [src, src + 1];
  if (Array.isArray(src))
    return src.length === 2 ? src : [src[0], src[1]];
  const { offset, source: source2 } = src;
  return [offset, offset + (typeof source2 === "string" ? source2.length : 1)];
}
function parsePrelude(prelude) {
  let comment = "";
  let atComment = false;
  let afterEmptyLine = false;
  for (let i = 0; i < prelude.length; ++i) {
    const source2 = prelude[i];
    switch (source2[0]) {
      case "#":
        comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source2.substring(1) || " ");
        atComment = true;
        afterEmptyLine = false;
        break;
      case "%":
        if (prelude[i + 1]?.[0] !== "#")
          i += 1;
        atComment = false;
        break;
      default:
        if (!atComment)
          afterEmptyLine = true;
        atComment = false;
    }
  }
  return { comment, afterEmptyLine };
}
var Composer = class {
  constructor(options = {}) {
    this.doc = null;
    this.atDirectives = false;
    this.prelude = [];
    this.errors = [];
    this.warnings = [];
    this.onError = (source2, code, message, warning) => {
      const pos = getErrorPos(source2);
      if (warning)
        this.warnings.push(new YAMLWarning(pos, code, message));
      else
        this.errors.push(new YAMLParseError(pos, code, message));
    };
    this.directives = new Directives({ version: options.version || "1.2" });
    this.options = options;
  }
  decorate(doc, afterDoc) {
    const { comment, afterEmptyLine } = parsePrelude(this.prelude);
    if (comment) {
      const dc = doc.contents;
      if (afterDoc) {
        doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
      } else if (afterEmptyLine || doc.directives.docStart || !dc) {
        doc.commentBefore = comment;
      } else if (isCollection(dc) && !dc.flow && dc.items.length > 0) {
        let it = dc.items[0];
        if (isPair(it))
          it = it.key;
        const cb = it.commentBefore;
        it.commentBefore = cb ? `${comment}
${cb}` : comment;
      } else {
        const cb = dc.commentBefore;
        dc.commentBefore = cb ? `${comment}
${cb}` : comment;
      }
    }
    if (afterDoc) {
      for (let i = 0; i < this.errors.length; ++i)
        doc.errors.push(this.errors[i]);
      for (let i = 0; i < this.warnings.length; ++i)
        doc.warnings.push(this.warnings[i]);
    } else {
      doc.errors = this.errors;
      doc.warnings = this.warnings;
    }
    this.prelude = [];
    this.errors = [];
    this.warnings = [];
  }
  /**
   * Current stream status information.
   *
   * Mostly useful at the end of input for an empty stream.
   */
  streamInfo() {
    return {
      comment: parsePrelude(this.prelude).comment,
      directives: this.directives,
      errors: this.errors,
      warnings: this.warnings
    };
  }
  /**
   * Compose tokens into documents.
   *
   * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
   * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
   */
  *compose(tokens, forceDoc = false, endOffset = -1) {
    for (const token of tokens)
      yield* this.next(token);
    yield* this.end(forceDoc, endOffset);
  }
  /** Advance the composer by one CST token. */
  *next(token) {
    switch (token.type) {
      case "directive":
        this.directives.add(token.source, (offset, message, warning) => {
          const pos = getErrorPos(token);
          pos[0] += offset;
          this.onError(pos, "BAD_DIRECTIVE", message, warning);
        });
        this.prelude.push(token.source);
        this.atDirectives = true;
        break;
      case "document": {
        const doc = composeDoc(this.options, this.directives, token, this.onError);
        if (this.atDirectives && !doc.directives.docStart)
          this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
        this.decorate(doc, false);
        if (this.doc)
          yield this.doc;
        this.doc = doc;
        this.atDirectives = false;
        break;
      }
      case "byte-order-mark":
      case "space":
        break;
      case "comment":
      case "newline":
        this.prelude.push(token.source);
        break;
      case "error": {
        const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
        const error = new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
        if (this.atDirectives || !this.doc)
          this.errors.push(error);
        else
          this.doc.errors.push(error);
        break;
      }
      case "doc-end": {
        if (!this.doc) {
          const msg = "Unexpected doc-end without preceding document";
          this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
          break;
        }
        this.doc.directives.docEnd = true;
        const end = resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
        this.decorate(this.doc, true);
        if (end.comment) {
          const dc = this.doc.comment;
          this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
        }
        this.doc.range[2] = end.offset;
        break;
      }
      default:
        this.errors.push(new YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
    }
  }
  /**
   * Call at end of input to yield any remaining document.
   *
   * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
   * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
   */
  *end(forceDoc = false, endOffset = -1) {
    if (this.doc) {
      this.decorate(this.doc, true);
      yield this.doc;
      this.doc = null;
    } else if (forceDoc) {
      const opts = Object.assign({ _directives: this.directives }, this.options);
      const doc = new Document(void 0, opts);
      if (this.atDirectives)
        this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
      doc.range = [0, endOffset, endOffset];
      this.decorate(doc, false);
      yield doc;
    }
  }
};

// node_modules/yaml/browser/dist/parse/cst.js
var cst_exports = {};
__export(cst_exports, {
  BOM: () => BOM,
  DOCUMENT: () => DOCUMENT,
  FLOW_END: () => FLOW_END,
  SCALAR: () => SCALAR2,
  createScalarToken: () => createScalarToken,
  isCollection: () => isCollection2,
  isScalar: () => isScalar2,
  prettyToken: () => prettyToken,
  resolveAsScalar: () => resolveAsScalar,
  setScalarValue: () => setScalarValue,
  stringify: () => stringify2,
  tokenType: () => tokenType,
  visit: () => visit2
});

// node_modules/yaml/browser/dist/parse/cst-scalar.js
function resolveAsScalar(token, strict = true, onError) {
  if (token) {
    const _onError = (pos, code, message) => {
      const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
      if (onError)
        onError(offset, code, message);
      else
        throw new YAMLParseError([offset, offset + 1], code, message);
    };
    switch (token.type) {
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
        return resolveFlowScalar(token, strict, _onError);
      case "block-scalar":
        return resolveBlockScalar({ options: { strict } }, token, _onError);
    }
  }
  return null;
}
function createScalarToken(value, context) {
  const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
  const source2 = stringifyString({ type, value }, {
    implicitKey,
    indent: indent > 0 ? " ".repeat(indent) : "",
    inFlow,
    options: { blockQuote: true, lineWidth: -1 }
  });
  const end = context.end ?? [
    { type: "newline", offset: -1, indent, source: "\n" }
  ];
  switch (source2[0]) {
    case "|":
    case ">": {
      const he = source2.indexOf("\n");
      const head = source2.substring(0, he);
      const body = source2.substring(he + 1) + "\n";
      const props = [
        { type: "block-scalar-header", offset, indent, source: head }
      ];
      if (!addEndtoBlockProps(props, end))
        props.push({ type: "newline", offset: -1, indent, source: "\n" });
      return { type: "block-scalar", offset, indent, props, source: body };
    }
    case '"':
      return { type: "double-quoted-scalar", offset, indent, source: source2, end };
    case "'":
      return { type: "single-quoted-scalar", offset, indent, source: source2, end };
    default:
      return { type: "scalar", offset, indent, source: source2, end };
  }
}
function setScalarValue(token, value, context = {}) {
  let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
  let indent = "indent" in token ? token.indent : null;
  if (afterKey && typeof indent === "number")
    indent += 2;
  if (!type)
    switch (token.type) {
      case "single-quoted-scalar":
        type = "QUOTE_SINGLE";
        break;
      case "double-quoted-scalar":
        type = "QUOTE_DOUBLE";
        break;
      case "block-scalar": {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
        break;
      }
      default:
        type = "PLAIN";
    }
  const source2 = stringifyString({ type, value }, {
    implicitKey: implicitKey || indent === null,
    indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
    inFlow,
    options: { blockQuote: true, lineWidth: -1 }
  });
  switch (source2[0]) {
    case "|":
    case ">":
      setBlockScalarValue(token, source2);
      break;
    case '"':
      setFlowScalarValue(token, source2, "double-quoted-scalar");
      break;
    case "'":
      setFlowScalarValue(token, source2, "single-quoted-scalar");
      break;
    default:
      setFlowScalarValue(token, source2, "scalar");
  }
}
function setBlockScalarValue(token, source2) {
  const he = source2.indexOf("\n");
  const head = source2.substring(0, he);
  const body = source2.substring(he + 1) + "\n";
  if (token.type === "block-scalar") {
    const header = token.props[0];
    if (header.type !== "block-scalar-header")
      throw new Error("Invalid block scalar header");
    header.source = head;
    token.source = body;
  } else {
    const { offset } = token;
    const indent = "indent" in token ? token.indent : -1;
    const props = [
      { type: "block-scalar-header", offset, indent, source: head }
    ];
    if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
      props.push({ type: "newline", offset: -1, indent, source: "\n" });
    for (const key of Object.keys(token))
      if (key !== "type" && key !== "offset")
        delete token[key];
    Object.assign(token, { type: "block-scalar", indent, props, source: body });
  }
}
function addEndtoBlockProps(props, end) {
  if (end)
    for (const st of end)
      switch (st.type) {
        case "space":
        case "comment":
          props.push(st);
          break;
        case "newline":
          props.push(st);
          return true;
      }
  return false;
}
function setFlowScalarValue(token, source2, type) {
  switch (token.type) {
    case "scalar":
    case "double-quoted-scalar":
    case "single-quoted-scalar":
      token.type = type;
      token.source = source2;
      break;
    case "block-scalar": {
      const end = token.props.slice(1);
      let oa = source2.length;
      if (token.props[0].type === "block-scalar-header")
        oa -= token.props[0].source.length;
      for (const tok of end)
        tok.offset += oa;
      delete token.props;
      Object.assign(token, { type, source: source2, end });
      break;
    }
    case "block-map":
    case "block-seq": {
      const offset = token.offset + source2.length;
      const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
      delete token.items;
      Object.assign(token, { type, source: source2, end: [nl] });
      break;
    }
    default: {
      const indent = "indent" in token ? token.indent : -1;
      const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
      for (const key of Object.keys(token))
        if (key !== "type" && key !== "offset")
          delete token[key];
      Object.assign(token, { type, indent, source: source2, end });
    }
  }
}

// node_modules/yaml/browser/dist/parse/cst-stringify.js
var stringify2 = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
function stringifyToken(token) {
  switch (token.type) {
    case "block-scalar": {
      let res = "";
      for (const tok of token.props)
        res += stringifyToken(tok);
      return res + token.source;
    }
    case "block-map":
    case "block-seq": {
      let res = "";
      for (const item2 of token.items)
        res += stringifyItem(item2);
      return res;
    }
    case "flow-collection": {
      let res = token.start.source;
      for (const item2 of token.items)
        res += stringifyItem(item2);
      for (const st of token.end)
        res += st.source;
      return res;
    }
    case "document": {
      let res = stringifyItem(token);
      if (token.end)
        for (const st of token.end)
          res += st.source;
      return res;
    }
    default: {
      let res = token.source;
      if ("end" in token && token.end)
        for (const st of token.end)
          res += st.source;
      return res;
    }
  }
}
function stringifyItem({ start: start2, key, sep: sep8, value }) {
  let res = "";
  for (const st of start2)
    res += st.source;
  if (key)
    res += stringifyToken(key);
  if (sep8)
    for (const st of sep8)
      res += st.source;
  if (value)
    res += stringifyToken(value);
  return res;
}

// node_modules/yaml/browser/dist/parse/cst-visit.js
var BREAK2 = /* @__PURE__ */ Symbol("break visit");
var SKIP2 = /* @__PURE__ */ Symbol("skip children");
var REMOVE2 = /* @__PURE__ */ Symbol("remove item");
function visit2(cst, visitor) {
  if ("type" in cst && cst.type === "document")
    cst = { start: cst.start, value: cst.value };
  _visit(Object.freeze([]), cst, visitor);
}
visit2.BREAK = BREAK2;
visit2.SKIP = SKIP2;
visit2.REMOVE = REMOVE2;
visit2.itemAtPath = (cst, path) => {
  let item2 = cst;
  for (const [field, index] of path) {
    const tok = item2?.[field];
    if (tok && "items" in tok) {
      item2 = tok.items[index];
    } else
      return void 0;
  }
  return item2;
};
visit2.parentCollection = (cst, path) => {
  const parent = visit2.itemAtPath(cst, path.slice(0, -1));
  const field = path[path.length - 1][0];
  const coll = parent?.[field];
  if (coll && "items" in coll)
    return coll;
  throw new Error("Parent collection not found");
};
function _visit(path, item2, visitor) {
  let ctrl = visitor(item2, path);
  if (typeof ctrl === "symbol")
    return ctrl;
  for (const field of ["key", "value"]) {
    const token = item2[field];
    if (token && "items" in token) {
      for (let i = 0; i < token.items.length; ++i) {
        const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
        if (typeof ci === "number")
          i = ci - 1;
        else if (ci === BREAK2)
          return BREAK2;
        else if (ci === REMOVE2) {
          token.items.splice(i, 1);
          i -= 1;
        }
      }
      if (typeof ctrl === "function" && field === "key")
        ctrl = ctrl(item2, path);
    }
  }
  return typeof ctrl === "function" ? ctrl(item2, path) : ctrl;
}

// node_modules/yaml/browser/dist/parse/cst.js
var BOM = "\uFEFF";
var DOCUMENT = "";
var FLOW_END = "";
var SCALAR2 = "";
var isCollection2 = (token) => !!token && "items" in token;
var isScalar2 = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
function prettyToken(token) {
  switch (token) {
    case BOM:
      return "<BOM>";
    case DOCUMENT:
      return "<DOC>";
    case FLOW_END:
      return "<FLOW_END>";
    case SCALAR2:
      return "<SCALAR>";
    default:
      return JSON.stringify(token);
  }
}
function tokenType(source2) {
  switch (source2) {
    case BOM:
      return "byte-order-mark";
    case DOCUMENT:
      return "doc-mode";
    case FLOW_END:
      return "flow-error-end";
    case SCALAR2:
      return "scalar";
    case "---":
      return "doc-start";
    case "...":
      return "doc-end";
    case "":
    case "\n":
    case "\r\n":
      return "newline";
    case "-":
      return "seq-item-ind";
    case "?":
      return "explicit-key-ind";
    case ":":
      return "map-value-ind";
    case "{":
      return "flow-map-start";
    case "}":
      return "flow-map-end";
    case "[":
      return "flow-seq-start";
    case "]":
      return "flow-seq-end";
    case ",":
      return "comma";
  }
  switch (source2[0]) {
    case " ":
    case "	":
      return "space";
    case "#":
      return "comment";
    case "%":
      return "directive-line";
    case "*":
      return "alias";
    case "&":
      return "anchor";
    case "!":
      return "tag";
    case "'":
      return "single-quoted-scalar";
    case '"':
      return "double-quoted-scalar";
    case "|":
    case ">":
      return "block-scalar-header";
  }
  return null;
}

// node_modules/yaml/browser/dist/parse/lexer.js
function isEmpty(ch) {
  switch (ch) {
    case void 0:
    case " ":
    case "\n":
    case "\r":
    case "	":
      return true;
    default:
      return false;
  }
}
var hexDigits = new Set("0123456789ABCDEFabcdef");
var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
var flowIndicatorChars = new Set(",[]{}");
var invalidAnchorChars = new Set(" ,[]{}\n\r	");
var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
var Lexer = class {
  constructor() {
    this.atEnd = false;
    this.blockScalarIndent = -1;
    this.blockScalarKeep = false;
    this.buffer = "";
    this.flowKey = false;
    this.flowLevel = 0;
    this.indentNext = 0;
    this.indentValue = 0;
    this.lineEndPos = null;
    this.next = null;
    this.pos = 0;
  }
  /**
   * Generate YAML tokens from the `source` string. If `incomplete`,
   * a part of the last line may be left as a buffer for the next call.
   *
   * @returns A generator of lexical tokens
   */
  *lex(source2, incomplete = false) {
    if (source2) {
      if (typeof source2 !== "string")
        throw TypeError("source is not a string");
      this.buffer = this.buffer ? this.buffer + source2 : source2;
      this.lineEndPos = null;
    }
    this.atEnd = !incomplete;
    let next = this.next ?? "stream";
    while (next && (incomplete || this.hasChars(1)))
      next = yield* this.parseNext(next);
  }
  atLineEnd() {
    let i = this.pos;
    let ch = this.buffer[i];
    while (ch === " " || ch === "	")
      ch = this.buffer[++i];
    if (!ch || ch === "#" || ch === "\n")
      return true;
    if (ch === "\r")
      return this.buffer[i + 1] === "\n";
    return false;
  }
  charAt(n) {
    return this.buffer[this.pos + n];
  }
  continueScalar(offset) {
    let ch = this.buffer[offset];
    if (this.indentNext > 0) {
      let indent = 0;
      while (ch === " ")
        ch = this.buffer[++indent + offset];
      if (ch === "\r") {
        const next = this.buffer[indent + offset + 1];
        if (next === "\n" || !next && !this.atEnd)
          return offset + indent + 1;
      }
      return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
    }
    if (ch === "-" || ch === ".") {
      const dt = this.buffer.substr(offset, 3);
      if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
        return -1;
    }
    return offset;
  }
  getLine() {
    let end = this.lineEndPos;
    if (typeof end !== "number" || end !== -1 && end < this.pos) {
      end = this.buffer.indexOf("\n", this.pos);
      this.lineEndPos = end;
    }
    if (end === -1)
      return this.atEnd ? this.buffer.substring(this.pos) : null;
    if (this.buffer[end - 1] === "\r")
      end -= 1;
    return this.buffer.substring(this.pos, end);
  }
  hasChars(n) {
    return this.pos + n <= this.buffer.length;
  }
  setNext(state) {
    this.buffer = this.buffer.substring(this.pos);
    this.pos = 0;
    this.lineEndPos = null;
    this.next = state;
    return null;
  }
  peek(n) {
    return this.buffer.substr(this.pos, n);
  }
  *parseNext(next) {
    switch (next) {
      case "stream":
        return yield* this.parseStream();
      case "line-start":
        return yield* this.parseLineStart();
      case "block-start":
        return yield* this.parseBlockStart();
      case "doc":
        return yield* this.parseDocument();
      case "flow":
        return yield* this.parseFlowCollection();
      case "quoted-scalar":
        return yield* this.parseQuotedScalar();
      case "block-scalar":
        return yield* this.parseBlockScalar();
      case "plain-scalar":
        return yield* this.parsePlainScalar();
    }
  }
  *parseStream() {
    let line = this.getLine();
    if (line === null)
      return this.setNext("stream");
    if (line[0] === BOM) {
      yield* this.pushCount(1);
      line = line.substring(1);
    }
    if (line[0] === "%") {
      let dirEnd = line.length;
      let cs = line.indexOf("#");
      while (cs !== -1) {
        const ch = line[cs - 1];
        if (ch === " " || ch === "	") {
          dirEnd = cs - 1;
          break;
        } else {
          cs = line.indexOf("#", cs + 1);
        }
      }
      while (true) {
        const ch = line[dirEnd - 1];
        if (ch === " " || ch === "	")
          dirEnd -= 1;
        else
          break;
      }
      const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
      yield* this.pushCount(line.length - n);
      this.pushNewline();
      return "stream";
    }
    if (this.atLineEnd()) {
      const sp = yield* this.pushSpaces(true);
      yield* this.pushCount(line.length - sp);
      yield* this.pushNewline();
      return "stream";
    }
    yield DOCUMENT;
    return yield* this.parseLineStart();
  }
  *parseLineStart() {
    const ch = this.charAt(0);
    if (!ch && !this.atEnd)
      return this.setNext("line-start");
    if (ch === "-" || ch === ".") {
      if (!this.atEnd && !this.hasChars(4))
        return this.setNext("line-start");
      const s = this.peek(3);
      if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
        yield* this.pushCount(3);
        this.indentValue = 0;
        this.indentNext = 0;
        return s === "---" ? "doc" : "stream";
      }
    }
    this.indentValue = yield* this.pushSpaces(false);
    if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
      this.indentNext = this.indentValue;
    return yield* this.parseBlockStart();
  }
  *parseBlockStart() {
    const [ch0, ch1] = this.peek(2);
    if (!ch1 && !this.atEnd)
      return this.setNext("block-start");
    if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
      const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
      this.indentNext = this.indentValue + 1;
      this.indentValue += n;
      return "block-start";
    }
    return "doc";
  }
  *parseDocument() {
    yield* this.pushSpaces(true);
    const line = this.getLine();
    if (line === null)
      return this.setNext("doc");
    let n = yield* this.pushIndicators();
    switch (line[n]) {
      case "#":
        yield* this.pushCount(line.length - n);
      // fallthrough
      case void 0:
        yield* this.pushNewline();
        return yield* this.parseLineStart();
      case "{":
      case "[":
        yield* this.pushCount(1);
        this.flowKey = false;
        this.flowLevel = 1;
        return "flow";
      case "}":
      case "]":
        yield* this.pushCount(1);
        return "doc";
      case "*":
        yield* this.pushUntil(isNotAnchorChar);
        return "doc";
      case '"':
      case "'":
        return yield* this.parseQuotedScalar();
      case "|":
      case ">":
        n += yield* this.parseBlockScalarHeader();
        n += yield* this.pushSpaces(true);
        yield* this.pushCount(line.length - n);
        yield* this.pushNewline();
        return yield* this.parseBlockScalar();
      default:
        return yield* this.parsePlainScalar();
    }
  }
  *parseFlowCollection() {
    let nl, sp;
    let indent = -1;
    do {
      nl = yield* this.pushNewline();
      if (nl > 0) {
        sp = yield* this.pushSpaces(false);
        this.indentValue = indent = sp;
      } else {
        sp = 0;
      }
      sp += yield* this.pushSpaces(true);
    } while (nl + sp > 0);
    const line = this.getLine();
    if (line === null)
      return this.setNext("flow");
    if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
      const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
      if (!atFlowEndMarker) {
        this.flowLevel = 0;
        yield FLOW_END;
        return yield* this.parseLineStart();
      }
    }
    let n = 0;
    while (line[n] === ",") {
      n += yield* this.pushCount(1);
      n += yield* this.pushSpaces(true);
      this.flowKey = false;
    }
    n += yield* this.pushIndicators();
    switch (line[n]) {
      case void 0:
        return "flow";
      case "#":
        yield* this.pushCount(line.length - n);
        return "flow";
      case "{":
      case "[":
        yield* this.pushCount(1);
        this.flowKey = false;
        this.flowLevel += 1;
        return "flow";
      case "}":
      case "]":
        yield* this.pushCount(1);
        this.flowKey = true;
        this.flowLevel -= 1;
        return this.flowLevel ? "flow" : "doc";
      case "*":
        yield* this.pushUntil(isNotAnchorChar);
        return "flow";
      case '"':
      case "'":
        this.flowKey = true;
        return yield* this.parseQuotedScalar();
      case ":": {
        const next = this.charAt(1);
        if (this.flowKey || isEmpty(next) || next === ",") {
          this.flowKey = false;
          yield* this.pushCount(1);
          yield* this.pushSpaces(true);
          return "flow";
        }
      }
      // fallthrough
      default:
        this.flowKey = false;
        return yield* this.parsePlainScalar();
    }
  }
  *parseQuotedScalar() {
    const quote = this.charAt(0);
    let end = this.buffer.indexOf(quote, this.pos + 1);
    if (quote === "'") {
      while (end !== -1 && this.buffer[end + 1] === "'")
        end = this.buffer.indexOf("'", end + 2);
    } else {
      while (end !== -1) {
        let n = 0;
        while (this.buffer[end - 1 - n] === "\\")
          n += 1;
        if (n % 2 === 0)
          break;
        end = this.buffer.indexOf('"', end + 1);
      }
    }
    const qb = this.buffer.substring(0, end);
    let nl = qb.indexOf("\n", this.pos);
    if (nl !== -1) {
      while (nl !== -1) {
        const cs = this.continueScalar(nl + 1);
        if (cs === -1)
          break;
        nl = qb.indexOf("\n", cs);
      }
      if (nl !== -1) {
        end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
      }
    }
    if (end === -1) {
      if (!this.atEnd)
        return this.setNext("quoted-scalar");
      end = this.buffer.length;
    }
    yield* this.pushToIndex(end + 1, false);
    return this.flowLevel ? "flow" : "doc";
  }
  *parseBlockScalarHeader() {
    this.blockScalarIndent = -1;
    this.blockScalarKeep = false;
    let i = this.pos;
    while (true) {
      const ch = this.buffer[++i];
      if (ch === "+")
        this.blockScalarKeep = true;
      else if (ch > "0" && ch <= "9")
        this.blockScalarIndent = Number(ch) - 1;
      else if (ch !== "-")
        break;
    }
    return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
  }
  *parseBlockScalar() {
    let nl = this.pos - 1;
    let indent = 0;
    let ch;
    loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
      switch (ch) {
        case " ":
          indent += 1;
          break;
        case "\n":
          nl = i2;
          indent = 0;
          break;
        case "\r": {
          const next = this.buffer[i2 + 1];
          if (!next && !this.atEnd)
            return this.setNext("block-scalar");
          if (next === "\n")
            break;
        }
        // fallthrough
        default:
          break loop;
      }
    }
    if (!ch && !this.atEnd)
      return this.setNext("block-scalar");
    if (indent >= this.indentNext) {
      if (this.blockScalarIndent === -1)
        this.indentNext = indent;
      else {
        this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
      }
      do {
        const cs = this.continueScalar(nl + 1);
        if (cs === -1)
          break;
        nl = this.buffer.indexOf("\n", cs);
      } while (nl !== -1);
      if (nl === -1) {
        if (!this.atEnd)
          return this.setNext("block-scalar");
        nl = this.buffer.length;
      }
    }
    let i = nl + 1;
    ch = this.buffer[i];
    while (ch === " ")
      ch = this.buffer[++i];
    if (ch === "	") {
      while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
        ch = this.buffer[++i];
      nl = i - 1;
    } else if (!this.blockScalarKeep) {
      do {
        let i2 = nl - 1;
        let ch2 = this.buffer[i2];
        if (ch2 === "\r")
          ch2 = this.buffer[--i2];
        const lastChar = i2;
        while (ch2 === " ")
          ch2 = this.buffer[--i2];
        if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
          nl = i2;
        else
          break;
      } while (true);
    }
    yield SCALAR2;
    yield* this.pushToIndex(nl + 1, true);
    return yield* this.parseLineStart();
  }
  *parsePlainScalar() {
    const inFlow = this.flowLevel > 0;
    let end = this.pos - 1;
    let i = this.pos - 1;
    let ch;
    while (ch = this.buffer[++i]) {
      if (ch === ":") {
        const next = this.buffer[i + 1];
        if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
          break;
        end = i;
      } else if (isEmpty(ch)) {
        let next = this.buffer[i + 1];
        if (ch === "\r") {
          if (next === "\n") {
            i += 1;
            ch = "\n";
            next = this.buffer[i + 1];
          } else
            end = i;
        }
        if (next === "#" || inFlow && flowIndicatorChars.has(next))
          break;
        if (ch === "\n") {
          const cs = this.continueScalar(i + 1);
          if (cs === -1)
            break;
          i = Math.max(i, cs - 2);
        }
      } else {
        if (inFlow && flowIndicatorChars.has(ch))
          break;
        end = i;
      }
    }
    if (!ch && !this.atEnd)
      return this.setNext("plain-scalar");
    yield SCALAR2;
    yield* this.pushToIndex(end + 1, true);
    return inFlow ? "flow" : "doc";
  }
  *pushCount(n) {
    if (n > 0) {
      yield this.buffer.substr(this.pos, n);
      this.pos += n;
      return n;
    }
    return 0;
  }
  *pushToIndex(i, allowEmpty) {
    const s = this.buffer.slice(this.pos, i);
    if (s) {
      yield s;
      this.pos += s.length;
      return s.length;
    } else if (allowEmpty)
      yield "";
    return 0;
  }
  *pushIndicators() {
    let n = 0;
    loop: while (true) {
      switch (this.charAt(0)) {
        case "!":
          n += yield* this.pushTag();
          n += yield* this.pushSpaces(true);
          continue loop;
        case "&":
          n += yield* this.pushUntil(isNotAnchorChar);
          n += yield* this.pushSpaces(true);
          continue loop;
        case "-":
        // this is an error
        case "?":
        // this is an error outside flow collections
        case ":": {
          const inFlow = this.flowLevel > 0;
          const ch1 = this.charAt(1);
          if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
            if (!inFlow)
              this.indentNext = this.indentValue + 1;
            else if (this.flowKey)
              this.flowKey = false;
            n += yield* this.pushCount(1);
            n += yield* this.pushSpaces(true);
            continue loop;
          }
        }
      }
      break loop;
    }
    return n;
  }
  *pushTag() {
    if (this.charAt(1) === "<") {
      let i = this.pos + 2;
      let ch = this.buffer[i];
      while (!isEmpty(ch) && ch !== ">")
        ch = this.buffer[++i];
      return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
    } else {
      let i = this.pos + 1;
      let ch = this.buffer[i];
      while (ch) {
        if (tagChars.has(ch))
          ch = this.buffer[++i];
        else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
          ch = this.buffer[i += 3];
        } else
          break;
      }
      return yield* this.pushToIndex(i, false);
    }
  }
  *pushNewline() {
    const ch = this.buffer[this.pos];
    if (ch === "\n")
      return yield* this.pushCount(1);
    else if (ch === "\r" && this.charAt(1) === "\n")
      return yield* this.pushCount(2);
    else
      return 0;
  }
  *pushSpaces(allowTabs) {
    let i = this.pos - 1;
    let ch;
    do {
      ch = this.buffer[++i];
    } while (ch === " " || allowTabs && ch === "	");
    const n = i - this.pos;
    if (n > 0) {
      yield this.buffer.substr(this.pos, n);
      this.pos = i;
    }
    return n;
  }
  *pushUntil(test) {
    let i = this.pos;
    let ch = this.buffer[i];
    while (!test(ch))
      ch = this.buffer[++i];
    return yield* this.pushToIndex(i, false);
  }
};

// node_modules/yaml/browser/dist/parse/line-counter.js
var LineCounter = class {
  constructor() {
    this.lineStarts = [];
    this.addNewLine = (offset) => this.lineStarts.push(offset);
    this.linePos = (offset) => {
      let low = 0;
      let high = this.lineStarts.length;
      while (low < high) {
        const mid = low + high >> 1;
        if (this.lineStarts[mid] < offset)
          low = mid + 1;
        else
          high = mid;
      }
      if (this.lineStarts[low] === offset)
        return { line: low + 1, col: 1 };
      if (low === 0)
        return { line: 0, col: offset };
      const start2 = this.lineStarts[low - 1];
      return { line: low, col: offset - start2 + 1 };
    };
  }
};

// node_modules/yaml/browser/dist/parse/parser.js
function includesToken(list3, type) {
  for (let i = 0; i < list3.length; ++i)
    if (list3[i].type === type)
      return true;
  return false;
}
function findNonEmptyIndex(list3) {
  for (let i = 0; i < list3.length; ++i) {
    switch (list3[i].type) {
      case "space":
      case "comment":
      case "newline":
        break;
      default:
        return i;
    }
  }
  return -1;
}
function isFlowToken(token) {
  switch (token?.type) {
    case "alias":
    case "scalar":
    case "single-quoted-scalar":
    case "double-quoted-scalar":
    case "flow-collection":
      return true;
    default:
      return false;
  }
}
function getPrevProps(parent) {
  switch (parent.type) {
    case "document":
      return parent.start;
    case "block-map": {
      const it = parent.items[parent.items.length - 1];
      return it.sep ?? it.start;
    }
    case "block-seq":
      return parent.items[parent.items.length - 1].start;
    /* istanbul ignore next should not happen */
    default:
      return [];
  }
}
function getFirstKeyStartProps(prev) {
  if (prev.length === 0)
    return [];
  let i = prev.length;
  loop: while (--i >= 0) {
    switch (prev[i].type) {
      case "doc-start":
      case "explicit-key-ind":
      case "map-value-ind":
      case "seq-item-ind":
      case "newline":
        break loop;
    }
  }
  while (prev[++i]?.type === "space") {
  }
  return prev.splice(i, prev.length);
}
function arrayPushArray(target, source2) {
  if (source2.length < 1e5)
    Array.prototype.push.apply(target, source2);
  else
    for (let i = 0; i < source2.length; ++i)
      target.push(source2[i]);
}
function fixFlowSeqItems(fc) {
  if (fc.start.type === "flow-seq-start") {
    for (const it of fc.items) {
      if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
        if (it.key)
          it.value = it.key;
        delete it.key;
        if (isFlowToken(it.value)) {
          if (it.value.end)
            arrayPushArray(it.value.end, it.sep);
          else
            it.value.end = it.sep;
        } else
          arrayPushArray(it.start, it.sep);
        delete it.sep;
      }
    }
  }
}
var Parser = class {
  /**
   * @param onNewLine - If defined, called separately with the start position of
   *   each new line (in `parse()`, including the start of input).
   */
  constructor(onNewLine) {
    this.atNewLine = true;
    this.atScalar = false;
    this.indent = 0;
    this.offset = 0;
    this.onKeyLine = false;
    this.stack = [];
    this.source = "";
    this.type = "";
    this.lexer = new Lexer();
    this.onNewLine = onNewLine;
  }
  /**
   * Parse `source` as a YAML stream.
   * If `incomplete`, a part of the last line may be left as a buffer for the next call.
   *
   * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
   *
   * @returns A generator of tokens representing each directive, document, and other structure.
   */
  *parse(source2, incomplete = false) {
    if (this.onNewLine && this.offset === 0)
      this.onNewLine(0);
    for (const lexeme of this.lexer.lex(source2, incomplete))
      yield* this.next(lexeme);
    if (!incomplete)
      yield* this.end();
  }
  /**
   * Advance the parser by the `source` of one lexical token.
   */
  *next(source2) {
    this.source = source2;
    if (this.atScalar) {
      this.atScalar = false;
      yield* this.step();
      this.offset += source2.length;
      return;
    }
    const type = tokenType(source2);
    if (!type) {
      const message = `Not a YAML token: ${source2}`;
      yield* this.pop({ type: "error", offset: this.offset, message, source: source2 });
      this.offset += source2.length;
    } else if (type === "scalar") {
      this.atNewLine = false;
      this.atScalar = true;
      this.type = "scalar";
    } else {
      this.type = type;
      yield* this.step();
      switch (type) {
        case "newline":
          this.atNewLine = true;
          this.indent = 0;
          if (this.onNewLine)
            this.onNewLine(this.offset + source2.length);
          break;
        case "space":
          if (this.atNewLine && source2[0] === " ")
            this.indent += source2.length;
          break;
        case "explicit-key-ind":
        case "map-value-ind":
        case "seq-item-ind":
          if (this.atNewLine)
            this.indent += source2.length;
          break;
        case "doc-mode":
        case "flow-error-end":
          return;
        default:
          this.atNewLine = false;
      }
      this.offset += source2.length;
    }
  }
  /** Call at end of input to push out any remaining constructions */
  *end() {
    while (this.stack.length > 0)
      yield* this.pop();
  }
  get sourceToken() {
    const st = {
      type: this.type,
      offset: this.offset,
      indent: this.indent,
      source: this.source
    };
    return st;
  }
  *step() {
    const top = this.peek(1);
    if (this.type === "doc-end" && top?.type !== "doc-end") {
      while (this.stack.length > 0)
        yield* this.pop();
      this.stack.push({
        type: "doc-end",
        offset: this.offset,
        source: this.source
      });
      return;
    }
    if (!top)
      return yield* this.stream();
    switch (top.type) {
      case "document":
        return yield* this.document(top);
      case "alias":
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
        return yield* this.scalar(top);
      case "block-scalar":
        return yield* this.blockScalar(top);
      case "block-map":
        return yield* this.blockMap(top);
      case "block-seq":
        return yield* this.blockSequence(top);
      case "flow-collection":
        return yield* this.flowCollection(top);
      case "doc-end":
        return yield* this.documentEnd(top);
    }
    yield* this.pop();
  }
  peek(n) {
    return this.stack[this.stack.length - n];
  }
  *pop(error) {
    const token = error ?? this.stack.pop();
    if (!token) {
      const message = "Tried to pop an empty stack";
      yield { type: "error", offset: this.offset, source: "", message };
    } else if (this.stack.length === 0) {
      yield token;
    } else {
      const top = this.peek(1);
      if (token.type === "block-scalar") {
        token.indent = "indent" in top ? top.indent : 0;
      } else if (token.type === "flow-collection" && top.type === "document") {
        token.indent = 0;
      }
      if (token.type === "flow-collection")
        fixFlowSeqItems(token);
      switch (top.type) {
        case "document":
          top.value = token;
          break;
        case "block-scalar":
          top.props.push(token);
          break;
        case "block-map": {
          const it = top.items[top.items.length - 1];
          if (it.value) {
            top.items.push({ start: [], key: token, sep: [] });
            this.onKeyLine = true;
            return;
          } else if (it.sep) {
            it.value = token;
          } else {
            Object.assign(it, { key: token, sep: [] });
            this.onKeyLine = !it.explicitKey;
            return;
          }
          break;
        }
        case "block-seq": {
          const it = top.items[top.items.length - 1];
          if (it.value)
            top.items.push({ start: [], value: token });
          else
            it.value = token;
          break;
        }
        case "flow-collection": {
          const it = top.items[top.items.length - 1];
          if (!it || it.value)
            top.items.push({ start: [], key: token, sep: [] });
          else if (it.sep)
            it.value = token;
          else
            Object.assign(it, { key: token, sep: [] });
          return;
        }
        /* istanbul ignore next should not happen */
        default:
          yield* this.pop();
          yield* this.pop(token);
      }
      if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
        const last = token.items[token.items.length - 1];
        if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
          if (top.type === "document")
            top.end = last.start;
          else
            top.items.push({ start: last.start });
          token.items.splice(-1, 1);
        }
      }
    }
  }
  *stream() {
    switch (this.type) {
      case "directive-line":
        yield { type: "directive", offset: this.offset, source: this.source };
        return;
      case "byte-order-mark":
      case "space":
      case "comment":
      case "newline":
        yield this.sourceToken;
        return;
      case "doc-mode":
      case "doc-start": {
        const doc = {
          type: "document",
          offset: this.offset,
          start: []
        };
        if (this.type === "doc-start")
          doc.start.push(this.sourceToken);
        this.stack.push(doc);
        return;
      }
    }
    yield {
      type: "error",
      offset: this.offset,
      message: `Unexpected ${this.type} token in YAML stream`,
      source: this.source
    };
  }
  *document(doc) {
    if (doc.value)
      return yield* this.lineEnd(doc);
    switch (this.type) {
      case "doc-start": {
        if (findNonEmptyIndex(doc.start) !== -1) {
          yield* this.pop();
          yield* this.step();
        } else
          doc.start.push(this.sourceToken);
        return;
      }
      case "anchor":
      case "tag":
      case "space":
      case "comment":
      case "newline":
        doc.start.push(this.sourceToken);
        return;
    }
    const bv = this.startBlockValue(doc);
    if (bv)
      this.stack.push(bv);
    else {
      yield {
        type: "error",
        offset: this.offset,
        message: `Unexpected ${this.type} token in YAML document`,
        source: this.source
      };
    }
  }
  *scalar(scalar) {
    if (this.type === "map-value-ind") {
      const prev = getPrevProps(this.peek(2));
      const start2 = getFirstKeyStartProps(prev);
      let sep8;
      if (scalar.end) {
        sep8 = scalar.end;
        sep8.push(this.sourceToken);
        delete scalar.end;
      } else
        sep8 = [this.sourceToken];
      const map2 = {
        type: "block-map",
        offset: scalar.offset,
        indent: scalar.indent,
        items: [{ start: start2, key: scalar, sep: sep8 }]
      };
      this.onKeyLine = true;
      this.stack[this.stack.length - 1] = map2;
    } else
      yield* this.lineEnd(scalar);
  }
  *blockScalar(scalar) {
    switch (this.type) {
      case "space":
      case "comment":
      case "newline":
        scalar.props.push(this.sourceToken);
        return;
      case "scalar":
        scalar.source = this.source;
        this.atNewLine = true;
        this.indent = 0;
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        yield* this.pop();
        break;
      /* istanbul ignore next should not happen */
      default:
        yield* this.pop();
        yield* this.step();
    }
  }
  *blockMap(map2) {
    const it = map2.items[map2.items.length - 1];
    switch (this.type) {
      case "newline":
        this.onKeyLine = false;
        if (it.value) {
          const end = "end" in it.value ? it.value.end : void 0;
          const last = Array.isArray(end) ? end[end.length - 1] : void 0;
          if (last?.type === "comment")
            end?.push(this.sourceToken);
          else
            map2.items.push({ start: [this.sourceToken] });
        } else if (it.sep) {
          it.sep.push(this.sourceToken);
        } else {
          it.start.push(this.sourceToken);
        }
        return;
      case "space":
      case "comment":
        if (it.value) {
          map2.items.push({ start: [this.sourceToken] });
        } else if (it.sep) {
          it.sep.push(this.sourceToken);
        } else {
          if (this.atIndentedComment(it.start, map2.indent)) {
            const prev = map2.items[map2.items.length - 2];
            const end = prev?.value?.end;
            if (Array.isArray(end)) {
              arrayPushArray(end, it.start);
              end.push(this.sourceToken);
              map2.items.pop();
              return;
            }
          }
          it.start.push(this.sourceToken);
        }
        return;
    }
    if (this.indent >= map2.indent) {
      const atMapIndent = !this.onKeyLine && this.indent === map2.indent;
      const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
      let start2 = [];
      if (atNextItem && it.sep && !it.value) {
        const nl = [];
        for (let i = 0; i < it.sep.length; ++i) {
          const st = it.sep[i];
          switch (st.type) {
            case "newline":
              nl.push(i);
              break;
            case "space":
              break;
            case "comment":
              if (st.indent > map2.indent)
                nl.length = 0;
              break;
            default:
              nl.length = 0;
          }
        }
        if (nl.length >= 2)
          start2 = it.sep.splice(nl[1]);
      }
      switch (this.type) {
        case "anchor":
        case "tag":
          if (atNextItem || it.value) {
            start2.push(this.sourceToken);
            map2.items.push({ start: start2 });
            this.onKeyLine = true;
          } else if (it.sep) {
            it.sep.push(this.sourceToken);
          } else {
            it.start.push(this.sourceToken);
          }
          return;
        case "explicit-key-ind":
          if (!it.sep && !it.explicitKey) {
            it.start.push(this.sourceToken);
            it.explicitKey = true;
          } else if (atNextItem || it.value) {
            start2.push(this.sourceToken);
            map2.items.push({ start: start2, explicitKey: true });
          } else {
            this.stack.push({
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken], explicitKey: true }]
            });
          }
          this.onKeyLine = true;
          return;
        case "map-value-ind":
          if (it.explicitKey) {
            if (!it.sep) {
              if (includesToken(it.start, "newline")) {
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              } else {
                const start3 = getFirstKeyStartProps(it.start);
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: start3, key: null, sep: [this.sourceToken] }]
                });
              }
            } else if (it.value) {
              map2.items.push({ start: [], key: null, sep: [this.sourceToken] });
            } else if (includesToken(it.sep, "map-value-ind")) {
              this.stack.push({
                type: "block-map",
                offset: this.offset,
                indent: this.indent,
                items: [{ start: start2, key: null, sep: [this.sourceToken] }]
              });
            } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
              const start3 = getFirstKeyStartProps(it.start);
              const key = it.key;
              const sep8 = it.sep;
              sep8.push(this.sourceToken);
              delete it.key;
              delete it.sep;
              this.stack.push({
                type: "block-map",
                offset: this.offset,
                indent: this.indent,
                items: [{ start: start3, key, sep: sep8 }]
              });
            } else if (start2.length > 0) {
              it.sep = it.sep.concat(start2, this.sourceToken);
            } else {
              it.sep.push(this.sourceToken);
            }
          } else {
            if (!it.sep) {
              Object.assign(it, { key: null, sep: [this.sourceToken] });
            } else if (it.value || atNextItem) {
              map2.items.push({ start: start2, key: null, sep: [this.sourceToken] });
            } else if (includesToken(it.sep, "map-value-ind")) {
              this.stack.push({
                type: "block-map",
                offset: this.offset,
                indent: this.indent,
                items: [{ start: [], key: null, sep: [this.sourceToken] }]
              });
            } else {
              it.sep.push(this.sourceToken);
            }
          }
          this.onKeyLine = true;
          return;
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar": {
          const fs = this.flowScalar(this.type);
          if (atNextItem || it.value) {
            map2.items.push({ start: start2, key: fs, sep: [] });
            this.onKeyLine = true;
          } else if (it.sep) {
            this.stack.push(fs);
          } else {
            Object.assign(it, { key: fs, sep: [] });
            this.onKeyLine = true;
          }
          return;
        }
        default: {
          const bv = this.startBlockValue(map2);
          if (bv) {
            if (bv.type === "block-seq") {
              if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                yield* this.pop({
                  type: "error",
                  offset: this.offset,
                  message: "Unexpected block-seq-ind on same line with key",
                  source: this.source
                });
                return;
              }
            } else if (atMapIndent) {
              map2.items.push({ start: start2 });
            }
            this.stack.push(bv);
            return;
          }
        }
      }
    }
    yield* this.pop();
    yield* this.step();
  }
  *blockSequence(seq2) {
    const it = seq2.items[seq2.items.length - 1];
    switch (this.type) {
      case "newline":
        if (it.value) {
          const end = "end" in it.value ? it.value.end : void 0;
          const last = Array.isArray(end) ? end[end.length - 1] : void 0;
          if (last?.type === "comment")
            end?.push(this.sourceToken);
          else
            seq2.items.push({ start: [this.sourceToken] });
        } else
          it.start.push(this.sourceToken);
        return;
      case "space":
      case "comment":
        if (it.value)
          seq2.items.push({ start: [this.sourceToken] });
        else {
          if (this.atIndentedComment(it.start, seq2.indent)) {
            const prev = seq2.items[seq2.items.length - 2];
            const end = prev?.value?.end;
            if (Array.isArray(end)) {
              arrayPushArray(end, it.start);
              end.push(this.sourceToken);
              seq2.items.pop();
              return;
            }
          }
          it.start.push(this.sourceToken);
        }
        return;
      case "anchor":
      case "tag":
        if (it.value || this.indent <= seq2.indent)
          break;
        it.start.push(this.sourceToken);
        return;
      case "seq-item-ind":
        if (this.indent !== seq2.indent)
          break;
        if (it.value || includesToken(it.start, "seq-item-ind"))
          seq2.items.push({ start: [this.sourceToken] });
        else
          it.start.push(this.sourceToken);
        return;
    }
    if (this.indent > seq2.indent) {
      const bv = this.startBlockValue(seq2);
      if (bv) {
        this.stack.push(bv);
        return;
      }
    }
    yield* this.pop();
    yield* this.step();
  }
  *flowCollection(fc) {
    const it = fc.items[fc.items.length - 1];
    if (this.type === "flow-error-end") {
      let top;
      do {
        yield* this.pop();
        top = this.peek(1);
      } while (top?.type === "flow-collection");
    } else if (fc.end.length === 0) {
      switch (this.type) {
        case "comma":
        case "explicit-key-ind":
          if (!it || it.sep)
            fc.items.push({ start: [this.sourceToken] });
          else
            it.start.push(this.sourceToken);
          return;
        case "map-value-ind":
          if (!it || it.value)
            fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
          else if (it.sep)
            it.sep.push(this.sourceToken);
          else
            Object.assign(it, { key: null, sep: [this.sourceToken] });
          return;
        case "space":
        case "comment":
        case "newline":
        case "anchor":
        case "tag":
          if (!it || it.value)
            fc.items.push({ start: [this.sourceToken] });
          else if (it.sep)
            it.sep.push(this.sourceToken);
          else
            it.start.push(this.sourceToken);
          return;
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar": {
          const fs = this.flowScalar(this.type);
          if (!it || it.value)
            fc.items.push({ start: [], key: fs, sep: [] });
          else if (it.sep)
            this.stack.push(fs);
          else
            Object.assign(it, { key: fs, sep: [] });
          return;
        }
        case "flow-map-end":
        case "flow-seq-end":
          fc.end.push(this.sourceToken);
          return;
      }
      const bv = this.startBlockValue(fc);
      if (bv)
        this.stack.push(bv);
      else {
        yield* this.pop();
        yield* this.step();
      }
    } else {
      const parent = this.peek(2);
      if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
        yield* this.pop();
        yield* this.step();
      } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
        const prev = getPrevProps(parent);
        const start2 = getFirstKeyStartProps(prev);
        fixFlowSeqItems(fc);
        const sep8 = fc.end.splice(1, fc.end.length);
        sep8.push(this.sourceToken);
        const map2 = {
          type: "block-map",
          offset: fc.offset,
          indent: fc.indent,
          items: [{ start: start2, key: fc, sep: sep8 }]
        };
        this.onKeyLine = true;
        this.stack[this.stack.length - 1] = map2;
      } else {
        yield* this.lineEnd(fc);
      }
    }
  }
  flowScalar(type) {
    if (this.onNewLine) {
      let nl = this.source.indexOf("\n") + 1;
      while (nl !== 0) {
        this.onNewLine(this.offset + nl);
        nl = this.source.indexOf("\n", nl) + 1;
      }
    }
    return {
      type,
      offset: this.offset,
      indent: this.indent,
      source: this.source
    };
  }
  startBlockValue(parent) {
    switch (this.type) {
      case "alias":
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
        return this.flowScalar(this.type);
      case "block-scalar-header":
        return {
          type: "block-scalar",
          offset: this.offset,
          indent: this.indent,
          props: [this.sourceToken],
          source: ""
        };
      case "flow-map-start":
      case "flow-seq-start":
        return {
          type: "flow-collection",
          offset: this.offset,
          indent: this.indent,
          start: this.sourceToken,
          items: [],
          end: []
        };
      case "seq-item-ind":
        return {
          type: "block-seq",
          offset: this.offset,
          indent: this.indent,
          items: [{ start: [this.sourceToken] }]
        };
      case "explicit-key-ind": {
        this.onKeyLine = true;
        const prev = getPrevProps(parent);
        const start2 = getFirstKeyStartProps(prev);
        start2.push(this.sourceToken);
        return {
          type: "block-map",
          offset: this.offset,
          indent: this.indent,
          items: [{ start: start2, explicitKey: true }]
        };
      }
      case "map-value-ind": {
        this.onKeyLine = true;
        const prev = getPrevProps(parent);
        const start2 = getFirstKeyStartProps(prev);
        return {
          type: "block-map",
          offset: this.offset,
          indent: this.indent,
          items: [{ start: start2, key: null, sep: [this.sourceToken] }]
        };
      }
    }
    return null;
  }
  atIndentedComment(start2, indent) {
    if (this.type !== "comment")
      return false;
    if (this.indent <= indent)
      return false;
    return start2.every((st) => st.type === "newline" || st.type === "space");
  }
  *documentEnd(docEnd) {
    if (this.type !== "doc-mode") {
      if (docEnd.end)
        docEnd.end.push(this.sourceToken);
      else
        docEnd.end = [this.sourceToken];
      if (this.type === "newline")
        yield* this.pop();
    }
  }
  *lineEnd(token) {
    switch (this.type) {
      case "comma":
      case "doc-start":
      case "doc-end":
      case "flow-seq-end":
      case "flow-map-end":
      case "map-value-ind":
        yield* this.pop();
        yield* this.step();
        break;
      case "newline":
        this.onKeyLine = false;
      // fallthrough
      case "space":
      case "comment":
      default:
        if (token.end)
          token.end.push(this.sourceToken);
        else
          token.end = [this.sourceToken];
        if (this.type === "newline")
          yield* this.pop();
    }
  }
};

// node_modules/yaml/browser/dist/public-api.js
function parseOptions(options) {
  const prettyErrors = options.prettyErrors !== false;
  const lineCounter = options.lineCounter || prettyErrors && new LineCounter() || null;
  return { lineCounter, prettyErrors };
}
function parseAllDocuments(source2, options = {}) {
  const { lineCounter, prettyErrors } = parseOptions(options);
  const parser = new Parser(lineCounter?.addNewLine);
  const composer = new Composer(options);
  const docs = Array.from(composer.compose(parser.parse(source2)));
  if (prettyErrors && lineCounter)
    for (const doc of docs) {
      doc.errors.forEach(prettifyError(source2, lineCounter));
      doc.warnings.forEach(prettifyError(source2, lineCounter));
    }
  if (docs.length > 0)
    return docs;
  return Object.assign([], { empty: true }, composer.streamInfo());
}
function parseDocument(source2, options = {}) {
  const { lineCounter, prettyErrors } = parseOptions(options);
  const parser = new Parser(lineCounter?.addNewLine);
  const composer = new Composer(options);
  let doc = null;
  for (const _doc of composer.compose(parser.parse(source2), true, source2.length)) {
    if (!doc)
      doc = _doc;
    else if (doc.options.logLevel !== "silent") {
      doc.errors.push(new YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
      break;
    }
  }
  if (prettyErrors && lineCounter) {
    doc.errors.forEach(prettifyError(source2, lineCounter));
    doc.warnings.forEach(prettifyError(source2, lineCounter));
  }
  return doc;
}
function parse(src, reviver, options) {
  let _reviver = void 0;
  if (typeof reviver === "function") {
    _reviver = reviver;
  } else if (options === void 0 && reviver && typeof reviver === "object") {
    options = reviver;
  }
  const doc = parseDocument(src, options);
  if (!doc)
    return null;
  doc.warnings.forEach((warning) => warn(doc.options.logLevel, warning));
  if (doc.errors.length > 0) {
    if (doc.options.logLevel !== "silent")
      throw doc.errors[0];
    else
      doc.errors = [];
  }
  return doc.toJS(Object.assign({ reviver: _reviver }, options));
}
function stringify3(value, replacer, options) {
  let _replacer = null;
  if (typeof replacer === "function" || Array.isArray(replacer)) {
    _replacer = replacer;
  } else if (options === void 0 && replacer) {
    options = replacer;
  }
  if (typeof options === "string")
    options = options.length;
  if (typeof options === "number") {
    const indent = Math.round(options);
    options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
  }
  if (value === void 0) {
    const { keepUndefined } = options ?? replacer ?? {};
    if (!keepUndefined)
      return void 0;
  }
  if (isDocument(value) && !_replacer)
    return value.toString(options);
  return new Document(value, _replacer, options).toString(options);
}

// node_modules/yaml/browser/index.js
var browser_default = dist_exports;

// core/home.mjs
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
function realOf(path) {
  try {
    return realpathSync(path);
  } catch {
    const up = dirname(path);
    return up === path ? path : join(realOf(up), basename(path));
  }
}
function homeOf(env = process.env, user = homedir()) {
  const set2 = env.LDGR_HOME;
  if (set2) {
    if (!set2.startsWith("/")) throw new Refused(`LDGR_HOME is "${set2}", which is not a full path`, "give the whole path, from the first / on");
    return set2;
  }
  return join(user, ".ldgr");
}
function homeToWrite({ env = process.env, user = homedir(), tty }) {
  const home = homeOf(env, user);
  if (!tty && (!env.LDGR_HOME || realOf(resolve(home)) === realOf(join(user, ".ldgr")))) {
    throw new Refused("the shared install is changed only from a terminal", "run it in your own terminal, or name another place with LDGR_HOME");
  }
  return home;
}

// core/assets.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname as dirname2, join as join2, resolve as resolve2 } from "node:path";
import { fileURLToPath } from "node:url";

// core/embedded.mjs
var embedded_default = { version: "3.0.1", console: {
  "app.css": `/* Tokens, shell, cards, board and drawer. Black, lime and plain grey; on white the lime is darkened so it can be read. */
:root{color-scheme:light;--bg:#f4f4f4;--panel:#ffffff;--panel2:#f5f5f5;--ink:#111111;--ink2:#4a4a4a;--ink3:#666666;--line:#e0e0e0;
--side:#000000;--side2:#000000;--idle:#bdbdbd;--sidei:#e0e0e0;--accent:#3d7208;--btn:#3d7208;--focus:#4f930c;--brass:#4a7d12;--margin:#4f930c;--good:#4f930c;--amber:#d99400;--red:#d03b3b;
--c-research:#5b9e12;--c-live:#e2683a;--q3:#a9d975;--amber-ink:#805800;
--wip:repeating-linear-gradient(135deg,var(--accent) 0 3px,var(--panel) 3px 5px);   /* in progress is striped, passed is solid */
--shadow:0 1px 2px rgba(0,0,0,.06)}
:root[data-theme=dark]{color-scheme:dark;--bg:#000000;--panel:#0e0e0e;--panel2:#1a1a1a;--ink:#ffffff;--ink2:#b3b3b3;--ink3:#949494;--line:#2c2c2c;
--side:#000000;--side2:#000000;--idle:#4d4d4d;--accent:#96f42a;--btn:#3d7208;--focus:#96f42a;--brass:#96f42a;--margin:#96f42a;--good:#96f42a;--red:#ff6b5e;--c-research:#96f42a;--c-live:#ff8a5c;--q3:#5f9422;--amber-ink:#ffc14d;--shadow:none}
*{box-sizing:border-box}html,body{height:100%}
body{margin:0;font:13px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--ink)}
.app{display:flex;height:100vh;height:100dvh;overflow:hidden}
.num{font-variant-numeric:tabular-nums}a{color:var(--accent);text-decoration:none}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
code{background:var(--panel2);border:1px solid var(--line);padding:0 5px;border-radius:5px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
code.copy{user-select:all}
pre.code{background:var(--panel2);padding:10px 12px;border-radius:10px;overflow:auto;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
button{font:inherit;border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:9px;padding:5px 10px;cursor:pointer}
button.link{border:0;background:none;padding:0 2px;color:var(--accent)}
select{font:inherit;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:9px;padding:5px 10px;box-shadow:var(--shadow)}

/* sidebar: accordion groups (icon at group level only) + rail mode */
aside{width:256px;flex:0 0 256px;background:linear-gradient(180deg,var(--side),var(--side2));color:#e6e6e6;--focus:#96f42a;display:flex;flex-direction:column;padding:0 12px 18px;gap:4px;border-right:1px solid #2c2c2c;transition:width .2s ease,flex-basis .2s ease;overflow:hidden}
/* shut, the letter and the name move to the header; the icons keep their line */
aside.rail{width:63px;flex-basis:63px}
/* the project is the name on the door; LDGR signs at the foot */
.brand{display:flex;align-items:center;gap:10px;flex:0 0 48px;height:48px;margin-bottom:9px;padding:0 2px;color:#fff;min-width:0}
.mark{flex:0 0 30px;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:#96f42a;color:#0b1400;font-size:17px;font-weight:800}.mark:empty{visibility:hidden}
.brand .bt{flex:1;min-width:0;font-weight:800;font-size:20px;line-height:1.1;letter-spacing:-.02em;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.tool{display:flex;align-items:center;gap:12px;padding:2px 11px 0;font-size:12px;color:#949494;white-space:nowrap}.tool svg{width:16px;height:16px;flex:none}
.hero{margin:4px 0 16px}.hero h1{font-size:clamp(30px,3.4vw,42px);line-height:1.08;letter-spacing:-.03em;font-weight:800;margin:0;overflow-wrap:anywhere}
.hero p{font-size:18px;line-height:1.35;letter-spacing:-.01em;font-weight:700;color:var(--accent);margin:6px 0 0}
#hproj,#hmark{display:none}aside.rail~main #hproj{display:block}aside.rail~main #hmark{display:grid}
.nav{overflow-y:auto;min-height:0}
.railbtn{all:unset;order:-1;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border-radius:8px;color:#b3b3b3}
.railbtn:hover{background:rgba(255,255,255,.09);color:#fff}.railbtn:focus-visible{outline:2px solid var(--focus)}
.railbtn svg,.grph svg,.chev{fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.railbtn svg{width:19px;height:19px}
a.grph.on{background:rgba(150,244,42,.16);color:#fff}
.grp+.grp{margin-top:2px}
.grph{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:11px;width:100%;padding:9px 10px;border-radius:9px;color:#e0e0e0;font-weight:600;font-size:13px;letter-spacing:.01em;cursor:pointer;white-space:nowrap}
.grph:hover{background:rgba(255,255,255,.06)}.grph:focus-visible{outline:2px solid var(--focus);outline-offset:1px}
.grph .gi{width:18px;height:18px;flex:0 0 18px;opacity:.85}
.grph .lbl{flex:1}.grph .chev{width:14px;height:14px;opacity:.55;transition:transform .18s ease}
.grp.open .grph .chev{transform:rotate(90deg)}
.grp.has-on>.grph{color:#fff}.grp.has-on>.grph .gi{color:#96f42a;opacity:1}
.grpb{display:grid;grid-template-rows:0fr;visibility:hidden}
.grp.open>.grpb{grid-template-rows:1fr;visibility:visible}
.grpb>div{overflow:hidden;min-height:0;margin:0 0 0 19px;padding-left:10px;border-left:1px solid rgba(255,255,255,.1)}
.grpb a{display:block;color:#b3b3b3;padding:6px 10px;margin:1px 0;border-radius:7px;font-weight:500;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.grpb a:hover{background:rgba(255,255,255,.06);color:#fff}.grpb a.on{background:rgba(150,244,42,.16);color:#fff}
.grpb a:focus-visible{outline-offset:-2px}
aside.rail .mark,aside.rail .bt,aside.rail .tool span,aside.rail .lbl,aside.rail .chev,aside.rail .grpb,aside.rail .side-foot{display:none}
aside.rail .tool{margin-top:auto}
.side-foot{margin-top:auto;font-size:12px;color:#949494;padding:10px;border-top:1px solid rgba(255,255,255,.08);overflow-wrap:anywhere}

/* main */
main{flex:1;min-width:0;display:flex;flex-direction:column;height:100%}
header{display:flex;align-items:center;gap:12px;padding:9px 20px;background:var(--panel);border-bottom:1px solid var(--line);box-shadow:var(--shadow);z-index:2;min-height:49px}
#hproj{font-size:20px;font-weight:800;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.spacer{flex:1}
.pill{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:3px 10px;font-size:12px;color:var(--ink2);background:var(--panel2);white-space:nowrap;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis}
a.pill:hover{border-color:var(--accent)}
.pill.bad{border-color:var(--red);color:var(--red);font-weight:600}
#live{width:164px;flex:0 0 164px}   /* one width whatever it says */
.pill.live::before{content:"";flex:0 0 7px;height:7px;border-radius:50%;background:var(--good);animation:pulse 2s infinite}
.pill.stale::before{content:"";flex:0 0 7px;height:7px;border-radius:50%;background:var(--amber)}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(12,163,12,.45)}70%{box-shadow:0 0 0 7px rgba(12,163,12,0)}100%{box-shadow:0 0 0 0 rgba(12,163,12,0)}}
#menubtn,#chain[hidden]{display:none}
.content{position:relative;flex:1;overflow:auto;padding:16px 20px 28px}
/* the bar on top of every page: a count, then the filter and the views */
.title{display:flex;align-items:center;justify-content:space-between;gap:8px 10px;margin:0 0 10px;min-height:34px;flex-wrap:wrap;min-width:0}.title .sub{color:var(--ink2)}
.ctl{display:flex;align-items:center;gap:8px;margin-left:auto;min-width:0}.ctl select{height:34px;max-width:230px;min-width:0;text-overflow:ellipsis}
.views{display:flex;gap:2px;height:34px;box-sizing:border-box;padding:2px;border:1px solid var(--line);border-radius:9px;background:var(--panel2)}.views a{display:flex;align-items:center}
.views a{padding:3px 11px;border-radius:7px;font-size:12.5px;font-weight:600;color:var(--ink2)}.views a:hover{color:var(--ink)}.views a.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}

/* cards and grids */
.grid{display:grid;gap:10px}.grid>*{min-width:0}
.stack{display:flex;flex-direction:column;gap:10px}
.tiles{grid-template-columns:repeat(4,minmax(0,1fr))}.tiles.n3{grid-template-columns:repeat(3,minmax(0,1fr))}

.card.fold>h3{margin:0}.foldh{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:8px;width:100%;padding:2px 0;border-radius:6px}.foldh:focus-visible{outline:2px solid var(--focus);outline-offset:3px}
.foldh .aside{color:var(--ink2);font-weight:400;font-size:12.500px;margin-left:auto}.foldh:hover .chev{color:var(--accent)}
.foldh .chev,.wv .chev{width:15px;height:15px;flex:0 0 15px;color:var(--ink3);transition:transform .15s}[aria-expanded=true]>.chev,[aria-expanded=true] .wst .chev{transform:rotate(90deg)}
.fold>div{margin-top:10px}
.thirds{grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
.halves{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:11px 14px;box-shadow:var(--shadow);min-width:0;overflow-wrap:break-word}
.card h3{margin:0 0 8px;font-size:13.500px;color:var(--ink);font-weight:650}.tiles .card h3{color:var(--ink2);font-weight:500}
.card h3 .aside{font-weight:400}
.card h4{margin:6px 0 4px;font-size:12px;color:var(--ink3);font-weight:500}
.card h4.name{font-size:15px;color:var(--ink);margin-top:0}
.card h5{margin:10px 0 3px;font-size:11px;color:var(--ink3)}
.big{font-size:22px;font-weight:700;line-height:1.1}.unit{font-size:15px;font-weight:600;color:var(--ink2)}
.small{font-size:11.5px;color:var(--ink2)}.faint{color:var(--ink3)}
.split{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.split>span:first-child{min-width:0;overflow-wrap:anywhere}.split .big{white-space:nowrap}.spark{flex:0 0 56px}
.bar{position:relative;height:8px;border-radius:99px;background:var(--panel2);display:flex;margin:10px 0 6px}
.bar span{height:100%}.bar span:first-child{border-radius:99px 0 0 99px}.bar span+span{border-left:2px solid var(--panel)}
.bar span:last-of-type{border-top-right-radius:99px;border-bottom-right-radius:99px}
.bar .guard{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--amber)}
.strip{margin:10px 0;display:flex;gap:6px;flex-wrap:wrap}
.empty{color:var(--ink2);padding:12px 0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.stacked+.stacked{margin-top:14px}
.foot-note{margin-top:6px}.ruled{border-top:1px solid var(--line);padding-top:6px;margin-top:8px}
.note{margin-bottom:10px}

/* tables */
.tw{overflow-x:auto;max-width:100%}
table{width:100%;border-collapse:collapse}
th{font-size:12px;color:var(--ink3);text-align:left;font-weight:500;padding:4px 8px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}
td.wrap{min-width:180px;overflow-wrap:anywhere}td.main{width:100%}td.url{max-width:520px}
.nw{white-space:nowrap}
table.list td:first-child{overflow-wrap:anywhere}
tr[data-href]{cursor:pointer}tr[data-href]:hover td,tr.on td{background:var(--panel2)}
tr.superseded td{opacity:.55;text-decoration:line-through}tr.superseded td:first-child .small{display:inline-block;width:100%;text-decoration:none}   /* what replaced it stays readable: an inline block is left out of the cell's line */
td.meter{min-width:140px}td.meter .bar{margin:4px 0 2px}

/* attention, badges, chips */
.kinds td{overflow-wrap:anywhere}.kinds td:first-child,.kinds th:first-child{width:7.5em;white-space:nowrap;padding-left:0}.kinds tr:last-child td{border-bottom:0}
/* what is left: an area sits under its phase */
.left .phase td{font-weight:600}.left .area{padding-left:22px}.records h4{margin:6px 0 4px;font-size:12px;color:var(--ink3);font-weight:500}
.sev{display:inline-block;font-weight:700;width:18px;text-align:center}.sev.red{color:var(--red)}.sev.amber{color:var(--amber)}.sev.blue{color:var(--accent)}
.badge{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;border-radius:999px;padding:1px 8px;border:1.5px solid var(--line);white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.badge.t-good{border-color:var(--good)}.badge.t-stop{border-color:var(--red)}.badge.t-warn{border-color:var(--amber)}.badge.t-live{border-color:var(--accent)}.badge.t-ready,.badge.t-info{border-color:var(--q3)}.badge.t-quiet{border-style:dashed;border-color:var(--ink3)}
.txt.t-stop{color:var(--red)}.txt.t-warn{color:var(--amber-ink)}.txt.t-live{color:var(--accent)}.txt.t-quiet,.txt.t-ready,.txt.t-info{color:var(--ink2)}.txt.t-good{color:var(--good)}
.sdot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--ink3);flex:0 0 9px}
.sdot.t-good{background:var(--good)}.sdot.t-live{background:var(--wip)}.sdot.t-warn{background:var(--amber)}.sdot.t-stop{background:var(--red)}
.chip{display:inline-block;border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:1px 9px;font-size:11.5px;color:var(--ink2);margin:1px 3px 1px 0;max-width:100%;overflow-wrap:anywhere}
td .chip{overflow-wrap:break-word}
.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--ink2);align-items:center}.legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px}.legend i.sdot{border-radius:50%;margin:0}

/* board */
.kan{display:grid;grid-template-columns:repeat(var(--lanes,5),minmax(180px,1fr));gap:0 12px;overflow-x:auto;padding-bottom:6px}
/* a wave is said on its own label in the lanes: its name, and once a board how much has passed and what was spent; neither line wraps */
.wgroup+.wgroup{margin-top:10px}
.wlabel{container-type:inline-size;margin:0 0 6px;padding-left:6px;border-left:3px solid var(--accent);font-size:11.5px;color:var(--ink2)}.wlabel.loose{border-color:var(--ink3)}
.wlabel a{display:block;color:inherit}.wlabel a:hover{color:var(--accent)}
.wname,.wsum{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wsum{font-weight:400;font-variant-numeric:tabular-nums;color:var(--ink3)}
.wsum .narrow{display:none}
@container (max-width:180px){.wsum .wide{display:none}.wsum .narrow{display:inline}}
.ctop{display:flex;flex-wrap:wrap;gap:0 8px;align-items:center}.col .tcard{padding:7px 10px;margin-bottom:6px}
.cend{margin-left:auto;display:inline-flex;align-items:center;gap:6px;color:var(--ink2)}
.col{position:relative;background:color-mix(in srgb,var(--line) 50%,var(--bg));border-radius:12px;padding:10px;min-width:0}
.col h4{margin:2px 4px 10px;font-size:12px;color:var(--ink2);display:flex;justify-content:space-between}
.col .empty{padding:12px 0 6px;color:var(--ink3)}
.tcard{display:block;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px;box-shadow:var(--shadow);overflow-wrap:anywhere}
.tcard:hover{border-color:var(--accent)}.tcard b{display:block}
.cline{margin-top:4px}
.cfoot{margin-top:6px;display:flex;justify-content:space-between;align-items:center;gap:6px}
.pips{display:inline-flex;gap:3px;flex-wrap:wrap}.pips b{display:inline-block;width:14px;height:5px;border-radius:3px;background:var(--line)}.pips b.d{background:var(--good)}

/* waves */
.wv{all:unset;box-sizing:border-box;display:grid;grid-template-columns:150px 56px minmax(0,1fr) 150px 130px 90px;gap:10px;align-items:center;width:100%;padding:10px 4px;border-bottom:1px solid var(--line)}
.nospend .wv,.wv.nospend{grid-template-columns:150px 56px minmax(0,1fr) 180px 90px}
button.wv{cursor:pointer}button.wv:hover{background:var(--panel2)}button.wv:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
.wvh{font-size:12px;color:var(--ink3)}.wst{display:flex;align-items:center;gap:7px}.wv.wvh>:first-child{padding-left:22px}.card.waves>.wv:last-child{border-bottom:0}
.wvt,.wid{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wvp{display:flex;align-items:center;gap:8px}.wvp .bar{flex:1;margin:0}
.card.waves{margin-bottom:10px}
.wvb{padding:8px 8px 10px 24px;border-bottom:1px solid var(--line);background:var(--panel2)}

/* activity */
.feed .day{font-size:12px;font-weight:700;color:var(--ink2);margin:16px 0 6px}.feed .day:first-child{margin-top:2px}
.ev{display:grid;grid-template-columns:22px 92px minmax(0,1fr) fit-content(240px);gap:10px;padding:4px 0;border-bottom:1px solid var(--line);align-items:baseline}
.ev.sub{opacity:.75}.ev .t{overflow-wrap:anywhere}.ev .k,.hist .k{font-size:11px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis}
.ev .who{text-align:right;overflow-wrap:anywhere}
.newdiv{border-top:2px solid var(--accent);margin:12px 0 8px;position:relative}
.newdiv::after{content:"new since your last look";position:absolute;right:0;top:-10px;background:var(--panel);color:var(--accent);font-size:11px;padding:0 6px}

/* activity, one row a task: result, task, who, then its numbers */
.arow{all:unset;box-sizing:border-box;display:grid;grid-template-columns:160px minmax(0,1fr) 84px 34px 80px 56px 92px 108px 76px;gap:10px;align-items:start;width:100%;padding:7px 4px;border-bottom:1px solid var(--line);overflow-wrap:break-word}
button.arow{cursor:pointer}button.arow:hover{background:var(--panel2)}button.arow:focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
.arow .chev{width:15px;height:15px;flex:0 0 15px;color:var(--ink3);transition:transform .15s}
.arow .an,.arow .atm,.arow .atk,.arow .acost,.arow .aplan,.arow .al{text-align:right}
.ahead{font-size:12px;color:var(--ink3)}.ahead .ast{padding-left:22px}
.aloose .ast{display:flex;align-items:baseline;gap:8px;padding-left:22px}.aloose .ast .k{font-size:11px;color:var(--ink3)}.aloose .at{grid-column:2/-2}.aloose .al{grid-column:-2}
.abody{padding:6px 8px 8px 26px;background:var(--panel2);border-bottom:1px solid var(--line)}.abody .ev:last-child{border-bottom:0}
.aline{display:flex;flex-wrap:wrap;gap:0 14px}.aline .aonly{display:none}
@media (min-width:1280px) and (max-width:1439px){
  .arow{grid-template-columns:150px minmax(0,1fr) 70px 30px 66px 48px 62px 92px 60px;gap:8px}
}
/* out of room for one line: the title takes the first, and the columns stand under it */
@media (min-width:821px) and (max-width:1279px){
  .arow{grid-template-columns:132px 30px minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.1fr) minmax(0,1.5fr) minmax(0,1.2fr);gap:2px 8px}
  .arow:not(.aloose) .at{grid-column:2/-1}.arow .aw{grid-column:1;padding-left:22px}
}

/* handoff, rules, lessons */
.handoff{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;overflow-wrap:anywhere}.handoff h4{margin:0 0 4px}
.five{margin:0;padding-left:20px}.five li{margin:4px 0}
.statement{font-size:16px;line-height:1.45;margin-bottom:4px}
.lesson .body{margin-top:6px}.lesson.superseded .body{opacity:.55;text-decoration:line-through}
.vrow{margin:8px 0}.vrow .bar{margin:4px 0 0}

/* charts */
.xscroll{overflow-x:auto}
.chart,.gantt{display:block}
.chart text,.gantt text{fill:var(--ink2);font-size:12px}.chart .grid,.gantt .grid{stroke:var(--line)}
.chart .hit{fill:transparent}.chart .pt:hover circle:not(.hit){r:6}
.gantt .lab{fill:var(--ink);font-size:13px}.gantt .lab .id{font-weight:700}
.gantt .today{stroke:var(--ink2);stroke-width:2}.gantt .gap{fill:var(--panel2)}.gantt .now{fill:var(--panel);font-weight:600}
.gantt .tw-chev{fill:none;stroke:var(--ink3);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.gantt .hot:focus-visible{outline:none}.gantt .hot:focus-visible .lab{fill:var(--accent);text-decoration:underline}
.gantt .hot{cursor:pointer}.gantt a:hover .lab{fill:var(--accent)}

/* journey and people */
.sech{margin:6px 0 0;font-size:13px;color:var(--ink2)}
.stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;align-items:start}
.stage h4{font-size:16px;color:var(--ink);margin:0}.stage h3{margin-bottom:2px}
.stage .q{color:var(--ink2);min-height:18px}
.domain{background:var(--panel2);border-radius:10px;padding:8px;margin-top:8px}
.domain .dn{font-size:11px;color:var(--ink3);font-weight:600;margin-bottom:4px}
.cap{display:flex;align-items:center;gap:8px;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:6px 8px;margin-top:4px}
.cap:hover{border-color:var(--accent)}.cap .cn{flex:1;min-width:0;overflow-wrap:anywhere}

/* how it works */
.hloop{width:100%;max-width:520px;height:auto;display:block;justify-self:center}.hloop path{fill:none;stroke-linejoin:round;stroke-linecap:round}
.hloop .face{fill:var(--panel);stroke:var(--idle)}.hloop .lid{fill:var(--panel2);stroke:var(--idle);stroke-width:1.4}.hloop .leaf{stroke:var(--idle);opacity:.45}
.hloop .core .lid,.hloop .done .lid{fill:var(--accent);fill-opacity:.3;stroke:var(--accent)}.hloop .core .face,.hloop .core .leaf,.hloop .done .face,.hloop .done .leaf{stroke:var(--accent)}
.hloop .band{stroke:var(--accent);stroke-width:1.2;fill:var(--accent);fill-opacity:.12;transition:fill-opacity .25s}.hloop .lit .band{fill-opacity:.7;stroke-width:2}
.hloop .back{stroke:var(--accent);stroke-width:2}.hloop .wire{stroke:var(--ink3)}.hloop .wire.now{stroke:var(--accent)}.hloop .lb{font-size:16px;font-weight:650;fill:var(--ink)}.hloop .lb.now{fill:var(--accent);font-weight:800}.hloop .ls{font-size:12.5px;fill:var(--ink2)}
.hex{margin-top:26px}
.hrail{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:6px 0 18px}
.hstep{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:4px 2px;border-radius:9px;color:var(--ink2);font-size:14px;font-weight:600}
.hstep:focus-visible{outline:2px solid var(--focus)}
.hstep+.hstep::before{content:"";position:absolute;top:21px;right:calc(50% + 23px);width:calc(100% - 46px);height:2px;background:var(--line)}
.hstep.past+.hstep::before{background:var(--accent)}
.hnum{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;border:2px solid var(--line);background:var(--panel);font-variant-numeric:tabular-nums}
.hstep:hover .hnum{border-color:var(--accent)}.hstep.past .hnum{border-color:var(--accent);color:var(--accent)}
.hstep.on{color:var(--ink)}.hstep.on .hnum{background:var(--btn);border-color:var(--btn);color:#fff}
.hbody{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:10px 28px;align-items:start}.hbody>div{min-width:0}
@media (min-width:821px){.hbody{min-height:170px}}
/* the system on one map: thin lines, a colour each, all from the tokens above; the loop and its calls stand out */
.c-loop{--cc:var(--accent)}.c-plan{--cc:var(--ink)}.c-research{--cc:var(--c-live)}.c-stop{--cc:var(--ink3)}.c-ask{--cc:var(--amber)}.c-failed{--cc:var(--red)}.c-finish{--cc:var(--q3)}
.cmap svg{display:block;width:100%;height:auto}.cmap .track{fill:none;stroke:var(--cc);stroke-width:1.75;stroke-linejoin:round;stroke-linecap:round}.cmap .track.c-loop{stroke-width:2.75}
.cmap .cname{font-size:14px;font-weight:750;fill:var(--ink)}.cmap .cwhen{font-size:12.5px;fill:var(--ink2)}.cmap .cn{font-size:13px;font-weight:750;fill:#fff;text-anchor:middle}
.clt{fill:var(--btn);stroke:var(--accent);stroke-width:2}.cln{font-size:14px;font-weight:650;fill:var(--ink);text-anchor:middle}
.cst{cursor:pointer;outline:none}.cst .hit{fill:transparent}.cst .stop{fill:var(--panel);stroke:var(--ink);stroke-width:1.5}.cst.busy .stop{fill:var(--btn)}.cst .cl{font-size:13px;fill:var(--ink2)}
.cst.main .stop{stroke-width:2}.cst.main .cl{font-size:15px;font-weight:700;fill:var(--ink)}.cst.hub .stop{fill:var(--accent);stroke:var(--accent)}.cst.hub .cl{font-size:16px;font-weight:800;fill:var(--accent)}
.cst:hover .stop,.cst.on .stop{stroke:var(--accent);stroke-width:3.5}.cst:hover .cl,.cst.on .cl{fill:var(--accent)}.cst:focus-visible .stop{stroke:var(--focus);stroke-width:5}
.cabout{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:4px 28px;border-top:1px solid var(--line);margin-top:10px;padding-top:10px}.cabout>div{min-width:0}.chere{margin-top:6px}
.crow{border-left:3px solid var(--cc);padding:1px 0 3px 10px;margin:12px 0}.cstops{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.cchip.on{border-color:var(--accent);color:var(--accent)}.cchip b{color:var(--accent)}
.hflow{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,3fr) minmax(0,6fr);gap:12px;border-top:1px solid var(--line);margin-top:14px;padding-top:8px}
.hpart{min-width:0}.hpart h4{color:var(--ink2)}.hpart pre.code{margin:0}
.hcmd{font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel2);border-left:3px solid var(--line);border-radius:6px;padding:6px 9px;margin-bottom:6px;overflow-wrap:anywhere}.hcmd.on{border-left-color:var(--accent)}
.hchecks{margin:0;padding-left:16px;color:var(--ink2)}.hchecks li{margin:3px 0}.hkey{color:var(--accent)}
@media (min-width:1101px){.hflow{min-height:225px}}
@media (max-width:1100px){.hflow{grid-template-columns:minmax(0,1fr)}}
.hsay{font-size:22px;line-height:1.25;margin:4px 0 8px}.hwhy{font-size:14px;line-height:1.5;color:var(--ink2);margin:0 0 12px}
.hnav{display:flex;gap:8px}.hbtn{padding:8px 14px;font-weight:600}.hbtn.main{background:var(--btn);border-color:var(--btn);color:#fff}
.htask{box-shadow:none}.htask:hover{border-color:var(--line)}
.hwaves{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px;margin-top:10px}
.hwave{border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:10px;padding:9px 12px}.hwave>b{font-size:14px}.hnote{margin:2px 0 8px}

/* drawer */
.drawer{position:fixed;top:0;right:-560px;width:540px;max-width:100%;height:100vh;height:100dvh;background:var(--panel);border-left:1px solid var(--line);box-shadow:-8px 0 30px rgba(0,0,0,.12);transition:right .2s,visibility 0s .2s;z-index:6;overflow:auto;padding:22px;visibility:hidden;overflow-wrap:anywhere}
.drawer.open{right:0;visibility:visible;transition:right .2s}   /* visible at once on the way in, so the close button can take focus */
.drawer .x{float:right;margin:0 0 8px 8px}
.drawer h2{margin:6px 0 8px;font-size:19px}
.drawer h3{margin:18px 0 6px;font-size:11.5px;color:var(--ink2)}
.drawer ul{margin:0;padding-left:18px}.drawer li{margin:4px 0}
.badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 4px}
.stepline{display:flex;gap:8px;padding:2px 0}.stepline.done>span:first-child{color:var(--good);font-weight:700}
.hist{display:grid;grid-template-columns:20px 72px minmax(0,1fr);gap:8px;padding:5px 0;border-bottom:1px solid var(--line);align-items:baseline}
.scrim,.menuscrim{position:fixed;inset:0;background:rgba(10,16,32,.28);display:none;z-index:4}
.scrim.open{display:block;z-index:5}

/* broken chain */
.broken{border:2px solid var(--red);margin:12px 0;padding:20px 24px;font-size:14px}
.broken h2{margin:0 0 8px;color:var(--red);font-size:20px}

@media (max-width:1100px){
  .tiles,.tiles.n3{grid-template-columns:repeat(2,minmax(0,1fr))}.tiles.n3>:last-child{grid-column:1/-1}
  .handoff{grid-template-columns:repeat(2,minmax(0,1fr))}
  
  .wv,.nospend .wv,.wv.nospend{grid-template-columns:130px 48px minmax(0,1fr) 110px 100px 70px}
  .nospend .wv,.wv.nospend{grid-template-columns:130px 48px minmax(0,1fr) 130px 70px}
}
/* phone: the sidebar becomes a menu, the board stacks its lanes */
@media (max-width:820px){
  aside,aside.rail{position:fixed;inset:0 auto 0 0;width:256px;flex-basis:256px;padding:4px 12px 18px;z-index:5;transform:translateX(-100%);visibility:hidden;transition:transform .2s,visibility .2s}
  aside.menu{transform:none;visibility:visible}
  aside.rail .mark{display:grid}aside.rail .bt{display:-webkit-box}aside.rail .lbl,aside.rail .tool span{display:inline}aside.rail .tool{margin-top:0}aside.rail~main #hmark{display:none}aside.rail .chev{display:block}aside.rail .grpb{display:grid}aside.rail .side-foot{display:block}
  .railbtn{display:none}
  .menuscrim.open{display:block}
  #menubtn{display:block;padding:4px 9px}
  header{flex-wrap:wrap;gap:6px 8px;padding:8px 12px}
  header .spacer{display:none}#hproj,aside.rail~main #hproj{display:block;flex:1 1 0;font-weight:800;font-size:17px;line-height:1.2}
  .content{padding:12px 12px 28px}
  .kan{grid-template-columns:minmax(0,1fr);gap:12px}
  /* a table of runs is stacked, so nothing is off to the side */
  .stacked thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .stacked table,.stacked tbody,.stacked tr,.stacked td{display:block}
  .stacked tr{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding:6px 0;border-bottom:1px solid var(--line)}
  .stacked td,.stacked td.wrap{display:block;min-width:0;padding:0;border:0;white-space:normal}
  /* four lines at most: state, run, place and task; what it does; how long and until when; how to collect it */
  .stacked td:nth-child(3),.stacked td:last-child{flex-basis:100%}.stacked td:nth-child(3){order:1}.stacked td:nth-child(n+6){order:2}
  .stacked td:nth-child(6)::before{content:"for ";color:var(--ink3)}.stacked td:last-child::before{content:attr(data-th) " ";font-size:12px;color:var(--ink3)}
  .stacked td.none{display:none}
  /* a table of words is stacked too, each cell after its column's name */
  .labelled thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .labelled table,.labelled tbody,.labelled tr,.labelled td{display:block}
  .labelled tr{padding:6px 0;border-bottom:1px solid var(--line)}
  .labelled td,.labelled td.wrap,.labelled td.nw,.labelled td.num{display:block;min-width:0;padding:1px 0;border:0;white-space:normal;text-align:left;overflow-wrap:anywhere}
  .labelled td:not(:first-child)::before{content:attr(data-th) ": ";font-size:12px;color:var(--ink3)}
  .col .empty{padding:0 4px 4px}.col h4{margin-bottom:6px}
  .wv,.nospend .wv,.wv.nospend{display:flex;flex-wrap:wrap;gap:4px 10px;padding:8px 4px}
  .wv.wvh{display:none}
  .wvt{flex:1 0 100%;order:3;white-space:normal}.wvp{flex:1 1 120px;order:4}.wv>.num,.wv>.small:last-child{order:5}
  .wvb{padding-left:8px}
  .ev{grid-template-columns:18px minmax(0,1fr) fit-content(110px);gap:6px}.ev .k{display:none}
  /* a task has two lines here: its title, then its result, time, cost and how that stands against plan */
  .arow{display:flex;flex-wrap:wrap;gap:2px 12px}
  .arow .atm .faint::before{content:"time "}.arow .acost .faint::before{content:"cost "}.arow .aplan .faint::before{content:"plan "}
  .ahead,.arow .aw,.arow .an,.arow .atk,.arow:not(.aloose) .al{display:none}
  .arow .at{order:-1;flex:1 0 100%}.arow .acost,.arow .aplan{text-align:left}
  .aloose .ast{order:1}.aloose .al{order:2;margin-left:auto}
  .abody{padding-left:8px}.aline .aonly{display:inline}
  .spark{display:none}
  .drawer{width:100%;right:-100%;padding:16px}.drawer.open{right:0}
}
@media (max-width:560px){
  .tiles{gap:8px}.tiles .card{padding:10px}.big{font-size:20px}.unit{font-size:13px}
  .handoff{grid-template-columns:minmax(0,1fr)}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`,
  "app.js": `// The console in the browser: fetch the view, listen for changes, draw with the pure functions in render.js.
import { ago, obj, str, arr } from './lib.js';
import { PAGES, parseRoute, renderPage, renderDrawer, sidebar, freshness, footer, broken } from './render.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ledger.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ledger.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

let S = null, etag = null, fetched = 0, mode = 'Connecting', failed = '';
let page = 'overview', open = '', drawer = null, opener = null, depth = 0, polling = 0, seenAtEntry = '', how = 0, call = 'go';
const nav = { open: { pipeline: true }, ...obj(store.get('nav', {})) };
let rail = !!nav.rail || location.search.includes('rail');
const phone = () => matchMedia('(max-width:820px)').matches;
/** The room a drawing has inside a card, in pixels: a chart is drawn that wide and never stretched, so its text is the size of all other text. */
const room = () => { const v = $('#view'); if (!v?.clientWidth) return 0; const s = getComputedStyle(v); return Math.floor(v.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 30); };
const ui = () => ({ now: Date.now(), narrow: phone(), room: room(), waveOpen: store.get('waves.open', []), filters: obj(store.get('filters', {})), tlOpen: store.get('tl.open', []), actOpen: [...actOpen], seen: seenAtEntry, how, call, open, view: obj(store.get('views', {}))[page] ?? views[page], folds: obj(store.get('folds', {})) });
const actOpen = new Set(), views = {};
/** The way a page was last seen is how it is seen next time. */
const look = (id, view) => { if (view) { views[id] = view; store.set('views', { ...obj(store.get('views', {})), [id]: view }); } };
const seenKey = () => 'seen.' + str(S?.name);

async function load() {
  try {
    const r = await fetch('/api/state', { headers: etag ? { 'If-None-Match': etag } : {}, cache: 'no-store' });
    if (r.status !== 304) {
      if (!r.ok) throw new Error(\`the server answered \${r.status}\`);
      const next = await r.json();
      etag = r.headers.get('ETag');
      S = next;
    }
    fetched = Date.now(); failed = '';
    if (mode === 'Offline') mode = 'Live';
  } catch (e) {
    failed = str(e?.message ?? e); mode = 'Offline';
  }
  render();
}

function connect() {
  if (!window.EventSource || location.search.includes('static')) { mode = 'Static'; tick(); return; }
  let fails = 0;
  const es = new EventSource('/api/events');
  const changed = () => load();
  es.addEventListener('change', changed);
  // An agent goes silent without any file changing, so while agents are shown the heartbeat looks again.
  es.addEventListener('heartbeat', () => { if (arr(obj(obj(S?.modules).reports).agents).length) load(); });
  es.onmessage = (e) => { if (str(e.data).includes('change')) changed(); };
  es.onopen = () => { fails = 0; mode = 'Live'; load(); };
  es.onerror = () => { mode = 'Reconnecting'; tick(); if (++fails >= 3) { es.close(); poll(); } };
}
function poll() { mode = 'Live'; if (!polling) polling = setInterval(load, 10000); }

/** Replace markup only when it changed, and give the keyboard its place back afterwards. */
function paint(el, html) {
  if (el.dataset.html === html) return false;
  const a = el.contains(document.activeElement) ? document.activeElement : null;
  const key = a && (a.getAttribute('data-act') ? \`[data-act="\${CSS.escape(a.getAttribute('data-act'))}"]\${a.hasAttribute('data-id') ? \`[data-id="\${CSS.escape(a.getAttribute('data-id'))}"]\` : ''}\` : a.getAttribute('href') ? \`[href="\${CSS.escape(a.getAttribute('href'))}"]\` : null);
  el.innerHTML = html;
  el.dataset.html = html;
  if (key) el.querySelector(key)?.focus({ preventScroll: true });
  return true;
}

function tick() {
  const pill = $('#live');
  const live = mode === 'Live';
  pill.className = 'pill num ' + (live ? 'live' : 'stale');
  pill.title = \`\${mode} · checked \${ago(fetched ? new Date(fetched).toISOString() : null)}\`;
  paint(pill, freshness(S, Date.now(), mode));
}

function chrome() {
  // Said only when it is wrong: a file nobody has touched needs no badge.
  const chain = $('#chain'), bad = broken(S);
  chain.hidden = !bad;
  chain.textContent = bad ? 'Ledger was changed' : '';
  chain.title = bad ? str(S.chain?.error) : '';
  const name = str(S?.name);
  $('#brand').textContent = name;
  $('#mark').textContent = $('#hmark').textContent = [...name.trim()][0]?.toUpperCase() ?? '';
  $('#proj').title = name;
  $('#hproj').textContent = name;
  document.title = [name || 'LDGR', PAGES[page].title].join(' · ');
  paint($('#nav'), sidebar(S, page, nav.open, rail));
  paint($('#foot'), footer(S));
  $('#ver').textContent = S?.tool ? \`v\${str(S.tool)}\` : '';
  $('#side').classList.toggle('rail', rail);
  const label = rail ? 'Expand sidebar' : 'Collapse sidebar';
  $('#railbtn').setAttribute('aria-label', label);
  $('#railbtn').title = label;
  tick();
}

function view() {
  const el = $('#view');
  if (!S) { paint(el, failed ? '<div class="card broken" role="alert"><h2>The ledger server is not reachable</h2><p>Start it with <code>ldgr serve</code>, then reload this page.</p></div>' : '<div class="empty">Loading…</div>'); return; }
  const top = el.scrollTop, left = el.querySelector('.kan')?.scrollLeft ?? 0;
  if (paint(el, renderPage(S, page, ui()))) { el.scrollTop = top; const k = el.querySelector('.kan'); if (k) k.scrollLeft = left; }
}

function panel() {
  const d = $('#drawer'), html = drawer && S ? renderDrawer(S, drawer, ui()) : '';
  const wasOpen = d.classList.contains('open');
  if (html) {
    const key = str(drawer.task ?? drawer.cap), same = d.dataset.key === key;
    if (paint($('#dbody'), html) && !same) d.scrollTop = 0;
    d.dataset.key = key;
  }
  d.classList.toggle('open', !!html);
  d.inert = !html;
  $('#scrim').classList.toggle('open', !!html);
  $('#app').inert = !!html;
  if (html && !wasOpen) d.querySelector('.x')?.focus({ preventScroll: true });
  if (!html && wasOpen) { (opener && document.contains(opener) ? opener : document.querySelector(\`#view [href="\${CSS.escape(opener?.getAttribute?.('href') ?? '#none')}"]\`))?.focus({ preventScroll: true }); delete d.dataset.key; }
}

function render() { chrome(); view(); panel(); }

// What the address opens (a part, a wave, a goal, a decision, a practice) may sit below the fold.
const toPart = () => { if (open) $('#view').querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' }); };

function route() {
  const r = parseRoute(location.hash);
  menu(false);
  if (r.page) {
    const moved = r.page !== page;
    // A page with levels starts each one at its top.
    const deeper = PAGES[r.page].levels && (r.open ?? '') !== open;
    drawer = null; depth = 0;
    if (moved && r.page === 'activity') { seenAtEntry = store.get(seenKey(), ''); }
    page = r.page; open = r.open ?? ''; look(page, r.view);
    const group = PAGES[page].group;
    if (moved) { nav.open[group] = true; saveNav(); }
    render();
    if (moved || deeper) $('#view').scrollTop = 0;
    toPart();
    if (page === 'activity' && arr(S?.feed)[0]) store.set(seenKey(), str(S.feed[0].id));
  } else {
    drawer = r;
    depth += 1;
    render();
  }
}

function closeDrawer() {
  if (!drawer) return;
  if (depth > 0 && history.length > depth) { history.go(-depth); depth = 0; } else location.hash = '#/' + page;
}

/** What the address opened shuts on the first click, like any other. The address lets go of it too, so a link to it works again. */
function letGo() { open = ''; history.replaceState(null, '', '#/' + page); }
const saveNav = () => store.set('nav', { open: nav.open, rail });
function menu(open) {
  $('#side').classList.toggle('menu', open);
  $('#menubtn').setAttribute('aria-expanded', String(open));
  $('#menuscrim').classList.toggle('open', open);
}
function toggle(key, id) { const s = new Set(store.get(key, [])); s.has(id) ? s.delete(id) : s.add(id); store.set(key, [...s]); }

const ACTS = {
  nav(el) {
    const id = el.dataset.id, section = el.closest('.grp');
    if (rail) { rail = false; nav.open[id] = true; } else nav.open[id] = !section.classList.contains('open');
    saveNav(); chrome();
  },
  rail() { rail = !rail; saveNav(); chrome(); },
  menu() { menu(!$('#side').classList.contains('menu')); },
  close: closeDrawer,
  fold(el) {
    if (el.dataset.id === \`ov.\${open}\` || el.dataset.id === 'waves.closed') letGo();
    store.set('folds', { ...obj(store.get('folds', {})), [el.dataset.id]: el.dataset.open !== 'true' }); view();
  },
  how(el) { how = Number(el.dataset.id); view(); },
  call(el) { call = el.dataset.id; view(); document.querySelector(\`[data-act=call][data-id="\${call}"]\`)?.focus({ preventScroll: true }); },
  wave(el) { const id = el.dataset.id; if (id === open) { letGo(); store.set('waves.open', store.get('waves.open', []).filter((x) => x !== id)); } else toggle('waves.open', id); view(); },
  group(el) { const id = el.dataset.id; actOpen.has(id) ? actOpen.delete(id) : actOpen.add(id); view(); },
  timeline(el) {
    const id = el.dataset.id, s = new Set(store.get('tl.open', []));
    s.delete(id); s.delete('-' + id); s.add(el.dataset.open === 'true' ? '-' + id : id);
    store.set('tl.open', [...s]); view();
  },
  theme() {
    const r = document.documentElement;
    r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', r.dataset.theme);
  },
};

function start() {
  const theme = store.get('theme', null) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act && act.tagName !== 'SELECT') { ACTS[act.dataset.act]?.(act); return; }
    if (e.target.id === 'scrim') return closeDrawer();
    if (e.target.id === 'menuscrim') return menu(false);
    const link = e.target.closest('a[href^="#/"]');
    if (link) { if (!drawer) opener = link; if (link.getAttribute('href') === location.hash) menu(false); return; }
    const row = e.target.closest('[data-href]');
    if (row && !e.target.closest('a,button')) { opener = row.querySelector('a'); location.hash = row.dataset.href; }
  });
  document.addEventListener('change', (e) => { if (e.target.dataset?.act === 'filter') { store.set('filters', { ...obj(store.get('filters', {})), [e.target.dataset.id]: e.target.value }); view(); $('#view').scrollTop = 0; } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (drawer) closeDrawer(); else menu(false); }
    const act = e.target.closest?.('g[data-act]');
    if (act && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ACTS[act.dataset.act]?.(act); }
  });
  window.addEventListener('hashchange', route);
  matchMedia('(max-width:820px)').addEventListener('change', () => render());
  let drawn = room();      // the charts are drawn for the width
  if (window.ResizeObserver) new ResizeObserver(() => { if (room() !== drawn && S && !broken(S)) { drawn = room(); view(); } }).observe($('#view'));
  setInterval(() => { if (S && !broken(S)) { view(); panel(); } tick(); }, 30000);   // relative times move on
  setInterval(() => { if (mode === 'Live') load(); }, 60000);
  setInterval(tick, 1000);   // seconds pass in the pill
  const first = parseRoute(location.hash);
  if (first.page) { page = first.page; open = first.open ?? ''; look(page, first.view); } else drawer = first;
  if (page === 'activity') seenAtEntry = store.get('seen.last', '');
  nav.open[PAGES[page].group] ??= true;
  chrome(); view();
  load().then(() => {
    toPart();
    if (page === 'activity' && arr(S?.feed)[0]) { seenAtEntry = store.get(seenKey(), ''); view(); store.set(seenKey(), str(S.feed[0].id)); }
    connect();
  });
}

start();
`,
  "callmap.js": `// The system on one map, under the loop on How it works. The green line is the loop: L, D, G and R with the calls that carry it, \`ldgr go\`
// first. Six thinner lines, a colour each, leave it when something comes up and join it again. A stop shows the tasks that wait there now.
import { E, arr, plural, tasksOf } from './lib.js';

const ANA = '--who ana', PROOF = '--evidence test:<file>';
/** A call: where it is drawn, who types it, the words to type, and what it is for. \`main\` calls carry the loop; \`side\` is where the name of
 *  another stands. \`at\` are the states of the tasks that wait there, and \`wait\` says so. */
export const STOPS = {
  go: { x: 232, y: 262, main: true, who: 'every agent, before anything else', type: \`ldgr go \${ANA}\`, say: 'Where things stand, and what to type. Every agent starts here, and comes back here after each task or when its memory is cleared.', next: 'brief' },
  brief: { x: 325, y: 262, main: true, who: 'the agent taking the task', type: \`ldgr brief T1 \${ANA}\`, say: 'Everything about one task: what must be true, and what others found out.', next: 'start' },
  start: { x: 488, y: 262, main: true, who: 'one agent', type: \`ldgr start T1 \${ANA}\`, say: 'Take the task. From here one agent holds it.', next: 'step', at: ['ready', 'retry'], wait: 'ready to start' },
  step: { x: 557, y: 262, main: true, who: 'the agent holding the task', type: \`ldgr step T1 1 \${ANA} --sure high\`, say: 'Close each step as it is finished, and say how sure you are.', next: 'done', at: ['in_progress'], wait: 'being worked on' },
  done: { x: 622, y: 262, main: true, who: 'the agent holding the task', type: \`ldgr done T1 \${ANA} \${PROOF}\`, say: 'Say it works, and show the proof. It is a claim until another agent checks it.', next: 'verdict' },
  verdict: { x: 835, y: 262, main: true, who: 'a different agent', type: \`ldgr verdict T1 --result pass --who ben \${PROOF}\`, say: 'Pass or fail, from an agent that did not do the work.', next: 'lesson', at: ['completed'], wait: 'waiting for a grade' },
  lesson: { x: 1045, y: 262, main: true, who: 'whoever learned something', type: \`ldgr lesson "Give odd cents to the first people" --pattern rounding \${ANA}\`, say: 'One sentence the next agent should know. Its brief will show it.', next: 'go' },
  goal: { x: 139, y: 64, side: 'right', who: 'you, or a lead agent', type: 'ldgr goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200"', say: 'What you want, with a number that shows when it is reached.', next: 'wave' },
  wave: { x: 139, y: 128, who: 'a lead agent', type: 'ldgr wave W1 --title Split --goal "A bill is split"', say: 'A round of work toward the goal, small enough to finish and learn from.', next: 'task' },
  task: { x: 139, y: 192, side: 'right', who: 'you, or a lead agent', type: 'ldgr task "Split a bill" --accept "0 of 200 bills differ by a cent" --wave W1', say: 'One piece of work for one agent, and what must be true when it is done.', next: 'go', at: ['waiting'], wait: 'waiting for other work' },
  recon: { x: 300, y: 128, who: 'a lead agent', type: 'ldgr task "Recon: money" --recon money --wave W1 --accept "a tool is proposed" --step "ask, look, propose"', say: 'Find out before building: one task that looks at what nobody knows yet.', next: 'pick' },
  pick: { x: 385, y: 128, who: 'the agent that looked', type: 'ldgr decision "why this one" --pick <tool> --area money --evidence url:<page> --from T3 --who rae', say: 'Propose what to build on, and why not the others.', next: 'approve' },
  approve: { x: 488, y: 192, side: 'left', who: 'the owner', type: 'ldgr foundation yes', say: 'The owner says yes to all that waits. Then the work in that area may start.', next: 'start' },
  note: { x: 557, y: 192, side: 'right', who: 'the agent holding the task', type: \`ldgr note T1 "what is done, what is next" \${ANA}\`, say: 'Before you stop: what is done and what is next. Now you can be cleared.', next: 'handoff' },
  handoff: { x: 557, y: 128, side: 'right', who: 'an agent ending its session', type: \`ldgr handoff --did "split built" --next "prove it" \${ANA}\`, say: 'What this session leaves for the next one, which starts at ldgr go.', next: 'go' },
  block: { x: 557, y: 314, side: 'right', who: 'the agent holding the task', type: \`ldgr block T1 "Round half up or to even?" \${ANA} --type decision\`, say: 'Stuck on something that is not yours to choose? Ask, then take other work.', next: 'answer', at: ['blocked'], wait: 'waiting for an answer' },
  answer: { x: 522, y: 354, side: 'below', who: 'the owner, or whoever knows', type: 'ldgr answer T1 "To even" --who owner', say: 'The answer goes on record, and the same agent goes on.', next: 'start', at: ['answered'], wait: 'answered, ready to go on' },
  postmortem: { x: 835, y: 334, side: 'right', who: 'whoever knows why it failed', type: \`ldgr postmortem T1 --cause skill --resolution retry --who ben \${PROOF} "why it failed"\`, say: 'After a fail, say why. Then somebody tries again with a better idea.', next: 'start', at: ['failed'], wait: 'failed' },
  practice: { x: 1045, y: 212, side: 'left', who: 'a lead agent', type: 'ldgr practice "the one rule" --check "how to check it" --area money --from K1 --who lead', say: 'When lessons repeat, make one rule of them that every brief carries.', next: 'ceremony' },
  ceremony: { x: 1045, y: 163, side: 'left', who: 'a lead agent', type: 'ldgr ceremony --closes W1 --who lead "what was learned"', say: 'Close the wave: what was learned, and what changes next.', next: 'measure' },
  measure: { x: 1045, y: 113, side: 'left', name: 'goal --now', who: 'any agent', type: \`ldgr goal G1 --now "0 of 200" \${PROOF} --who cy\`, say: 'Count the goal again. Is it reached?', next: 'lock' },
  lock: { x: 1045, y: 64, side: 'left', who: 'the owner', type: \`ldgr decision "all goals met" --lock on \${PROOF}\`, say: 'All goals met: the owner locks version one.', next: null },
};
const nameOf = (id) => STOPS[id].name ?? id;

/** The lines: the calls each stops at in order, its track, where its name stands and how wide it is, and when it is needed. The loop is first. */
export const LINES = [
  { id: 'loop', name: 'The loop', wide: 69, when: 'every task, then round again', calls: ['go', 'brief', 'start', 'step', 'done', 'verdict', 'lesson', 'go'], path: 'M139 262H1082Q1096 262 1096 276V436Q1096 450 1082 450H70Q56 450 56 436V276Q56 262 70 262H139', at: [626, 440] },
  { id: 'plan', name: 'Plan', wide: 35, when: 'before work starts', calls: ['goal', 'wave', 'task', 'go'], path: 'M139 262V64', at: [139, 38] },
  { id: 'research', name: 'Research', wide: 73, when: 'what nobody knows yet', calls: ['wave', 'recon', 'pick', 'approve', 'start'], path: 'M139 128H474Q488 128 488 142V262', at: [291, 98] },
  { id: 'stop', name: 'Stop', wide: 37, when: 'so anyone can carry on', calls: ['step', 'note', 'handoff', 'go'], path: 'M557 262V78Q557 64 543 64H246Q232 64 232 78V262', at: [350, 54] },
  { id: 'ask', name: 'Ask', wide: 29, when: 'the choice is not yours', calls: ['step', 'block', 'answer', 'start'], path: 'M557 262V340Q557 354 543 354H502Q488 354 488 340V262', at: [626, 354] },
  { id: 'failed', name: 'Failed', wide: 48, when: 'say why, try again', calls: ['verdict', 'postmortem', 'start'], path: 'M835 262V390Q835 404 821 404H469Q455 404 455 390V262', at: [626, 394] },
  { id: 'finish', name: 'Finish', wide: 48, when: 'close it, or lock it', calls: ['lesson', 'practice', 'ceremony', 'measure', 'lock'], path: 'M1045 262V64', at: [930, 38] },
];
/** The letters stand in the columns of the rail in the card above. */
const LETTERS = [['Learn', 139], ['Do', 418], ['Grade', 696], ['Repeat', 975]];

const waitingAt = (S, id) => tasksOf(S).filter((t) => arr(STOPS[id].at).includes(t.status));
const LABEL = { up: (s) => [s.x + 9, s.y - 11, 'start'], right: (s, r) => [s.x + r + 7, s.y + 4.5, 'start'], left: (s, r) => [s.x - r - 7, s.y + 4.5, 'end'], below: (s, r) => [s.x, s.y + r + 15, 'middle'] };

const WENT = { now: ' Typed here.', ok: ' Used.', later: ' Used later.', no: ' Never used in this run.' };
/** \`went\`, for the Simulations page, is how far a run has come: { stops: { <call>: 'now' | 'ok' | 'later' | 'no' }, paths: { <line>: [tracks travelled] },
 *  letters }. All the rest is dimmed. How it works draws the map without it. */
function stop(S, id, chosen, went) {
  const s = STOPS[id], n = waitingAt(S, id).length, r = n ? 10 : s.main ? 7 : 5, wide = r + (n > 9 ? 4 : 0), [x, y, anchor] = LABEL[s.side ?? 'up'](s, r);
  const says = \`\${nameOf(id)}: \${s.say}\${n ? \` \${plural(n, 'task')} here now, \${s.wait}.\` : ''}\${WENT[went?.stops[id]] ?? ''}\`;
  return \`<g class="cst\${went ? \` w-\${went.stops[id]}\` : ''}\${s.main ? ' main' : ''}\${id === 'go' ? ' hub' : ''}\${n ? ' busy' : ''}\${id === chosen ? ' on' : ''}" data-act="call" data-id="\${id}" role="button" tabindex="0" aria-pressed="\${id === chosen}" aria-label="\${E(says)}"><title>\${E(says)}</title>
<rect class="hit" x="\${s.x - 22}" y="\${s.y - 24}" width="44" height="44"/><rect class="stop" x="\${s.x - wide}" y="\${s.y - r}" width="\${wide * 2}" height="\${r * 2}" rx="\${r}"/>\${n ? \`<text class="cn" x="\${s.x}" y="\${s.y + 4.5}">\${n}</text>\` : ''}<text class="cl" x="\${x}" y="\${y}" text-anchor="\${anchor}">\${E(nameOf(id))}</text></g>\`;
}

function drawing(S, chosen, went) {
  const lit = (on) => (went ? (on ? ' lit' : ' dim') : ''), named = (l) => lit(went?.paths[l.id]);
  const tracks = [...LINES].reverse().map((l) => \`<path class="track c-\${l.id}\${went ? ' dim' : ''}" d="\${l.path}"/>\`).join('') + (went ? [...LINES].reverse().flatMap((l) => (went.paths[l.id] ?? []).map((d) => \`<path class="track lit c-\${l.id}" d="\${d}"/>\`)).join('') : '');
  const names = LINES.map((l) => \`<text class="cname c-\${l.id}\${named(l)}" x="\${l.at[0]}" y="\${l.at[1]}">\${l.name}</text><text class="cwhen\${named(l)}" x="\${l.at[0] + l.wide + 8}" y="\${l.at[1]}">\${l.when}</text>\`).join('');
  const letters = LETTERS.map(([name, x]) => \`<g class="cletter\${lit(went?.letters.includes(name))}"><circle class="clt" cx="\${x}" cy="262" r="17"/><text class="cn" x="\${x}" y="267">\${name[0]}</text><text class="cln" x="\${x}" y="299">\${name}</text></g>\`).join('');
  return \`<div class="cmap\${went ? ' went' : ''}"><svg viewBox="0 18 1114 446" role="group" aria-label="The loop Learn, Do, Grade, Repeat with its calls, and the lines that join it">\${tracks}<path class="track c-loop\${lit(went?.letters.includes('Repeat'))}" d="M608 443l-8 7 8 7"/>\${names}\${letters}\${Object.keys(STOPS).map((id) => stop(S, id, chosen, went)).join('')}</svg></div>\`;
}

/** The same for a narrow screen: each line with its calls in order. */
function listed(S, chosen, went) {
  const chip = (id) => { const n = waitingAt(S, id).length; return \`<button type="button" class="cchip\${went ? \` w-\${went.stops[id]}\` : ''}\${id === chosen ? ' on' : ''}" data-act="call" data-id="\${id}" aria-pressed="\${id === chosen}">\${E(nameOf(id))}\${n ? \` <b>\${n}</b>\` : ''}</button>\`; };
  return LINES.map((l) => \`<div class="crow c-\${l.id}\${went && !went.paths[l.id] ? ' dim' : ''}"><div><b>\${l.name}</b> <span class="small">\${l.when}</span></div><div class="cstops">\${l.calls.map(chip).join('')}</div></div>\`).join('');
}

function about(S, id) {
  const s = STOPS[id], here = waitingAt(S, id), next = s.next ? \` Next: <button type="button" class="link" data-act="call" data-id="\${s.next}">\${E(nameOf(s.next))}</button>\` : '';
  const tasks = here.slice(0, 4).map((t) => \`<a href="#/task/\${encodeURIComponent(t.id)}">\${E(t.id)} \${E(t.title)}</a>\`).join(', ');
  return \`<div class="cabout"><div><h2 class="hsay">\${E(nameOf(id))}</h2><p class="hwhy">\${E(s.say)}</p></div>
<div><div class="hcmd on">\${E(s.type)}</div><div class="small">Typed by \${E(s.who)}.\${next}</div>\${here.length ? \`<div class="chere">\${plural(here.length, 'task')} here now, \${s.wait}: \${tasks}\${here.length > 4 ? \` and \${here.length - 4} more\` : ''}</div>\` : ''}</div></div>\`;
}

export function callMap(S, { call, narrow, went, bare } = {}) {
  const chosen = Object.hasOwn(STOPS, call ?? '') ? call : 'go';
  return \`\${narrow ? listed(S, chosen, went) : drawing(S, chosen, went)}\${bare ? '' : about(S, chosen)}\`;
}
`,
  "index.html": `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LDGR</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E%3Crect width='26' height='26' rx='5' fill='%23000'/%3E%3Cpath d='M5.500 6v14M10.500 6v14M15.500 6v14M20.500 6v14' stroke='%2396f42a' stroke-width='2.600' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/console/app.css">
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="wip" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--panel)"/><rect width="3" height="5" fill="var(--accent)"/></pattern></defs></svg>
<div class="app" id="app">
  <aside id="side">
    <div class="brand" id="proj"><span class="mark" id="mark" aria-hidden="true"></span><span class="bt" id="brand"></span><button id="railbtn" class="railbtn" type="button" data-act="rail" aria-label="Collapse sidebar" title="Collapse sidebar"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.500"/><path d="M9 4v16"/></svg></button></div>
    <nav class="nav" id="nav" aria-label="Console"></nav>
    <div class="side-foot" id="foot">—</div>
    <div class="tool"><svg viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="5" fill="#000"/><path d="M5.500 6v14M10.500 6v14M15.500 6v14M20.500 6v14" stroke="#96f42a" stroke-width="2.600" stroke-linecap="round"/></svg><span>Kept with LDGR <span id="ver"></span></span></div>
  </aside>
  <div class="menuscrim" id="menuscrim"></div>
  <main>
    <header>
      <button id="menubtn" type="button" data-act="menu" aria-label="Menu" aria-controls="side" aria-expanded="false">☰</button>
      <span class="mark" id="hmark" aria-hidden="true"></span><span id="hproj"></span>
      <div class="spacer"></div>
      <span class="pill bad" id="chain" hidden></span>
      <span class="pill stale num" id="live">Connecting</span>
      <button id="theme" type="button" data-act="theme" title="Light / dark" aria-label="Switch light or dark">◐</button>
    </header>
    <div class="content" id="view"><noscript>The console needs JavaScript.</noscript></div>
  </main>
</div>
<div class="scrim" id="scrim"></div>
<div class="drawer" id="drawer" role="dialog" aria-modal="true" aria-labelledby="dtitle" inert><div id="dbody"></div></div>
<script type="module" src="/console/app.js"></script>
</body>
</html>
`,
  "lib.js": `// Small pure helpers shared by every page. No DOM here: pages return strings, so tests can render them in node.
export const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const arr = (x) => (Array.isArray(x) ? x : []);
export const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
export const num = (x, d = 0) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? d : Number(x));
export const isNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x));
export const str = (x) => (x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
export const short = (s, n) => { const t = str(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
export const plural = (n, one, many = one + 's') => \`\${n} \${n === 1 ? one : many}\`;
/** A tiny cost is shown with its own figures, never as zero. */
export const money = (v) => {
  if (!isNum(v)) return '—';
  const n = Number(v), size = Math.abs(n);
  return '$' + (n !== 0 && size < 0.001 ? String(Number(n.toPrecision(3))) : n.toFixed(size < 1 && n !== 0 ? 3 : 2));
};
export const words = (s) => str(s).replace(/_/g, ' ');
/** A counted figure in full, and "unknown" for one nobody recorded: never zero. */
export const count = (v) => (isNum(v) ? Number(v).toLocaleString('en-US') : 'unknown');
export const costOf = (v) => (isNum(v) ? money(v) : 'unknown');
export const PRICE = { batch: 'Batch', realtime: 'Real time' };

const time = (t) => { const n = t ? Date.parse(t) : NaN; return Number.isFinite(n) ? n : null; };
export const ms = time;
export function ago(t, now = Date.now()) {
  const at = time(t);
  if (at === null) return '—';
  const s = (now - at) / 1000;
  if (s < -60) return 'in ' + dur(-s);
  return s < 60 ? 'just now' : s < 3600 ? \`\${Math.floor(s / 60)}m ago\` : s < 86400 ? \`\${Math.floor(s / 3600)}h ago\` : \`\${Math.floor(s / 86400)}d ago\`;
}
export const dur = (s) => (!Number.isFinite(s) ? '—' : s < 3600 ? \`\${Math.max(0, Math.round(s / 60))}m\` : s < 172800 ? \`\${(s / 3600).toFixed(1)}h\` : \`\${Math.round(s / 86400)}d\`);
export const day = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 10));
export const stamp = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

export const on = (S, id) => arr(S?.modules_on).includes(id);
export const mod = (S, id) => obj(obj(S?.modules)[id]);
export const tasksOf = (S) => arr(S?.tasks);
export const byId = (S) => new Map(tasksOf(S).map((t) => [str(t.id), t]));

export const taskHref = (id) => '#/task/' + encodeURIComponent(str(id));
export const capHref = (id) => '#/cap/' + encodeURIComponent(str(id));
/** A link to a task when the view holds it, plain text when it does not. */
export function taskLink(S, id, label = id) {
  if (id === null || id === undefined || id === '') return '';
  return tasksOf(S).some((t) => t.id === id) ? \`<a href="\${E(taskHref(id))}">\${E(label)}</a>\` : E(label);
}

export const TONES = ['good', 'live', 'stop', 'warn', 'ready', 'quiet', 'info'];
export const tone = (t) => (TONES.includes(t) ? t : 'quiet');
export const badge = (t, text) => \`<span class="badge t-\${tone(t)}">\${E(text)}</span>\`;
/** A task's state as every list shows it. A claim that no longer holds is said beside it: a pass does not outlive that. */
/** A state in words, with what a blocked task is stuck on. */
export const stateWords = (t) => (t.blocker ? \`\${t.label || t.status} (\${t.blocker})\` : t.label || t.status);
export const taskBadge = (t) => badge(t.tone, stateWords(t)) + (t.claim_changed === true ? \` \${badge('stop', 'no longer holds')}\` : '');
/** Newest first, with what was replaced below what stands. */
export const newest = (list) => [...arr(list)].sort((a, b) => Number(!!a?.superseded) - Number(!!b?.superseded) || str(b?.ts).localeCompare(str(a?.ts)));
export const dot = (t) => \`<i class="sdot t-\${tone(t)}" aria-hidden="true"></i>\`;

export const cmd = (c) => \`<code>\${E(c)}</code>\`;

/** The commands shown as hints. Each runs as written; the tests run every one. */
export const HINT = {
  task: 'ldgr task "Title of the work" --accept "what must be true"',
  wave: 'ldgr wave --title "Title" --goal "what it achieves"',
  budgetWave: 'ldgr wave --title "Title" --goal "what it achieves" --budget 10',
  run: 'ldgr run --what "what is running" --eta +1h',
  cost: 'ldgr cost --usd 1.50 "what it paid for"',
  lesson: 'ldgr lesson "what was learned" --pattern short-tag',
  assumption: 'ldgr assumption "what you take to be true"',
  source: 'ldgr source --url https://example.org/page --file saved-page.html',
  goal: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"',
  approach: 'ldgr approach "how we will do it" --tests "test first" --confidence new --principle "what settles an argument"',
  practice: 'ldgr practice "a rule to hold to" --check "how to test it" --area all',
  standards: 'ldgr standards --start base',
  foundation: 'ldgr foundation',
  decision: 'ldgr decision "what was decided" --evidence file:notes.txt',
  verify: 'ldgr verify-all',
  draft: 'ldgr draft',
  release: 'ldgr release --by owner',
};
/** A word as typed in a shell. */
export const shq = (s) => (/^[\\w.:-]+$/.test(str(s)) ? str(s) : \`'\${str(s).replace(/'/g, \`'\\\\''\`)}'\`);
export const taskIn = (flag, id) => \`\${HINT.task} --\${flag} \${shq(id)}\`;
/** An empty state always says which command fills it. \`say\` is trusted text written in this console. */
export const empty = (say, command) => \`<div class="empty">\${E(say)}\${command ? \` \${cmd(command)}\` : ''}</div>\`;
/** The bar under a page's promise: what is counted here, then the filter and the views. Nothing else goes in it, and with none of them it is not there. */
export const controls = (count = '', filter = '', views = '') => (count || filter || views ? \`<div class="title">\${count ? \`<span class="sub">\${E(count)}</span>\` : ''}\${filter || views ? \`<div class="ctl">\${filter}\${views}</div>\` : ''}</div>\` : '');
/** What a page is filtered by. A choice that is no longer offered is all of it. */
export const chosen = (page, ui, options) => { const want = str(obj(ui?.filters)[page]); return options.some(([id]) => id === want) ? want : 'all'; };
/** The one filter of a page: [id, name, how many] for each choice, the first being all. With one choice there is nothing to pick. */
export const picker = (page, ui, label, options) => (options.length < 2 ? '' : \`<select data-act="filter" data-id="\${page}" aria-label="\${E(label)}">\${options.map(([id, name, n]) => \`<option value="\${E(id)}"\${id === chosen(page, ui, options) ? ' selected' : ''}>\${E(name)} (\${n})</option>\`).join('')}</select>\`);
/** The one switch of a page that is seen more than one way. Each view has its own address. */
export const switcher = (page, ui) => \`<div class="views">\${Object.entries(obj(ui?.views)).map(([id, name]) => \`<a\${id === ui.view ? ' class="on" aria-current="true"' : ''} href="#/\${page}/\${id}">\${E(name)}</a>\`).join('')}</div>\`;
export const card = (heading, body, attrs = '') => \`<div class="card"\${attrs}>\${heading ? \`<h3>\${heading}</h3>\` : ''}\${body}</div>\`;
/** A heading that opens and shuts what is under it. \`ui.folds\` remembers what the reader chose; \`open\` is how it starts. */
export const folding = (ui, id, level, heading, summary, body, open = true) => {
  const chosen = obj(ui?.folds)[id], show = typeof chosen === 'boolean' ? chosen : open;
  return \`<\${level}><button type="button" class="foldh" data-act="fold" data-id="\${E(id)}" data-open="\${show}" aria-expanded="\${show}"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><span>\${E(heading)}</span><span class="aside">\${summary}</span></button></\${level}><div\${show ? '' : ' hidden'}>\${body}</div>\`;
};
/** A card that folds to its heading and a short summary. */
export const fold = (ui, id, heading, summary, body, open = true, attrs = '') => \`<section class="card fold"\${attrs}>\${folding(ui, id, 'h3', heading, summary, body, open)}</section>\`;
export const table = (heads, rows) => \`<div class="tw"><table><thead><tr>\${heads.map((h) => \`<th scope="col">\${E(h)}</th>\`).join('')}</tr></thead><tbody>\${rows.join('')}</tbody></table></div>\`;
/** A table of words, which a narrow screen stacks: each cell says its column, so none is off to the side. */
export const labelled = (heads, rows) => \`<div class="labelled">\${table(heads, rows.map((row) => { let i = 0; return row.replace(/<td/g, () => \`<td data-th="\${E(heads[i++] ?? '')}"\`); }))}</div>\`;
export const bar = (segments, extra = '', label = '') => \`<div class="bar"\${label ? \` role="img" aria-label="\${E(label)}"\` : ''}>\${segments.map(([pct, color, tip]) => (num(pct) > 0 ? \`<span style="width:\${Math.min(100, num(pct)).toFixed(2)}%;background:\${color}"\${tip ? \` title="\${E(tip)}"\` : ''}></span>\` : '')).join('')}\${extra}</div>\`;

/** Evidence arrives as {type, ref} objects or "type:ref" strings. */
export const evidence = (e) => (e && typeof e === 'object' ? [e.type, e.ref].filter((x) => x !== null && x !== undefined && x !== '').map(str).join(':') : str(e));
export const evidenceList = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(evidence).filter(Boolean);
/** Only plain web addresses become links. */
export const webLink = (u, label = u) => (/^https?:\\/\\//i.test(str(u)) ? \`<a href="\${E(u)}" target="_blank" rel="noopener noreferrer">\${E(label)}</a>\` : E(label));

/** Evidence as it is shown: a web address is a link, anything else is text. */
export const evidenceLink = (e) => { const label = evidence(e), m = /^url:(.+)$/.exec(label); return m ? webLink(m[1], label) : E(label); };

// Every page takes its figures from here, or from where the view already worked them out, so no two of them can disagree.
// Each has a sentence that says what it counts: \`tells\` shows it on hover of what holds the number, \`aside\` reads it out after.
/** A wave's agents as \`go\` says them: who is working, the most it allows, what can start now. */
export const crewOf = (S, wave) => str(S.modules?.sessions?.crew?.[wave]);
export const tells = (says) => (says ? \` title="\${E(says)}"\` : '');
export const aside = (says) => (says ? \`<span class="sr">\${E(says)}</span>\` : '');
export const sentences = (says, ...ids) => ids.map((id) => obj(says)[id]).filter(Boolean).join(' ');
/** Tasks passed and in all, as the view counted them, and the sentences for the two. \`of\` is "waves" or "goals"; the wave "~none" is
 *  the work in no wave. A goal also names the tasks in its total. */
export function tally(S, of, id) {
  const c = obj(obj(obj(S?.counts)[of])[id]);
  return { passed: num(c.passed), total: num(c.total), tasks: arr(c.tasks), says: sentences(obj(S?.counts).says, 'passed', 'total') };
}
/** What an agent has to see to, and what only the owner can settle, as the view marked them. How many the owner has is \`counts.needs_you\`. */
export const needing = (S) => arr(S?.attention).filter((a) => a && !a.note && !a.you);
export const needsOwner = (S) => arr(S?.attention).filter((a) => a?.you);
export const needs = (S) => ({ n: num(obj(S?.counts).needs_you), says: str(obj(obj(S?.counts).says).needs_you) });
/** The budget as the spend module worked it out; \`guard\` and \`left\` are null with no guard. \`spent\` is the total in words: unknown where
 *  work finished and no cost was recorded at all, and \`uncosted\` says how much work that sum leaves out. */
export function budget(S) {
  const s = mod(S, 'spend'), known = (x) => (isNum(x) ? num(x) : null), none = num(s.uncosted);
  return { total: num(s.total), spent: s.total === null ? 'unknown' : money(num(s.total)), uncosted: none ? \`\${plural(none, 'finished task has', 'finished tasks have')} no recorded cost\` : '',
    reserved: num(s.reserved), guard: known(s.guard), left: known(s.left), says: obj(s.says) };
}

// The owner's signature, and correcting an entry. Approvals count only once signed; with no key yet, the pages say they are not protected.
export const NOT_PROTECTED = 'Approvals are not protected: no owner key is set.';
/** How \`ldgr\` is typed where the ledger is served from: the view says it. */
export const runOf = (S) => str(obj(S).run) || 'node ~/.ldgr/ldgr.mjs';
/** A command a person copies into their own terminal, where \`ldgr\` alone is not a command. One click selects all of it. */
export const typed = (S, command) => \`<code class="copy">\${E(command.replace(/^ldgr /, \`\${runOf(S)} \`))}</code>\`;
export const notSigned = (x) => (x?.signed === false ? 'not signed' : '');
/** Whether a decision recorded the spending limit. */
const setsLimit = (d) => arr(d?.evidence).some((e) => e?.type === 'config' && /^(budget=|guard )/.test(str(e.ref)));
/** The one command that replaces each kind of entry. Each runs as written; the tests run them. An empty one is not offered. */
export const REPLACE = {
  decision(S, d) {
    if (std(S).lock?.id === d.id) return 'ldgr decision "why it opens again" --lock off --evidence file:notes.txt';
    const rules = d.pick || arr(d.approves).length || d.rule, over = \`--supersedes \${shq(d.id)} --evidence file:notes.txt\`;
    if (rules && locked(S)) return '';
    if (d.pick) return \`ldgr decision "why this one" --pick "its name" --area \${shq(arr(d.areas)[0])} \${over}\`;
    if (arr(d.approves).length) return \`ldgr decision "why it is taken back" \${over}\`;
    if (d.rule) return \`ldgr decision "why it no longer holds" --rule \${shq(d.rule)} --mode warn \${over}\`;
    // What a setting recorded is changed by the command that changes the setting.
    const set = arr(d.evidence).find((e) => e?.type === 'config');
    // Offered once, on the newest record of the limit: the decisions come newest first.
    if (set) return on(S, 'spend') && arr(S.decisions).find(setsLimit)?.id === d.id ? 'ldgr budget 50 "why"' : '';
    return \`ldgr decision "what holds instead"\${arr(d.areas).length ? \` --area \${shq(arr(d.areas).join(','))}\` : ''} \${over}\`;
  },
  goal: (S, g) => (locked(S) ? '' : \`ldgr goal "what must be true" --measure "what is counted" --target "0 of 200" --supersedes \${shq(g.id)}\`),
  practice: (S, p) => (locked(S) ? '' : \`ldgr practice "a better rule" --check "how to test it" --area \${shq(p.area ?? 'all')} --supersedes \${shq(p.id)}\`),
  lesson: (S, l) => \`ldgr lesson "what is true instead" --pattern \${shq(l.pattern || 'short-tag')} --supersedes \${shq(l.id)}\`,
  assumption: (S, a) => \`ldgr assumption "what is true instead" --supersedes \${shq(a.id)}\`,
};
/** The command that answers what a task asks, for whoever knows to copy. Only while it waits: once answered its state says so. */
export const answerWith = (S, t) => (on(S, 'reports') && t?.status === 'blocked' ? \`<div class="small">Answer: \${typed(S, \`ldgr answer \${t.id} "your answer" --who owner\`)}</div>\` : '');
/** The id of an entry, which opens its row and, once open, shuts it. \`back\` is where shutting leads. */
export const rowId = (page, id, ui, back = '') => (str(id) ? \`<a href="\${E(id === ui?.open ? hrefTo(page, back) : hrefTo(page, id))}"><b>\${E(id)}</b></a>\` : '');
/** On the row that is open: the command that replaces the entry. \`owners\` says that only the owner can run it; their command is typed
 *  out whole, as the view \`S\` says. */
export const replaceWith = (ui, id, command, owners = false, S = null) => (command && str(id) && id === ui?.open
  ? \`<div class="small">Replace it: \${owners ? \`\${typed(S, command)} the owner runs this in their own terminal\` : cmd(command)}</div>\` : '');

// Standards: goals, practices and the parts the project is built on. With the module off every list is empty.
export const std = (S) => (on(S, 'standards') ? mod(S, 'standards') : {});
/** Locked: the rules do not change, so no page offers a command that would change one. */
export const locked = (S) => obj(std(S).stage).name === 'locked';
export const partsOf = (S) => arr(std(S).parts).filter((p) => str(p?.area));
/** Not replaced, and not a proposal still waiting for its grade. */
export const inForce = (list) => arr(list).filter((x) => x && !x.superseded && !x.proposed);
// An address may name one thing on its page: "#/timeline/W2". The page opens it and marks it with \`at\`, and the app scrolls there.
export const hrefTo = (page, id) => \`#/\${page}\` + (str(id) ? '/' + encodeURIComponent(str(id)) : '');
export const at = (id, open) => (str(id) && str(id) === str(open) ? \` data-at="\${E(id)}"\` : '');
export const builtHref = (area) => hrefTo('built', area);
export const waveLink = (id, tip = '') => \`<a href="\${E(hrefTo('timeline', id))}"\${tip ? \` title="\${E(tip)}"\` : ''}>\${E(id)}</a>\`;
export const decisionLink = (id) => \`<a href="\${E(hrefTo('decisions', id))}">\${E(id)}</a>\`;
export const isNone = (pick) => str(pick).toLowerCase() === 'none';
/** What an area is built on, said one way everywhere. Takes a part, or the part a task was started on. */
export const builtOn = (p) => (p?.pick && !isNone(p.pick) ? str(p.pick) : p?.id ? 'no tool needed' : 'not chosen yet');
/** A part by its area and what it is built on, linked to its row. */
export const partLink = (p) => \`<a href="\${E(builtHref(p.area))}">\${E(\`\${str(p.area)}: \${builtOn(p)}\`)}</a>\`;
/** What must be said beside a part wherever it is named: that a tool waits for the owner's yes, or, for the part a task was started on,
 *  what has replaced it since. Nothing for an approved tool, an area that needs none, or one with nothing chosen. */
export function partNote(S, p) {
  const now = partsOf(S).find((x) => x.area === p?.area), waits = now?.state === 'chosen' && !now.approved ? 'waits for the owner\\'s yes' : '';
  const said = p?.current === false ? \`since replaced\${now ? \` by \${builtOn(now)}\` : ''}\${waits ? \`, which \${waits}\` : ''}\` : waits;
  return said ? \` <span class="small">\${E(said)}</span>\` : '';
}
export const goalLink = (id, tip = '') => \`<a href="\${E(hrefTo('goals', id))}"\${tip ? \` title="\${E(tip)}"\` : ''}>\${E(id)}</a>\`;
/** A practice links to the part it belongs to; one held by every task, or by an area that is no part, to its own row. */
export function practiceLink(S, id) {
  const area = arr(std(S).practices).find((p) => p?.id === id)?.area;
  return on(S, 'standards') ? \`<a href="\${E(builtHref(partsOf(S).some((p) => p.area === area) ? area : id))}">\${E(id)}</a>\` : E(id);
}
/** With more closed waves than this, they are listed as one row until it is opened. */
export const CLOSED_SHOWN = 3;
/** The first wave that may not start yet. Its work is held back, so nothing is ready and nothing is idle. */
export const heldWave = (S) => arr(S?.waves).find((w) => w?.gate === 'waiting');
export const goalMet = (g) => (g?.met === true ? badge('good', 'met') : g?.met === false ? badge('warn', 'not met') : '');

export const runsOn = (S, id) => (on(S, 'runs') ? arr(mod(S, 'runs').running).filter((r) => r.task === id) : []);
export const capsOf = (S) => arr(mod(S, 'journey').stages).flatMap((s) => arr(s.domains).flatMap((d) => arr(d.capabilities).map((c) => ({ ...c, stage: s, domain: d }))));
export const capName = (S, id) => (on(S, 'journey') ? str(capsOf(S).find((c) => c.id === id)?.name ?? id ?? '') : '');
/** How a capability stands. One with a claim that no longer holds is never called passed, whatever its verdicts say. */
export function capState(S, c) {
  const ids = arr(c?.tasks), n = num(c?.total), passed = num(c?.passed), tasks = byId(S);
  const gone = ids.filter((id) => tasks.get(str(id))?.claim_changed === true).length;
  if (!n) return ['quiet', 'not started, no work filed'];
  if (gone) return ['stop', \`\${passed} of \${n} passed, \${gone} no longer \${gone === 1 ? 'holds' : 'hold'}\`];
  if (passed === n) return ['good', 'all passed'];
  // In work: an agent is on it, or some of it has been begun. Tasks filed and never begun are not started.
  const begun = passed > 0 || ids.some((id) => { const t = tasks.get(str(id)); return t && t.status !== 'dropped' && num(t.attempts) > 0; });
  return num(c.active) || begun ? [num(c.active) ? 'live' : 'warn', \`\${passed} of \${n} passed, in work\`] : ['quiet', \`\${passed} of \${n} passed, not started\`];
}
`,
  "pages/activity.js": `// Activity: one row a task that changed, with what it took and what was planned for it. Every line is a filter away.
import { E, arr, str, short, ago, stamp, ms, dur, money, count, isNum, num, mod, tasksOf, taskHref, tells, dot, stateWords, controls, card, empty, taskLink, plural, HINT, picker, chosen } from '../lib.js';

export const GLYPH = { goal: '◎', wave: '▤', task: '□', add: '□', start: '▶', step: '·', note: '…', block: '✕', drop: '⊘', done: '✓', verdict: '⚑', exception: '!', decision: '✓', lesson: '✎', assumption: '≈', key: '✓', ceremony: '◇', postmortem: '◇', opportunity: '✦', focus: '➤', warning: '!', handoff: '⇄', cost: '$', plan: '$', run: '⇪', source: '⤓', answer: '↩', recheck: '↻', verify: '↻', module: '⚙' };

/** A goal is stored under an older word, and an answer to a question as a reply. */
export const KIND = { aim: 'goal', reply: 'answer' };
const kindOf = (e) => str(KIND[e.kind] ?? e.kind);
const glyph = (e) => \`<span aria-hidden="true">\${E(GLYPH[kindOf(e)] ?? '·')}</span>\`;
const dayName = (t) => (ms(t) === null ? 'Undated' : new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));

/** Neighbours that \`same\` gives one key fold into one; a null key never folds. */
function folded(items, same) {
  const groups = [];
  for (const x of items) {
    const k = same(x), g = groups.at(-1);
    if (k !== null && g?.k === k) g.items.push(x); else groups.push({ k, items: [x] });
  }
  return groups;
}
const lineKey = (e) => \`\${str(e.kind)}|\${str(e.task)}|\${str(e.text)}\`;

/** The list under its days, newest first, with a mark above what was already there at the last look. */
function dated(items, when, old, draw) {
  let day = '', out = '', divided = false;
  for (const x of items) {
    const d = dayName(when(x));
    if (!divided && out && old(x)) { out += '<div class="newdiv"></div>'; divided = true; }
    if (d !== day) { out += \`<div class="day">\${E(d)}</div>\`; day = d; }
    out += draw(x);
  }
  return out;
}

const times = (n, key, open) => (n > 1 ? \` <button type="button" class="link" data-act="group" data-id="\${E(key)}" aria-expanded="\${open}">×\${n} \${open ? '▾' : '▸'}</button>\` : '');

// ---------- every line, as the ledger has them ----------

function lines(S, ui, feed) {
  const open = new Set(arr(ui.actOpen));
  const row = (e, n, key, sub) => \`<div class="ev\${sub ? ' sub' : ''}">\${glyph(e)}<span class="k">\${E(kindOf(e))}</span><span class="t">\${e.task ? \`<b>\${taskLink(S, e.task)}</b> \` : ''}<span title="\${E(e.text)}">\${E(short(e.text, 160))}</span>\${times(n, key, open.has(key))}</span><span class="small num who" title="\${E(stamp(e.ts))}">\${e.who ? E(e.who) + ' · ' : ''}\${E(ago(e.ts, ui.now))}</span></div>\`;
  return dated(folded(feed, lineKey), (g) => g.items[0].ts, (g) => Boolean(ui.seen) && str(g.items[0].id) === ui.seen, ({ items }) => {
    const [e] = items, key = str(e.id);
    return row(e, items.length, key, false) + (items.length > 1 && open.has(key) ? items.slice(1).map((x) => row(x, 1, '', true)).join('') : '');
  });
}

// ---------- what one task took ----------

/** Hands-on time, a figure for each stretch from a start to a finish. A question or a drop ends one too: waiting is not work. \`missed\`
 *  says a stretch could not be measured. */
function stretches(t, now) {
  const spans = [];
  let from = null, missed = false;
  for (const h of arr(t.history)) {
    const at = ms(h.ts);
    if (at === null) continue;
    if (h.kind === 'start') from ??= at;
    else if (['done', 'block', 'drop'].includes(h.kind)) {
      if (from !== null) spans.push(Math.max(0, at - from) / 1000); else missed ||= h.kind === 'done';
      from = null;
    }
  }
  const running = from !== null && t.status === 'in_progress';
  if (running) spans.push(Math.max(0, now - from) / 1000);
  return { spans, running, missed: missed || (from !== null && !running) };
}

const exact = (seconds) => {
  const s = Math.round(seconds), two = (n) => String(n).padStart(2, '0');
  return s < 60 ? \`\${s}s\` : s < 3600 ? \`\${Math.floor(s / 60)}m \${two(s % 60)}s\` : \`\${Math.floor(s / 3600)}h \${two(Math.floor(s / 60) % 60)}m \${two(s % 60)}s\`;
};
const inShort = (n) => (n < 1000 ? String(n) : n < 999500 ? \`\${Math.round(n / 1000)}k\` : \`\${(n / 1e6).toFixed(1)}M\`);

/** One cell of a row. \`name\` is its column, told to a screen reader, which does not see the heads. */
const cell = (cls, body, tip = '', name = '') => \`<span class="\${cls}"\${tells(tip)}>\${name ? \`<span class="sr">\${name} </span>\` : ''}\${body}</span>\`;
const DASH = '<span class="faint">—</span>';
const LEAST = '<span class="small">at least</span> ';
// Each column gives its cell, and in \`more\` what an opened row says of it: a hover cannot be reached by touch or keys. \`narrow\` marks
// what a wider row already shows in a column.
const said = (text, narrow = false) => ({ text, narrow });
const column = (cls, body, tip, name, more = [said(tip)]) => ({ html: cell(cls, body, tip, name), more });

function timeCell(t, now) {
  const { spans, running, missed } = stretches(t, now);
  if (!spans.length) return column('atm num', DASH, missed ? 'no start and finish on record' : 'not started', 'time');
  const total = spans.reduce((a, b) => a + b, 0);
  const tip = \`\${spans.map(exact).join(' + ')}\${running ? ', still running' : ''}\${missed ? '; a try with no start or finish on record is not counted' : ''}\`;
  return column('atm num', \`\${missed ? LEAST : ''}\${E(total < 60 ? 'under 1m' : dur(total))}\${running ? ' <span class="small">so far</span>' : ''}\`, tip, 'time', [said(\`time \${tip}\`)]);
}

/** Tokens as the spend module added them up; with it off, as the task's own lines say. */
function tokensCell(t, sums) {
  const tokens = isNum(sums.tokens) ? sums.tokens : t.used?.tokens, least = arr(sums.partial).includes('tokens');
  if (!isNum(tokens)) return column('atk num', DASH, 'tokens not recorded', 'tokens');
  const exactly = \`\${least ? 'at least ' : ''}\${count(tokens)} tokens\`;
  return column('atk num', \`\${least ? LEAST : ''}\${E(inShort(num(tokens)))}\`, exactly, 'tokens', [said(exactly, num(tokens) < 1000)]);
}

function costCell(t, sums) {
  if (!isNum(t.usd)) return column('acost num', DASH, 'cost not recorded', 'cost');
  const least = arr(sums.partial).includes('usd'), tip = least ? 'a record of this task gave no cost, so this sum misses it' : '';
  return column('acost num', \`\${least ? LEAST : ''}\${E(money(t.usd))}\`, tip, 'cost', least ? [said(tip)] : []);
}

/** The task's budget against its cost. A sum that misses something can only be said to be at least over, or at most under. */
function planCell(t, sums) {
  const c = (body, tip, more) => column('aplan num', body, tip, 'against plan', more);
  if (!isNum(t.budget)) return c(DASH, 'no cost was planned');
  // The column says what was planned, and the cost column that none is recorded: the opened row has no more to add.
  if (!isNum(t.usd)) return c(E(\`\${money(t.budget)} planned\`), 'cost not recorded', []);
  const by = Number((num(t.usd) - num(t.budget)).toPrecision(12)), part = arr(sums.partial).includes('usd');
  const tip = \`\${part ? 'at least ' : ''}\${money(t.usd)} of \${money(t.budget)} planned\${t.status === 'passed' ? '' : ', so far'}\`;
  if (by > 0) return c(\`<span class="txt t-stop">\${part ? 'at least ' : ''}\${E(money(by))} over</span>\`, tip);
  return c(!part && by === 0 ? 'on plan' : \`\${part ? 'at most ' : ''}\${E(money(Math.abs(by)))} under\`, tip);
}

/** Who has the task or had it last, and on hover who graded it. Filing a task is not having it. */
function whoCell(t) {
  const last = (kinds) => arr(t.history).findLast((h) => kinds.includes(h.kind))?.who;
  const who = t.who || last(['start', 'step', 'done']), grader = t.verdict?.who ?? last(['verdict']);
  const has = who || 'nobody has had it', graded = grader ? \`graded by \${grader}\` : 'not graded';
  return column('aw', who ? E(who) : DASH, \`\${has}, \${graded}\`, 'who', [said(has, true), said(graded)]);
}

// ---------- the rows ----------

const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/** A line of an opened task, without the task's id or title said again. */
function bareText(t, h) {
  const text = str(h.text), bare = text.startsWith(\`\${t.id} \`) ? text.slice(str(t.id).length + 1) : text;
  return h.kind === 'task' && bare === t.title ? 'filed' : bare;
}

/** The small lines of one task, newest first, under what its row does not show. Lines that say the same are one, with how many. */
function body(ui, t, more) {
  const line = \`<div class="aline small">\${more.filter((x) => x.text).map((x) => \`<span\${x.narrow ? ' class="aonly"' : ''}>\${E(x.text)}</span>\`).join('')}</div>\`;
  const by = new Map();
  for (const h of [...arr(t.history)].reverse()) {
    const text = bareText(t, h), key = \`\${h.kind}|\${text}\`;
    if (by.has(key)) by.get(key).n += 1; else by.set(key, { h, text, n: 1 });
  }
  const small = [...by.values()].map(({ h, text, n }) => \`<div class="ev sub">\${glyph(h)}<span class="k">\${E(kindOf(h))}</span><span class="t"><span title="\${E(text)}">\${E(short(text, 160))}</span>\${n > 1 ? \` <span class="small num">×\${n}</span>\` : ''}</span><span class="small num who" title="\${E(stamp(h.ts))}">\${h.who ? E(h.who) + ' · ' : ''}\${E(ago(h.ts, ui.now))}</span></div>\`).join('');
  return \`<div class="abody">\${line}<div class="small"><a href="\${E(taskHref(t.id))}">Open \${E(t.id)}</a></div>\${small}</div>\`;
}

function taskRow(S, ui, t) {
  const open = arr(ui.actOpen).includes(t.id), gone = t.claim_changed === true;
  const sums = arr(mod(S, 'spend').by_task).find((r) => r.name === t.id) ?? {};
  const state = { html: \`<span class="ast wst"\${tells(str(t.detail))}>\${CHEV}\${dot(gone ? 'stop' : t.tone)}<span>\${E(gone ? 'No longer holds' : stateWords(t))}</span></span>\`, more: [said(str(t.detail))] };
  const tries = num(t.attempts), changed = stamp(t.last);
  const columns = [state, { html: cell('at', \`<b>\${E(t.id)}</b> \${E(t.title)}\`), more: [] }, whoCell(t), column('an num', String(tries), '', 'tries', [said(plural(tries, 'try', 'tries'), true)]),
    timeCell(t, ui.now), tokensCell(t, sums), costCell(t, sums), planCell(t, sums), column('al num', E(ago(t.last, ui.now)), changed, 'last change', [said(\`changed \${changed}\`)])];
  const row = \`<button type="button" class="arow click" data-act="group" data-id="\${E(t.id)}" aria-expanded="\${open}">\${columns.map((c) => c.html).join('')}</button>\`;
  return row + (open ? body(ui, t, columns.flatMap((c) => c.more)) : '');
}

/** A change that belongs to no task: one line, with no numbers. */
function looseRow(ui, items) {
  const [e] = items, key = str(e.id), open = arr(ui.actOpen).includes(key);
  const one = (x, more) => \`<div class="arow aloose"><span class="ast">\${glyph(x)}<span class="k">\${E(kindOf(x))}</span></span><span class="at">\${x.task ? \`<b>\${E(x.task)}</b> \` : ''}<span title="\${E(x.text)}">\${E(short(x.text, 160))}</span>\${more}\${x.who ? \` <span class="small">· \${E(x.who)}</span>\` : ''}</span><span class="al num"\${tells(stamp(x.ts))}>\${E(ago(x.ts, ui.now))}</span></div>\`;
  return one(e, times(items.length, key, open)) + (items.length > 1 && open ? items.slice(1).map((x) => one(x, '')).join('') : '');
}

const HEADS = [['ast', 'Result'], ['at', 'Task'], ['aw', 'Who'], ['an', 'Tries'], ['atm', 'Time'], ['atk', 'Tokens'], ['acost', 'Cost'], ['aplan', 'Against plan'], ['al', 'Last change']];
const head = \`<div class="arow ahead" aria-hidden="true">\${HEADS.map(([cls, name]) => \`<span class="\${cls}">\${name}</span>\`).join('')}</div>\`;

/** The tasks and the changes of no task, in one list by time. Where two are of one moment, the later line of the ledger is first. */
function merged(S) {
  const feed = arr(S.feed), tasks = tasksOf(S), ids = new Set(tasks.map((t) => t.id)), place = new Map();
  feed.forEach((e, i) => { if (!place.has(e.task)) place.set(e.task, i); });
  const rows = [...tasks.map((t) => ({ t, ts: t.last, i: place.get(t.id) ?? feed.length })), ...feed.map((e, i) => ({ e, ts: e.ts, i })).filter((r) => !ids.has(r.e.task))];
  return rows.sort((a, b) => (ms(b.ts) ?? 0) - (ms(a.ts) ?? 0) || a.i - b.i);
}

/** The list of rows, under the heads. */
function rowsOf(S, ui, rows) {
  const looked = ms(arr(S.feed).find((e) => str(e.id) === ui.seen)?.ts);
  const groups = folded(rows, (r) => (r.e ? lineKey(r.e) : null));
  return head + dated(groups, (g) => g.items[0].ts, (g) => looked !== null && (ms(g.items[0].ts) ?? 0) <= looked,
    ({ items }) => (items[0].t ? taskRow(S, ui, items[0].t) : looseRow(ui, items.map((r) => r.e))));
}

export default function activity(S, ui) {
  const all = arr(S.feed), rows = merged(S), tasks = rows.filter((r) => r.t).length;
  const kinds = [...new Set(all.map(kindOf))].filter(Boolean).sort().map((k) => [k, k.replace(/^./, (x) => x.toUpperCase()), all.filter((e) => kindOf(e) === k).length]);
  const options = [['all', 'By task', tasks], ...(all.length ? [['lines', 'Every line', all.length], ...kinds] : [])];
  const filter = chosen('activity', ui, options), feed = filter === 'lines' ? all : all.filter((e) => kindOf(e) === filter);
  const counted = filter !== 'all' ? (feed.length ? \`latest \${plural(feed.length, 'entry', 'entries')}\` : '')
    : tasks ? \`\${plural(tasks, 'task')} changed\` : rows.length ? plural(rows.length, 'change') : '';
  const out = filter !== 'all' ? lines(S, ui, feed) : rows.length ? rowsOf(S, ui, rows) : '';
  return controls(counted, picker('activity', ui, 'Show entries of', options)) + card('', out || empty('Nothing recorded yet. The first entry comes from', HINT.task), ' data-feed="1"').replace('class="card"', 'class="card feed"');
}
`,
  "pages/board.js": `import { tally, E, arr, num, str, short, plural, money, isNum, on, tasksOf, taskHref, tone, runsOn, capName, empty, HINT, tells, aside, stateWords, answerWith, controls, picker, chosen, crewOf } from '../lib.js';

export function pips(steps) {
  const s = arr(steps);
  return s.length ? \`<span class="pips" role="img" aria-label="\${s.filter((x) => x.done).length} of \${s.length} steps done">\${s.map((x) => \`<b class="\${x.done ? 'd' : ''}" title="\${E(x.text)}"></b>\`).join('')}</span>\` : '<span></span>';
}

/** The tools a task is built on: the first two by name; an area with no tool, or none chosen, is left for the drawer. */
function toolsOf(t) {
  const named = arr(t.parts).filter((p) => p?.pick).map((p) => \`\${str(p.pick)}\${p.current === false ? ', since replaced' : ''}\`);
  return [...named.slice(0, 2), ...(named.length > 2 ? [\`+\${named.length - 2} more\`] : [])].join(' · ');
}

/** What stands at the end of a card: a bug's priority, how far work in hand has come, and what it cost. */
function footOf(S, t) {
  const usd = on(S, 'spend') && isNum(t.usd) && num(t.usd) > 0 ? money(t.usd) : '';
  const badge = t.priority ? \`<span class="badge t-\${tone(['P0', 'P1'].includes(t.priority) ? 'stop' : 'warn')}" title="bug priority">\${E(t.priority)}</span>\` : '';
  const steps = ['in_progress', 'needs'].includes(t.lane) && arr(t.steps).length ? pips(t.steps) : '';
  return badge || steps || usd ? \`<span class="cend num">\${badge}\${steps}\${usd ? \`<span>\${E(usd)}</span>\` : ''}</span>\` : '';
}

/** One task in two lines: which it is with how it stands and what it cost, then its title. Its wave is the label it stands under, and a tool all of the wave is
 *  built on is said on the wave's label. */
function taskCard(S, t, { shared = '', banded = true } = {}) {
  const tools = toolsOf(t), meta = [t.id, banded ? '' : t.wave, capName(S, t.capability) || (on(S, 'journey') ? t.domain : ''), tools === shared ? '' : tools].filter(Boolean).map(str);
  // Under Open a task that waits needs no more than what it waits for: the word is the colour's to say.
  const loud = (t.lane === 'needs' || t.lane === 'open' || t.label === 'No update') && t.label && t.label !== 'Ready';
  const says = !loud ? '' : t.label === 'Waiting' && t.detail ? str(t.detail).replace(/^on /, 'waits for ') : [stateWords(t), t.detail].filter(Boolean).join(' · ');
  const runs = runsOn(S, t.id).map((r) => \`<div class="small cline txt t-\${r.late ? 'stop' : 'live'}">\${r.late ? '✕ late' : '●'} \${E(short([r.id, r.where].filter(Boolean).join(' · '), 36))}</div>\`).join('');
  // A few words stand beside the id; a sentence, such as why it failed, takes a line of its own.
  const brief = says.length <= 24, state = says ? \`<span class="t-\${tone(t.label === 'Waiting' ? 'warn' : t.tone)} txt">\${E(short(says, 90))}</span>\` : '';
  const card = \`<a class="tcard" href="\${E(taskHref(t.id))}"><div class="small ctop"><span>\${E(meta.join(' · '))}</span>\${brief ? state : ''}\${footOf(S, t)}</div><b>\${E(t.title)}</b>\${brief ? '' : \`<div class="small cline">\${state}</div>\`}\${runs}</a>\`;
  // Outside the link, so that selecting the command does not open the task.
  const answer = answerWith(S, t);
  return answer ? \`<div>\${card}\${answer}</div>\` : card;
}

/** What the label of a wave says of it. \`first\` is its label on the leftmost lane with its cards: it alone has the second line, how much has passed and
 *  what was spent, and reads out the whole, so both are seen and heard once. Every label has the whole, its goal, tool and agents too, on hover. */
function waveLabel(S, { wave: w, shared }, first) {
  const { passed, total } = tally(S, 'waves', w.id), over = isNum(w.budget) && num(w.usd) > num(w.budget);
  const paid = on(S, 'spend') && (num(w.usd) > 0 || isNum(w.budget)) ? [money(num(w.usd)), ...(isNum(w.budget) ? [money(w.budget)] : [])] : [], cost = paid.join(' of ');
  const whole = [w.goal, \`\${passed} of \${total} passed\`, w.said || (cost && \`\${cost} spent\`), shared ? \`built on \${shared}\` : '', crewOf(S, w.id)].filter(Boolean).join(' · ');
  // Both ways of writing "of": the style sheet shows the slash where the lane is too narrow for the word.
  const of = '<span class="wide"> of </span><span class="narrow">/</span>';
  const hover = tells([w.title, whole].filter(Boolean).join(' · '));   // on the lines, not the link: a link's title is read out too
  const sum = first ? \`<span class="wsum" aria-hidden="true"\${hover}>\${passed}\${of}\${total}\${cost ? \` · <span\${over ? ' class="t-stop txt"' : ''}>\${paid.map(E).join(of)}</span>\` : ''}</span>\` : '';
  return \`<a href="#/timeline/list"><span class="wname"\${hover}>\${E(w.id)} \${E(w.title)}</span>\${sum}\${first ? aside(whole) : ''}</a>\`;
}
/** The tool every task of a wave is built on, where it is one and the same. */
const sharedBy = (tasks) => { const all = [...new Set(tasks.map(toolsOf))]; return tasks.length > 1 && all.length === 1 ? all[0] : ''; };

export default function board(S, ui) {
  const lanes = arr(S.lanes);
  const closed = new Set(arr(S.waves).filter((w) => w.status === 'closed').map((w) => w.id));
  const all = tasksOf(S).filter((t) => lanes.some((l) => l.id === t.lane));
  const old = all.filter((t) => closed.has(t.wave)), now = all.filter((t) => !closed.has(t.wave)), waves = arr(S.waves).filter((w) => !closed.has(w.id));
  const loose = now.filter((t) => !waves.some((w) => w.id === t.wave));
  const options = [['all', 'All open waves', now.length], ...waves.map((w) => [w.id, short(\`\${str(w.id)} \${str(w.title)}\`, 40), now.filter((t) => t.wave === w.id).length]),
    ...(waves.length && loose.length ? [['~none', 'Not in a wave', loose.length]] : []), ...(old.length ? [['~closed', 'Closed waves', old.length]] : [])];
  const filter = chosen('board', ui, options), live = filter === 'all' ? now : filter === '~closed' ? old : filter === '~none' ? loose : now.filter((t) => t.wave === filter);
  const head = controls(plural(live.length, 'task'), picker('board', ui, 'Show tasks of', options));
  const first = tasksOf(S).length ? '' : \`<div class="card note">\${empty('No tasks yet. File the first with', HINT.task)}</div>\`;
  // One group for each wave that has work here, in the same order in every lane, then what is in none. A project with no waves has no labels.
  const known = arr(S.waves), of = (id) => live.filter((t) => (known.some((w) => w.id === t.wave) ? t.wave : null) === id);
  const bands = [...known, null].map((w) => ({ wave: w, tasks: of(w ? w.id : null) })).filter((b) => b.tasks.length)
    .map((b) => ({ ...b, shared: sharedBy(b.tasks), first: lanes.find((l) => b.tasks.some((t) => t.lane === l.id))?.id }));
  const banded = bands.some((b) => b.wave);
  const order = arr(S.next), next = (t) => (order.includes(t.id) ? order.indexOf(t.id) : order.length);
  const group = (lane, band) => {
    let ts = band.tasks.filter((t) => t.lane === lane.id), hidden = 0;
    if (lane.id === 'passed') { const most = bands.length > 1 ? 3 : 5; ts = [...ts].sort((a, b) => str(b.last).localeCompare(str(a.last))); hidden = Math.max(0, ts.length - most); ts = ts.slice(0, most); }
    if (lane.id === 'open') ts = [...ts].sort((a, b) => next(a) - next(b));
    if (!ts.length) return '';
    const label = !banded ? '' : band.wave ? \`<h5 class="wlabel">\${waveLabel(S, band, lane.id === band.first)}</h5>\` : '<h5 class="wlabel loose"><span class="wname">Not in a wave</span></h5>';
    return \`<div class="wgroup">\${label}\${ts.map((t) => taskCard(S, t, { shared: band.shared, banded })).join('')}\${hidden ? \`<a class="small" href="#/timeline/list">\${hidden} older passed →</a>\` : ''}</div>\`;
  };
  return head + first + \`<div class="kan" style="--lanes:\${lanes.length || 1}">\${lanes.map((lane) => {
    const n = live.filter((t) => t.lane === lane.id).length;
    const says = [lane.says, filter !== 'all' ? 'Only what the filter shows.' : closed.size ? 'Closed waves are left out.' : ''].filter(Boolean).join(' ');
    return \`<section class="col" aria-label="\${E(lane.title)}"><h4\${tells(says)}>\${E(lane.title)}<span>\${n}</span></h4>\${aside(says)}\${n ? bands.map((b) => group(lane, b)).join('') : '<div class="empty">—</div>'}</section>\`;
  }).join('')}</div>\`;
}
`,
  "pages/decisions.js": `// Decisions, newest first: plain ones, the picks that say what an area is built on, and the owner's yes. Assumptions sit below, since
// a decision rests on them.
import { E, arr, str, short, ago, stamp, on, mod, std, builtHref, isNone, newest, at, taskLink, decisionLink, controls, card, table, empty, evidenceList, plural, notSigned, REPLACE, replaceWith, rowId, HINT } from '../lib.js';
import { sourcesCard } from './standards.js';


/** Where a decision stands, when that is more than "in force": replaced, struck with the task that proposed it, waiting, or the lock. */
function standing(S, d) {
  if (d.superseded) return d.replaced_by ? \`replaced by \${E(d.replaced_by)}\` : d.proposed ? \`proposed in \${taskLink(S, d.proposed)}, which did not pass\` : 'superseded';
  if (d.instead && !d.superseded) return \`proposed instead of \${decisionLink(d.instead)}\`;
  if (d.proposed) return \`proposed in \${taskLink(S, d.proposed)}, waiting for a grade\`;
  return d.id && std(S).lock?.id === d.id ? 'locked the project' : '';
}

const named = (d) => \`\${str(arr(d.areas)[0])}: \${isNone(d.pick) ? 'no tool needed' : str(d.pick)}\`;

/** What it says: a pick names its area and tool, what it was chosen over, and the owner's yes or that it waits for one; a yes names
 *  what it approves and the picks it covers now; the rest is the sentence. The yes is the owner's: whoever typed it recorded it. */
function said(S, d) {
  const areas = arr(d.areas), small = (x) => (x ? \`<div class="small">\${x}</div>\` : '');
  if (d.pick) {
    const yes = d.approved ? \`\${d.approved.whole ? 'the owner said yes' : \`the owner's yes is \${decisionLink(d.approved.id)}\`}\${d.approved.who ? \`, recorded by \${E(d.approved.who)}\` : ''}\` : !d.superseded && !d.proposed && !isNone(d.pick) ? 'waits for the owner\\'s yes' : '';
    return \`\${on(S, 'standards') ? \`<a href="\${E(builtHref(areas[0]))}"><b>\${E(named(d))}</b></a>\` : \`<b>\${E(named(d))}</b>\`}<div>\${E(d.text)}</div>\${small(arr(d.over).length ? \`over \${E(arr(d.over).map((o) => \`\${str(o?.name)}: \${str(o?.why)}\`).join('; '))}\` : '')}\${small(yes)}\`;
  }
  if (arr(d.approves).length) {
    const bound = arr(S.decisions).filter((p) => p?.pick && p.approved?.id === d.id);
    const covers = bound.map((p) => small(E(p.superseded ? \`covered \${named(p)}, since replaced\${p.replaced_by ? \` by \${str(p.replaced_by)}\` : ''}\` : \`covers \${named(p)}\`))).join('');
    return \`<b>yes to \${E(arr(d.approves).join(', '))}</b><div>\${E(d.text)}</div>\${covers || (d.superseded ? '' : small('covers nothing in force'))}\`;
  }
  return \`\${E(d.text)}\${areas.length ? \`<div class="small">for \${E(areas.map((a) => (a === 'all' ? 'every task' : a)).join(', '))}</div>\` : ''}\`;
}

function assumptions(S, ui) {
  const list = newest(mod(S, 'knowledge').assumptions);
  const rows = list.map((a) => \`<tr class="\${a.superseded ? 'superseded' : a.id === ui.open ? 'on' : ''}"\${at(a.id, ui.open)}><td>\${rowId('decisions', a.id, ui)}\${a.superseded ? \`<div class="small">\${a.replaced_by ? \`replaced by \${E(a.replaced_by)}\` : 'superseded'}</div>\` : ''}</td><td class="wrap">\${E(a.text)}\${a.superseded ? '' : replaceWith(ui, a.id, REPLACE.assumption(S, a))}</td><td class="small">\${E(a.scope ?? '')}</td><td class="small nw" title="\${E(stamp(a.ts))}">\${E(ago(a.ts, ui.now))}</td></tr>\`);
  return card('Assumptions', rows.length ? table(['ID', 'What the results depend on', 'Scope', 'When'], rows) : empty('No assumptions recorded yet. Record one with', HINT.assumption));
}

export default function decisions(S, ui) {
  const list = [...arr(S.decisions)].filter(Boolean).sort((a, b) => str(b.ts).localeCompare(str(a.ts)));
  const ruled = list.some((d) => d.rule);      // most projects never turn a rule by decision, and then there is no column for it
  const rows = list.map((d) => {
    const ev = evidenceList(d.evidence).join(', '), state = [standing(S, d), notSigned(d)].filter(Boolean).join(' · ');
    const theirs = d.signed === true || Boolean(d.rule || d.approved) || arr(d.approves).length > 0 || std(S).lock?.id === d.id;
    const redo = d.superseded || d.proposed ? '' : replaceWith(ui, d.id, REPLACE.decision(S, d), theirs, S);
    return \`<tr class="\${[d.superseded ? 'superseded' : '', d.id === ui.open ? 'on' : ''].filter(Boolean).join(' ')}"\${at(d.id, ui.open)}><td>\${rowId('decisions', d.id, ui)}\${state ? \`<div class="small">\${state}</div>\` : ''}</td><td class="wrap main">\${said(S, d)}\${redo}</td>\${ruled ? \`<td class="small">\${d.rule ? \`\${E(d.rule)}\${d.mode ? \` → <b>\${E(d.mode)}</b>\` : ''}\` : '—'}</td>\` : ''}<td class="small wrap" title="\${E(ev)}">\${E(short(ev, 70)) || '—'}</td><td class="small">\${E(d.who ?? '')}</td><td class="small nw" title="\${E(stamp(d.ts))}">\${E(ago(d.ts, ui.now))}</td></tr>\`;
  });
  // With standards off there is no page for what the project is built on, so the sources it kept show here.
  const sources = on(S, 'sources') && !on(S, 'standards') ? sourcesCard(S, ui, 'Sources', arr(mod(S, 'sources').items)) : '';
  return controls(list.length ? plural(list.length, 'decision') : '')
    + \`<div class="stack">\${card('', rows.length ? table(['ID', 'Decision', ...(ruled ? ['Rule'] : []), 'Evidence', 'By', 'When'], rows) : empty('No decisions yet. Record one with', HINT.decision))}\${on(S, 'knowledge') ? assumptions(S, ui) : ''}\${sources}</div>\`;
}
`,
  "pages/drawer.js": `// The drawer: one task, or one capability when the journey is on.
import { E, arr, obj, num, isNum, str, money, count, PRICE, ago, stamp, on, mod, byId, taskHref, taskLink, std, partLink, partNote, goalLink, waveLink, practiceLink, badge, taskBadge, evidenceList, webLink, runsOn, capName, capsOf, empty, taskIn, answerWith } from '../lib.js';
import { GLYPH, KIND } from './activity.js';

const close = '<button type="button" class="x" data-act="close" aria-label="Close">✕</button>';
const sec = (name, body) => (body ? \`<h3>\${name}</h3>\${body}\` : '');
const list = (items) => (items.length ? \`<ul>\${items.map((x) => \`<li>\${x}</li>\`).join('')}</ul>\` : '');

export function taskDrawer(S, id, ui) {
  const t = byId(S).get(id);
  if (!t) return \`\${close}<h2 id="dtitle">Not found: \${E(id)}</h2><div class="small">No task in this ledger has that id.</div>\`;
  const journey = on(S, 'journey');
  const where = journey ? [arr(mod(S, 'journey').stages).find((s) => s.id === t.stage)?.name ?? t.stage, arr(mod(S, 'journey').stages).flatMap((s) => arr(s.domains)).find((d) => d.id === t.domain)?.name ?? t.domain, capName(S, t.capability), capsOf(S).find((c) => c.id === t.capability)?.goals?.find((g) => g.id === t.goal)?.title ?? t.goal].filter(Boolean).map(str).join(' › ') : '';
  const v = t.verdict;
  const badges = \`\${taskBadge(t)}\${v ? \` \${badge(v.result === 'pass' ? 'good' : 'stop', 'verdict ' + str(v.result))}\` : ''}\${t.priority ? \` \${badge('warn', 'bug ' + str(t.priority))}\` : ''}\${on(S, 'spend') && isNum(t.usd) ? \` <span class="small num">\${E(money(t.usd))}</span>\` : ''}\`;
  const steps = arr(t.steps).map((s) => \`<div class="stepline\${s.done ? ' done' : ''}"><span aria-label="\${s.done ? 'done' : 'not done'}">\${s.done ? '✓' : '○'}</span><span>\${E(s.text)}</span></div>\`).join('');
  const needs = list(arr(t.needs).map((n) => \`\${taskLink(S, n.id)} \${E(n.title ?? '')} <span class="small">\${E(n.label ?? '')}</span>\`));
  const runs = list(runsOn(S, t.id).map((r) => \`\${r.late ? badge('stop', 'late') : badge('live', 'running')} <b>\${E(r.id)}</b> \${E(r.what ?? '')}\${r.where ? \` <span class="small">on \${E(r.where)}</span>\` : ''}\${r.collect ? \`<br><code>\${E(r.collect)}</code>\` : ''}\`));
  const claim = on(S, 'recheck') && (t.rerun || t.claim) ? \`\${t.rerun ? \`<div class="small">Replayed with (from the command line only):</div><pre class="code">\${E(t.rerun)}</pre>\` : ''}\${t.claim ? \`<div class="small">Claimed output:</div><pre class="code">\${E(str(t.claim))}</pre>\` : ''}\${arr(mod(S, 'recheck').changed).includes(t.id) ? badge('warn', 'changed on the last replay') : ''}\` : '';
  const srcs = on(S, 'sources') ? list(arr(mod(S, 'sources').items).filter((x) => x.task === t.id).map((x) => webLink(x.url))) : '';
  // The chain a task hangs on: the goals it moves, what its areas are built on, and the practices it started with.
  const m = std(S), held = on(S, 'standards');
  const moves = held ? list(arr(t.moves).map((g) => \`\${goalLink(g)} \${E(arr(m.goals).find((x) => x?.id === g)?.text)}\`)) : '';
  const built = held ? list(arr(t.parts).filter((p) => str(p?.area)).map((p) => partLink(p) + partNote(S, p))) : '';
  const practices = held ? list(arr(t.practices).map((p) => \`\${practiceLink(S, p)} \${E(arr(m.practices).find((x) => x?.id === p)?.text)}\`)) : '';
  const history = [...arr(t.history)].reverse().map((h) => {
    const ev = evidenceList(h.evidence).join(', ');
    return \`<div class="hist"><span aria-hidden="true">\${E(GLYPH[KIND[h.kind] ?? h.kind] ?? '·')}</span><span class="k">\${E(KIND[h.kind] ?? h.kind)}</span><span>\${E(h.text ?? '')}\${ev ? \`<div class="small">\${E(ev)}</div>\` : ''}<div class="small" title="\${E(stamp(h.ts))}">\${h.who ? E(h.who) + ' · ' : ''}\${E(ago(h.ts, ui.now))}</div></span></div>\`;
  }).join('');
  const owner = t.who ? \`\${E(t.who)}\${num(t.attempts) > 1 ? \` <span class="small">attempt \${num(t.attempts)}</span>\` : ''}\` : '';
  // What the work used, once it has been finished at all; what nobody said is unknown.
  const u = obj(t.used), finished = ['completed', 'passed', 'failed', 'retry'].includes(t.status) || isNum(u.tokens);
  const used = finished && t.used ? [isNum(u.tokens) ? \`\${count(u.tokens)} tokens\` : 'tokens unknown', str(u.model), PRICE[u.price] ? \`\${PRICE[u.price].toLowerCase()} price\` : '',
    on(S, 'spend') ? (isNum(t.usd) ? money(t.usd) : 'cost unknown') : ''].filter(Boolean).join(' · ') : '';
  return \`\${close}<div class="small">\${[E(t.id), t.wave ? waveLink(t.wave) : ''].filter(Boolean).join(' · ')}</div><h2 id="dtitle">\${E(t.title)}</h2>\${where ? \`<div class="small">\${E(where)}</div>\` : ''}<div class="badges">\${badges}</div>\${t.detail ? \`<div class="small">\${E(t.detail)}</div>\` : ''}\${answerWith(S, t)}
\${sec('Why', t.why ? \`<div>\${E(t.why)}</div>\` : '')}
\${sec('Moves', moves)}
\${sec('Built on', built)}
\${sec('Held to', practices)}
\${sec('Running', runs)}
\${sec('Steps', steps)}
\${sec('Done when', list(arr(t.acceptance).map(E)) || empty('No acceptance criteria.', ''))}
\${sec('Needs first', needs)}
\${sec('Notes', list(arr(t.notes).map((n) => E(typeof n === 'object' && n ? n.text : n))))}
\${sec('Owner', owner)}
\${sec('Used', used ? \`<div class="num">\${E(used)}</div>\` : '')}
\${sec('Validated by', t.validator ? \`<div>\${E(t.validator)}</div>\` : '')}
\${sec('Bug', t.severity || t.blast ? \`<div>severity \${E(t.severity ?? '—')} · blast radius \${E(t.blast ?? '—')}</div>\` : '')}
\${sec('Evidence', list(evidenceList(t.evidence).map((x) => \`<code>\${E(x)}</code>\`)))}
\${sec('Verdict', v ? \`<div>\${E(v.result)}\${v.who ? ' by ' + E(v.who) : ''} · <span class="small" title="\${E(stamp(v.ts))}">\${E(ago(v.ts, ui.now))}</span></div>\` : '')}
\${sec('Claim', claim)}
\${sec('Sources', srcs)}
\${sec('History', history || '<div class="empty">No activity yet.</div>')}\`;
}

export function capDrawer(S, id) {
  const c = capsOf(S).find((x) => str(x.id) === id);
  if (!c) return \`\${close}<h2 id="dtitle">Not found: \${E(id)}</h2><div class="small">The journey holds no capability with that id.</div>\`;
  const tasks = byId(S);
  const row = (tid) => { const t = tasks.get(str(tid)); return t ? \`<a href="\${E(taskHref(t.id))}">\${E(t.id)} \${E(t.title)}</a> \${taskBadge(t)}\` : E(tid); };
  const goals = list(arr(c.goals).map((g) => \`<b>\${E(g.title ?? g.id)}</b>\${g.why ? \`<div class="small">\${E(g.why)}</div>\` : ''}\${arr(g.acceptance).length ? \`<div class="small">Holds when: \${arr(g.acceptance).map(E).join(' · ')}</div>\` : ''}\${arr(g.functions).length ? \`<div class="small">How: \${arr(g.functions).map((f) => E(typeof f === 'object' && f ? f.name ?? f.title : f)).join(' · ')}</div>\` : ''}\${g.future ? \`<div class="small">Later: \${E(g.future)}</div>\` : ''}\${arr(g.tasks).map((t) => \`<div>\${row(t)}</div>\`).join('')}\`));
  const entities = arr(c.entities).map((e) => (typeof e === 'object' && e ? \`<span class="chip" title="\${E(e.note)}">\${E(e.name)}</span>\` : \`<span class="chip">\${E(e)}</span>\`)).join('');
  return \`\${close}<div class="small">\${[c.stage.name, c.domain.name].filter(Boolean).map(E).join(' › ')}\${c.tier ? \` · \${E(c.tier)}\` : ''}</div><h2 id="dtitle">\${E(c.name ?? c.id)}</h2>\${c.definition ? \`<div>\${E(c.definition)}</div>\` : ''}
\${sec('Work', list(arr(c.tasks).map(row)) || empty('No work filed. File a task with', taskIn('capability', c.id)))}
\${sec('Goals', goals)}
\${sec('Owns', entities)}
\${sec('Stories', list(arr(c.stories).map((s) => E(typeof s === 'object' && s ? s.story : s))))}
\${sec('In its domain', c.domain.definition || c.domain.goal ? \`<div class="small">\${E(c.domain.definition || c.domain.goal)}</div>\` : '')}\`;
}
`,
  "pages/how.js": `// How it works: one task's story in four steps, then the whole system on one map.
import { E, arr, obj, num, plural, mod, card, badge, str, short, aside, sentences } from '../lib.js';
import { callMap } from '../callmap.js';

/** The story, one screen for each letter. The commands in \`type\` each add a line, in order, in one project; those in \`read\` only look.
 *  \`record\` is what the command at \`key\` stores, without its time and its link to the line before; \`checks\` is what the tool does
 *  with it. After each screen the task has this label. A test runs all of it. */
export const STEPS = [
  { id: 'Learn', who: 'You set the goal, then any agent', say: 'Know what is wanted, and what others found out.',
    why: 'You say what you want and how it will be judged. The agent reads that, and past lessons, before it starts.',
    type: ['ldgr task "Make search fast" --accept "95 of 100 searches finish within 1 second" --step "find the slow part" --step "fix and measure" --who lead'], read: ['ldgr go', 'ldgr brief T1'],
    key: 0, checks: ['Is there a pass mark? If not, it warns', 'Is the title short? If not, it warns'],
    record: { id: 'L2', kind: 'task', who: 'lead', task: 'T1', title: 'Make search fast', text: 'Make search fast', acceptance: ['95 of 100 searches finish within 1 second'], steps: ['find the slow part', 'fix and measure'] },
    tone: 'ready', label: 'Ready', now: 'Waiting for someone to take it.' },
  { id: 'Do', who: 'One agent, Ana', say: 'One agent does the work and shows the proof.',
    why: 'One name on each task, so no two agents do the same work. No proof, no “done”.',
    type: ['ldgr start T1 --who ana', 'ldgr step T1 1 --who ana', 'ldgr step T1 2 --who ana', 'ldgr done T1 --who ana --evidence test:all-searches'], read: [],
    key: 3, checks: ['Is the task started? If not, it is refused', 'Is there proof? If not, it is refused'],
    record: { id: 'L6', kind: 'done', who: 'ana', task: 'T1', text: 'T1 completed', evidence: [{ type: 'test', ref: 'all-searches' }] },
    tone: 'warn', label: 'To grade', now: 'Ana says it is done. That is a claim, not yet a fact.' },
  { id: 'Grade', who: 'A different agent, Ben', say: 'Someone else says pass or fail.',
    why: 'Ben runs the test himself. If it fails, the reason goes on record and the task goes round again.',
    type: ['ldgr verdict T1 --result pass --who ben --evidence test:all-searches "97 of 100"'], read: [],
    key: 0, checks: ['Did Ben do any of this work? Then it is refused', 'Is there proof? If not, it is refused'],
    record: { id: 'L7', kind: 'verdict', who: 'ben', task: 'T1', result: 'pass', text: '97 of 100', evidence: [{ type: 'test', ref: 'all-searches' }], criteria: [{ criterion: '95 of 100 searches finish within 1 second', result: 'pass' }] },
    tone: 'good', label: 'Passed', now: 'Proven by someone who did not do the work.' },
  { id: 'Repeat', who: 'Ana, then everyone who follows', say: 'Save what you learned, then go again.',
    why: 'The next agent sees the lesson before starting, so every round begins knowing more than the last.',
    type: ['ldgr lesson "Test long searches as well as short ones" --pattern real-cases --who ana'], read: ['ldgr go'],
    key: 0, checks: ['Is it 200 characters or less? If not, it is refused', 'Does it name a pattern, so repeats can be counted? If not, it warns'],
    record: { id: 'L8', kind: 'lesson', who: 'ana', lesson: 'K1', text: 'Test long searches as well as short ones', pattern: 'real-cases' },
    tone: 'good', label: 'Passed', now: 'Finished, and the next task starts with the lesson.' },
];

/** The ledger loop: the goal goes in at the bottom, the task climbs the same four steps, proven work comes out at the top. The step in
 *  view is lit; the goal and the count are this project's own. With no step in view, none is lit. */
export function loop(S, at) {
  const x = 190, w = 118, h = 58, band = 27, top = 78, mid = 176, low = 336;
  const goal = arr(mod(S, 'standards').goals).find((g) => !g.superseded && !g.proposed), c = obj(S.counts), total = num(c.total), passed = num(c.passed), says = sentences(c.says, 'passed', 'total');
  const words = str(goal?.text).split(/\\s+/), fits = words.findIndex((_, i) => words.slice(0, i + 1).join(' ').length > 28), one = fits < 0 ? words.join(' ') : words.slice(0, Math.max(1, fits)).join(' '), two = fits < 0 ? '' : short(words.slice(Math.max(1, fits)).join(' '), 30);
  const v = (y) => \`M\${x - w} \${y}L\${x} \${y + h}L\${x + w} \${y}\`;
  const slab = (y, tall, cls) => \`<g class="\${cls}"><path class="face" d="M\${x - w} \${y}L\${x} \${y - h}L\${x + w} \${y}V\${y + tall}L\${x} \${y + tall + h}L\${x - w} \${y + tall}Z"/><path class="lid" d="M\${x - w} \${y}L\${x} \${y - h}L\${x + w} \${y}L\${x} \${y + h}Z"/>\${Array.from({ length: Math.round(tall / 5.4) }, (_, i) => \`<path class="leaf" d="\${v(y + (i + 1) * 5.4)}"/>\`).join('')}</g>\`;
  const label = (y, big, small, cls = '', tip = '') => \`<path class="wire \${cls}" d="M\${x + w + 10} \${y - 5}h20"/><text x="\${x + w + 38}" y="\${y}" class="lb \${cls}">\${E(big)}</text>\${small ? \`<text x="\${x + w + 38}" y="\${y + 17}" class="ls">\${E(small)}\${tip ? \`<title>\${E(tip)}</title>\` : ''}</text>\` : ''}\`;
  const steps = STEPS.map((s, i) => { const y = mid + band * (3 - i); return \`<g class="\${i === at ? 'lit' : ''}"><path class="band" d="M\${x - w} \${y}L\${x} \${y + h}L\${x + w} \${y}v\${band}L\${x} \${y + h + band}L\${x - w} \${y + band}Z"/>\${label(y + 19, s.id, '', i === at ? 'now' : '')}</g>\`; }).join('');
  return \`<svg class="hloop" viewBox="0 0 560 440" role="img" aria-label="\${E(\`The goal goes in at the bottom, the task goes round Learn, Do, Grade and Repeat, and proven work comes out at the top. Now showing \${STEPS[at]?.id ?? 'the goal and what is proven'}.\`)}">
\${slab(low, 26, 'plain')}\${slab(mid, band * 4, 'core')}\${steps}\${slab(top, 26, passed ? 'plain done' : 'plain')}
<path class="back" d="M\${x - 74} \${mid - 24}H48q-18 0-18 18V\${mid + band * 4 + 2}q0 18 18 18H\${x - w + 22}"/><path class="back" d="M\${x - w + 13} \${mid + band * 4 + 11}l10 9-10 9"/>
\${label(top + 18, 'Proven work', total ? \`\${passed} of \${plural(total, 'task')} passed\` : 'nothing yet', '', total ? says : '')}\${label(low + 18, 'Goal', goal ? one : 'you set it')}\${two ? \`<text x="\${x + w + 38}" y="\${low + 51}" class="ls">\${E(two)}</text>\` : ''}</svg>\${total ? aside(says) : ''}\`;
}

function story(S, at) {
  const s = STEPS[at];
  const rail = STEPS.map((x, i) => \`<button type="button" class="hstep\${i === at ? ' on' : ''}\${i < at ? ' past' : ''}" data-act="how" data-id="\${i}"\${i === at ? ' aria-current="step"' : ''}><span class="hnum">\${x.id[0]}</span><span class="hname">\${x.id}</span></button>\`).join('');
  const go = (i, label, cls) => \`<button type="button" class="\${cls}" data-act="how" data-id="\${i}">\${label}</button>\`;
  return card('Every task goes round the same loop', \`<div class="hrail">\${rail}</div>
<div class="hbody"><div><div class="small">Step \${at + 1} of \${STEPS.length} · \${E(s.who)}</div><h2 class="hsay">\${E(s.say)}</h2><p class="hwhy">\${E(s.why)}</p>
<div class="hnav">\${at > 0 ? go(at - 1, 'Back', 'hbtn') : ''}\${at < STEPS.length - 1 ? go(at + 1, \`Next: \${STEPS[at + 1].id}\`, 'hbtn main') : go(0, 'Go again', 'hbtn main')}</div><div class="hex"><h4>An example task, and what everyone sees</h4><div class="tcard htask"><b>T1 Make search fast</b><div class="cline">\${badge(s.tone, s.label)}</div><div class="small cline">\${E(s.now)}</div></div></div></div>
\${loop(S, at)}</div>\${flow(s)}\`);
}

/** One field to a line, as a person reads it; the file holds the same record on a single line. */
const pretty = (r) => \`{\\n\${Object.entries(r).map(([k, v]) => \`  <span class="hkey">"\${E(k)}"</span>: \${E(JSON.stringify(v))}\`).join(',\\n')}\\n}\`;
function flow(s) {
  const part = (n, name, body) => \`<div class="hpart"><h4>\${n}. \${name}</h4>\${body}</div>\`;
  const typed = [...s.type, ...s.read].map((c, i) => \`<div class="hcmd\${i === s.key ? ' on' : ''}">\${E(c).replace(/ (--[a-z]+)/g, ' <span class="nw">$1</span>')}</div>\`).join('');
  return \`<div class="hflow">\${part(1, 'The agent types a command', typed)}\${part(2, 'ldgr checks it', \`<ul class="hchecks">\${s.checks.map((c) => \`<li>\${E(c)}</li>\`).join('')}</ul>\`)}\${part(3, 'It is stored as JSON', \`<pre class="code">\${pretty(s.record)}</pre>\`)}</div>
<div class="small foot-note">\${s.type.length + s.read.length > 1 ? \`The record of the highlighted command is shown. \` : ''}\${s.read.length ? \`<b>\${s.read.map((c) => E(c)).join('</b> and <b>')}</b> only \${s.read.length > 1 ? 'read' : 'reads'} the ledger. \` : ''}ldgr adds the time and a link to the line before, then writes the record as one line at the end of <b>ledger.jsonl</b>. Agents never write JSON, and lines are never edited.</div>\`;
}

/** How the Rules page is read: what a warning leads to, and what an exception lets through. */
const bend = (S) => card('Rules warn first', \`<p>A rule in warn mode lets the work through and records why. After it warns on \${plural(num(obj(S.rules).ready_after, 3), 'separate task')} it is ready to enforce, and the owner decides.</p><p>An exception lets one task past one rule, once. Past wave-not-ready, that one start opens its areas for the rest of the wave.</p>\`);

export default function how(S, ui = {}) {
  const at = Math.min(STEPS.length - 1, Math.max(0, Math.trunc(num(obj(ui).how))));
  return \`<div class="stack">\${story(S, at)}\${card('The whole system, on one map', callMap(S, obj(ui)))}\${bend(S)}</div>\`;
}
`,
  "pages/journey.js": `// The journey, seen by phase or by the people who go through it.
import { E, arr, obj, num, str, words, on, mod, controls, card, table, bar, dot, capHref, capState, plural, HINT, cmd, tells, aside, sentences, switcher } from '../lib.js';
import { earlier, notYet, partOf, proposed } from './pitch.js';

function phases(S, ui) {
  const stages = arr(mod(S, 'journey').stages), head = controls(stages.length ? plural(stages.length, 'phase') : '', '', switcher('journey', ui));
  if (!stages.length) return head + card('', \`<div class="empty">The contract holds no journey yet. Open a version to fill in with \${cmd(HINT.draft)} then release it with \${cmd(HINT.release)}</div>\`);
  const cols = stages.map((s, i) => {
    const caps = arr(s.domains).flatMap((d) => arr(d.capabilities));
    const all = caps.reduce((n, c) => n + num(c.total), 0), done = caps.reduce((n, c) => n + num(c.passed), 0), says = sentences(obj(S.counts).says, 'passed', 'total');
    return \`<section class="card stage"><h3>Phase \${i + 1}</h3><h4>\${E(s.name)}</h4><div class="q" title="\${E(s.goal)}">\${E(s.question ?? '')}</div>\${bar([[all ? (100 * done) / all : 0, 'var(--good)']], '', \`\${done} of \${all} tasks passed\`)}<div class="small num"\${tells(says)}>\${done}/\${all} tasks passed</div>\${aside(says)}\${arr(s.domains).map((d) => \`<div class="domain"><div class="dn" title="\${E(d.definition || d.goal)}">\${E(d.name)}</div>\${arr(d.capabilities).map((c) => {
      const [t, say] = capState(S, c);
      return \`<a class="cap" href="\${E(capHref(c.id))}" aria-label="\${E(\`\${str(c.name)}: \${say}\`)}" title="\${E(say)}">\${dot(t)}<span class="cn">\${E(c.name)}</span><span class="small num">\${num(c.total) ? \`\${num(c.passed)}/\${num(c.total)}\` : ''}</span></a>\`;
    }).join('') || '<div class="small faint">no capabilities</div>'}</div>\`).join('')}</section>\`;
  }).join('');
  const legend = '<div class="legend">' + [['good', 'all passed'], ['live', 'in work, an agent on it'], ['warn', 'in work'], ...(on(S, 'recheck') ? [['stop', 'no longer holds']] : []), ['quiet', 'not started']].map(([t, l]) => \`<span>\${dot(t)} \${l}</span>\`).join('') + '</div>';
  return head + \`<div class="stack">\${legend}<div class="stages">\${cols}</div></div>\`;
}

function people(S, ui) {
  const p = obj(mod(S, 'journey').people), personas = arr(p.personas), outcomes = arr(p.outcomes), moments = arr(p.moments);
  const names = new Map(personas.map((x) => [str(x.id), str(x.name ?? x.id)]));
  const chips = (list) => arr(list).map((x) => \`<span class="chip">\${E(words(x))}</span>\`).join('');
  const persona = (x) => {
    const m = x.mental_state, state = typeof m === 'string' ? m : obj(m).state, basis = obj(m).basis;
    return card('', \`<h4 class="name">\${E(x.name ?? x.id)}</h4>\${state ? \`<div>\${E(state)}\${basis ? \` <span class="small">(\${E(basis)})</span>\` : ''}</div>\` : ''}\${['drives', 'frictions', 'delights'].map((k) => (arr(x[k]).length ? \`<h5>\${k}</h5>\${chips(x[k])}\` : '')).join('')}\`);
  };
  const outcome = (o) => card('', \`<h4 class="name">\${E(o.name ?? o.id)}</h4>\${arr(o.personas).length ? \`<div class="small">for \${arr(o.personas).map((id) => E(names.get(str(id)) ?? id)).join(', ')}</div>\` : ''}\${arr(o.measures).length ? \`<h5>measured by</h5>\${chips(o.measures)}\` : ''}\`);
  const stageName = (id) => arr(mod(S, 'journey').stages).find((s) => s.id === id)?.name ?? id;
  const rows = moments.flatMap((m) => {
    const views = Object.entries(obj(m.viewpoints));
    return (views.length ? views : [['', {}]]).map(([who, v]) => \`<tr><td><b>\${E(m.id)}</b></td><td>\${E(stageName(m.stage) ?? '—')}</td><td>\${E(names.get(who) ?? who) || '—'}</td><td class="wrap">\${E(obj(v).needs ?? '—')}</td><td class="wrap">\${E(obj(v).friction ?? '—')}</td></tr>\`);
  });
  const any = personas.length || outcomes.length || moments.length;
  return controls(any ? \`\${plural(personas.length, 'persona')} · \${plural(outcomes.length, 'outcome')}\` : '', '', switcher('journey', ui))
    + (any ? \`<div class="stack">\${personas.length ? \`<h3 class="sech">Who it serves</h3><div class="grid thirds">\${personas.map(persona).join('')}</div>\` : ''}\${outcomes.length ? \`<h3 class="sech">What they get</h3><div class="grid thirds">\${outcomes.map(outcome).join('')}</div>\` : ''}\${moments.length ? card('Moments', table(['Moment', 'Phase', 'Who', 'Needs', 'Friction'], rows)) : ''}</div>\`
      : card('', \`<div class="empty">The contract has no experience overlay yet. Open a version with \${cmd(HINT.draft)} add experience.yaml to it, then \${cmd(HINT.release)}</div>\`));
}

/** The journey as the foundation holds it: its phases in order, each with its areas, and who goes through it. */
const drawn = (r) => \`\${r.people ? \`<div class="small">Who goes through it: <b>\${E(r.people)}</b></div>\` : ''}<div class="stages">\${arr(r.phases).map((p, i) => \`<section class="card stage"><h3>Phase \${i + 1}</h3><h4>\${E(p.name)}</h4>\${arr(p.areas).map((a) => \`<div class="cap"><span class="cn">\${E(a)}</span></div>\`).join('')}</section>\`).join('')}</div>\`;
function ours(S, ui) {
  const p = partOf(S, 'journey');
  if (!p?.row && !p?.proposal) return notYet('What does the customer go through, from first step to last?', \` \${cmd(HINT.foundation)}\`, p);
  return \`<div class="stack">\${p.row ? drawn(p.row) : ''}\${proposed(S, p, drawn)}\${earlier(p, ui, drawn)}</div>\`;
}

/** Work tied to a journey in the contract is drawn from there; else the journey is the foundation's. */
export default (S, ui) => (!on(S, 'journey') || (!arr(mod(S, 'journey').stages).length && on(S, 'foundation')) ? ours : ui.view === 'people' ? people : phases)(S, ui);
`,
  "pages/lessons.js": `// Lessons: why work failed, what keeps coming back, and what was learned. A failure is the core's own record, so it shows with the
// knowledge module off; patterns and lessons need it on.
import { E, arr, obj, num, short, ago, stamp, on, mod, std, inForce, locked, newest, taskLink, practiceLink, evidenceLink, controls, card, fold, table, empty, plural, badge, cmd, REPLACE, replaceWith, rowId, at, HINT } from '../lib.js';

/** The newest lessons shown as they are; the older ones are folded, still in the page and still found by their address. */
const SHOWN = 12, FAILED_SHOWN = 5;
/** A few ids, and how many more. */
const few = (ids) => (ids.length > 6 ? \`\${ids.slice(0, 5).join(', ')} and \${ids.length - 5} more\` : ids.join(', '));

/** Every failed verdict: what was not met, the practice it broke, and the reason once someone has given it. */
function failed(S, ui) {
  const list = arr(S.failures).filter(Boolean), practices = arr(std(S).practices);
  if (!list.length) return '';
  const rows = list.map((f) => {
    const b = f.because ? obj(f.because) : null, title_ = arr(S.tasks).find((t) => t.id === f.task)?.title, proof = arr(f.evidence).map(evidenceLink).join(', ');
    const broke = arr(f.broke).map((id) => \`<div>\${practiceLink(S, id)} \${E(practices.find((p) => p?.id === id)?.text)}</div>\`).join('');
    return \`<tr><td>\${f.task ? \`<b>\${taskLink(S, f.task)}</b>\` : '—'}\${title_ ? \`<div class="small">\${E(short(title_, 40))}</div>\` : ''}</td><td class="wrap">\${E(f.text)}\${arr(f.unmet).map((u) => \`<div class="small">\${E(u)}</div>\`).join('')}\${proof ? \`<div class="small">\${proof}</div>\` : ''}</td><td class="wrap">\${broke || '—'}</td><td class="wrap">\${b ? \`\${E(b.text)}\${b.cause || b.resolution ? \`<div class="small">\${[b.cause, b.resolution].filter(Boolean).map((x) => \`<span class="chip">\${E(x)}</span>\`).join('')}</div>\` : ''}\` : '<span class="faint">not explained yet</span>'}</td><td class="small nw" title="\${E(stamp(f.ts))}">\${f.who ? \`\${E(f.who)} · \` : ''}\${E(ago(f.ts, ui.now))}</td></tr>\`;
  });
  const heads = ['Task', 'What failed', 'Practice broken', 'Why', 'Verdict'], older = rows.slice(FAILED_SHOWN);
  return card('Why work failed', table(heads, rows.slice(0, FAILED_SHOWN)))
    + (older.length ? fold(ui, 'lessons.failed', 'Older failures', plural(older.length, 'failure'), table(heads, older), false) : '');
}

export default function lessons(S, ui) {
  const fails = failed(S, ui);
  if (!on(S, 'knowledge')) return \`<div class="stack">\${fails || card('', empty('No work has failed. What is learned along the way is kept by the knowledge module:', 'ldgr module on knowledge'))}</div>\`;
  const k = mod(S, 'knowledge'), list = newest(k.lessons), patterns = [...arr(k.patterns)].sort((a, b) => num(b.count) - num(a.count));
  // A lesson that a practice in force names has been acted on: it reaches every task the practice applies to.
  const became = new Map(inForce(std(S).practices).filter((p) => p.from).map((p) => [p.from, p.id]));
  const acted = (l) => (became.has(l.id) ? \`became \${practiceLink(S, became.get(l.id))}\` : '');
  // What keeps coming back is worth a practice, where practices are held; the command is offered only while the rules can change.
  const held = on(S, 'standards'), due = held ? patterns.filter((p) => num(p.count) > 1 && !list.some((l) => l.pattern === p.pattern && became.has(l.id))) : [];
  const pat = patterns.length ? card(\`Patterns · \${patterns.length}\`, table(['Pattern', 'Lessons', 'Latest', ...(held ? ['Practice'] : [])], patterns.map((p) => {
    const mine = list.filter((l) => l.pattern === p.pattern), done = mine.map(acted).filter(Boolean);
    return \`<tr><td><span class="chip">\${E(p.pattern)}</span></td><td class="num">\${num(p.count)}\${mine.length ? ' · ' + E(few(mine.map((l) => l.id))) : ''}</td><td class="wrap">\${mine[0] ? E(mine[0].text) : '—'}</td>\${held ? \`<td class="nw">\${done.join(', ') || (due.includes(p) ? badge('warn', 'not a practice yet') : '—')}</td>\` : ''}</tr>\`;
  })) + (due.length && !locked(S) ? \`<div class="small foot-note">What keeps coming back is worth holding every task to. Give it a check: \${cmd(HINT.practice)}</div>\` : '')) : '';
  const drawn = (l) => \`<div class="card lesson\${l.superseded ? ' superseded' : ''}"\${at(l.id, ui.open)}><div class="small">\${[rowId('lessons', l.id, ui), l.scope ? E(l.scope) : '', l.pattern ? \`<span class="chip">\${E(l.pattern)}</span>\` : '', \`<span title="\${E(stamp(l.ts))}">\${E(ago(l.ts, ui.now))}</span>\`, acted(l), l.superseded ? (l.replaced_by ? \`replaced by \${E(l.replaced_by)}\` : 'superseded') : ''].filter(Boolean).join(' · ')}</div><div class="body">\${E(l.text)}</div>\${l.superseded ? '' : replaceWith(ui, l.id, REPLACE.lesson(S, l))}</div>\`, grid = (some) => \`<div class="grid thirds">\${some.map(drawn).join('')}</div>\`;
  const top = list.slice(0, SHOWN), older = list.slice(SHOWN);
  const rest = older.length ? fold(ui, 'lessons.older', 'Older lessons', plural(older.length, 'lesson'), grid(older), older.some((l) => l.id === ui.open)) : '';
  return controls(list.length ? plural(list.length, 'lesson') : '')
    + \`<div class="stack">\${fails}\${pat}\${list.length ? grid(top) + rest : card('', empty('No lessons yet. Record one with', HINT.lesson))}</div>\`;
}
`,
  "pages/overview.js": `import { E, arr, obj, num, isNum, str, short, plural, money, ago, ms, on, mod, tasksOf, byId, taskHref, taskLink, capsOf, capState, needing, needsOwner, needs, budget, tells, aside, sentences, std, inForce, goalMet, answerWith, notSigned, heldWave, waveLink, hrefTo, card, fold, table, bar, empty, cmd, NOT_PROTECTED, HINT, at } from '../lib.js';

const DAY = 864e5;
/** A figure with what it is called, a bar and a line of note. \`says\` is what the big number counts, \`tip\` is on hover of the note. */
const tile = (name, big, unit, meter, note, { says = '', tip = '', more = '' } = {}) => card(E(name), \`<div class="big num"\${tells(says)}>\${E(big)}\${unit ? \`<span class="unit">\${unit.startsWith('/') ? '' : ' '}\${E(unit)}</span>\` : ''}</div>\${meter}<div class="small"\${tells(tip || more)}>\${note}</div>\${aside([says, more].filter(Boolean).join(' '))}\`);

function progressTile(S) {
  const c = obj(S.counts), total = num(c.total), passed = num(c.passed), pct = (n) => (total ? (100 * num(n)) / total : 0);
  const meter = bar([[pct(passed), 'var(--good)', 'passed'], [pct(c.awaiting), 'var(--q3)', 'to grade'], [pct(c.live), 'var(--wip)', 'in progress'], [pct(c.stuck), 'var(--amber)', 'stuck']], '', \`\${passed} of \${total} tasks passed\`);
  return tile('Progress', String(passed), \`/\${total} tasks passed\`, meter, total ? \`\${num(c.live)} in progress · \${num(c.awaiting)} to grade\` : \`No tasks yet: \${cmd(HINT.task)}\`,
    { says: sentences(c.says, 'passed', 'total'), more: total ? sentences(c.says, 'live', 'awaiting') : '' });
}

function velocityTile(S, ui) {
  const v = obj(S.velocity), last7 = num(v.last7), prev7 = num(v.prev7), now = ui.now;
  const passed = tasksOf(S).filter((t) => t.status === 'passed' && t.verdict).map((t) => ms(t.verdict.ts)).filter((x) => x !== null);
  const perDay = Array.from({ length: 14 }, (_, i) => passed.filter((e) => e > now - (14 - i) * DAY && e <= now - (13 - i) * DAY).length);
  const max = Math.max(1, ...perDay), agrees = perDay.slice(7).reduce((a, x) => a + x, 0) === last7 && last7 + prev7 > 0;   // a sparkline that disagrees with the number is left out
  const spark = agrees ? \`<svg class="spark" viewBox="0 0 56 16" width="56" height="16" role="img" aria-label="tasks passed per day, last 14 days">\${perDay.map((n, i) => \`<rect x="\${i * 4}" y="\${16 - (16 * n) / max}" width="3" height="\${(16 * n) / max}" fill="var(--accent)"><title>\${n}</title></rect>\`).join('')}</svg>\` : '';
  return card('Velocity', \`<div class="split"><div class="big num"\${tells(v.says)}>\${last7}<span class="unit"> \${last7 === 1 ? 'task' : 'tasks'} this week</span></div>\${spark}</div>\${aside(v.says)}<div class="small">\${last7 === prev7 ? 'Same as' : \`\${Math.abs(last7 - prev7)} \${last7 > prev7 ? 'more' : 'fewer'} than\`} the week before</div>\`);
}

function trustTile(S, ui) {
  const r = mod(S, 'recheck'), total = num(r.total), matched = num(r.matched), changed = arr(r.changed);
  // Claims are counted by the last replay, so work with claims that was never replayed is named from the tasks.
  if (!total) return tile('Trust', '0', 'claims', bar([]), \`\${plural(claimed(S).length, 'claim')} never replayed: \${cmd(HINT.verify)}\`, { says: r.says });
  const note = r.checked ? \`\${changed.length} changed · checked \${E(ago(r.checked, ui.now))}\` : \`Never replayed: \${cmd(HINT.verify)}\`;
  return tile('Trust', String(matched), \`/\${total} claims replay\`, bar([[(100 * matched) / total, 'var(--good)'], [(100 * changed.length) / total, 'var(--amber)']], '', \`\${matched} of \${total} claims replay\`), note, { says: r.says, tip: changed.length ? 'changed: ' + changed.map(str).join(', ') : '' });
}

function budgetTile(S) {
  const { total, spent, uncosted, reserved, guard, left, says } = budget(S);
  const top = Math.max(guard ?? 0, total + reserved, 0.000001), pct = (n) => (100 * n) / top;
  const meter = bar([[pct(total), guard !== null && total > guard ? 'var(--red)' : 'var(--accent)', 'spent'], [pct(reserved), 'var(--q3)', 'reserved by plans']], guard !== null ? \`<i class="guard" style="left:\${Math.min(99.4, pct(guard)).toFixed(2)}%" title="\${E('limit ' + money(guard))}"></i>\` : '', \`\${spent} spent of \${money(guard)}\`);
  const room = left === null ? 'no limit set' : left >= 0 ? \`\${money(left)} left after reserves\` : \`\${money(-left)} over limit\`;
  return tile('Budget', spent, '', meter, E([room, uncosted].filter(Boolean).join(' · ')),
    { says: says.total, more: left === null ? '' : says.left });
}

/** Each capability is one of four, as the Journey page's dot says: done, no longer holds, not started (grey), and the rest in work. */
function targetTile(S) {
  const caps = capsOf(S), n = caps.length;
  const of = (c) => { const [tone] = capState(S, c); return tone === 'good' ? 'done' : tone === 'stop' ? 'gone' : tone === 'quiet' ? 'idle' : 'work'; };
  const states = caps.map(of), count = (state) => states.filter((s) => s === state).length;
  const done = count('done'), gone = count('gone');
  const note = [[count('work'), 'in work'], [count('idle'), 'not started'], [gone, gone === 1 ? 'no longer holds' : 'no longer hold']].filter(([k]) => k).map(([k, words]) => \`\${k} \${words}\`).join(' · ');
  return tile('Target', String(done), \`/\${n} capabilities done\`, bar([[(100 * done) / n, 'var(--good)'], [(100 * count('work')) / n, 'var(--wip)'], [(100 * gone) / n, 'var(--red)']], '', \`\${done} of \${n} capabilities done\`), \`\${note}\${note ? ' · ' : ''}<a href="#/journey">Journey</a>\`, { says: 'Capabilities whose every task a different agent passed.' });
}

/** How long something has been going: "3m", and under a minute said as such, so that "for <1m" reads on a phone. */
const since = (t, now) => ago(t, now).replace(' ago', '').replace('just now', '<1m');

/** How an agent stands, as said on its line. */
const AGENT = { working: ['', '● Working'], unsure: ['t-warn', '? Unsure'], asking: ['t-warn', '? Waits for an answer'], answered: ['', '✓ Answered, ready to carry on'],
  silent: ['t-stop', '✕ Silent'], ended: ['t-stop', '✕ Ended, no report'], done: ['', '✓ To grade'] };
const many = (n) => (n < 1000 ? String(n) : n < 1e6 ? \`\${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k\` : \`\${(n / 1e6).toFixed(1)}M\`);

/** A table that a narrow screen stacks: each cell carries its column's name, which it shows beside it. */
const stacked = (heads, rows) => \`<div class="stacked">\${table(heads, rows.map((cells) => \`<tr>\${cells.map(([cell, cls], i) => \`<td data-th="\${heads[i]}"\${cls || cell === '—' ? \` class="\${[cls, cell === '—' ? 'none' : ''].filter(Boolean).join(' ')}"\` : ''}>\${cell}</td>\`).join('')}</tr>\`))}</div>\`;

/** Each agent's line: how it stands, its step, what it has used where its program says, and when it was last heard from. */
function agentRows(S, ui, agents) {
  return agents.map((a) => {
    const [cls, word] = AGENT[a.state] ?? ['', a.state];
    const now = [a.steps ? \`Step \${num(a.step)} of \${num(a.steps)}\` : '', a.sure ? \`sure \${str(a.sure)}\` : '', a.toolCalls ? plural(num(a.toolCalls), 'tool call') : '',
      isNum(a.tokens) ? \`\${many(num(a.tokens))} tokens\` : 'tokens unknown', str(a.model), ...Object.entries(obj(a.facts)).map(([k, v]) => \`\${k}: \${str(v)}\`)].filter(Boolean).join(' · ');
    const said = a.question ? \`Asks: \${short(a.question, 110)}\` : a.answer ? \`\${str(a.answer.who)} answered\${notSigned(a.answer) ? ' (not signed)' : ''}: \${short(a.answer.text, 110)}\` : '';
    return [[cls ? \`<span class="txt \${cls}">\${word}</span>\` : word, 'nw'], [\`<b>\${E(a.who)}</b>\${a.program ? \` <span class="small">\${E(a.program)}</span>\` : ''}\`],
      [\`\${E(now)}\${said ? \`<div class="small">\${E(said)}</div>\` : ''}\${a.question ? answerWith(S, byId(S).get(str(a.task))) : ''}\`, 'wrap'], [a.task ? taskLink(S, a.task) : '—'], [E(ago(a.heard, ui.now)), 'num nw']];
  });
}

/** The one place running work is watched: each agent's line, and each run with the command that collects it. With none of these it is not
 *  there. A run that failed is no longer running: it is under Agents. An address that opens the card unfolds it. */
function running(S, ui) {
  const live = on(S, 'runs') ? arr(mod(S, 'runs').running) : [], agents = on(S, 'reports') ? arr(mod(S, 'reports').agents) : [], opened = ui.open === 'runs';
  if (!live.length && !agents.length) return '';
  const rows = live.map((r) => {
    const start = ms(r.started), end = ms(r.est_end);
    return [[r.late ? '<span class="t-stop txt">✕ Late</span>' : '● Running', 'nw'], [\`<b>\${E(r.id)}</b>\`], [E(r.what ?? ''), 'wrap'], [E(r.where ?? '—')], [r.task ? taskLink(S, r.task) : '—'], [start === null ? '—' : E(since(r.started, ui.now)), 'num nw'],
      [end === null ? '—' : E((end < ui.now ? 'was due ' : 'due ') + ago(r.est_end, ui.now)), 'num nw'], [r.collect ? \`<code>\${E(r.collect)}</code>\` : '—', 'wrap']];
  });
  const body = (agents.length ? stacked(['State', 'Agent', 'Now', 'Task', 'Heard'], agentRows(S, ui, agents)) : '')
    + (rows.length ? stacked(['State', 'Run', 'What', 'Where', 'Task', 'Running', 'End', 'Collect with'], rows) : '');
  return fold(opened ? { ...ui, folds: { ...ui.folds, 'ov.runs': true } } : ui, 'ov.runs', 'Running now', '', body, true, \` data-card="runs"\${at('runs', ui.open)}\`);
}

/** The reason without the task's own id in front of it, which the row already shows. */
function reason(a) {
  const why = str(a.why), id = str(a.id);
  const rest = id && why.startsWith(id) ? why.slice(id.length).replace(/^\\s*(is|:)?\\s*/, '') : why;
  return rest.replace(/^./, (x) => x.toUpperCase());
}

/** A long reason is cut, but never one that ends in what to type: half a command cannot be typed. */
const said = (text) => (/: ldgr [^:]+$/.test(text) ? text : short(text, 110));

const SEV = { stop: ['red', '✕'], warn: ['amber', '!'], info: ['blue', 'i'] };
const line = (cls, glyph, type, what) => \`<tr><td><span class="sev \${cls}" aria-hidden="true">\${glyph}</span> \${E(type)}</td><td>\${what}</td></tr>\`;
const kinds = (rows) => \`<table class="kinds"><thead class="sr"><tr><th scope="col">Type</th><th scope="col">What</th></tr></thead><tbody>\${rows.join('')}</tbody></table>\`;
/** One thing that wants someone: its type, what it is on, and why. A run that failed brings the command that collects it. */
function wants(S, a) {
  const [cls, glyph] = SEV[a.tone] ?? SEV.info, task = byId(S).get(str(a.id)), run = on(S, 'runs') ? arr(mod(S, 'runs').failed).find((r) => str(r?.id) && r.id === a.id) : null;
  const href = run ? '' : str(a.href).startsWith('#/') ? str(a.href) : task ? taskHref(a.id) : '';
  return line(cls, glyph, str(a.type), task?.title ? \`<a href="\${E(href)}"><b>\${E(a.id)}</b> \${E(short(task.title, 60))}</a><div class="small">\${E(said(reason(a)))}</div>\${a.type === 'Blocked' ? answerWith(S, task) : ''}\`
    : \`\${href ? \`<a href="\${E(href)}">\${E(said(str(a.why)))}</a>\` : E(said(str(a.why)))}\${run?.collect ? \`<div class="small"><code>\${E(run.collect)}</code></div>\` : ''}\`);
}

/** What can be started now, in a line: the owner's focus, and how much waits on the Board. */
function readyLine(S) {
  const n = arr(S.next).length, held = heldWave(S), focus = S.focus?.text ? \`<div class="small foot-note"><b>Focus:</b> \${E(S.focus.text)}</div>\` : '';
  return focus + (n ? \`<div class="small foot-note"><a href="#/board">\${n} \${n === 1 ? 'task is' : 'tasks are'} ready to start →</a></div>\` : held ? heldBack(held) : empty('Nothing is ready. File work with', HINT.task));
}

/** What only the owner can settle. It is why the page is opened, so it comes first. */
function needsYou(S) {
  const mine = needsOwner(S), { n, says } = needs(S);
  return card(\`Needs you\${n ? \` <span class="aside num"\${tells(says)}>\${n}</span>\` : ''}\`, (mine.length ? kinds(mine.map((a) => wants(S, a))) : '<div class="empty">✓ Nothing needs you</div>') + readyLine(S) + aside(says));
}

/** What the agents settle among themselves, folded: the owner sees that it is there and how much, and opens it to look. */
function agentsSettle(S, ui) {
  const theirs = needing(S);
  return theirs.length ? fold(ui, 'ov.agents', 'Agents', \`\${theirs.length} to settle\`, kinds(theirs.map((a) => wants(S, a))), false) : '';
}

/** What the project is measured on, and where each count stands. */
function goals(S) {
  const rows = inForce(std(S).goals).map((g) => \`<tr data-href="\${E(hrefTo('goals', g.id))}"><td><a href="\${E(hrefTo('goals', g.id))}"><b>\${E(g.id)}</b></a> \${E(short(g.text, 90))}</td><td>\${g.now ? \`<b>\${E(g.now)}</b>\` : '<span class="small">not measured yet</span>'}</td><td class="small">target \${E(g.target)}</td><td>\${goalMet(g)}</td></tr>\`);
  return card('Goals', rows.length ? \`<table class="list"><tbody>\${rows.join('')}</tbody></table>\` : empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal));
}

/** What a wave that may not start yet says: its work is filed and held back, so asking for more work would be wrong. */
const heldBack = (w) => \`<div class="empty">Nothing can start yet: \${waveLink(w.id)} waits. \${E(arr(w.waits).join('; '))}</div>\`;

/** The claims a replay would run again. */
const claimed = (S) => tasksOf(S).filter((t) => t.claim && t.status !== 'dropped');

/** The figures across the top, in order. One more is one entry: how to \`draw\` it and, when it needs data of its own, \`when\` that data
 *  is there and what shows \`otherwise\`. */
export const TILES = [
  { draw: targetTile, when: (S) => on(S, 'journey') && capsOf(S).some((c) => num(c.total) > 0), otherwise: progressTile },   // tasks name a capability
  { draw: trustTile, when: (S) => on(S, 'recheck') && claimed(S).length > 0 },
  { draw: velocityTile, when: (S) => num(obj(S.velocity).last7) + num(obj(S.velocity).prev7) > 0 },   // something has passed lately
  { draw: budgetTile, when: (S) => on(S, 'spend') },
];

export default function overview(S, ui) {
  const tiles = TILES.map((t) => (!t.when || t.when(S) ? t.draw : t.otherwise)).filter(Boolean).map((draw) => draw(S, ui));
  return \`<div class="stack">\${needsYou(S)}\${agentsSettle(S, ui)}\${running(S, ui)}<div class="grid tiles n\${tiles.length}">\${tiles.join('')}</div>
\${on(S, 'standards') ? goals(S) : ''}\${S.owner || !S.name ? '' : \`<div class="small">\${E(NOT_PROTECTED)}</div>\`}</div>\`;
}
`,
  "pages/pitch.js": `// Pitch and Domain: why the project exists, and what world it is in. What nobody has given yet is one small question, never a guess; what
// an agent proposed says who and where from, and how the owner makes it theirs.
import { E, arr, obj, str, card, cmd, fold, mod, on, plural, runOf, HINT } from '../lib.js';

/** One of the five as the project has it: from the foundation, and null with that module off. */
export const partOf = (S, id) => (on(S, 'foundation') ? arr(mod(S, 'foundation').parts).find((p) => p?.id === id) ?? null : null);
const yes = (S) => \`\${runOf(S)} foundation yes\`;

const source = (r) => \`<div class="small">\${E(\`\${str(r.id)}, by \${str(r.who)}\`)}\${arr(r.seen).length ? \`, seen in \${E(arr(r.seen).join(', '))}\` : ''}</div>\`;
/** What waits for the owner's yes, with what it would take the place of already on the page above it. */
export const proposed = (S, p, body) => (p?.proposal ? card(p.row ? 'Proposed instead' : 'Proposed', \`\${body(p.proposal)}\${source(p.proposal)}<div class="small foot-note">The owner says yes in their own terminal: <code>\${E(yes(S))}</code></div>\`) : '');
/** What the owner once signed and has since replaced. */
export const earlier = (p, ui, body) => (arr(p?.earlier).length ? fold(ui, \`was.\${p.id}\`, 'Earlier', plural(p.earlier.length, 'version'), arr(p.earlier).toReversed().map((r) => \`\${body(r)}\${source(r)}\`).join(''), false) : '');
const EMPTY = { later: 'Not needed yet.', open: 'Missing.' };
/** \`p\` says whether the work needs it by now; without the foundation nobody can tell. */
export const notYet = (question, how = '', p = null) => card('', \`<div class="empty">\${EMPTY[p?.state] ?? 'Not defined yet.'} \${E(question)}\${how}</div>\`);

const statement = (r) => \`<div class="statement">\${E(r.text)}</div>\`;
/** \`held\` is what the released contract already says, if anything; \`ask\` stands where nobody has said it. */
function one(S, ui, id, held, ask) {
  const p = partOf(S, id);
  if (!p?.row && !p?.proposal) return held || ask;
  return \`<div class="stack">\${p.row ? card('', statement(p.row)) : held}\${proposed(S, p, statement)}\${earlier(p, ui, statement)}</div>\`;
}

export function pitch(S, ui) {
  const n = obj(S.north_star), how = on(S, 'foundation') ? \` \${cmd(HINT.foundation)}\` : \` Open a version with \${cmd(HINT.draft)} say it in its north-star.yaml, then \${cmd(HINT.release)}\`;
  return one(S, ui, 'pitch', n.statement || n.positioning ? card('', \`\${n.statement ? \`<div class="statement">\${E(n.statement)}</div>\` : ''}\${n.positioning ? \`<div class="small">\${E(n.positioning)}</div>\` : ''}\`) : '', notYet('Why does this project exist?', how, partOf(S, 'pitch')));
}

export const domain = (S, ui) => one(S, ui, 'domain', '', notYet('What world is this project in?', on(S, 'foundation') ? \` \${cmd(HINT.foundation)}\` : '', partOf(S, 'domain')));
`,
  "pages/rules.js": `import { E, arr, obj, num, plural, day, ago, stamp, std, locked, controls, card, labelled, badge, taskLink, decisionLink, evidenceLink, notSigned, shq, NOT_PROTECTED, HINT, cmd, typed, on } from '../lib.js';
import { approach } from './standards.js';

/** Whether the rules can still change: who locked the project and with which decision, or the stage it has reached and why. */
function lock(S) {
  const m = std(S), l = m.lock ? obj(m.lock) : null, at = obj(m.stage);
  const unsigned = l && notSigned(arr(S.decisions).find((d) => d?.id === l.id));
  if (l) return card('Lock', \`<div>Locked by <b>\${E(l.who ?? 'the owner')}</b> on \${E(day(l.ts))}\${l.id ? \` · decision \${decisionLink(l.id)}\` : ''}\${unsigned ? \` · \${unsigned}\` : ''}</div><div class="small">A locked project holds its rules: the goals, the approach, the practices and the stack. None of them changes, and no pick, swap or yes is taken, until the owner unlocks it. The work goes on.</div>\`);
  // The command line gives an agent no locking command once there is a key, so this is where the owner finds it.
  const turn = at.name === 'ready to lock' ? \`<div class="small">The owner locks it, in their own terminal: \${typed(S, 'ldgr decision "why it is locked" --lock on --evidence file:notes.txt')}</div>\` : '';
  return at.name ? card('Lock', \`<div>Not locked. Stage: <b>\${E(at.name)}</b></div>\${at.why ? \`<div class="small">\${E(at.why)}</div>\` : ''}\${turn}\`) : '';
}

/** Whether an approval can be made by anyone who types a name, and which key signs when it cannot. */
function ownerKey(S) {
  const o = S.owner ? obj(S.owner) : null;
  if (!o) return card('Owner', \`<div>\${E(NOT_PROTECTED)}</div><div class="small">Anyone can type the owner's name.</div>\`);
  return card('Owner', \`<div>Approvals are signed with the owner's key <code>\${E(o.fingerprint)}</code></div><div class="small">Set \${E(day(o.since))} by \${E(o.who)}\${num(o.unsigned) ? \` · \${plural(num(o.unsigned), 'earlier approval is', 'earlier approvals are')} not signed\` : ''}</div>\`);
}

/** Each time the owner let one task past a rule, and on what grounds. */
function exceptions(S, ui) {
  const list = arr(S.exceptions).filter(Boolean);
  if (!list.length) return '';
  return card('Exceptions', labelled(['Task', 'Rule', 'Why', 'By', 'Evidence', 'When'], list.map((x) => \`<tr><td>\${x.task ? \`<b>\${taskLink(S, x.task)}</b>\` : '—'}</td><td><span class="chip">\${E(x.rule)}</span></td><td class="wrap">\${E(x.text)}</td><td class="small">\${E(x.who ?? '')}\${notSigned(x) ? \`<div>\${notSigned(x)}</div>\` : ''}</td><td class="small wrap">\${arr(x.evidence).map(evidenceLink).join(', ') || '—'}</td><td class="small nw" title="\${E(stamp(x.ts))}">\${E(ago(x.ts, obj(ui).now))}</td></tr>\`)));
}

/** What the owner types to make a rule strict, citing its warnings. No agent is offered it by the command line. */
const enforce = (w) => \`ldgr decision "why it must hold" --rule \${shq(w.rule)} --mode enforce \${arr(w.cite).map((id) => \`--evidence line:\${shq(id)}\`).join(' ')}\`;

export default function rules(S, ui) {
  const r = obj(S.rules), warnings = arr(r.warnings), enforced = arr(r.enforced), dayOne = arr(r.day_one);
  const five = card('The rules of the ledger', arr(r.five).length ? \`<ol class="five">\${arr(r.five).map((x) => \`<li>\${E(x)}</li>\`).join('')}</ol>\` : \`<div class="empty">No released contract holds the rules yet. Open one with \${cmd(HINT.draft)} then release it with \${cmd(HINT.release)}</div>\`);
  const chips = (list) => list.map((x) => \`<span class="chip">\${E(x)}</span>\`).join('');
  const hard = card('Enforced', \`<h4>From day one · \${dayOne.length}</h4>\${dayOne.length ? chips(dayOne) : '<div class="small">none listed</div>'}<h4>By decision · \${enforced.length}</h4>\${enforced.length ? chips(enforced) : '<div class="small">none yet: a decision citing warnings turns a rule on</div>'}\`);
  const rows = warnings.map((w) => \`<tr><td><b>\${E(w.rule)}</b></td><td class="num">\${num(w.count)}</td><td class="wrap">\${arr(w.tasks).map((t) => taskLink(S, t)).join(', ') || '—'}</td><td class="wrap">\${E(w.text ?? '')}\${w.fix ? \`<div class="small">Fix: \${E(w.fix)}</div>\` : ''}</td><td>\${w.ready ? badge('warn', 'ready to enforce') : badge('quiet', 'warn mode')}\${w.ready && arr(w.cite).length && !locked(S) ? \`<div class="small">The owner turns it on, in their own terminal: \${typed(S, enforce(w))}</div>\` : ''}</td></tr>\`);
  const warn = card('Warnings', (rows.length ? labelled(['Rule', 'Times', 'Tasks', 'What happened', 'Status'], rows) : '<div class="empty">✓ No rule has warned yet.</div>'));
  return controls(dayOne.length + enforced.length ? \`\${plural(dayOne.length + enforced.length, 'rule')} enforced\` : '') + \`<div class="stack"><div class="grid halves">\${five}\${hard}</div><div class="grid halves">\${ownerKey(S)}\${lock(S)}</div>\${on(S, 'standards') ? approach(S) : ''}\${warn}\${exceptions(S, ui)}</div>\`;
}
`,
  "pages/spend.js": `import { E, arr, num, isNum, str, short, money, count, costOf, PRICE, day, ms, mod, budget, tasksOf, taskLink, controls, card, table, bar, empty, fold, folding, CLOSED_SHOWN, HINT, tells, aside, switcher } from '../lib.js';

/** Words for the latest day of spend, from the series, so the label can never claim a window it did not measure. */
export function latestSpend(S, ui) {
  const s = mod(S, 'spend');
  const series = [...arr(s.series)].sort((a, b) => str(a.date).localeCompare(str(b.date)));
  const last = series[series.length - 1];
  if (isNum(s.day)) return \`\${money(s.day)} today\`;
  if (!last) return 'nothing spent yet';
  return str(last.date).slice(0, 10) === day(new Date(ui.now).toISOString()) ? \`\${money(last.usd)} today\` : \`\${money(last.usd)} on \${str(last.date).slice(0, 10)}\`;
}

function chart(series, guard, { narrow, room }) {
  const pts = series.map((r) => ({ t: ms(r.date), date: str(r.date).slice(0, 10), usd: num(r.usd), cum: num(r.cum) })).filter((r) => r.t !== null).sort((a, b) => a.t - b.t);
  if (!pts.length) return empty('No spend recorded yet. Record a cost with', HINT.cost);
  const W = Math.max(300, room || (narrow ? 380 : 1000)), H = narrow ? 210 : 240, L = 58, R = 20, T = 16, B = 30;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, max = Math.max(guard ?? 0, ...pts.map((r) => r.cum), 0.01) * 1.08;
  const X = (t) => (t1 === t0 ? (L + W - R) / 2 : L + ((W - L - R) * (t - t0)) / (t1 - t0)), Y = (v) => H - B - ((H - T - B) * v) / max;
  const line = pts.map((r) => \`\${X(r.t).toFixed(1)},\${Y(r.cum).toFixed(1)}\`).join(' ');
  const grid = [0, 0.5, 1].map((f) => { const v = (max / 1.08) * f; return \`<line class="grid" x1="\${L}" x2="\${W - R}" y1="\${Y(v).toFixed(1)}" y2="\${Y(v).toFixed(1)}"/><text x="\${L - 8}" y="\${(Y(v) + 4).toFixed(1)}" text-anchor="end">\${E(money(v))}</text>\`; }).join('');
  const guardLine = guard === null ? '' : \`<line x1="\${L}" x2="\${W - R}" y1="\${Y(guard).toFixed(1)}" y2="\${Y(guard).toFixed(1)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="\${W - R}" y="\${(Y(guard) - 6).toFixed(1)}" text-anchor="end">limit \${E(money(guard))}</text>\`;
  const dots = pts.map((r) => \`<g class="pt"><circle class="hit" cx="\${X(r.t).toFixed(1)}" cy="\${Y(r.cum).toFixed(1)}" r="12"/><circle cx="\${X(r.t).toFixed(1)}" cy="\${Y(r.cum).toFixed(1)}" r="4" fill="var(--accent)"/><title>\${E(r.date)} · \${E(money(r.usd))} that day · \${E(money(r.cum))} in total</title></g>\`).join('');
  return \`<div class="xscroll"><svg class="chart" viewBox="0 0 \${W} \${H}" width="\${W}" height="\${H}" role="img" aria-label="Cumulative spend by day">\${grid}\${guardLine}<polyline points="\${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>\${dots}<text x="\${L}" y="\${H - 8}">\${E(pts[0].date)}</text>\${t1 !== t0 ? \`<text x="\${W - R}" y="\${H - 8}" text-anchor="end">\${E(pts[pts.length - 1].date)}</text>\` : ''}</svg></div>\`;
}

/** How many tasks with no cost are named before the rest are counted. */
const NAMED = 20;
/** With more tasks than this, the list by task starts folded. */
const TASKS_SHOWN = 10;
/** What was spent, grouped one way: its tokens and its cost, each "unknown" where nobody said. */
const grouped = (first, rows, name) => (rows.length ? table([first, 'Tokens', 'Cost'], rows.map((r) => \`<tr><td>\${name(str(r.name))}</td><td class="num">\${E(count(r.tokens))}</td><td class="num">\${E(costOf(r.usd))}</td></tr>\`))
  : empty('Nothing recorded yet. Record a cost with', HINT.cost));

export default function spend(S, ui) {
  const s = mod(S, 'spend'), { spent, uncosted, reserved, guard, left, says } = budget(S);
  const tile = (name, big, what, note = '') => card(E(name), \`<div class="big num"\${tells(what)}>\${E(big)}</div>\${note ? \`<div class="small">\${E(note)}</div>\` : ''}\${aside(what)}\`);
  const tiles = \`<div class="grid tiles n4">
\${tile('Spent', spent, says.total, spent === 'unknown' ? '' : latestSpend(S, ui))}
\${tile('Limit', guard === null ? 'not set' : money(guard), says.guard)}
\${tile('Reserved', money(reserved), says.reserved)}
\${tile(left < 0 ? 'Over limit' : 'Left', left === null ? '—' : money(Math.abs(left)), says.left)}</div>\`;
  const vendors = [...arr(s.by_vendor)].sort((a, b) => num(b.usd) - num(a.usd)), vmax = Math.max(0.000001, ...vendors.map((v) => num(v.usd)));
  const byVendor = card('By vendor', vendors.length ? vendors.map((v) => \`<div class="vrow"><div class="split"><span>\${E(v.vendor || 'unnamed')}</span><span class="num">\${E(money(v.usd))}</span></div>\${bar([[(100 * num(v.usd)) / vmax, 'var(--accent)']])}</div>\`).join('') : empty('No vendor yet. Record a cost with', HINT.cost));
  const waves = arr(s.by_wave);
  const waveTable = (rows) => table(['Wave', 'Spent', 'Budget', 'Used'], rows.map((w) => {
    const used = isNum(w.used) ? num(w.used) : null, over = w.over === true;
    return \`<tr><td><b>\${E(w.wave ?? 'no wave')}</b></td><td class="num">\${E(w.usd === null ? 'unknown' : money(num(w.usd)))}</td><td class="num">\${E(money(w.budget))}</td><td class="meter"\${used === null ? '' : tells(says.used)}>\${used === null ? \`<span class="small">\${isNum(w.budget) ? 'unknown' : 'no budget'}</span>\` : \`\${bar([[used, over ? 'var(--red)' : 'var(--good)']])}<span class="small num\${over ? ' t-stop txt' : ''}">\${used}%\${over ? ' over' : ''}</span>\`}</td></tr>\`;
  }));
  // Many closed waves are folded under the ones still in work, with how many there are.
  const shut = new Set(arr(S.waves).filter((w) => w.status === 'closed').map((w) => w.id));
  const closed = waves.filter((w) => shut.has(w.wave)), many = closed.length > CLOSED_SHOWN;
  const byWave = card('By wave', waves.length ? waveTable(many ? waves.filter((w) => !shut.has(w.wave)) : waves)
    + (many ? \`<div class="fold">\${folding(ui, 'spend.closed', 'h4', 'Closed waves', String(closed.length), waveTable(closed), false)}</div>\` : '') + aside(says.used)
    : empty('No wave has spend yet. Give a wave a budget with', HINT.budgetWave));
  const byModel = card('By model', grouped('Model', arr(s.by_model), (n) => E(n)));
  const byPrice = card('By batch or real time', grouped('Price', arr(s.by_price), (n) => E(PRICE[n] ?? n)));
  const titles = new Map(tasksOf(S).map((t) => [str(t.id), str(t.title)]));
  const rows = arr(s.by_task);
  const byTask = fold(ui, 'spend.tasks', 'By task', String(rows.length), grouped('Task', rows, (n) => (titles.has(n) ? \`<b>\${taskLink(S, n)}</b> \${E(short(titles.get(n), 60))}\` : E(n === 'unknown' ? 'no task' : n))), rows.length <= TASKS_SHOWN);
  // Those left out of the sum are named, the first of them where there are many.
  const none = arr(s.uncosted_tasks), named = none.slice(0, NAMED).map((id) => taskLink(S, id)).join(', ');
  const note = uncosted ? \`<div class="small foot-note">\${E(uncosted)}\${named ? \`: \${named}\${none.length > NAMED ? \` and \${none.length - NAMED} more\` : ''}\` : ''}. Unknown, not $0.</div>\` : '';
  const sub = spent === 'unknown' ? \`spent unknown\${guard === null ? '' : \`, limit \${money(guard)}\`}\` : guard === null ? \`\${spent} spent\` : \`\${spent} of \${money(guard)} limit\`;
  const shown = ui.view === 'vendor' ? byVendor : ui.view === 'model' ? \`<div class="grid halves">\${byModel}\${byPrice}</div>\` : byWave;
  return controls(sub, '', switcher('spend', ui)) + \`<div class="stack">\${tiles}\${card('Cumulative spend', chart(arr(s.series), guard, ui))}\${shown}\${byTask}\${note}</div>\`;
}
`,
  "pages/standards.js": `// The two pages of the standards module. Goals: what must be true, how it is counted and what moves it. Stack: one
// part to an area, and the practices each part is held to.
import { E, arr, obj, num, str, short, plural, ago, day, stamp, on, mod, tasksOf, taskLink, std, locked, partsOf, inForce, builtHref, builtOn, partLink, partNote, goalLink, waveLink, decisionLink, at, goalMet, isNone, evidenceLink, webLink, shq, controls, card, fold, labelled, empty, cmd, HINT, badge, taskBadge, tells, aside, tally, notSigned, REPLACE, replaceWith, rowId, typed } from '../lib.js';

const CONFIDENCE = { here: ['good', 'Proven here'], elsewhere: ['info', 'Proven elsewhere'], new: ['warn', 'New: try it first'] };
const cell = (label, value) => (value ? \`<div><h4>\${label}</h4>\${value}</div>\` : '');
const lines = (items) => items.map((x) => \`<div>\${x}</div>\`).join('');
const turnedDown = (over) => arr(over).map((o) => E(\`\${str(o?.name)}: \${str(o?.why)}\`));
const decisionOf = (S, id) => obj(arr(S.decisions).find((d) => d?.id === id));
const replacedBy = (r) => (r.replaced_by ? \`<div class="small">replaced by \${E(r.replaced_by)}</div>\` : '');

/** What a recon has proposed and nobody has graded yet. A proposal that was struck is never shown. */
function waiting(S, kinds) {
  const m = std(S), waits = (r) => r && r.proposed && !r.superseded, replaces = (r) => (arr(r.replaces).length ? \`<div class="small">replaces \${E(arr(r.replaces).join(', '))}</div>\` : '');
  const rows = [
    ...arr(m.goals).filter(waits).map((g) => [g, E(g.text) + replaces(g), E(\`\${str(g.measure)}, target \${str(g.target)}\`)]),
    ...(kinds === 'all' ? arr(m.practices).filter(waits).map((p) => [p, E(p.text) + replaces(p), E(p.check)]) : []),
    ...(kinds === 'all' ? arr(S.decisions).filter((d) => waits(d) && d.pick).map((d) => [d, \`<b>\${E(\`\${str(arr(d.areas)[0])}: \${isNone(d.pick) ? 'no tool needed' : str(d.pick)}\`)}</b><div>\${E(d.text)}</div>\${lines(turnedDown(d.over).map((x) => \`<span class="small">not \${x}</span>\`))}\`, arr(d.evidence).map(evidenceLink).join(', ')]) : []),
  ];
  if (!rows.length) return '';
  return card('Proposed, waiting for a grade', labelled(['', 'Proposal', 'Check or source', 'From'], rows.map(([r, what, check]) => \`<tr><td><b>\${E(r.id)}</b></td><td class="wrap">\${what}</td><td class="wrap small">\${check}</td><td>\${taskLink(S, r.proposed)}</td></tr>\`))
    + '<div class="small foot-note">These come into force when a different agent passes the task that proposed them.</div>');
}

// ---------- Goals ----------

function goalCard(S, g, ui) {
  const open = obj(ui).open;
  // Dropped work moves nothing. How much of the rest has passed is said before the list, which may be long.
  const parts = partsOf(S).filter((p) => arr(p.goals).includes(g.id)), waves = arr(S.waves).filter((w) => arr(w.moves).includes(g.id)), work = tally(S, 'goals', g.id);
  const proof = arr(g.evidence).map(evidenceLink).join(', ');
  const behind = g.now ? [g.by ? \`counted by \${E(g.by)}\` : '', g.measured ? E(day(g.measured)) : ''].filter(Boolean).join(' · ') + (proof ? \`<div class="small">\${proof}</div>\` : '') : '';
  const movers = [['Parts', parts.map((p) => partLink(p) + partNote(S, p)).join(' · ')], ['Waves', waves.map((w) => waveLink(w.id, w.title)).join(', ')],
    ['Tasks', work.total ? \`<span\${tells(work.says)}>\${work.passed} of \${work.total} passed</span> <span class="small">\${work.tasks.map((id) => taskLink(S, id)).join(', ')}</span>\${aside(work.says)}\` : '']].filter(([, x]) => x);
  return card(\`\${rowId('goals', g.id, ui)} \${E(g.text)} <span class="aside">\${goalMet(g) || (g.now ? '' : badge('quiet', 'not measured yet'))}</span>\`,
    \`<div class="handoff">\${cell('Counted', \`<div>\${E(g.measure)}</div>\`)}\${cell('Now', \`<div>\${g.now ? \`<b>\${E(g.now)}</b>\` : '<span class="faint">—</span>'}</div>\`)}\${cell('Target', \`<div>\${E(g.target)}</div>\`)}\${cell('Behind the count', behind && \`<div>\${behind}</div>\`)}</div>
<div class="ruled"><h4>Moved by</h4>\${movers.length ? lines(movers.map(([name, list]) => \`<span class="small">\${name}</span> \${list}\`)) : '<div class="faint">nothing yet</div>'}</div>\${replaceWith(ui, g.id, REPLACE.goal(S, g))}\`, \` data-goal="\${E(g.id)}"\${at(g.id, open)}\`);
}

export function goals(S, ui) {
  const all = arr(std(S).goals), live = inForce(all), gone = all.filter((g) => g && g.superseded && !g.proposed);
  return controls(live.length ? plural(live.length, 'goal') : '')
    + \`<div class="stack">\${live.length ? live.map((g) => goalCard(S, g, ui)).join('') : card('', locked(S) ? empty('No goal. The project is locked, so its rules do not change.', '') : empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal))}\${waiting(S, 'goals')}\${gone.length
      ? fold(ui, 'go.gone', 'No longer aimed at', String(gone.length), labelled(['', 'What had to be true', 'Counted', 'Target'], gone.map((g) => \`<tr class="superseded"><td><b>\${E(g.id)}</b>\${replacedBy(g)}</td><td class="wrap">\${E(g.text)}</td><td class="wrap">\${E(g.measure)}</td><td>\${E(g.target)}</td></tr>\`)), false) : ''}</div>\`;
}

// ---------- Stack ----------

/** How the project does things, for the Rules page. */
export function approach(S) {
  const a = std(S).approach ? obj(std(S).approach) : null;
  if (!a) return card('Principles and approach', locked(S) ? empty('Not stated. The project is locked, so its rules do not change.', '') : empty('Not stated yet. Say how it will be done, and how you will know:', HINT.approach));
  const [tone, word] = CONFIDENCE[a.confidence] ?? ['quiet', 'Not stated'], principles = arr(a.principles);
  return card('Principles and approach', \`\${principles.length ? \`<ol class="five">\${principles.map((p) => \`<li>\${E(p)}</li>\`).join('')}</ol>\` : ''}<div class="handoff\${principles.length ? ' ruled' : ''}">\${cell('How', \`<div>\${E(a.text)}</div>\`)}\${cell('Tests', \`<div>\${E(a.tests)}</div>\`)}\${cell('Confidence', \`<div>\${badge(tone, word)}</div>\`)}\${cell('Not decided', lines(arr(a.unknown).map(E)) || '<div class="faint">Nothing open</div>')}</div>\`);
}

const areaName = (a) => (a === 'all' ? 'Every task' : a === 'ui' || a === 'ai' ? a.toUpperCase() : str(a).replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase()));
/** How a practice has done: first-time passes when it has been judged, where it came from when it has not, and the tasks that broke it. */
const record = (S, p) => [num(p.judged) ? \`\${num(p.first)} of \${plural(num(p.judged), 'task')} passed first time\` : E(p.basis), arr(p.broken).length ? \`broken on \${arr(p.broken).map((t) => taskLink(S, t)).join(', ')}\` : ''].filter(Boolean).join(' · ');
const origin = (S, p) => (!p.from ? '' : \`<div class="small">from \${/^K/.test(str(p.from)) ? \`lesson \${on(S, 'knowledge') ? \`<a href="#/lessons">\${E(p.from)}</a>\` : E(p.from)}\` : taskLink(S, p.from)}</div>\`);
const practiceTable = (S, ui, list, back = '', open = str(obj(ui).open)) => labelled(['', 'Practice', 'Check', 'Record'], list.map((p) => \`<tr\${p.superseded ? ' class="superseded"' : p.id === open ? ' class="on"' : ''}\${at(p.id, open)}><td>\${p.superseded ? \`<b>\${E(p.id)}</b>\${replacedBy(p)}\` : rowId('built', p.id, ui, back)}</td><td class="wrap">\${E(p.text)}\${origin(S, p)}</td><td class="wrap small">\${E(p.check)}</td><td class="small">\${record(S, p)}\${p.superseded ? '' : replaceWith(ui, p.id, REPLACE.practice(S, p))}</td></tr>\`));

/** A source the ledger saved a copy of says so, with the note typed beside it. */
function sourceLines(S, p) {
  const kept = on(S, 'sources'), items = kept ? arr(mod(S, 'sources').items) : [];
  const saved = (u) => { const s = items.find((x) => x?.url === u); return s ? \`\${s.note ? \` \${E(s.note)}\` : ''} <span class="small">saved <code title="\${E(s.hash)}">\${E(short(s.hash, 9))}</code></span>\` : ''; };
  const cited = arr(p.evidence).map((e) => (e && typeof e === 'object' ? str(e.ref) : str(e).replace(/^url:/, '')));
  // A source may have backed a pick that was replaced since: it stays, and says which.
  const old = (u) => { const d = arr(p.earlier).map((id) => decisionOf(S, id)).find((x) => arr(x.evidence).some((e) => e?.ref === u)); return d ? \` <span class="small">for \${E(d.pick)}, an earlier pick</span>\` : ''; };
  return [...arr(p.evidence).map((e, i) => evidenceLink(e) + saved(cited[i])), ...(kept ? arr(p.sources).filter((u) => !cited.includes(u)).map((u) => webLink(u) + saved(u) + old(u)) : [])];
}

/** One part opened: why, what was turned down, where it came from, what it is held to, what it replaced and who builds on it. */
function detail(S, ui, p) {
  const mine = inForce(std(S).practices).filter((x) => arr(p.practices).includes(x.id));
  const why = p.why ? \`<div>\${E(p.why)}</div><div class="small">\${decisionLink(p.id)}\${p.who ? \` · \${E(p.who)}\` : ''}\${p.ts ? \` · <span title="\${E(stamp(p.ts))}">\${E(day(p.ts))}</span>\` : ''}</div>\` : '';
  const proposed = arr(p.proposed).map((id) => { const d = decisionOf(S, id); return \`<b>\${E(id)}</b> \${E(\`\${isNone(d.pick) ? 'no tool needed' : str(d.pick)}: \${str(d.text)}\`)}<div class="small">in \${taskLink(S, d.proposed ?? d.from) || 'a task'}, \${d.instead ? 'instead: it waits for the owner\\'s yes' : 'waiting for a grade'}</div>\${lines(turnedDown(d.over).map((x) => \`<span class="small">not \${x}</span>\`))}\`; });
  const earlier = arr(p.earlier).map((id) => { const d = decisionOf(S, id); return \`\${decisionLink(id)} \${E(\`\${str(d.pick)}: \${str(d.text)}\`)}\${d.replaced_by ? \` <span class="small">replaced by \${E(d.replaced_by)}</span>\` : ''}\`; });
  const also = arr(S.decisions).filter((d) => d && !d.superseded && !d.pick && !arr(d.approves).length && arr(d.areas).includes(p.area)).map((d) => \`\${decisionLink(d.id)} \${E(d.text)}\`);
  const tasks = tasksOf(S).filter((t) => arr(p.tasks).includes(t.id)).map((t) => { const started = arr(t.parts).find((x) => x?.area === p.area); return \`\${taskLink(S, t.id)} \${E(short(t.title, 70))} \${taskBadge(t)}\${started && started.current === false ? \` <span class="small">started on \${E(builtOn(started))}</span>\` : ''}\`; });
  return card(\`<span class="split"><span>\${E(\`\${str(p.area)}: \${builtOn(p)}\`)}</span><a href="#/built">Close</a></span>\`,
    \`<div class="handoff">\${cell('Why', why)}\${cell('Turned down', lines(turnedDown(p.over)))}\${cell('Source', lines(sourceLines(S, p)))}\${cell('For', lines(arr(p.goals).map((id) => \`\${goalLink(id)} \${E(goalText(S, id))}\`)))}\${cell('Waves', arr(p.waves).map((w) => waveLink(w, arr(S.waves).find((x) => x?.id === w)?.title)).join(', '))}\${cell('Proposed', lines(proposed))}\${cell('Earlier', lines(earlier))}\${cell('Also decided', lines(also))}</div>
\${mine.length ? \`<h4>Held to</h4>\${practiceTable(S, ui, mine, p.area)}\` : ''}\${tasks.length ? \`<h4>Built on it</h4>\${lines(tasks)}\` : ''}\${!mine.length && !tasks.length && !why ? '<div class="faint">Nothing is recorded for this area yet.</div>' : ''}\`, at(p.area, p.area));
}

const goalText = (S, id) => str(arr(std(S).goals).find((g) => g?.id === id)?.text);
const goalsOf = (S, p) => arr(p.goals).map((id) => goalLink(id, goalText(S, id))).join(' ') || '—';
const rowHead = (p, open) => \`<tr data-href="\${E(builtHref(p.area))}"\${p.area === open ? ' class="on"' : ''}><td><a href="\${E(builtHref(p.area))}"><b>\${E(p.area)}</b></a></td>\`;

/** The stack: every area with a tool, or with none chosen yet. An area that needs no tool is held to its practices all the same, and
 *  sits further down. */
function stackRow(S, p, open) {
  const chosen = p.state === 'chosen', by = obj(p.approved);
  const builtCell = chosen ? \`<b>\${E(p.pick)}</b>\` : \`<span class="faint">not chosen yet</span>\${arr(p.waits).map((w) => \`<div class="small">\${waveLink(w)} waits for it</div>\`).join('')}\${arr(p.proposed).map((id) => { const d = decisionOf(S, id); return \`<div class="small">\${E(isNone(d.pick) ? 'no tool needed' : d.pick ?? id)} proposed in \${taskLink(S, d.proposed ?? d.from) || 'a task'}</div>\`; }).join('')}\`;
  const proof = arr(p.evidence).map(evidenceLink).join(', ');
  const researched = chosen ? \`\${p.from ? taskLink(S, p.from) : \`recorded by \${E(p.who ?? 'nobody named')}\`}\${proof ? \`<div class="small">\${proof}</div>\` : ''}\` : '—';
  // The yes is the owner's, and it is a record of its own: whoever typed it only recorded it.
  const unsigned = notSigned(decisionOf(S, by.id));
  const approved = !chosen ? '—' : p.approved ? \`\${by.id && !by.whole ? decisionLink(by.id) : 'yes'} <span class="small"\${by.ts ? \` title="\${E(stamp(by.ts))}"\` : ''}>\${E(['recorded by', by.who ?? 'nobody named', by.ts ? day(by.ts) : ''].filter(Boolean).join(' '))}\${unsigned ? \` · \${unsigned}\` : ''}</span>\` : badge('warn', 'waits for the owner\\'s yes');
  return \`\${rowHead(p, open)}<td class="wrap">\${builtCell}</td><td>\${goalsOf(S, p)}</td><td class="wrap">\${researched}</td><td class="num">\${arr(p.practices).length}</td><td>\${approved}</td></tr>\`;
}

/** The commands that fill the stack. Each runs as written; none is offered once the project is locked. */
function hints(S, parts) {
  if (locked(S)) return [];
  const open = parts.find((p) => p.state === 'open'), area = shq(open ? open.area : 'database');
  const waits = parts.filter((p) => p.state === 'chosen' && !p.approved).map((p) => str(p.area));
  return [
    ...(open || !parts.length ? [\`ldgr decision "why this one" --pick "its name" --area \${area} --evidence url:https://example.org/page\`, \`ldgr decision "why no tool is needed" --pick none --area \${area} --evidence file:notes.txt\`] : ['', '']),
    waits.length ? \`ldgr decision "the owner's words" --approves \${shq(waits.join(','))} --evidence file:notes.txt\` : '',
  ];
}

function stack(S, parts, open) {
  const [pick, none, yes] = hints(S, parts), rows = parts.filter((p) => p.state !== 'none'), first = parts.find((p) => p.state === 'open');
  if (!parts.length) return card('The stack', empty(\`Nothing is recorded yet about what \${str(S.name) || 'this project'} is built on.\${pick ? ' Say what one area is built on:' : ''}\`, pick) + (none ? \`<div class="small foot-note">An area that needs no tool says so too: \${cmd(none)}</div>\` : ''));
  const notes = [pick ? \`Choose for \${E(first.area)}: \${cmd(pick)}\` : '', none ? \`Or say it needs no tool: \${cmd(none)}\` : '', yes ? \`One yes from the owner covers every part that waits, typed in their own terminal: \${typed(S, yes)}\` : ''].filter(Boolean).map((x) => \`<div class="small foot-note">\${x}</div>\`).join('');
  return card('The stack', (rows.length ? labelled(['Part', 'Built on', 'For', 'Researched', 'Practices', 'Approved'], rows.map((p) => stackRow(S, p, open))) : '<div class="faint">No area needs a tool.</div>') + notes);
}

/** Every recorded source that no part cites, so none is ever left off the page. */
export function sourcesCard(S, ui, heading, items) {
  const all = arr(mod(S, 'sources').items), total = num(mod(S, 'sources').total, all.length);
  if (!all.length) return card(heading, empty('No sources yet. Record one with', HINT.source));
  if (!items.length) return '';
  const rows = [...items].sort((a, b) => str(b?.ts).localeCompare(str(a?.ts))).map((x) => \`<tr><td class="wrap url">\${x?.url ? webLink(x.url) : '—'}\${x?.note ? \`<div class="small">\${E(x.note)}</div>\` : ''}</td><td>\${x?.hash ? \`<code title="\${E(x.hash)}">\${E(short(x.hash, 20))}</code>\` : '—'}</td><td>\${x?.task ? taskLink(S, x.task) : '—'}</td><td class="small nw" title="\${E(stamp(x?.ts))}">\${E(ago(x?.ts, obj(ui).now))}</td></tr>\`);
  return card(heading, labelled(['Address', 'Content hash', 'Task', 'When'], rows) + (total > all.length ? \`<div class="small foot-note">The newest \${all.length} of \${plural(total, 'source')} are kept in view.</div>\` : ''));
}

export function built(S, ui) {
  const m = std(S), parts = partsOf(S), open = str(obj(ui).open), all = arr(m.practices), live = inForce(all), gone = all.filter((p) => p && p.superseded && !p.proposed);
  const shown = parts.find((p) => p.area === open) ?? parts.find((p) => open && arr(p.practices).includes(open)), none = parts.filter((p) => p.state === 'none');
  const at = (list) => (shown && list.includes(shown) ? detail(S, ui, shown) : '');
  // Practices that belong to no part: those every task is held to, then those of an area nothing is built in yet.
  const loose = [...new Set(live.map((p) => str(p.area)))].filter((a) => !parts.some((p) => p.area === a)).sort((a, b) => (b === 'all') - (a === 'all') || a.localeCompare(b));
  const also = (none.length ? card('', labelled(['Part', 'Built on', 'For', 'Why', 'Practices'], none.map((p) => \`\${rowHead(p, open)}<td class="nw">no tool needed</td><td>\${goalsOf(S, p)}</td><td class="wrap">\${E(p.why)}</td><td class="num">\${arr(p.practices).length}</td></tr>\`))) : '') + at(none)
    + loose.map((a) => { const mine = live.filter((p) => str(p.area) === a), named = mine.some((p) => p.id === open); return fold(named ? { ...ui, folds: {} } : ui, \`st.\${a}\`, areaName(a), plural(mine.length, 'practice'), practiceTable(S, ui, mine), named || a === 'all' || loose.length < 4); }).join('');
  const cited = new Set(parts.flatMap((p) => arr(p.sources)));
  return controls(parts.length ? plural(parts.length, 'part') : '')
    + \`<div class="stack">\${waiting(S, 'all')}\${stack(S, parts, open)}\${at(parts.filter((p) => p.state !== 'none'))}\${also ? \`<h3 class="sech">Also held to</h3>\${also}\` : ''}\${live.length ? '' : card('Practices', locked(S) ? empty('None held. The project is locked, so its rules do not change.', '') : empty('None held yet. Start from a tested few:', HINT.standards))}\${on(S, 'sources') ? sourcesCard(S, ui, cited.size ? 'Other sources' : 'Sources', arr(mod(S, 'sources').items).filter((x) => !cited.has(x?.url))) : ''}\${gone.length ? fold(ui, 'st.gone', 'No longer held', String(gone.length), practiceTable(S, ui, gone), false) : ''}</div>\`;
}
`,
  "pages/timeline.js": `import { E, arr, obj, num, isNum, str, short, stamp, ms, dur, money, count, on, mod, tasksOf, taskHref, controls, card, table, plural, empty, HINT, CLOSED_SHOWN, sentences, aside, tells, tally, switcher, picker, chosen } from '../lib.js';
import waves, { waveOptions, shows } from './waves.js';

/** A lane's colour; a lane with none is grey. The names come from the one list of lanes. */
const SWATCH = { passed: 'var(--good)', in_progress: 'var(--wip)', awaiting: 'var(--q3)', needs: 'var(--amber)' };
const key = (colour, name) => \`<span><i style="background:\${colour}"></i>\${E(name)}</span>\`;

/** How wide the drawing is, in pixels: the room there is, or a usual width where none was measured. */
const across = ({ narrow, room }) => Math.max(narrow ? 300 : 640, room || (narrow ? 440 : 1000));
/** A row's name as the list writes it: the id bold, the rest plain, cut to fit before the bars. */
const named = ({ label, thin }, narrow) => E(short(label, narrow ? (thin ? 16 : 19) : 42)).replace(/^[A-Z]\\d+/, '<tspan class="id">$&</tspan>');

/** Waves, their tasks and the runs on one time axis. Idle gaps longer than two hours are compressed. */
function gantt(S, ui, filter) {
  const open = new Set(arr(ui.tlOpen)), built = ms(S.built) ?? ui.now, rows = [];
  const work = tasksOf(S).filter((t) => t.status !== 'dropped');      // dropped work is not waiting to be started
  const span = (t) => {
    const h = arr(t.history).map((x) => ms(x.ts)).filter((x) => x !== null).sort((a, b) => a - b);
    const start = h[0] ?? ms(t.last);
    const end = t.status === 'passed' ? (ms(t.verdict?.ts) ?? ms(t.last)) : built;
    return start === null ? null : [start, Math.max(start, end ?? start)];
  };
  // Colour says how it stands. Groups start folded, so the first look is the waves and nothing else.
  const COLOR = { ...SWATCH, in_progress: 'url(#wip)' };     // inside the drawing the stripes are its own pattern
  const begun = (t) => num(t.attempts) > 0;            // failed and being tried again is work in hand, not work not started
  const color = (t) => COLOR[t.lane] ?? (t.lane === 'open' && begun(t) ? COLOR.in_progress : 'var(--idle)');
  const span2 = (items) => ({ start: Math.min(...items.map((x) => x.start)), end: Math.max(...items.map((x) => x.end)) });
  const group = (id, name, note, items, tint, tip, says = '', into = rows) => {
    if (!items.length) return;
    const exp = open.has(id);
    into.push({ label: name, note, says, wave: id, exp, ...span2(items), color: tint, tip });
    if (exp) into.push(...items);
  };
  const line = (t) => { const s = span(t); return s && { label: \`\${str(t.id)} \${str(t.title)}\`, start: s[0], end: s[1], color: color(t), href: taskHref(t.id), thin: true, tip: \`\${str(t.id)} · \${str(t.label)}\` }; };
  // Many closed waves are one row, which opens to the waves themselves.
  const shut = arr(S.waves).filter((w) => w.status === 'closed'), many = shut.length > CLOSED_SHOWN && filter === 'all', inside = [];
  for (const w of arr(S.waves).filter((x) => shows(filter, x))) {
    const ts = work.filter((t) => arr(w.tasks).includes(t.id));
    const tint = w.status === 'closed' ? COLOR.passed : ts.some((t) => t.lane === 'needs') ? COLOR.needs : ts.some((t) => ['in_progress', 'awaiting', 'passed'].includes(t.lane)) ? COLOR.in_progress : 'var(--idle)';
    group(w.id, \`\${str(w.id)} \${str(w.title)}\`, \`\${tally(S, 'waves', w.id).passed} of \${tally(S, 'waves', w.id).total}\`, ts.map(line).filter(Boolean), tint, str(w.goal || w.title), tally(S, 'waves', w.id).says, many && w.status === 'closed' ? inside : rows);
  }
  if (inside.length) group('~closed', 'Closed waves', plural(shut.length, 'wave'), inside.map((r) => (r.wave ? { ...r, within: true } : r)), COLOR.passed, 'Waves closed by a ceremony');
  if (filter !== 'all' && !rows.length) return '<div class="empty">No wave matches this filter.</div>';
  // What is in no wave, and the runs, belong to the whole picture.
  const loose = work.filter((x) => !arr(S.waves).some((w) => arr(w.tasks).includes(x.id)));
  if (filter === 'all') group('~none', 'Not in a wave', plural(tally(S, 'waves', '~none').total, 'task'), loose.map(line).filter(Boolean), 'var(--idle)', 'Tasks filed outside any wave', sentences(obj(S.counts).says, 'total'));
  const r = mod(S, 'runs'), runs = [];
  for (const x of [...arr(r.recent), ...arr(r.running)].filter((v, i, a) => a.findIndex((o) => o.id === v.id) === i)) {
    const live = arr(r.running).find((o) => o.id === x.id);
    const start = ms(x.started ?? live?.started);
    if (start === null) continue;
    const bad = x.state === 'failed' || live?.late;
    runs.push({ label: \`\${str(x.id)} \${str(x.what)}\`, start, end: Math.max(start, ms(x.ended) ?? built), color: bad ? 'var(--red)' : live ? COLOR.in_progress : COLOR.passed, bad, thin: true, href: x.task && tasksOf(S).some((t) => t.id === x.task) ? taskHref(x.task) : '', tip: \`\${str(x.id)} · \${live?.late ? 'late' : str(x.state ?? 'running')}\` });
  }
  const badRuns = runs.filter((x) => x.bad).length;
  if (filter === 'all') group('~runs', 'Runs', badRuns ? plural(badRuns, 'problem') : plural(runs.length, 'run'), runs, badRuns ? 'var(--red)' : 'var(--idle)', 'Work that runs elsewhere');
  if (!rows.length) return on(S, 'runs') ? empty('No timeline yet. It draws from tasks and runs; record a run with', HINT.run) : empty('No timeline yet. It draws from tasks; file one with', HINT.task);

  const iv = rows.map((x) => [x.start, Math.max(x.end, x.start + 60000)]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of iv) { const l = merged[merged.length - 1]; if (l && s <= l[1] + 2 * 3600e3) l[1] = Math.max(l[1], e); else merged.push([s, e]); }
  if (merged.length > 9) { while (merged.length > 9) { let k = 1; for (let i = 2; i < merged.length; i++) if (merged[i][0] - merged[i - 1][1] < merged[k][0] - merged[k - 1][1]) k = i; merged.splice(k - 1, 2, [merged[k - 1][0], merged[k][1]]); } }
  // Drawn at the width there is, one unit to a pixel, so its text is the size of the page's. A phone gets shorter names.
  const W = across(ui), labelW = ui.narrow ? 160 : 330, gapW = ui.narrow ? 14 : 26, padR = ui.narrow ? 74 : 110, active = Math.max(1, merged.reduce((a, [s, e]) => a + (e - s), 0));
  const avail = W - labelW - padR - gapW * (merged.length - 1), minW = Math.min(90, avail / merged.length);
  const segW = merged.map(([s, e]) => minW + ((avail - minW * merged.length) * (e - s)) / active);
  const X = (t) => { let x = labelW; for (let i = 0; i < merged.length; i++) { const [s, e] = merged[i]; if (t <= e) return x + (segW[i] * Math.max(0, t - s)) / Math.max(1, e - s); x += segW[i] + gapW; } return W - padR; };
  const rowH = 26, top = 36, H = top + rows.length * rowH + 30;
  let svg = \`<svg class="gantt" viewBox="0 0 \${W} \${H}" width="\${W}" height="\${H}" role="group" aria-label="Project timeline">\`;
  let x = labelW;
  merged.forEach(([s], i) => {
    const w = segW[i];
    if (w >= (ui.narrow ? 45 : 80)) svg += \`<text x="\${(x + 2).toFixed(1)}" y="18">\${E(new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</text>\`;
    svg += \`<line class="grid" x1="\${x.toFixed(1)}" y1="24" x2="\${x.toFixed(1)}" y2="\${H - 24}"/>\`;
    x += w;
    if (i < merged.length - 1) { svg += \`<rect class="gap" x="\${(x + 3).toFixed(1)}" y="24" width="\${gapW - 6}" height="\${H - 48}" rx="4"/><text x="\${(x + gapW / 2).toFixed(1)}" y="\${H - 10}" text-anchor="middle">⋯</text>\`; x += gapW; }
  });
  rows.forEach((row, i) => {
    const y = top + i * rowH, x1 = X(row.start), x2 = Math.max(x1 + 6, X(row.end)), h = row.thin ? 8 : 12;
    const label = \`<text class="lab\${row.thin ? ' thin' : ''}" x="\${row.thin ? 34 : row.within ? 32 : 20}" y="\${y + rowH / 2 + 4}">\${named(row, ui.narrow)}</text>\${row.thin ? '' : \`<path class="tw-chev" transform="translate(\${row.within ? 12 : 0} 0)" d="\${row.exp ? \`M4 \${y + 11}l4 4 4-4\` : \`M6 \${y + 9}l4 4-4 4\`}"/>\`}\`;
    const shape = \`<rect class="bar" x="\${x1.toFixed(1)}" y="\${y + (rowH - h) / 2}" width="\${(x2 - x1).toFixed(1)}" height="\${h}" rx="4" fill="\${row.color}"><title>\${E(row.tip)}\\n\${E(stamp(new Date(row.start).toISOString()))}</title></rect>\`;
    if (row.wave !== undefined) svg += \`<g class="hot" tabindex="0" role="button" aria-expanded="\${row.exp}" data-act="timeline" data-id="\${E(row.wave)}" data-open="\${row.exp}">\${label}\${shape}</g>\`;
    else svg += row.href ? \`<a href="\${E(row.href)}">\${label}\${shape}</a>\` : label + shape;
    if (row.note) svg += \`<text x="\${W - padR + 10}" y="\${y + rowH / 2 + 4}">\${row.says ? \`<title>\${E(row.says)}</title>\` : ''}\${E(row.note)}</text>\`;
  });
  const now = X(built);
  svg += \`<line class="today" x1="\${now.toFixed(1)}" y1="24" x2="\${now.toFixed(1)}" y2="\${H - 24}"/><rect x="\${(now - 22).toFixed(1)}" y="\${H - 24}" width="44" height="16" rx="4" fill="var(--ink2)"/><text x="\${now.toFixed(1)}" y="\${H - 12}" text-anchor="middle" class="now">Now</text>\`;
  const first = merged[0][0], byDay = new Map();
  arr(S.decisions).forEach((d) => { const t = ms(d.ts); if (t !== null && t >= first) { const k = str(d.ts).slice(0, 10); byDay.set(k, [...(byDay.get(k) ?? []), d]); } });
  for (const ds of byDay.values()) svg += \`<path d="M\${X(ms(ds[0].ts)).toFixed(1)} 26 l5 5 l-5 5 l-5 -5z" fill="var(--ink)"><title>\${E(ds.length === 1 ? 'decision ' + str(ds[0].id) : \`\${ds.length} decisions: \${ds.slice(0, 5).map((d) => str(d.id)).join(', ')}\`)}</title></path>\`;
  return \`<div class="xscroll">\${svg}</svg></div>\${aside(rows.find((x) => x.says)?.says)}<div class="legend">\${arr(S.lanes).map((l) => key(SWATCH[l.id] ?? 'var(--idle)', l.title)).join('')}\${key('var(--red)', 'Late or failed run')}<span>◆ Decision</span></div>\`;
}

/** Tasks and steps left, by phase and area as the view counted them. An area nothing was filed for is not planned. */
function remaining(S) {
  const left = obj(S.left), tasks = obj(left.tasks), steps = obj(left.steps);
  if (!left.tasks) return '';
  const cells = (x) => { const t = obj(x.tasks), s = obj(x.steps); return num(t.left) + num(t.passed)
    ? \`<td class="num">\${num(t.left)}</td><td class="num">\${num(t.passed)}</td><td class="num">\${num(s.open)}</td>\` : '<td colspan="3" class="small">not planned</td>'; };
  const some = (x) => num(obj(obj(x).tasks).left) + num(obj(obj(x).tasks).passed) > 0;
  const rows = arr(left.phases).flatMap((p) => [\`<tr class="phase"><td>\${E(p.name)}</td>\${cells(p)}</tr>\`, ...arr(p.areas).map((a) => \`<tr><td class="area">\${E(a.name)}</td>\${cells(a)}</tr>\`),
    ...(some(p.loose) ? [\`<tr><td class="area">No area yet</td>\${cells(p.loose)}</tr>\`] : [])]);
  if (rows.length && some(left.adrift)) rows.push(\`<tr class="phase"><td>In no area</td>\${cells(left.adrift)}</tr>\`);
  const says = sentences(obj(S.counts).says, 'passed', 'total');
  return card('What is left', \`<div class="small"\${tells(says)}>\${plural(num(tasks.passed), 'task')} passed, \${num(tasks.left)} left · \${plural(num(steps.closed), 'step')} closed, \${num(steps.open)} open</div>\`
    + (rows.length ? \`<div class="left">\${table(['Phase and area', 'Tasks left', 'Passed', 'Steps open'], rows)}</div>\` : ''));
}

/** Each figure of a finished task, as recorded: the middle value and how many tasks it is read from. */
const RECORDS = [['attempts', 'Attempts', String], ['seconds', 'Time', (s) => (s < 60 ? 'under 1m' : dur(s))], ['tokens', 'Tokens', count], ['usd', 'Cost', money, 'spend']];
function typical(S) {
  const t = obj(obj(S.left).typical), of = num(t.of);
  if (!obj(S.left).typical) return '';
  if (!of) return card('Typical finished task', '<div class="empty">No task has passed yet, so there is no past record.</div>');
  const one = ([id, name, show, module]) => {
    if (module && !on(S, module)) return '';
    const x = obj(t[id]), says = str(obj(t.says)[id]);
    return \`<div\${tells(says)}><h4>\${name}</h4><div class="big num">\${isNum(x.mid) ? E(show(x.mid)) : 'unknown'}</div>\${num(x.n) < of ? \`<div class="small">\${num(x.n)} of \${of} recorded</div>\` : ''}\${aside(says)}</div>\`;
  };
  return card('Typical finished task', \`<div class="grid tiles n4 records">\${RECORDS.map(one).join('')}</div>\`);
}

/** What is left, and when. The waves are drawn on a time axis or listed; what is under them is the same either way. */
export default function timeline(S, ui) {
  const options = waveOptions(S), filter = chosen('timeline', ui, options);
  return controls(options.length ? plural(options.find(([id]) => id === filter)[2], 'wave') : '', picker('timeline', ui, 'Show waves', options), switcher('timeline', ui))
    + \`<div class="stack">\${ui.view === 'list' ? waves(S, ui, filter) : card('', gantt(S, ui, filter))}\${remaining(S)}\${typical(S)}</div>\`;
}
`,
  "pages/waves.js": `// The list view of the Timeline: each wave with its state, its tasks and its spend, opened one at a time.
import { E, arr, num, str, short, dot, money, isNum, ago, ms, on, tasksOf, taskHref, std, partsOf, partLink, partNote, goalLink, practiceLink, taskBadge, at, CLOSED_SHOWN, bar, card, table, empty, HINT, taskIn, tells, aside, tally, crewOf } from '../lib.js';

const WORD = { open: 'Open', completed: 'Done, not closed', closed: 'Closed', none: 'Not in a wave' };
const TONE = { open: 'live', completed: 'warn', closed: 'good', none: 'quiet' };

function taskRows(S, list) {
  const spend = on(S, 'spend');
  return table(['Task', 'Title', 'State', ...(spend ? ['Cost'] : [])], list.map((t) => \`<tr data-href="\${E(taskHref(t.id))}"><td><a href="\${E(taskHref(t.id))}"><b>\${E(t.id)}</b></a></td><td>\${E(short(t.title, 90))}</td><td>\${taskBadge(t)}</td>\${spend ? \`<td class="num">\${isNum(t.usd) && num(t.usd) > 0 ? E(money(t.usd)) : '—'}</td>\` : ''}</tr>\`));
}

function row(S, ui, w, kind) {
  const spend = on(S, 'spend');
  const ids = arr(w.tasks), ts = tasksOf(S).filter((t) => ids.includes(t.id));
  const open = arr(ui.waveOpen).includes(w.id) || (w.id === ui.open && kind !== 'none');
  const { passed, total, says } = tally(S, 'waves', w.id);
  const last = ts.map((t) => t.last).filter((x) => ms(x) !== null).sort().pop();
  const cost = !spend ? '' : \`<span class="num" title="\${E(isNum(w.budget) ? 'budget ' + money(w.budget) : 'no budget')}">\${isNum(w.usd) && num(w.usd) > 0 ? E(money(w.usd)) : '—'}\${isNum(w.budget) ? \`<span class="small"> / \${E(money(w.budget))}</span>\` : ''}</span>\`;
  // A wave none of whose work may start says so; one that has not started says whether it may.
  const [tone, word] = kind === 'open' && w.gate === 'waiting' ? ['warn', 'Waiting'] : kind === 'open' && w.gate === 'ready' ? ['ready', 'Ready to start'] : [TONE[kind], WORD[kind]];
  const head = \`<button type="button" class="wv click" data-act="wave" data-id="\${E(w.id)}"\${kind === 'none' ? '' : at(w.id, ui.open)} aria-expanded="\${open}"><span class="nw wst"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>\${dot(tone)}\${word}</span><b class="wid">\${E(kind === 'none' ? '—' : w.id)}</b><span class="wvt" title="\${E(w.title)}">\${E(w.title || '')}</span><span class="wvp"\${tells(says)}>\${bar([[total ? (100 * passed) / total : 0, 'var(--good)']])}<span class="small num">\${passed}/\${total}</span>\${aside(says)}</span>\${cost}<span class="small">\${last ? E(ago(last, ui.now)) : '—'}</span></button>\`;
  if (!open) return head;
  const parts = partsOf(S), goals = arr(std(S).goals);
  const built = arr(w.areas).map((a) => { const p = parts.find((x) => x.area === a); return p ? partLink(p) + partNote(S, p) : E(\`\${str(a)}: not chosen yet\`); }).join(' · ');
  const moves = arr(w.moves).map((id) => \`\${goalLink(id)} \${E(goals.find((g) => g?.id === id)?.text)}\`).join(' · ');
  const held = arr(w.practices).map((id) => practiceLink(S, id)).join(' · ');
  const line = (name, body, cls = '') => (body ? \`<div class="small\${cls}"><b>\${name}:</b> \${body}</div>\` : '');
  return head + \`<div class="wvb">\${line('Goal', E(w.goal))}\${line('Budget', E(w.said))}\${line('Agents', E(crewOf(S, w.id)))}\${line('Built on', built)}\${line('Held to', held)}\${line('Moves', moves)}\${word === 'Waiting' ? line('Waiting', E(arr(w.waits).join('; ') || 'the wave says no more'), ' txt t-warn') : ''}\${ts.length ? taskRows(S, ts) : empty('No tasks in this wave yet. Add one with', taskIn('wave', w.id))}</div>\`;
}

/** Many closed waves as one row: how many, their tasks and their spend. Opening it lists them; so does an address that names one. */
function closedRows(S, ui, list) {
  if (list.length <= CLOSED_SHOWN) return list.map((w) => row(S, ui, w, 'closed'));
  const open = Boolean(ui.folds?.['waves.closed']) || list.some((w) => w.id === ui.open);
  const counts = list.map((w) => tally(S, 'waves', w.id)), sum = (k) => counts.reduce((n, c) => n + c[k], 0), passed = sum('passed'), total = sum('total');
  const usd = list.reduce((n, w) => n + num(w.usd), 0), says = counts[0].says;
  const cost = on(S, 'spend') ? \`<span class="num">\${usd > 0 ? E(money(usd)) : '—'}</span>\` : '';
  const head = \`<button type="button" class="wv gone click" data-act="fold" data-id="waves.closed" data-open="\${open}" aria-expanded="\${open}"><span class="nw wst"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>\${dot(TONE.closed)}\${WORD.closed}</span><b class="wid">—</b><span class="wvt">Closed waves \${list.length}</span><span class="wvp"\${tells(says)}>\${bar([[total ? (100 * passed) / total : 0, 'var(--good)']])}<span class="small num">\${passed}/\${total}</span>\${aside(says)}</span>\${cost}<span class="small"></span></button>\`;
  return [head, ...(open ? list.map((w) => row(S, ui, w, 'closed')) : [])];
}

const kind = (w) => (w.status === 'closed' || w.status === 'completed' ? w.status : 'open');
/** The choices both views of the Timeline are filtered by. */
export const waveOptions = (S) => { const all = arr(S.waves); return all.length ? [['all', 'All waves', all.length], ...['open', 'completed', 'closed'].map((k) => [k, WORD[k], all.filter((w) => kind(w) === k).length])] : []; };
/** Whether a wave is one the filter shows. */
export const shows = (filter, w) => filter === 'all' || kind(w) === filter;

/** The waves as a list. */
export default function waves(S, ui, filter) {
  const all = arr(S.waves), spend = on(S, 'spend');
  const loose = tasksOf(S).filter((t) => !all.some((w) => arr(w.tasks).includes(t.id)));
  const head = \`<div class="wv wvh\${spend ? '' : ' nospend'}" aria-hidden="true"><span>State</span><span>Wave</span><span>Title</span><span>Tasks passed</span>\${spend ? '<span>Spend / budget</span>' : ''}<span>Last change</span></div>\`;
  const of = (k) => all.filter((w) => kind(w) === k && (filter === 'all' || filter === k));
  // Picked by the filter, the closed ones are what was asked for, so each is listed.
  const rows = [...['open', 'completed'].flatMap((k) => of(k).map((w) => row(S, ui, w, k))), ...(filter === 'all' ? closedRows(S, ui, of('closed')) : of('closed').map((w) => row(S, ui, w, 'closed')))];
  if (loose.length && filter === 'all') rows.push(row(S, ui, { id: '~none', title: 'Tasks filed outside any wave', tasks: loose.map((t) => t.id) }, 'none'));
  const nothing = !all.length ? card('', empty('No waves yet. Open one with', HINT.wave)) : !rows.length ? card('', '<div class="empty">No wave matches this filter.</div>') : '';
  return nothing + (rows.length ? \`<div class="card waves\${spend ? '' : ' nospend'}">\${head}\${rows.join('')}</div>\` : '');
}
`,
  "render.js": `// Routes, navigation and the frame around a page, as pure functions of the view: no DOM, so node can test every one.
import { E, obj, num, str, plural, money, on, card, cmd, budget, tells, aside, sentences } from './lib.js';
import how from './pages/how.js';
import overview from './pages/overview.js';
import board from './pages/board.js';
import activity from './pages/activity.js';
import spend from './pages/spend.js';
import timeline from './pages/timeline.js';
import decisions from './pages/decisions.js';
import { goals, built } from './pages/standards.js';
import rules from './pages/rules.js';
import lessons from './pages/lessons.js';
import journey from './pages/journey.js';
import { pitch, domain, partOf } from './pages/pitch.js';
import { taskDrawer, capDrawer } from './pages/drawer.js';

/** Every page, in the order the panel shows them. \`promise\` is the one thing the page is for, said at its top. A page seen more than one way names its \`views\`, the first being how it starts; \`opens\` is
 *  the view that shows one thing the address names. */
export const PAGES = {
  overview: { title: 'Overview', promise: 'See what needs you.', group: 'home', fn: overview },
  board: { title: 'Board', promise: 'See where every task stands.', group: 'pipeline', fn: board },
  activity: { title: 'Activity', promise: 'See everything that changed.', group: 'pipeline', fn: activity },
  timeline: { title: 'Timeline', promise: 'See what is left, and when.', group: 'pipeline', fn: timeline, views: { chart: 'Chart', list: 'List' }, opens: 'list' },
  spend: { title: 'Spend', promise: 'Know what the work costs.', group: 'pipeline', module: 'spend', fn: spend, views: { wave: 'Wave', model: 'Model', vendor: 'Vendor' } },
  pitch: { title: 'Pitch', promise: 'Why this project exists.', group: 'foundation', fn: pitch },
  domain: { title: 'Domain', promise: 'The world it lives in.', group: 'foundation', fn: domain },
  journey: { title: 'Journey', promise: 'What people go through, step by step.', group: 'foundation', module: 'journey', or: 'foundation', fn: journey, views: { phases: 'Phases', people: 'People' } },
  goals: { title: 'Goals', promise: 'Know if we are succeeding.', group: 'foundation', module: 'standards', fn: goals },
  built: { title: 'Stack', promise: 'What it is built on, and why.', group: 'foundation', module: 'standards', fn: built },
  lessons: { title: 'Lessons', promise: 'What we learned, so it is not repeated.', group: 'governance', fn: lessons },
  decisions: { title: 'Decisions', promise: 'What we chose, and why.', group: 'governance', fn: decisions },
  rules: { title: 'Rules', promise: 'What every agent must follow.', group: 'governance', fn: rules },
  how: { title: 'How it works', promise: 'Agents are guided. Knowledge is never guessed.', group: 'guide', fn: how },
};
const pageId = (id) => (Object.hasOwn(PAGES, id) ? id : 'overview');
const MODULE_TITLES = { sessions: 'Sessions', recheck: 'Recheck', spend: 'Spend', runs: 'Runs', knowledge: 'Knowledge', sources: 'Sources', journey: 'Journey', foundation: 'Foundation', standards: 'Standards', reports: 'Reports' };

const ICON = (d, cls) => \`<svg class="\${cls}" viewBox="0 0 24 24" aria-hidden="true">\${d}</svg>\`;
const CHEV = ICON('<path d="m9 6 6 6-6 6"/>', 'chev');
export const GROUPS = [
  { id: 'home', title: 'Overview', icon: '<path d="M4 11 12 4l8 7"/><path d="M6 9.500V20h12V9.500"/>' },
  { id: 'pipeline', title: 'Pipeline', icon: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5"/>' },
  { id: 'foundation', title: 'Foundation', icon: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6-4 12"/>' },
  { id: 'governance', title: 'Governance', icon: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0z"/><path d="m19 7-3 6a3 3 0 0 0 6 0z"/>' },
  { id: 'guide', title: 'How it works', icon: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>' },
];

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** "#/board" is a page; "#/timeline/list" is that page seen one way; "#/built/database" is that page with one part opened, and
 *  "#/timeline/W2", "#/goals/G1" and "#/decisions/D4" likewise name one thing on theirs, as "#/overview/runs" names its running card;
 *  "#/task/T1" and "#/cap/x" open the drawer over whatever page is showing. */
const OPENS = ['overview', 'built', 'timeline', 'goals', 'decisions', 'lessons'];

/** Adds a page, and the sidebar group it sits in, that is not part of the console: what is shown while working on the tool.
 *  A page with \`levels\` has addresses under its own. */
export function addPage(id, page, group) {
  PAGES[id] = page;
  if (page.levels) OPENS.push(id);
  if (!GROUPS.some((g) => g.id === group.id)) GROUPS.push(group);
}
export function parseRoute(hash) {
  const h = str(hash).replace(/^#\\/?/, '');
  if (h.startsWith('task/')) return { task: safeDecode(h.slice(5)) };
  if (h.startsWith('cap/')) return { cap: safeDecode(h.slice(4)) };
  const [name, ...rest] = h.split('/'), page = pageId(name), said = safeDecode(rest.join('/'));
  if (!said || page !== name) return { page };          // an unknown address opens nothing
  const { views, opens } = PAGES[page];
  if (views && Object.hasOwn(views, said)) return { page, view: said };
  return OPENS.includes(page) ? { page, open: said, ...(opens ? { view: opens } : {}) } : { page };
}

export const broken = (S) => !!S && S.chain?.ok === false;

export function brokenPage(S) {
  const c = obj(S.chain);
  return \`<div class="card broken" role="alert"><h2>The ledger does not replay</h2><p>No work is shown, because what the file says can no longer be trusted.</p>\${c.error ? \`<pre class="code">\${E(c.error)}</pre>\` : ''}<p>Run \${cmd('ldgr check')} to find the line. If a write was cut off between the append and the head pin, \${cmd('ldgr pin-head')} repairs it; anything else is refused until the file is restored.</p><div class="small">\${plural(num(c.lines), 'line')}\${c.head ? \` · last good head \${E(c.head)}\` : ''}</div></div>\`;
}

/** Whether a project has a page: the module it draws from is on, or the other one it can be drawn from. */
const there = (S, p) => !p.module || on(S, p.module) || (p.or !== undefined && on(S, p.or));

/** The top of every page: its name and its promise. On Overview that is the project, and the first sentence of its pitch. */
function heading(S, id) {
  const { title, promise } = PAGES[id], pitch = id === 'overview' ? str(partOf(S, 'pitch')?.row?.text ?? S.north_star?.statement).split(/(?<=[.!?])\\s/)[0] : '';
  return promise ? \`<div class="hero"><h1>\${E((id === 'overview' && str(S.name)) || title)}</h1><p>\${E(pitch || promise)}</p></div>\` : '';
}

export function renderPage(S, page, ui) {
  const p = PAGES[pageId(page)];
  if (broken(S)) return brokenPage(S);
  const top = heading(S, pageId(page));
  if (!there(S, p)) return top + card('', \`<div class="empty">The \${E(MODULE_TITLES[p.module])} module is off for this project. Turn it on with \${cmd('ldgr module on ' + p.module)}</div>\`);
  return top + p.fn(S, p.views ? { ...ui, view: Object.hasOwn(p.views, str(ui?.view)) ? ui.view : Object.keys(p.views)[0], views: p.views } : ui);
}

export function renderDrawer(S, route, ui) {
  if (!S || broken(S)) return '';
  if (route.task !== undefined) return taskDrawer(S, route.task, ui);
  if (route.cap !== undefined) return on(S, 'journey') ? capDrawer(S, route.cap) : \`<button type="button" class="x" data-act="close" aria-label="Close">✕</button><h2 id="dtitle">Journey is off</h2><div class="small">The Journey module is off for this project.</div>\`;
  return '';
}

export function navGroups(S) {
  return GROUPS.map((g) => ({ ...g, pages: Object.entries(PAGES).filter(([, p]) => p.group === g.id && there(S, p)).map(([id, p]) => ({ id, title: p.title })) })).filter((g) => g.pages.length);
}

export function sidebar(S, page, open = {}, rail = false) {
  return navGroups(S).map((g) => {
    if (g.pages.length === 1) { const [p] = g.pages, on = p.id === page; return \`<section class="grp one"><a class="grph\${on ? ' on' : ''}" href="#/\${p.id}" title="\${E(p.title)}"\${on ? ' aria-current="page"' : ''}>\${ICON(g.icon, 'gi')}<span class="lbl">\${E(p.title)}</span></a></section>\`; }
    const here = g.pages.some((p) => p.id === page), isOpen = Object.hasOwn(open, g.id) ? open[g.id] : here;
    return \`<section class="grp\${isOpen ? ' open' : ''}\${here ? ' has-on' : ''}" data-g="\${g.id}"><button class="grph" type="button" data-act="nav" data-id="\${g.id}" aria-expanded="\${isOpen && !rail}" aria-controls="g-\${g.id}" title="\${g.title}">\${ICON(g.icon, 'gi')}<span class="lbl">\${g.title}</span>\${CHEV}</button><div class="grpb" id="g-\${g.id}"><div>\${g.pages.map((p) => \`<a href="#/\${p.id}"\${p.id === page ? ' class="on" aria-current="page"' : ''}>\${E(p.title)}</a>\`).join('')}</div></div></section>\`;
  }).join('');
}

/** What the pill in the header says: how long ago the work last changed, in one unit; or that the page cannot know. */
export function freshness(S, now, mode) {
  const at = Date.parse(S?.last ?? '');
  if (S && Number.isNaN(at) && mode === 'Live') return 'No updates yet';
  if (Number.isNaN(at) || !['Live', 'Static'].includes(mode)) return mode;
  const s = Math.max(0, Math.floor((now - at) / 1000));
  return \`Last update \${s < 60 ? \`\${s}s\` : s < 3600 ? \`\${Math.floor(s / 60)}m\` : s < 86400 ? \`\${Math.floor(s / 3600)}h\` : \`\${Math.floor(s / 86400)}d\`} ago\`;
}

export function footer(S) {
  if (!S) return '—';
  const { spent: sum, guard, says } = budget(S), shown = on(S, 'spend') && !broken(S), why = sentences(says, 'total', ...(guard === null ? [] : ['guard']));
  const said = sum === 'unknown' ? \`cost unknown\${guard === null ? '' : ', limit ' + money(guard)}\` : \`\${sum}\${guard === null ? '' : ' of ' + money(guard)}\`;
  const spent = shown ? \` · <span\${tells(why)}>\${E(said)}</span>\${aside(why)}\` : '';
  const kept = broken(S) ? '' : 'Every entry is as it was written: none changed or missing.';
  return \`<span\${tells(kept)}>\${plural(num(S.chain?.lines), 'entry', 'entries')}</span>\${aside(kept)}\${spent}\`;
}
`
}, template: {
  "claude/guard.mjs": `#!/usr/bin/env node
// Claude Code PreToolUse guard: the ledger is written only by the ldgr tool, and a released contract version is never edited.
// Exit 2 blocks the call and shows the reason. It stops accidents, not a determined writer: code run by an interpreter is not read.
// The hash chain, head pin and release records are what detect tampering.
//
// Protected: a .ledger/ folder and everything in it, and the same of a .ldgr/ that holds a ledger, itself or one folder down (.ldgr/v0/). The
// home, a .ldgr/ with only the program, is not. Writable by hand: config.yaml and contract versions not yet released (but neither release.yaml). Reading is always allowed, and so is copying the ledger somewhere else.
// A path is read in one place (spell), whatever command names it, and no folder outside a ledger is walked: where the ledgers are is looked up.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

// ---------- which paths ----------

const LEDGER_FILES = ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml'];
/** A folder that holds a ledger: its own files, the ones a ledger keeps. */
const holds = (dir) => LEDGER_FILES.some((f) => existsSync(join(dir, f)));
/** A .ldgr/ folder that holds a ledger, itself or in a folder inside it (.ldgr/v0/). The home (~/.ldgr/) holds only programs. */
const dotLdgrHolds = (dir) => {
  if (holds(dir)) return true;
  try { return readdirSync(dir, { withFileTypes: true }).some((e) => e.isDirectory() && holds(join(dir, e.name))); } catch { return false; }
};
const subfolders = (dir) => { try { return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(dir, e.name)); } catch { return []; } };
/** Looked up once a call: a folder such as /tmp may hold many thousand others. */
const once = (fn, seen = new Map()) => (key) => (seen.has(key) ? seen : seen.set(key, fn(key))).get(key);
/** The ledger folders a folder has of its own: its .ledger/, or its .ldgr/ or one folder in that. */
const kept = once((dir) => {
  const old = join(dir, '.ledger'), now = join(dir, '.ldgr');
  return [...(existsSync(old) ? [old] : []), ...(!existsSync(now) ? [] : holds(now) ? [now] : subfolders(now).filter(holds))];
});
const oneBelow = once((dir) => subfolders(dir).flatMap(kept));
const real = (path) => { try { return realpathSync(path); } catch { return path; } };
/** The ledgers near a folder: above it, in it, and one folder below it. */
const near = once((dir) => {
  const found = [...oneBelow(dir)];
  for (let d = dir; ; d = dirname(d)) { found.push(...kept(d)); if (d === dirname(d)) break; }
  return [...new Set(found.flatMap((l) => [l, real(l)]))];
});
/** Where the session is: the folder the command is typed in, and the project's. */
const BASES = [process.env.CLAUDE_PROJECT_DIR].filter(Boolean);
/** The ledger folders that are a folder or are below it. Removing or moving it takes them with it. */
function below(path) {
  const under = path.endsWith('/') ? path : \`\${path}/\`;
  const found = [...kept(dirname(path)), ...kept(path), ...oneBelow(path), ...BASES.flatMap(near)];
  return [...new Set(found)].filter((l) => l === path || l.startsWith(under));
}

const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const inside = (path) => { try { return readdirSync(path); } catch { return []; } };
/** Whether a copy that comes to stand at \`at\` replaces a ledger. A .ldgr/ that keeps its ledger one folder down is looked into. */
function landsOn(from, at) {
  if (isProtected(at, false)) return true;
  return basename(at) === '.ldgr' && dotLdgrHolds(at) && (!isDir(from) || inside(from).some((name) => landsOn(join(from, name), join(at, name))));
}
/** Whether copying \`from\` to \`to\` replaces a ledger; \`whole\` copies what is in the folder, and not the folder itself. */
const replaces = (from, to, whole) => (whole ? ['.ledger', '.ldgr', ...inside(from)].some((name) => (inside(from).includes(name) || !isDir(from)) && existsSync(join(to, name)) && landsOn(join(from, name), join(to, name))) : landsOn(from, isDir(to) ? join(to, basename(from)) : to));

/** Where a path is in a ledger's folder: that folder and the way on from it, or null. The folder is the last .ledger, or the last .ldgr
 *  that holds a ledger (itself, or the folder under it that does). */
function holderOf(path) {
  const parts = path.replaceAll('\\\\', '/').split('/');
  let holder = -1;
  for (let i = parts.length - 1; i >= 0 && holder < 0; i--) {
    if (parts[i] === '.ledger') holder = i;
    else if (parts[i] === '.ldgr') {
      if (holds(parts.slice(0, i + 1).join('/'))) holder = i;
      else if (i + 1 < parts.length && holds(parts.slice(0, i + 2).join('/'))) holder = i + 1;
    }
  }
  return holder < 0 ? null : { folder: parts.slice(0, holder + 1).join('/'), rest: parts.slice(holder + 1).filter(Boolean) };
}

/** \`destructive\`: what takes a folder away, or a file's access, also guards a folder that holds a ledger, and config.yaml. */
function judge(path, destructive) {
  // A path that cannot be known is told only by what it names.
  if (path.includes(UNKNOWN)) return NAMED.test(path);
  const held = holderOf(path);
  if (!held) return destructive && below(path).length > 0;
  const { folder, rest } = held;
  if (rest[0] === 'contract' && /^v\\d+\\.\\d+$/.test(rest[1] ?? '')) return rest.includes('release.yaml') || existsSync(join(folder, 'contract', rest[1], 'release.yaml'));
  if (rest.length === 1 && rest[0] === 'config.yaml') return destructive;
  return true;
}

/** Judged as written and as the links lead. */
function isProtected(path, destructive) {
  if (judge(path, destructive)) return true;
  let head = path;
  const tail = [];
  while (!existsSync(head) && head !== dirname(head)) { tail.unshift(basename(head)); head = dirname(head); }
  try { return judge(join(realpathSync(head), ...tail), destructive); } catch { return false; }
}

const braces = (word) => {
  const m = /^(.*?)\\{([^{}]*,[^{}]*)\\}(.*)$/.exec(word);
  return m ? m[2].split(',').slice(0, 32).flatMap((x) => braces(m[1] + x + m[3])) : [word];
};

// ---------- one reading of a path ----------

// The parser marks what a shell would fill in; spell() fills it in, for every branch alike.
const UNKNOWN = '\\x02', PWD = '\\x03', HOME = '\\x04';
/** What names a ledger in a path the guard cannot know. */
const NAMED = /(^|[/\\x02])(\\.ledger|\\.ldgr)($|\\/)|(^|[/\\x02])ledger\\.jsonl/;
/** A folder an outer shell has already filled in, carried into the script it hands to another. */
const pinned = (script, dir) => script.replaceAll(PWD, () => \`\\x01\${Buffer.from(dir).toString('hex')}\\x01\`);

/** A word as the shell hands it over: ~, $HOME, $PWD and $(pwd) filled in. Any other variable stays marked unknown. */
const spell = (word, dir) => word.replace(/\\x01([0-9a-f]*)\\x01/g, (_, hex) => Buffer.from(hex, 'hex').toString())
  .replaceAll(PWD, () => dir).replaceAll(HOME, () => homedir()).replace(/^~(?=\\/|$)/, () => homedir());

/** The paths a word stands for, from the folder the command runs in: spelled, braces and globs opened. */
function paths(word, dir) {
  return braces(word).flatMap((w) => {
    const said = spell(w, dir);
    // What cannot be known is left as written: resolving a .. over it would name another folder.
    if (said.includes(UNKNOWN) || (!isAbsolute(said) && dir.includes(UNKNOWN))) return [isAbsolute(said) ? said : \`\${dir}/\${said}\`];
    const full = resolve(dir, said);
    if (!/[*?[]/.test(full)) return [full];
    let found = [''];
    for (const segment of full.split('/').slice(1)) {
      if (!/[*?[]/.test(segment)) { found = found.map((f) => \`\${f}/\${segment}\`); continue; }
      const re = new RegExp(\`^\${segment.replace(/[.+^\${}()|\\\\]/g, '\\\\$&').replace(/\\*/g, '.*').replace(/\\?/g, '.')}$\`);
      found = found.flatMap((f) => {
        try { return readdirSync(f || '/').filter((n) => re.test(n) && (segment.startsWith('.') || !n.startsWith('.'))).map((n) => \`\${f}/\${n}\`); } catch { return []; }
      }).slice(0, 500);
    }
    return found.length ? found : [full];
  });
}

// ---------- the shell, as far as it matters here ----------

const VARIABLE = /\\$(?:\\{([^{}]*)\\}|([A-Za-z_]\\w*|[0-9@*#?$!-]))/y;
const simple = () => ({ words: [], writes: [], bodies: [], subs: [] });

/** Reads a script into simple commands: their words and redirections, heredoc bodies and command substitutions. A ( or ) that opens or
 *  closes a subshell stands among them, and a command whose output is piped on says so. */
function parse(src) {
  const commands = [];
  let command = simple();
  let word = null, redirect = null, i = 0;
  const waiting = [];
  const add = (s) => { word = (word ?? '') + s; };
  const push = () => {
    if (word === null) return;
    if (redirect === '<<<') command.bodies.push(word);
    else if (redirect && redirect !== '<' && !(redirect.endsWith('&') && /^(\\d+|-)$/.test(word))) command.writes.push(word);
    else if (!redirect) command.words.push(word);
    redirect = null;
    word = null;
  };
  const end = () => {
    push();
    if (command.words.length || command.writes.length) commands.push(command);
    command = simple();
  };
  /** The text inside $( ... ) or ( ... ) starting at \`from\`, stepping over quotes and heredocs; returns it and where it ends. */
  const group = (from) => {
    let depth = 0, j = from;
    const docs = [];
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '\\\\') j++;
      else if (c === "'") { const k = src.indexOf("'", j + 1); j = k < 0 ? src.length : k; }
      else if (c === '"') { for (j++; j < src.length && src[j] !== '"'; j++) if (src[j] === '\\\\') j++; }
      else if (c === '<' && src[j + 1] === '<' && src[j + 2] !== '<') {
        const m = /^<<-?[ \\t]*(['"]?)([^\\s'";&|<>()]+)\\1/.exec(src.slice(j));
        if (m) { docs.push(m[2]); j += m[0].length - 1; }
      } else if (c === '\\n' && docs.length) {
        while (docs.length) {
          const delim = docs.shift();
          let k = j + 1;
          for (;;) {
            const stop = src.indexOf('\\n', k);
            const line = src.slice(k, stop < 0 ? src.length : stop);
            k = stop < 0 ? src.length : stop + 1;
            if (line.trim() === delim || stop < 0) break;
          }
          j = k - 1;
        }
      } else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) break;
    }
    return [src.slice(from + 1, j), j + 1];
  };
  const run = (text) => {
    if (/^\\s*pwd(\\s+-[LP])?\\s*$/.test(text)) return add(PWD);
    command.subs.push(text);
    add(UNKNOWN);
  };
  const substitution = () => {
    if (src[i] === '$' && src[i + 1] === '(') { const [text, next] = group(i + 1); run(text); i = next; return true; }
    if (src[i] === '\`') { const k = src.indexOf('\`', i + 1); const stop = k < 0 ? src.length : k; run(src.slice(i + 1, stop)); i = stop + 1; return true; }
    VARIABLE.lastIndex = i;
    const m = VARIABLE.exec(src);
    if (!m) return false;
    const [, braced, name = braced] = m, known = /^(HOME|PWD)(:?[-?=].*)?$/.exec(name)?.[1];
    // \${X:-word} keeps the word, so that a ledger named there is still seen.
    add(known === 'HOME' ? HOME : known === 'PWD' ? PWD : UNKNOWN + (/[-=+?](.*)/s.exec(braced ?? '')?.[1] ?? ''));
    i += m[0].length;
    return true;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\\\\') { if (src[i + 1] !== '\\n') add(src[i + 1] ?? ''); i += 2; }
    else if (c === "'") { const k = src.indexOf("'", i + 1); const stop = k < 0 ? src.length : k; add(src.slice(i + 1, stop)); i = stop + 1; }
    else if (c === '"') {
      add('');
      for (i++; i < src.length && src[i] !== '"';) {
        if (src[i] === '\\\\' && '"\\\\$\`\\n'.includes(src[i + 1])) { add(src[i + 1] === '\\n' ? '' : src[i + 1]); i += 2; }
        else if (!substitution()) add(src[i++]);
      }
      i++;
    } else if (c === '$' && (src[i + 1] === "'" || src[i + 1] === '"')) i++;
    else if (substitution()) continue;
    else if (c === '#' && word === null) { while (i < src.length && src[i] !== '\\n') i++; }
    else if (c === '\\n') {
      end();
      i++;
      while (waiting.length) {
        const { delim, owner } = waiting.shift();
        const body = [];
        while (i < src.length) {
          const stop = src.indexOf('\\n', i);
          const line = src.slice(i, stop < 0 ? src.length : stop);
          i = stop < 0 ? src.length : stop + 1;
          if (line.trim() === delim) break;
          body.push(line);
        }
        owner.bodies.push(body.join('\\n'));
      }
    } else if (c === ' ' || c === '\\t' || c === '\\r') { push(); i++; }
    else if (c === '<' && src[i + 1] === '<' && src[i + 2] !== '<') {
      push();
      const m = /^<<-?[ \\t]*(['"]?)([^\\s'";&|<>()]+)\\1/.exec(src.slice(i));
      if (m) waiting.push({ delim: m[2], owner: command });
      i += m ? m[0].length : 2;
    } else if (c === '<' || c === '>' || (c === '&' && src[i + 1] === '>')) {
      if (/^\\d+$/.test(word ?? '')) word = null;
      push();
      const op = /^(<<<|&>>|&>|>>|>\\||>&|<>|<&|<|>)/.exec(src.slice(i))[0];
      redirect = op === '<&' ? '<' : op;
      i += op.length;
    } else if (';|&()'.includes(c)) {
      push();
      if (c === '|' && src[i - 1] !== '|' && src[i + 1] !== '|') command.pipe = true;
      end();
      if (c === '(' || c === ')') commands.push({ ...simple(), paren: c });
      i++;
    } else { add(c); i++; }
  }
  end();
  return commands;
}

// ---------- which commands write ----------

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'command', 'builtin', 'exec', 'nohup', 'nice', 'ionice', 'time', 'timeout', 'stdbuf', 'setsid', 'xargs']);
const KEYWORDS = new Set(['{', '}', '!', 'if', 'then', 'else', 'elif', 'while', 'until', 'do']);

/** The program and its arguments, past shell keywords, settings and programs that only run another. */
function program(words) {
  let w = [...words];
  for (;;) {
    while (w.length && (KEYWORDS.has(w[0]) || /^[A-Za-z_]\\w*\\+?=/.test(w[0]))) w.shift();
    const name = basename(w[0] ?? '');
    if (!WRAPPERS.has(name)) return [name, w.slice(1)];
    w.shift();
    while (w.length && (w[0].startsWith('-') || /^[A-Za-z_]\\w*=/.test(w[0]) || (name === 'timeout' && /^\\d+(\\.\\d+)?[smhd]?$/.test(w[0])))) {
      const flag = w.shift();
      if ((name === 'sudo' && /^-[ugpC]$/.test(flag)) || (name === 'nice' && flag === '-n') || (name === 'xargs' && /^(-[InPLEdsa]|--(max-args|max-procs|max-chars|arg-file|delimiter))$/.test(flag))) w.shift();
    }
  }
}

const plain = (args) => {
  const stop = args.indexOf('--');
  return [...args.slice(0, stop < 0 ? args.length : stop).filter((a) => !a.startsWith('-')), ...(stop < 0 ? [] : args.slice(stop + 1))];
};
const has = (args, letter, long) => args.some((a) => (a.startsWith('--') ? long && a.split('=')[0] === long : new RegExp(\`^-[A-Za-z]*\${letter}\`).test(a)));
const target = (args) => {
  const t = args.findIndex((a) => a === '-t' || a === '--target-directory');
  const eq = args.find((a) => a.startsWith('--target-directory='));
  return t >= 0 ? args[t + 1] : eq ? eq.slice(eq.indexOf('=') + 1) : plain(args).at(-1);
};

const ledgerAbove = (dir) => near(dir).length > 0;

/** chmod's mode and files. A mode may begin with - (chmod -w f); with --reference there is none to read. */
function chmodWords(args) {
  const rest = args.filter((a) => !/^(-[Rvcf]+|--(recursive|verbose|changes|silent|quiet|(no-)?preserve-root)|--)$/.test(a));
  if (rest.some((a) => a.startsWith('--reference'))) return [undefined, rest.filter((a) => !a.startsWith('--'))];
  return [rest[0], rest.slice(1)];
}
/** Whether a mode takes reading or writing from the owner; of a folder, entering it is reading. A mode that cannot be told does. */
function locks(mode = '', folder = false) {
  const need = folder ? 7 : 6;
  if (/^=?[0-7]{1,5}$/.test(mode)) return ((parseInt(mode.replace('=', ''), 8) >> 6) & need) !== need;
  if (!/^([ugoa]*([-+=]([rwxXst]*|[ugo]))+(,|$))+$/.test(mode)) return true;
  let bits = 7;
  for (const clause of mode.split(',')) {
    const who = /^[ugoa]*/.exec(clause)[0];
    if (who && !/[ua]/.test(who)) continue;
    for (const [, op, perms] of clause.matchAll(/([-+=])([rwxXstugo]*)/g)) {
      const set = (perms.includes('r') ? 4 : 0) | (perms.includes('w') ? 2 : 0) | (perms.includes('x') || (folder && perms.includes('X')) ? 1 : 0) | (perms === 'u' ? bits : 0);
      bits = op === '+' ? bits | set : op === '-' ? bits & ~set : set;
    }
  }
  return (bits & need) !== need;
}
/** Whether chown's owner is a user this machine knows who is not the one typing: handing them a file takes it from the owner. */
function another(spec = '') {
  const user = spec.split(/[:.]/)[0];
  if (/^\\d+$/.test(user)) return Number(user) !== process.getuid?.();
  try {
    const row = readFileSync('/etc/passwd', 'utf8').split('\\n').find((l) => l.startsWith(\`\${user}:\`));
    return row !== undefined && Number(row.split(':')[2]) !== process.getuid?.();
  } catch { return false; }
}

// ---------- find ----------

// What a find would destroy is worked out on the ledgers' own files and the way down to them: the folder it starts in is never walked.

/** What a command handed a path would destroy of it: all of a folder ('all'), a file ('file'), or nothing. */
function destroys(words) {
  const [name, args] = program(words);
  if (name === 'rm') return () => (has(args, '[rR]', '--recursive') ? 'all' : 'file');
  if (name === 'mv' || (SHELLS.has(name) && args.some((a) => /\\b(rm|mv|shred|truncate|unlink)\\b/.test(a)))) return () => 'all';
  if (['unlink', 'shred', 'truncate', 'tee'].includes(name) || ((name === 'sed' || name === 'perl') && has(args, 'i', '--in-place'))) return () => 'file';
  if (name === 'chmod') { const [mode] = chmodWords(args); return (entry) => (locks(mode, entry.type === 'd') ? 'file' : null); }
  if (name === 'chown' && another(plain(args)[0])) return () => 'file';
  return null;
}

/** A find's pattern: * crosses a /, as in -path (a name has none). A part that cannot be known matches anything. */
const glob = (pattern, flags) => new RegExp(\`^\${pattern.replace(/\\[!?(?:[^\\[\\]]|\\[:\\w+:\\])*\\[:\\w+:\\](?:[^\\[\\]]|\\[:\\w+:\\])*\\]/g, '\\x02').replace(/\\\\(.)|\\[(!?)(\\]?[^\\]]*)\\]|([*\\x02])|(\\?)|([.+^\${}()|[\\]\\\\])/g, (_, literal, not, set, star, one, special) => {
  if (set !== undefined) return \`[\${not ? '^' : ''}\${set.replaceAll('\\\\', '\\\\\\\\')}]\`;
  if (star) return '.*';
  if (one) return '.';
  return (literal ?? special).replace(/[.*?+^\${}()|[\\]\\\\]/g, '\\\\$&');
})}$\`, flags);

// Three answers: true, false, and null for what cannot be told. Only a sure false keeps what follows from being reached.
const both = (a, b) => (e) => { const x = a(e); if (x === false) return false; const y = b(e); return x === true || y === false ? y : null; };
const either = (a, b) => (e) => { const x = a(e); if (x === true) return true; const y = b(e); return y === true || x === false ? y : null; };
const not = (a) => (e) => { const x = a(e); return x === null ? null : !x; };
const hit = (entry, how) => { const kind = how?.(entry); if (kind && entry.hit !== 'all') entry.hit = kind; };
/** Tests with an argument whose answer is not worked out. */
const UNTOLD = /^-([acm](time|min)|newer\\w*|anewer|cnewer|size|perm|user|group|uid|gid|links|inum|samefile|i?regex|i?lname|used|context|fstype)$/;

/** find's expression as a test of one entry, which also notes what it would destroy. \`fed\` is what a pipe does with the printed names. */
function compile(words, fed) {
  let i = 0, acts = false;
  const opts = { max: Infinity, min: 0, depthFirst: false };
  const list = () => {
    let left = or();
    while (words[i] === ',') { i++; const a = left, b = or(); left = (e) => { a(e); return b(e); }; }
    return left;
  };
  const or = () => {
    let left = and();
    while (words[i] === '-o' || words[i] === '-or') { i++; left = either(left, and()); }
    return left;
  };
  const and = () => {
    let left = one();
    while (i < words.length && !['-o', '-or', ',', ')'].includes(words[i])) { if (words[i] === '-a' || words[i] === '-and') i++; left = both(left, one()); }
    return left;
  };
  const print = () => { acts = true; return (e) => { hit(e, fed); return true; }; };
  const one = () => {
    const word = words[i++] ?? '', arg = () => words[i++] ?? '';
    if (word === '(') { const inside = list(); i++; return inside; }
    if (word === '!' || word === '-not') return not(one());
    if (/^-i?(name|path|wholename)$/.test(word)) {
      const re = glob(arg(), word.startsWith('-i') ? 'is' : 's'), key = /^-i?name$/.test(word) ? 'name' : 'shown';
      return (e) => re.test(e[key]);
    }
    if (word === '-type' || word === '-xtype') { const kinds = arg().split(','); return (e) => kinds.includes(e.type); }
    if (word === '-empty') return (e) => e.empty;
    if (word === '-maxdepth' || word === '-mindepth') { opts[word.slice(1, 4)] = Number(arg()); return () => true; }
    if (word === '-depth' || word === '-d') { opts.depthFirst = true; return () => true; }
    // Under -depth, and so under -delete, -prune holds nothing back.
    if (word === '-prune') return (e) => { e.pruned = !opts.depthFirst; return true; };
    if (word === '-delete') { acts = true; opts.depthFirst = true; return (e) => { hit(e, () => 'file'); return true; }; }
    if (/^-(exec|execdir|ok|okdir)$/.test(word)) {
      let end = i;
      while (end < words.length && words[end] !== ';' && !(words[end] === '+' && words[end - 1] === '{}')) end++;
      const how = destroys(words.slice(i, end)), all = words[end] === '+';
      i = end + 1;
      acts = true;
      return (e) => { hit(e, how); return all || null; };
    }
    if (word === '-print' || word === '-print0' || word === '-ls') return print();
    if (word === '-printf') { arg(); return print(); }
    if (word === '-fprint' || word === '-fprint0' || word === '-fls') { arg(); acts = true; return () => true; }
    if (word === '-fprintf') { i += 2; acts = true; return () => true; }
    if (UNTOLD.test(word)) { arg(); return () => null; }
    if (word === '-regextype') { arg(); return () => true; }
    if (/^-(true|xdev|mount|daystart|follow|noleaf|quit|warn|nowarn|(no)?ignore_readdir_race)$/.test(word)) return () => true;
    return word === '-false' ? () => false : () => null;
  };
  const whole = words.length ? list() : () => true;
  const test = (e) => { const x = whole(e); if (!acts && x !== false) hit(e, fed); };
  return { test, opts };
}

/** An entry as find sees it, or null if there is none. */
function entry(path, shown) {
  try {
    const s = lstatSync(path), type = s.isDirectory() ? 'd' : s.isSymbolicLink() ? 'l' : 'f';
    return { name: basename(shown), shown, type, empty: type === 'd' ? readdirSync(path).length === 0 : s.size === 0 };
  } catch { return null; }
}

/** Whether a find would destroy a ledger, or a part of one. */
function finds(args, dir, fed) {
  let from = 0;
  while (/^-([HLP]|O\\d*|D)$/.test(args[from] ?? '')) from += args[from] === '-D' ? 2 : 1;
  const stop = args.findIndex((a, i) => i >= from && /^([-(),]|!$)/.test(a));
  const starts = args.slice(from, stop < 0 ? args.length : stop), words = stop < 0 ? [] : args.slice(stop);
  if (!fed && !words.some((a) => /^-(delete|exec|execdir|ok|okdir)$/.test(a))) return false;
  const { test, opts } = compile(words, fed);
  const reaches = (path, shown, depth, ledgers) => {
    const held = holderOf(path);
    // A start in a ledger's folder that is not there yet may be by the time find runs: it is judged by its name, as for rm.
    const e = depth > opts.max ? null : entry(path, shown) ?? (depth === 0 && held ? { name: basename(shown), shown, type: 'f', empty: false } : null);
    if (!e) return false;
    if (depth >= opts.min) {
      test(e);
      // Short of a ledger's folder only what takes all of a folder counts; an empty folder is no loss.
      if (e.hit && !(e.type === 'd' && e.empty) && (held || e.hit === 'all') && judge(path, true)) return true;
    }
    if (e.pruned || e.type !== 'd') return false;
    // In a ledger's folder everything is looked at, its own files first; outside one, only the way to a ledger.
    const under = path.endsWith('/') ? path : \`\${path}/\`;
    const next = held ? [...LEDGER_FILES, ...readdirSync(path)] : ledgers.filter((l) => l.startsWith(under)).map((l) => l.slice(under.length).split('/')[0]);
    return [...new Set(next)].some((n) => reaches(join(path, n), \`\${shown.replace(/\\/$/, '')}/\${n}\`, depth + 1, ledgers));
  };
  return (starts.length ? starts : ['.']).some((word) => paths(word, dir).some((path) => {
    if (path.includes(UNKNOWN)) return args.some((a) => NAMED.test(a));
    const shown = /[*?[{]/.test(word) ? path : spell(word, dir);
    return [...new Set([path, real(path)])].some((p) => reaches(p, shown, 0, below(p)));
  }));
}

/** What the rest of a pipeline does to the names piped into it, through xargs. */
function fedTo(commands, k) {
  for (let j = k + 1; commands[j - 1]?.pipe && commands[j]; j++) {
    const how = commands[j].words.some((w) => basename(w) === 'xargs') && destroys(commands[j].words);
    if (how) return how;
  }
  return null;
}

/** 'restore' for a git command that would roll the ledger back, true for one that would write it, else false. */
function git(args, cwd) {
  let dir = cwd;
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i++) {
    if (args[i] === '-C') dir = paths(args[++i] ?? '.', dir)[0];
    else if (args[i] === '-c') i++;
  }
  const [verb, ...rest] = args.slice(i);
  const hits = (list) => list.some((a) => paths(a.replace(/^:\\/:?/, ''), dir).some((p) => isProtected(p, true)));
  const stop = rest.indexOf('--');
  const named = stop >= 0 ? rest.slice(stop + 1) : plain(rest).filter((a) => a === '.' || a.startsWith(':/') || /[*?[]/.test(a) || paths(a, dir).some((p) => existsSync(p)));
  if (verb === 'rm' || verb === 'mv') return !rest.includes('--cached') && hits(plain(rest));
  if (verb === 'checkout' || verb === 'switch') {
    if ((has(rest, 'f', '--force') || rest.includes('--discard-changes')) && ledgerAbove(dir)) return 'restore';
    return verb === 'checkout' && !has(rest, 'b') && !has(rest, 'B') && hits(named) ? 'restore' : false;
  }
  if (verb === 'restore') return !((has(rest, 'S', '--staged')) && !has(rest, 'W', '--worktree')) && hits(plain(rest)) ? 'restore' : false;
  if (verb === 'reset') return ['--hard', '--merge', '--keep'].some((f) => rest.includes(f)) && ledgerAbove(dir) ? 'restore' : false;
  if (verb === 'clean') {
    if (!has(rest, 'f', '--force') || has(rest, 'n', '--dry-run')) return false;
    if (plain(rest).length) return hits(plain(rest));
    return (has(rest, 'd') || has(rest, 'x') || has(rest, 'X')) && ledgerAbove(dir);
  }
  if (verb === 'stash') {
    const sub = rest.find((a) => !a.startsWith('-'));
    if (sub && !['push', 'save'].includes(sub)) return false;
    return (stop >= 0 ? hits(rest.slice(stop + 1)) : ledgerAbove(dir)) ? 'restore' : false;
  }
  return false;
}

/** rsync's options whose value is the word after them: it is neither a source nor the target. */
const VALUED = /^(-[A-Za-z]*[efTMB]|--(exclude|include|filter|rsh|exclude-from|include-from|files-from|backup-dir|log-file|temp-dir|compare-dest|copy-dest|link-dest|partial-dir|chmod|chown|suffix|max-size|min-size|timeout|bwlimit|out-format|password-file|port|rsync-path|max-delete|block-size))$/;

/** Why a script would change the ledger or a released contract, or null. Follows cd, shells given a script, and substitutions. */
function writes(script, cwd, depth = 0, fed = null) {
  if (depth > 6) return 'it is nested too deeply to read';
  const commands = parse(script), outside = [];
  let dir = cwd;
  for (const [k, command] of commands.entries()) {
    if (command.paren === '(') outside.push(dir);
    if (command.paren === ')') dir = outside.pop() ?? dir;
    // What a substitution finds is handed to the command around it, as a pipe hands it to xargs.
    const handed = command.subs.length ? destroys(command.words) : null;
    for (const s of command.subs) { const why = writes(pinned(s, dir), dir, depth + 1, handed); if (why) return why; }
    const change = (list, destructive = false) => list.filter((a) => a !== undefined).flatMap((a) => paths(a, dir)).some((p) => isProtected(p, destructive));
    const no = 'this command would change the ledger or a released contract';
    if (change(command.writes)) return no;
    const [name, args] = program(command.words);
    if (name === 'cd' || name === 'pushd') {
      dir = args.includes('-') ? \`\${dir}/\${UNKNOWN}\` : paths(args.find((a) => !a.startsWith('-')) ?? '~', dir)[0];
      continue;
    }
    if (SHELLS.has(name) || name === 'eval') {
      const c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
      const scripts = name === 'eval' ? [args.join(' ')] : c >= 0 ? [args[c + 1] ?? ''] : command.bodies;
      for (const s of scripts) { const why = writes(pinned(s, dir), dir, depth + 1); if (why) return why; }
      continue;
    }
    let bad = false;
    if (['rm', 'rmdir', 'unlink', 'shred'].includes(name)) bad = change(plain(args), true);
    else if (name === 'mv') { const words = args.flatMap(braces), to = target(words); bad = change(plain(words).filter((a) => a !== to), true) || change([to]); }
    else if (['cp', 'install', 'rsync', 'scp', 'ln'].includes(name)) {
      // rsync's -t is no target folder, and some of its options take a word of their own.
      const rsync = name === 'rsync';
      const words = (rsync ? args.filter((a, i) => !VALUED.test(args[i - 1] ?? '')) : args).flatMap(braces);
      if (rsync && words.some((a) => a === '--dry-run' || /^-[A-Za-z]*n[A-Za-z]*$/.test(a))) continue;
      const to = rsync || name === 'scp' ? plain(words).at(-1) : target(words);
      // What is copied is judged by where it lands: on a ledger's folder it replaces the ledger.
      const from = plain(words).filter((a) => a !== to), whole = rsync ? /\\/\\.?$/ : /\\/\\.$/;
      // -T and its long form copy the folder itself onto the other, as a trailing /. does; rsync has several ways to delete what it does not find.
      const onto = name === 'cp' && (args.includes('--no-target-directory') || args.some((a) => /^-[A-Za-z]*T/.test(a)));
      bad = change([to], args.some((a) => /^--del(ete(-[a-z]+)?)?$/.test(a)))
        || (rsync && args.some((a) => /^--remove-(source|sent)-files$/.test(a)) && change(from, true))
        || (to !== undefined && paths(to, dir).some((t) => from.some((a) => paths(a, dir).some((p) => (!p.includes(UNKNOWN) || NAMED.test(p)) && (onto ? landsOn(p, t) : replaces(p, t, whole.test(a)))))));
    } else if (name === 'tee' || name === 'truncate') bad = change(plain(args));
    else if (name === 'chmod') {
      const [mode, files] = chmodWords(args), deep = has(args, 'R', '--recursive');
      bad = files.flatMap((a) => paths(a, dir)).some((p) => locks(mode, deep || isDir(p)) && isProtected(p, true));
    } else if (name === 'chown' || name === 'chgrp') {
      // Through a whole folder it reaches a ledger one folder down; the project's own folder is let through unless it goes to another user.
      const [spec, ...files] = args.some((a) => a.startsWith('--reference')) ? ['', ...plain(args)] : plain(args);
      const whole = has(args, 'R', '--recursive') ? files.flatMap((a) => paths(a, dir)) : [];
      bad = change(files, name === 'chown' && another(spec)) || whole.some((p) => basename(p) === '.ldgr' && dotLdgrHolds(p));
    }
    else if (name === 'dd') bad = change(args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3)));
    else if (name === 'sed' || name === 'perl') {
      if (has(args, 'i', '--in-place')) {
        const scripted = args.some((a) => /^-[A-Za-z]*[ef]$/.test(a) || a.startsWith('--expression') || a.startsWith('--file'));
        bad = change(plain(args).slice(scripted ? 0 : 1));
      }
    } else if ((name === 'awk' || name === 'gawk') && args.includes('inplace')) bad = change(plain(args).slice(1));
    else if (name === 'find') bad = finds(args, dir, fedTo(commands, k) ?? fed);
    else if (name === 'git') {
      const kind = git(args, dir);
      if (kind === 'restore') return 'restoring from git would roll the ledger back. If that is what is wanted, a person runs it in their own terminal';
      bad = Boolean(kind);
    }
    if (bad) return no;
  }
  return null;
}

// ---------- what a person confirms ----------

/** Whether a script holds a command that changes the rules rather than does the work: a lock, the owner's yes to what it is built on, a pick
 *  filed outright. A pick a task proposes is graded by another agent instead. The nine an agent works with are never asked about.
 *  Read word by word, so what a sentence, a comment or a heredoc says is never taken for the command. */
function changesRules(script, depth = 0) {
  if (depth > 6) return true;
  return parse(script).some(({ words, bodies, subs }) => {
    if (subs.some((x) => changesRules(x, depth + 1))) return true;
    const [name, args] = program(words), c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (name === 'eval') return changesRules(args.join(' '), depth + 1);
    if (SHELLS.has(name)) return (c >= 0 ? [args[c + 1] ?? ''] : bodies).some((x) => changesRules(x, depth + 1));
    const tool = (w) => /^ldgr(\\.mjs)?$/.test(basename(w)), at = words.findIndex(tool);
    if (at < 0) return false;
    const [verb, ...rest] = words.slice(tool(words[at + 1] ?? '') ? at + 2 : at + 1), flag = (f) => rest.some((a) => a === f || a.startsWith(\`\${f}=\`));
    if (verb === 'module') return ['on', 'off'].includes(rest[0]);
    if (verb === 'key') return true;
    if (verb === 'budget' || verb === 'exception') return rest.length > 0;
    return verb === 'release' || (verb === 'decision' && (flag('--lock') || flag('--approves') || (flag('--pick') && !flag('--from'))));
  });
}
const ask = (why) => { console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: \`ldgr guard: \${why}\` } })); process.exit(0); };

// ---------- the hook ----------

const deny = (why) => {
  console.error(\`ldgr guard: \${why}. Write through ldgr (ldgr help); a released contract changes only as a new version (ldgr draft). \`
    + 'Restoring the ledger from version control is for a person to run, not an agent.');
  process.exit(2);
};

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const given = input.tool_input ?? {};
  const cwd = input.cwd ?? process.cwd();
  BASES.push(cwd);
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(input.tool_name)) {
    const path = given.file_path ?? given.notebook_path;
    if (path && isProtected(resolve(cwd, path), false)) deny(\`\${path} is not edited by hand\`);
  } else if (input.tool_name === 'Bash') {
    const why = writes(String(given.command ?? ''), cwd);
    if (why) deny(why);
    if (changesRules(String(given.command ?? ''))) ask('this changes the rules of the project, not its work, so the owner decides');
  }
  process.exit(0);
} catch (e) {
  deny(\`the tool call could not be read (\${e.message})\`);
}
`,
  "contract-v1.0/capabilities/first-capability.yaml": `# Template: one capability per file; the file name is its id. Replace every value.
id: first-capability
name: First capability
definition: what this capability does, in one line
tier: v1 must
confirmed: null
entities:
  - {name: First entity, note: the business record this capability owns}
goals:
  - id: first-capability.first-goal
    title: What a customer can do once this goal is met
    why: why it matters to them
    acceptance: [What must be true to call it met]
    serves_via: []
    functions: []
`,
  "contract-v1.0/experience.yaml": `# Template: the experience overlay. OPTIONAL. Cohorts and personas gather requirements (needs at each moment), awareness (their
# state of mind) and delight (what would surprise them well). Every mental-state claim carries its basis: sourced, inferred or hypothesis.
cohorts:
  C01: {name: Your main cohort, basis: hypothesis, reasoning: "Why you believe they behave this way"}
personas:
  P01: {name: Your main persona, cohorts: [C01], drives: [what_they_want], frictions: [what_puts_them_off], delights: [what_would_surprise_them_well]}
moments:
  M01: {stage: first-stage, viewpoints: {P01: {needs: "What they need here", friction: "What would make them leave"}}}
outcomes:
  O01: {name: The outcome they get, moments: [M01], personas: [P01], measures: [a_number_you_can_count]}
stories:
  S01: {outcome: O01, area: first-capability, story: "As <persona>, I <do this>, so <I get this>.", domains: [D01], acceptance: ["How you know it is true"]}
measure_records:
  a_number_you_can_count: {task: T1}
`,
  "contract-v1.0/journey.yaml": `# Template: the customer journey, used when the journey module is on.
# Keep it when you want work to line up with value. Each level's goal serves the level above, so a task can say which customer moment it
# serves (requirements), where the customer is when it matters (awareness) and, with experience.yaml, what would surprise them well (delight).
# Replace every value below with your own; examples/fixit/ shows a finished one. Then: ldgr release v1.1 --by <you>
definitions:
  stage: A step in the customer's whole journey with you, from first contact until they leave; named simply, from a standard journey model.
  domain: A bucket of work inside one stage, named as a noun, never a goal; it holds the records its work produces, first to last.
  capability: What your product can do inside one domain; it owns its entities, and its goals serve the domain's goal.
  function: The way a capability achieves one of its goals; never a list of create, read, update and delete.
lifecycle: name the journey model your stages follow
stages:
  - {id: first-stage, name: First stage, question: The question the customer is asking here, goal: What must be true before they move on}
domains:
  - {id: D01, stage: first-stage, name: First domain, goal: What this bucket of work achieves for the stage, definition: "Holds <records>, from <first record> to <last record>. Not <the neighbouring domain's work>.", capabilities: [first-capability]}
`,
  "contract-v1.0/north-star.yaml": `# Template: the north star, in the owner's own words. Every goal is checked against it. OPTIONAL.
name: Your project
statement: Who you serve, what you give them back, and how you will know.
positioning: What you are not sold as, and what you are.
`,
  "contract-v1.0/rules/ledger.yaml": `# The ledger's rules. The engine (core/engine.mjs) enforces the day-one list; a test holds the two equal. Change them in a new version.
# Modules add their own rules while they are on; \`ldgr view\` lists what is in force.
purpose: One append-only file records who did what, where, when, and the evidence. Any agent or person can pick up from it.
structure:
  wave: W<n>, a batch of tasks worked with one agent's context; closed only by a ceremony
  task: T<n>, with title, acceptance criteria, needs and optional steps
  step: a small ordered piece of a task, done by the same agent
  bug: B<n>, a task plus severity, blast radius and the evidence that it fails
  ceremony: C<n>, reviews a finished wave (patterns, stale work, opportunities, focus) and closes it
  opportunity: I<n>, a pooled improvement; becomes work only when a task cites it
  decision: D<n>, settled with evidence; reopened only with new evidence
  line: L<n>, one record; everything above is told in lines
focus:
  focus: by default the order filed; a ceremony may append a focus line that moves work up, with the reason and evidence
  order: the next task is computed; bugs go by priority after the focus; no priority is typed
bugs:
  severity: [high, medium, low]
  blast: [code, component, container, system]
  priority: computed, never typed; P0 when severity is high and blast is system; P1 when it is high and blast is container; P2 for other high bugs and medium bugs of container or wider; P3 otherwise
  block_is_not_a_bug: a block is the reason work stopped; it becomes a bug only when evidence shows a defect
  routing: a high bug becomes a task; low and medium go to the pool
done_and_validators:
  done: cites evidence; a task that names a validator needs that validator's receipt
  exception: a failing validator refuses done unless an exception line gives the reason and evidence
enforcement:
  modes: [warn, enforce]
  warn: the line goes through and a warning line is appended with the rule, what was wrong and the fix
  promotion: after warning on 3 separate tasks a rule shows ready to enforce; a decision line citing those warnings turns it on
  ready_after: 3
  day_one:
    why: letting these through costs more to undo than stopping now
    rules: [bad-kind, module-off, no-who, no-text, no-ts, bad-id, duplicate-wave, duplicate-task, duplicate-opportunity, duplicate-ceremony, unknown-task, unknown-wave, unknown-need, unknown-decision, bad-transition, chain-broken, no-evidence, self-verdict, bad-result, no-criteria, verdict-inconsistent, no-validation, settled, no-new-evidence, bad-mode, bad-block-type, no-order, no-rule, too-long, duplicate-note, bad-release, duplicate-release, unknown-rule, unproven-rule, bad-used]
  advice: a warning about money already spent is never enforced; what was spent is recorded
  imported: a line imported from an older ledger records history; it never warns and is not refused for missing evidence
limits:
  why: a line is read by every agent after it; detail lives in a file the line names
  text: 200
  field: 500
  evidence: 10
  notes: 5
  over: text, a field or evidence over its limit is refused and nothing is written; an agent's notes past the limit, counted per task since it was last started, warn
hold:
  rule: work in hand is its holder's; it frees when its agent is known to have ended or its holder hands it off; else when it has been silent too long, sooner after a note; never while its agent is known to run; the owner's exception always frees it
  free_minutes: 30
watch:
  rule: the early signs of an agent in trouble, told in go and on the console's first page; a sign says what the ledger and a program's hooks show and never more, and refuses nothing
  going_dark: 30          # minutes with no line, and no tool call, from the holder
  in_isolation: 30        # minutes in hand with nothing written since it was taken
  drifting: 30            # minutes with no step closed
  deciding_alone: 80      # tool calls since the holder's last note or question
  claiming_done: 60       # minutes done and not graded
  repeating: 2            # tasks of one wave failed from one cause
stale:
  rule: a task in progress with no new line past the window is flagged; a ceremony decides whether it still matters
  window_hours: 48
five_rules:
  - One line per fact, appended, never edited.
  - No evidence, no decision.
  - Completed is not closed; only a ceremony closes a wave.
  - A miss is a post-mortem, not an automatic new task.
  - Never read the whole file; the reader answers one question.
line:
  always: [id, ts, kind, who, text, prev]
  prev: the sha256 of the line before it exactly as written, so an edited, removed or moved line breaks the chain
  head_pin: ledger.jsonl.head holds the line count, the last line's hash and the file size, so a truncated file is refused
  release: each released contract version is recorded here with the fingerprint of every file, and checked against it
  ts: ISO 8601 UTC with milliseconds and Z
states:
  task: open, in_progress, completed (done, not yet judged), passed, failed; also blocked, retry, dropped
  wave: open until every member is passed, dropped, or failed with its post-mortem; then completed; closed only by a ceremony
`,
  "patterns/skills/build.yaml": `use_when: something new is wanted
not_when: it worked once and is broken; use fix
steps:
  - a check of what it must do, failing
  - it is built, and that check passes
  - every other check still passes
proof: the new check, kept as a test the grader can run
`,
  "patterns/skills/fix.yaml": `use_when: something that worked is broken
not_when: it never worked; use build
steps:
  - a check that fails because of the fault
  - the fault repaired, and that check passes
  - every other check still passes
proof: the failing check, kept as a test the grader can run
`,
  "patterns/skills/research.yaml": `use_when: something must be known before anyone builds
not_when: a test can answer it; write the test
steps:
  - the question is written, and what an answer would change
  - each finding names where it was seen
  - what is not known is said
proof: the page of findings, each with its source
`,
  "patterns/skills/review.yaml": `use_when: finished work is looked at for faults
not_when: one pass rule settles it; that is the grade
steps:
  - own cases are tried, not the author's
  - each fault is seen twice, with the way to show it
  - what was not looked at is said
proof: the list of faults, each with the way to see it
`,
  "patterns/teams/captain.yaml": `use_when: 2 or more tasks of a wave need the same long read
not_when: the tasks change the same files
roles:
  captain: {model: strong, effort: high}
  worker: {model: same, effort: same, count: 2-5}
flow:
  - captain: read wave
  - captain: share worker
  - worker: read task
  - worker: do task
`,
  "patterns/teams/pod.yaml": `use_when: a hard choice that one opinion should not settle
not_when: a test can settle it
roles:
  holder: {model: strong, effort: high}
  member: {model: standard, effort: medium, count: 2-3}
flow:
  - member: read task
  - member: tell task
  - holder: read task
  - holder: do task
`,
  "patterns/teams/scout.yaml": `use_when: much must be read before a little is written
not_when: the reading is small, or needs judgement
roles:
  worker: {model: strong, effort: medium}
  scout: {model: light, effort: low, count: 1-3}
flow:
  - scout: read task
  - scout: tell task
  - worker: read task
  - worker: do task
`,
  "patterns/teams/solo.yaml": `use_when: one agent can do the task on its own
roles:
  worker: {model: standard, effort: medium}
flow:
  - worker: read task
  - worker: do task
`,
  "patterns/tools/link-check.yaml": `# The command is yours: put run: <command> in a file of this name, patterns/tools/link-check.yaml.
# It prints one line of JSON, and ends with 0 only when the work is right.
use_when: pages or documents link to each other
`,
  "patterns/tools/page-render.yaml": `# The command is yours: put run: <command> in a file of this name, patterns/tools/page-render.yaml.
# It prints one line of JSON, and ends with 0 only when the work is right.
use_when: a page or screen is changed
`,
  "patterns/tools/unit-tests.yaml": `# The command is yours: put run: <command> in a file of this name, patterns/tools/unit-tests.yaml.
# It prints one line of JSON, and ends with 0 only when the work is right.
use_when: the work is code with tests
`,
  "patterns/workers/claude-code.yaml": `share: fork
share_minutes: 5
models: {light: haiku, standard: sonnet, strong: opus, top: fable}
`,
  "patterns/workflows/batch-research.yaml": `use_when: many like questions, much reading, and the answers can wait
not_when: under 20 questions, or the next step needs them now; use scouts
tasks:
  - title: Write the questions
    accept: every question has the same form, and says what an answer holds
    skill: research
  - title: Ask a few first
    accept: 5 answers are read, and the questions mended
    steps: [send 5, read all 5 against the source, mend the form]
  - title: Ask them all in bulk
    accept: every question has an answer or a named failure
    steps: [send the batch, "record its cost, price batch", list what failed]
  - title: Check and gather
    accept: a sample checked against the source, and one page of findings
    skill: review
`,
  "patterns/workflows/new-feature.yaml": `use_when: something new that people will use
not_when: it is one small change; file one task with the skill build
tasks:
  - title: Look first
    accept: what to change, and why, is written down
    skill: research
  - title: Build it
    accept: it works, and a check shows it
    skill: build
  - title: Try it
    accept: used as a person would use it, with no fault
    skill: review
`,
  "patterns/workflows/release.yaml": `use_when: finished work goes out to people
not_when: nobody outside will use it
tasks:
  - title: Check everything
    accept: every check passes, on a clean copy
    steps: [join the work, run every check, write what was not checked]
  - title: Owner tries it
    accept: the owner has it running, and has said yes
    steps: [the owner installs it, ask for the yes]
  - title: Send it out
    accept: a new person can install it from the public place
    steps: [publish it, install it fresh as a stranger would]
`
} };

// core/assets.mjs
function folder(root) {
  const names2 = (dir = "") => readdirSync(join2(root, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? names2(`${dir}${e.name}/`) : e.isFile() ? [`${dir}${e.name}`] : []).sort();
  return { names: names2, read: (name) => names2().includes(name) ? readFileSync(join2(root, name), "utf8") : null };
}
var memory = (files) => ({ names: () => Object.keys(files), read: (name) => Object.hasOwn(files, name) ? files[name] : null });
var HERE = dirname2(fileURLToPath(import.meta.url));
var KIT = resolve2(HERE, "..");
var CONSOLE = embedded_default ? memory(embedded_default.console) : folder(join2(KIT, "console"));
var TEMPLATE = embedded_default ? memory(embedded_default.template) : folder(join2(KIT, "template"));
var DEV = embedded_default ? null : join2(KIT, "dev");
var VERSION = embedded_default ? embedded_default.version : JSON.parse(readFileSync(join2(KIT, "package.json"), "utf8")).version;
var TOOL = embedded_default ? fileURLToPath(import.meta.url) : join2(KIT, "dist", "ldgr.mjs");
var toolText = () => existsSync(TOOL) ? readFileSync(TOOL, "utf8") : null;

// core/proof.mjs
import { existsSync as existsSync2 } from "node:fs";
import { join as join3, resolve as resolve3, sep } from "node:path";
var FILE_PROOF = /* @__PURE__ */ new Set(["test", "file", "path"]);
function citedPaths(ref) {
  const cuts = ref.split("#").map((_, i, parts3) => parts3.slice(0, parts3.length - i).join("#"));
  return cuts.flatMap((path) => [path, path.replace(/(:\d+(-\d+)?)+$/, "")]).filter(Boolean);
}
var movedTo = (root, path) => path.replace(join3(root, ".ledger") + sep, () => join3(root, ".ldgr") + sep);
function missingProof(root, evidence2) {
  for (const { type, ref } of evidence2 ?? []) {
    if (!FILE_PROOF.has(type)) continue;
    const paths = citedPaths(String(ref)).map((path) => resolve3(root, path));
    if (![...paths, ...paths.map((path) => movedTo(root, path))].some((path) => existsSync2(path))) return { type, ref, looked: paths.at(-1) };
  }
  return void 0;
}

// modules/foundation.mjs
import { readdirSync as readdirSync2 } from "node:fs";

// core/flow.mjs
var FLOW = [
  {
    id: "Goal",
    head: "First, set the goal",
    say: "you, or a lead agent",
    verbs: ["task"],
    more: ["add", "foundation", "wave", "focus", "goal", "approach", "practice", "budget"]
  },
  {
    id: "Learn",
    head: "L  Learn",
    say: "what is wanted, and what others found out",
    verbs: ["go", "brief"],
    more: ["ready", "lessons", "standards", "rules", "runs", "has-source"]
  },
  {
    id: "Do",
    head: "D  Do",
    say: "one agent does the work and shows proof",
    verbs: ["start", "done", "block"],
    more: ["step", "note", "answer", "handoff", "drop", "run", "source", "plan", "cost", "exception"]
  },
  { id: "Grade", head: "G  Grade", say: "a different agent says pass or fail", verbs: ["verdict"], more: ["verify-all"] },
  {
    id: "Repeat",
    head: "R  Repeat",
    say: "save what you learned, then go again",
    verbs: ["lesson"],
    more: ["postmortem", "decision", "assumption", "opportunity", "ceremony"]
  },
  {
    id: "Setup",
    head: "Look after the ledger",
    say: "people, now and then",
    verbs: ["serve"],
    more: ["install", "init", "module", "claude", "upgrade", "check", "pin-head", "view", "draft", "versions", "verify", "release"]
  }
];
var SHORT = {
  task: ['task "title, 2-5 words" --accept "what must be true, max 12 words" --step "..."', "say what you want and how it is judged"],
  go: ["go --who <you>", "where things stand, and what to type"],
  brief: ["brief T1", "everything about one task"],
  start: ["start T1 --who <you>", "take it"],
  done: ["done T1 --who <you> --evidence test:<file>", "finish it, with proof"],
  block: [`block T1 "the exact question, max 15 words" --who <you> --type <${BLOCK_TYPES.join("|")}>`, "stuck: ask, then take other work"],
  verdict: ["verdict T1 --result pass|fail --who <you> --evidence test:<file>", "never your own work"],
  lesson: ['lesson "one sentence, max 15 words" --pattern <tag> --who <you>', "what the next agent should know"],
  serve: ["serve", "see it all in a browser"]
};
var few = (has2) => FLOW.map((f) => ({ ...f, verbs: f.verbs.map((v) => v === "go" && !has2("go") ? "ready" : v).filter(has2) })).filter((f) => f.verbs.length);
var shortOf = (v, types = BLOCK_TYPES) => {
  const [type, why2] = SHORT[v] ?? [v, "the next tasks, in order"];
  return [type.replace(BLOCK_TYPES.join("|"), () => types.join("|")), why2];
};
var EV = "--evidence test:<file>";
var ask = (st, id) => `ldgr block ${id} "the exact question, max 15 words" --who <you> --type <${blockTypes(st).join("|")}>`;
var endings = (st, id) => [
  ["It works", `ldgr done ${id} --who <you> ${EV}`],
  ["Only the owner can answer something", ask(st, id)],
  ["You stop part way", `ldgr note ${id} "what is done, what is next" --who <you>`]
];
var alsoOnStep = (st) => st.on.map((m) => m.stepped?.(st)).filter(Boolean).join("");
var kept = (id, hold) => hold.running ? `${hold.who} is running ${id}, so it is not taken over` : `${hold.who} has ${id}: ${whenFree(hold)}`;
var takeOver = (id, hold) => hold.free ? [`You take ${id} over from ${hold.who}`, `ldgr brief ${id} --who <you>`] : [kept(id, hold), `ldgr brief ${id} --who <you>`];
var noStart = (st, t, who) => refusal(st, { kind: "start", task: t.id, who: who || t.who || "reader", text: "start", whenAnswered: !answered(st, t) });
function askedMoves(st, t, who, hold) {
  const told3 = answered(st, t);
  if (!hold || who && holds(t, who)) return noStart(st, t, who) ? [] : [[told3 ? `${t.id} is ${ANSWERED}` : `When ${t.id} is answered`, `ldgr start ${t.id} --who <you>`]];
  return told3 ? [takeOver(t.id, hold)] : [];
}
var mustWait = (st, t) => ["open", "failed"].includes(t.status) && !t.unexplained ? unmet(st, t) : [];
function gradeMoves(st, t, who) {
  const id = t.id, own2 = who && did(st, t, who);
  if (own2 && !holds(t, who) && !t.workers.has(normWho(who)) && t.writers.has(normWho(who))) return [[`${id} has your note on it`, "another agent grades it"]];
  return [
    ...own2 ? [] : [[`You are about to check ${id}`, `ldgr brief ${id}`], [`You have checked ${id}`, `ldgr verdict ${id} --result pass|fail --who <you> ${EV}`], ...taught(st, id) ? [["Passed? It failed before, so save what it taught too", SAVE]] : []],
    ...who && !own2 ? [] : [[`${id} is your own work`, "nothing to type: tell the owner it waits for a grade"]]
  ];
}
function movesFor(st, t, who, now2 = (/* @__PURE__ */ new Date()).toISOString()) {
  const id = t.id, state = shown(st, t);
  if (state === "completed") return gradeMoves(st, t, who);
  if (state === "in_progress") return who && holds(t, who) ? [] : [takeOver(id, holdOf(st, t, now2))];
  if (state === "blocked") return askedMoves(st, t, who, holdOf(st, t, now2));
  if (state === "failed" && t.unexplained) return [[`To read why ${id} failed`, `ldgr brief ${id}`], [`${id} failed and you want a new try`, `ldgr postmortem ${id} --cause skill|tool|task-definition|other --resolution retry --who <you> ${EV} "why it failed, max 15 words"`]];
  if (mustWait(st, t).length) return [[`${id} waits for ${mustWait(st, t).join(", ")}`, `ldgr brief ${id}`]];
  if (stuck(st, id)) return [[`${id} failed twice the same way`, ask(st, id)]];
  return [[`You take ${id}`, `ldgr brief ${id}`]];
}
var holds = (t, who) => normWho(t.who) === normWho(who);
var did = (st, t, who) => holds(t, who) || t.workers.has(normWho(who)) || t.writers.has(normWho(who)) || st.on.some((m) => m.cannotGrade?.(st, t, who));
var filled = (rows, who) => rows.map(([when, type]) => [when, who ? type.replaceAll("<you>", shellWord(who)) : type]);
function handMoves(st, t, who, checkedIn) {
  const id = t.id;
  const step = !checkedIn && t.step < t.steps.length ? [["step closed", `ldgr step ${id} ${t.step + 1} --who <you>${alsoOnStep(st)}`]] : [];
  const works = st.on.map((m) => m.lacks?.(st, t)).find((x) => x?.length) ?? [["it works", `ldgr done ${id} --who <you> ${EV}`]];
  const choice = checkedIn ? [] : [["a choice that touches a goal, the stack or another package", ask(st, id)]];
  return {
    work: filled([["what must be true", `ldgr brief ${id}`], ...step, ...works], who),
    asking: filled(choice, who),
    stopping: filled([["any other choice, or stopping", `ldgr note ${id} "what you chose, what is next" --who <you>`]], who)
  };
}
function newWork(st, who, plans, planner) {
  const open2 = Object.values(st.tasks).some((t) => !["passed", "dropped"].includes(t.status)), wave = plans ?? (who ? null : openWave(st));
  if (st.waves[plans]?.closed || open2 && !plans) return [];
  const round2 = wave || who || !roundDue(st) ? [] : [["A round of work toward a goal", 'ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>']];
  return [...filing(st, who, open2 ? `More work for ${wave}` : null, wave, planner), ...round2, ...open2 ? [] : learnt(st)];
}
function filing(st, who, label, wave, planner) {
  const last = Object.keys(st.tasks).at(-1), also = [...st.on.map((m) => m.filed?.(st)).filter(Boolean), ...wave ? [`--wave ${wave}`] : [], ...planner ? ['--card <file> --send "<agent>: why"'] : []].map((x) => ` ${x}`).join("");
  return [
    [label ?? (last ? "New work, or a change to work that passed" : "New work, or a goal to reach"), `ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"${also}`],
    ...last && !who ? [[`New work that must wait for ${last}`, `ldgr task "title, 2-5 words" --accept "what must be true, max 12 words" --needs ${last}${also}`]] : []
  ];
}
var learnt = (st) => st.on.some((m) => Object.hasOwn(m.verbs ?? {}, "lesson")) ? [["Something every later agent should know", 'ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>']] : [];
var openWave = (st) => Object.keys(st.waves).findLast((w) => !st.waves[w].closed);
var roundDue = (st) => {
  const said2 = st.on.map((m) => m.toward?.(st)).filter((x) => x !== void 0);
  return said2.length ? said2.some(Boolean) : Object.keys(st.waves).length > 0;
};
function closing(st) {
  const wave = Object.keys(st.waves).find((w) => waveStatus(st, w) === "completed");
  return wave ? [[onlyLooked(st, wave) ? `${wave} was for research only, and you close it` : `All the work of ${wave} has passed, and you close it`, `ldgr ceremony --closes ${wave} --who <you> "what was learned"`]] : [];
}
function otherMoves(st, who, plans, planner) {
  const close = closing(st), first2 = close.length && !onlyLooked(st, Object.keys(st.waves).find((w) => waveStatus(st, w) === "completed"));
  return filled([...first2 ? close : [], ...st.on.flatMap((m) => m.moves?.(st, who) ?? []), ...newWork(st, who, plans, planner), ...first2 ? [] : close], who);
}
function moves(st, first2, who) {
  const taken2 = (t) => ["in_progress", "blocked"].includes(t.status) && !(who && holds(t, who)) && spentOut(st, t);
  const open2 = Object.values(st.tasks).filter((t) => !["passed", "dropped", "waiting"].includes(shown(st, t)) && !heldBy(st, t) && !taken2(t));
  const passedOn = who && !open2.some((t) => t.status === "in_progress" && holds(t, who)) ? open2.find((t) => t.status === "in_progress" && !holds(t, who) && leftBehind(st, t, (/* @__PURE__ */ new Date()).toISOString())) : null;
  const best = { in_progress: (t) => holds(t, who) || t === passedOn, completed: (t) => !did(st, t, who), failed: (t) => holds(t, who), blocked: (t) => holds(t, who) };
  const answeredFirst = (a, b) => Boolean(answered(st, b)) - Boolean(answered(st, a));
  const one2 = ["in_progress", "completed", "failed", "blocked", "retry", "ready"].flatMap((s) => {
    const of = open2.filter((t) => shown(st, t) === s).sort(answeredFirst);
    return (who && best[s] && of.find(best[s])) ?? of.find((t) => t.id === first2) ?? of[0] ?? [];
  });
  const free = one2.some((t) => ["ready", "retry"].includes(shown(st, t)) || who && holds(t, who) && answered(st, t)), mine2 = one2.filter((t) => passedOn ? !["ready", "retry"].includes(shown(st, t)) : !(who && free && shown(st, t) === "in_progress" && !holds(t, who)));
  return [...filled(mine2.flatMap((t) => movesFor(st, t, who)), who), ...otherMoves(st, who)];
}
function span(minutes3) {
  const [size3, unit] = minutes3 >= 1440 ? [1440, "day"] : minutes3 >= 120 ? [60, "hour"] : [1, "min"];
  const n = Math.floor(minutes3 / size3);
  return `${n} ${unit}${n > 1 && unit !== "min" ? "s" : ""}`;
}
var shellWord = (s) => /^[\p{L}\p{N}_.@-]+$/u.test(s) ? s : `'${String(s).replace(/'/g, "'\\''")}'`;
var goOf = (st) => st.on.some((m) => Object.hasOwn(m.verbs ?? {}, "go")) ? "ldgr go" : "ldgr ready";
var sayWhy = (id) => `Repeat. Say why it failed: ldgr postmortem ${id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why, max 15 words"`;
function nothingToStart(st, t, who) {
  if (t.status === "blocked" && t.blockType === "decision" && !answered(st, t)) return `Learn. ${t.id} waits for the owner. Take other work: ${goOf(st)}`;
  if (t.status === "blocked" && t.asked && spentOut(st, t)) return `Learn. ${spentOut(st, t)}: ${goOf(st)}`;
  const hold = who && !holds(t, who) ? holdOf(st, t, (/* @__PURE__ */ new Date()).toISOString()) : null;
  if (!hold) return null;
  if (t.status === "blocked" && !answered(st, t)) return `Learn. ${hold.who} asked, and goes on once it is answered: ${goOf(st)}`;
  if (spentOut(st, t)) return `Learn. ${spentOut(st, t)}: ${goOf(st)}`;
  if (hold.free) return `Do. ${hold.who} has it, and it is free. To take it over: ldgr start ${t.id} --who <you>`;
  return `Learn. ${kept(t.id, hold)}. Other work: ${goOf(st)}`;
}
function nothingToDo(st, t, who) {
  const waits2 = mustWait(st, t);
  if (waits2.length) return `Learn. It waits for ${waits2.join(", ")}: ${goOf(st)}`;
  if (t.status === "completed" && who && did(st, t, who)) return `Grade. You had a hand in ${t.id}, so another agent grades it: ${goOf(st)}`;
  return nothingToStart(st, t, who);
}
function afterQuestion(st, t, who) {
  const no2 = noStart(st, t, who);
  if (no2) return `Learn. ${no2.message}: ${goOf(st)}`;
  return `Do. ${answered(st, t) ? "Go on with it" : "Once it is answered"}: ldgr start ${t.id} --who ${who || t.asked || !t.who ? "<you>" : shellWord(t.who)}`;
}
function nextFor(st, id, who) {
  const t = st.tasks[id], state = shown(st, t), held = heldBy(st, t);
  if (held) return `Learn. ${held}: ${goOf(st)}`;
  if (stuck(st, id)) return `Learn. ${id} failed twice the same way. Ask the owner: ${ask(st, id)}`;
  const nothing = nothingToDo(st, t, who);
  if (nothing) return nothing;
  if (state === "ready" || state === "retry") return `Do. Before any work: ldgr start ${id} --who <you>`;
  if (state === "in_progress") return `Do. When it works: ldgr done ${id} --who <you> --evidence test:<file>`;
  if (state === "blocked") return afterQuestion(st, t, who);
  if (state === "completed") return `Grade. Not your work? Check it yourself, then: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>${taught(st, id) ? `. Passed? It failed before, so save what it taught too: ${SAVE}` : ""}`;
  if (state === "failed") return t.unexplained ? sayWhy(id) : `Do. Why it failed is on record. To try again: ldgr start ${id} --who <you>`;
  return null;
}
function moneyFirst(st, t) {
  const inHand2 = t.status === "in_progress" || t.status === "blocked" && !t.asked, owesWhy = t.status === "failed" && t.unexplained;
  return inHand2 || owesWhy ? null : spentOut(st, t);
}
function withStart(said2, sign4, more) {
  const start2 = /ldgr start \S+ --who \S+$/.exec(said2)?.[0];
  if (!start2) return said2;
  const before = /^(?:Before any work|Go on with it|Why it failed is on record\. To try again): /.test(said2) ? "" : said2.slice(0, -start2.length);
  return `${before}${start2.replace("<you>", () => sign4)}${more}`;
}
function takeUp(st, t, who, more = "", sign4) {
  const spent2 = moneyFirst(st, t);
  if (spent2) return `nothing to start: ${spent2}: ${goOf(st)}`;
  const name = who && normWho(who) === "agent" ? void 0 : who;
  const said2 = nextFor(st, t.id, who)?.replace(/^\w+\. /, "");
  return said2 ? withStart(said2, sign4 ?? (name ? shellWord(name) : "<you>"), more) : null;
}
function afterWhy(st, line) {
  const id = line.task, t = st.tasks[id];
  if (stuck(st, id) || heldBy(st, t)) return nextFor(st, id);
  const again = line.resolution === "retry" && t.status === "failed" && !mustWait(st, t).length;
  return again ? `Do. Try again with a better idea: ldgr start ${id} --who <you>` : `Learn. ${goOf(st)}`;
}
var SAVE = 'ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>';
var taught = (st, id) => st.on.some((m) => Object.hasOwn(m.verbs ?? {}, "lesson")) ? st.failures.findLast((f) => f.task === id)?.because?.text : void 0;
var afterPass = (st, id, lessons) => {
  const why2 = taught(st, id);
  return `Repeat. ${why2 ? `Not finished yet. ${id} failed first, "${why2}". Save that for the next agent, now: ${SAVE}. Then` : lessons ? `Learned something? ${SAVE}. Then` : "Carry on:"} ${goOf(st)}`;
};
var afterNote = (line) => normWho(line.who) === "agent" ? "Nobody is named on this note. Put --who <you> on every line you write." : null;
function afterTask(st, t) {
  if (heldBy(st, t)) return nextFor(st, t.id);
  return shown(st, t) === "ready" ? `Learn. ldgr brief ${t.id}, then ldgr start ${t.id} --who <you>` : null;
}
function afterVerdict(st, line, lessons) {
  const id = line.task;
  if (line.result !== "fail") return afterPass(st, id, lessons);
  return `${sayWhy(id)}${line.text === `${id} fail` ? "\n      No reason came with this fail: put what you saw in that sentence." : ""}`;
}
function nextAfter(st, line) {
  const has2 = (verb) => st.on.some((m) => m.verbs && Object.hasOwn(m.verbs, verb));
  const go2 = goOf(st);
  for (const m of st.on) {
    const said2 = m.next?.(st, line);
    if (said2) return said2;
  }
  const id = line.task, t = id ? st.tasks[id] : null;
  const also = alsoOnStep(st);
  switch (line.kind) {
    case "task":
      return afterTask(st, t);
    case "start":
      return `Do. ${t.step < t.steps.length ? `Close each step (ldgr step ${id} ${t.step + 1} --who <you>${also}), then` : "When it works,"} ldgr done ${id} --who <you> --evidence test:<file>${endings(st, id).slice(1).map(([when, type]) => `
      ${when}: ${type}`).join("")}`;
    case "block":
      return `Learn. Take other work: ${go2}`;
    // A module may have something to ask for once, when the work is finished.
    case "done":
      return `Grade. A different agent: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>${st.on.map((m) => m.used?.(st, line)).filter(Boolean).map((x) => `
      ${x}`).join("")}`;
    case "verdict":
      return afterVerdict(st, line, has2("lesson"));
    case "note":
      return afterNote(line);
    case "postmortem":
      return afterWhy(st, line);
    case "lesson":
      return `Learn. ${go2}`;
    default:
      return null;
  }
}

// modules/foundation.mjs
var PHASE_COUNT = [5, 7];
var AREA_COUNT = [2, 4];
var PHASE_LENGTH = 24;
var listed = (all2) => all2.length < 2 ? all2.join("") : `${all2.slice(0, -1).join(", ")} and ${all2.at(-1)}`;
var FIVE = [
  { id: "pitch", title: "Pitch", ask: "Why does this project exist?", type: 'ldgr foundation pitch "who it serves, and what they get back" --who <you>' },
  { id: "domain", title: "Domain", ask: "What world is this project in?", type: 'ldgr foundation domain "such as: health, everyday money, games" --who <you>' },
  { id: "journey", title: "Journey", ask: "What does the customer go through, from first step to last?", type: `ldgr foundation journey --phase "Find: search, compare" --phase "Book: slot, deposit" ... --for "who goes through it" --who <you>
  all ${PHASE_COUNT.join(" to ")} phases in one command, each with ${AREA_COUNT.join(" to ")} areas` },
  { id: "goals", title: "Goals", ask: "How will you know it works?", type: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"', from: goals },
  { id: "stack", title: "Stack", ask: "What is it built on?", type: 'ldgr decision "why" --pick <tool> --area database --evidence file:<notes>', from: stack }
];
var unchosen = (st) => st.on.flatMap((m) => m.unchosen?.(st) ?? []);
var waved = (st) => Object.keys(st.waves).length > 0;
var NEEDED = {
  pitch: waved,
  goals: waved,
  journey: () => false,
  stack: (st) => unchosen(st).length > 0,
  domain: (st) => Object.values(st.tasks).some((t) => st.mod.standards?.tasks[t.id]?.recon && isOpen(t))
};
var unmet2 = (st, id) => NEEDED[id](st) ? "open" : "later";
var OWN = FIVE.filter((x) => !x.from).map((x) => x.id);
var goalsHeld = (st) => st.mod.standards.goals.filter((g) => !g.superseded && !g.proposed);
var goalsWaiting = (st) => goalsHeld(st).filter((g) => !st.mod.foundation.goals[g.id]);
function goals(st) {
  const held = goalsHeld(st), waits2 = goalsWaiting(st), some3 = (list3, say2) => `${list3.slice(0, 2).map(say2).join("; ")}${list3.length > 2 ? `; and ${list3.length - 2} more` : ""}`;
  return !held.length ? { state: unmet2(st, "goals") } : waits2.length ? { state: "proposed", text: some3(waits2, (g) => `${g.text} (${g.id})`) } : { state: "yours", text: some3(held, (g) => g.text) };
}
var picksHeld = (st) => st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed && !d.instead);
function stack(st) {
  const picks = picksHeld(st), waits2 = picks.filter((d) => d.pick !== "none" && !d.approved);
  const said2 = (list3) => listed(list3.map((d) => d.pick === "none" ? `no tool for ${d.areas[0]}` : `${d.pick} for ${d.areas[0]}`));
  const bare3 = unchosen(st);
  if (bare3.length) return { state: "open", text: `${listed(bare3)}${picks.length ? `; ${said2(picks)}` : ""}` };
  return !picks.length ? { state: "later" } : waits2.length ? { state: "proposed", text: said2(waits2) } : { state: "yours", text: said2(picks) };
}
function released(st, id) {
  const c = st.contract, text2 = !c ? "" : id === "pitch" ? String(c.northStar?.statement ?? "") : id === "journey" ? (c.journey?.stages ?? []).map((s) => s.name).join(", ") : "";
  return text2 ? `${text2} (contract ${c.version})` : "";
}
var phase = (typed4) => {
  const [name, areas2 = ""] = String(typed4).split(/:(.*)/s);
  return { name: name.trim(), areas: areas2.split(",").map((a) => a.trim()).filter(Boolean) };
};
function wrongJourney(typed4) {
  const phases = (Array.isArray(typed4) ? typed4 : []).map(phase), seen = /* @__PURE__ */ new Map();
  if (phases.length < PHASE_COUNT[0] || phases.length > PHASE_COUNT[1]) return [`a journey has ${PHASE_COUNT.join(" to ")} phases, not ${phases.length}`, 'give each with --phase "Find: search, compare", first to last'];
  for (const { name, areas: areas2 } of phases) {
    if (!name || name.length > PHASE_LENGTH) return [`"${name}" is not a phase's name`, "one or two simple words"];
    if (areas2.length < AREA_COUNT[0] || areas2.length > AREA_COUNT[1]) return [`${name} has ${areas2.length} area${areas2.length === 1 ? "" : "s"}`, `give it ${AREA_COUNT.join(" to ")} areas: --phase "${name}: one, two"`];
    for (const a of areas2.map((x) => x.toLowerCase())) {
      if (seen.has(a)) return [`${a} is in ${seen.get(a)} and in ${name}`, "an area is in one phase only"];
      seen.set(a, name);
    }
  }
  return null;
}
var rowsOf = (st, id) => st.mod.foundation.rows.filter((r) => r.part === id);
var titles = (rows) => [...new Set(rows.map((r) => titled(r.part)))];
var titled = (id) => FIVE.find((x) => x.id === id).title;
var waiting = (st) => [...waitingHere(st).map((r) => ({ ...r, from: source(r) })), ...st.on.some((m) => m.id === "standards") ? [...goalsWaiting(st).map((g) => ({ id: g.id, part: "goals", text: g.text, from: `(${g.id}${filer(st, g.id)}, ${g.target})` })), ...toolsWaiting(st)] : []];
var filer = (st, id) => {
  const l = [...st.lines.values()].find((x) => x.kind === "aim" && x.aim === id);
  return l ? `, by ${l.who}` : "";
};
function toolsWaiting(st) {
  if (st.mod.standards.locked) return [];
  const was = (d) => st.decisionLog.findLast((x) => x.id === d.instead && x.pick);
  return [...picksHeld(st).filter((d) => d.pick !== "none" && !d.approved), ...st.decisionLog.filter((d) => d.instead && !d.superseded)].map((d) => ({
    id: d.id,
    part: "stack",
    text: `${d.pick === "none" ? "no tool" : d.pick} for ${d.areas[0]}${d.instead ? `, in place of ${was(d).pick} (${was(d).id})` : ""}`,
    from: source({ id: d.id, who: d.who, seen: seenIn(d.evidence), why: "" })
  }));
}
var waitingHere = (st) => OWN.flatMap((id) => rowsOf(st, id).filter((r) => !r.signed && !r.replaced).slice(-1));
function standing2(st, five) {
  const base = { id: five.id, title: five.title, ask: five.ask, type: five.type };
  if (five.from) return { ...base, text: "", ...five.from(st), row: null, proposal: null, earlier: [] };
  const rows = rowsOf(st, five.id), row = rows.findLast((r) => r.signed && !r.replaced) ?? null, proposal2 = rows.findLast((r) => !r.signed && !r.replaced) ?? null;
  const held = row ? "" : released(st, five.id);
  return { ...base, state: row || held ? "yours" : proposal2 ? "proposed" : unmet2(st, five.id), text: held || ((row ?? proposal2)?.text ?? ""), row, proposal: proposal2, earlier: rows.filter((r) => r.signed && r.replaced) };
}
function words(st, id) {
  const x = standing2(st, FIVE.find((f) => f.id === id));
  return x.text && `${x.text}${x.state === "proposed" ? " (proposed)" : ""}`;
}
var standings = (st) => FIVE.filter((x) => !x.from || st.on.some((m) => m.id === "standards")).map((x) => standing2(st, x));
function settled2(all2) {
  const asked = all2.filter((x) => x.state !== "later");
  return asked.length ? `${asked.filter((x) => x.state === "yours").length} of ${asked.length} settled` : "nothing needed yet";
}
var seenIn = (evidence2) => (evidence2 ?? []).map((e) => e.type === "file" ? e.ref : `${e.type}:${e.ref}`);
var rowOf = (l) => ({
  id: l.row,
  part: l.part,
  text: l.text,
  phases: (l.phases ?? []).map(phase),
  people: l.people ?? "",
  who: l.who,
  ts: l.ts,
  why: l.why ?? "",
  seen: seenIn(l.evidence),
  signed: null,
  replaced: null
});
var source = (r) => `(${[r.id, `by ${r.who}`, r.seen.length ? `seen in ${r.seen.join(", ")}` : "", r.why ? `because ${r.why}` : ""].filter(Boolean).join(", ")})`;
function said(x) {
  const lead = `  ${x.title.padEnd(9)}`;
  if (x.state === "later") return [`${lead}not needed yet`];
  if (x.state === "open") return [`${lead}missing${x.text ? `: ${x.text}` : ""}`];
  if (!x.row && !x.proposal) return [`${lead}${x.state === "proposed" ? "proposed: " : "yours: "}${x.text}`];
  if (!x.row && x.state === "proposed") return [`${lead}proposed: ${x.text} ${source(x.proposal)}`];
  return [`${lead}yours: ${x.text}`, ...x.proposal ? [`${" ".repeat(11)}proposed instead: ${x.proposal.text} ${source(x.proposal)}`] : []];
}
var journeyOf = (st) => rowsOf(st, "journey").findLast((r) => r.signed && !r.replaced) ?? null;
var sameWord = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
function placeOf2(phases, word) {
  for (const p of phases) {
    if (sameWord(p.name, word)) return { phase: p.name, area: null };
    const area2 = p.areas.find((a) => sameWord(a, word));
    if (area2) return { phase: p.name, area: area2 };
  }
  return null;
}
var placed = (st, id) => {
  const j = journeyOf(st), word = st.mod.foundation.at[id];
  return j && word ? placeOf2(j.phases, word) : null;
};
var few2 = (all2) => all2.length > 3 ? `${all2.slice(0, 3).join(", ")} and ${all2.length - 3} more` : listed(all2);
var passedAll = (st) => {
  const all2 = Object.values(st.tasks);
  return all2.some((t) => t.status === "passed") && !all2.some(isOpen);
};
var isOpen = (t) => !["passed", "dropped"].includes(t.status);
function touched(st, l) {
  const { at } = st.mod.foundation, open2 = Object.values(st.tasks).filter(isOpen);
  if (l.part === "journey") return open2.filter((t) => at[t.id] && !placeOf2(l.phases.map(phase), at[t.id])).map((t) => `${t.id} (in ${at[t.id]}, which is gone)`);
  return [...goalsHeld(st).map((g) => g.id), ...open2.map((t) => t.id)];
}
var pages = (st) => Object.keys(st.tasks).length ? [] : written(st);
function written(st) {
  if (!st.root) return [];
  try {
    return readdirSync2(st.root).filter((f) => /\.md$/i.test(f) && !/^(AGENTS|CLAUDE)\.md$/i.test(f)).sort((a, b) => /note/i.test(b) - /note/i.test(a) || (a < b ? -1 : 1)).slice(0, 3);
  } catch {
    return [];
  }
}
var listsWork = (st) => written(st).find((f) => /note|todo|plan|roadmap|backlog/i.test(f));
function joined(st) {
  const here = pages(st), list3 = here.length && listsWork(st), file = 'ldgr task "title, 2-5 words" --accept "what must be true, max 12 words"';
  if (!list3) return here.length ? [[`Read what is here already, ${here.join(", ")}`, "ldgr foundation"]] : [];
  return [
    [`Your work now: put everything ${list3} names in the ledger, one task each, all of it before you stop. What is wanted`, file],
    ["What is half done", `${file} --why "where it stands"`],
    ["What works already: file it, then type both of these for it, and another agent grades it", "ldgr start <its id> --who <you>, then ldgr done <its id> --who <you> --evidence test:<its test>"]
  ];
}
function restOfList(st, line) {
  const list3 = line.kind === "task" && !Object.values(st.tasks).some((t) => ["passed", "failed"].includes(t.status)) && listsWork(st);
  return list3 ? `Learn. Is everything ${list3} names filed, also what works already? If not, file the next piece. If so: ${goOf(st)}` : null;
}
var JOINING = ["", "What works already: file it as a task, start it, then hand it in with its test. Another agent grades it.", 'What is half done: file it as a task, with --why "where it stands".'];
function screen(st) {
  const all2 = standings(st), weighed = st.on.flatMap((m) => m.weighed?.(st) ?? []), next = all2.find((x) => x.state === "open"), waits2 = waiting(st), here = pages(st), aim = all2.find((x) => x.id === "goals");
  const { looked } = st.mod.foundation;
  return [
    `Foundation: ${settled2(all2)}`,
    ...all2.flatMap(said),
    ...looked ? [`Looked at again${looked.after ? ` after ${looked.after}` : ""}: still true`] : [],
    ...!Object.keys(st.tasks).length && all2.every((x) => ["open", "later"].includes(x.state)) ? ["", "Is something built already? Ask first: May I take a quick look at how this is built?", `  then propose what you saw, each with where: --evidence file:${here[0] ?? "README.md"}`] : [],
    ...here.length ? JOINING : [],
    ...all2.every((x) => x.state === "later") ? ["", `Nothing is needed yet.${aim ? ` Begin with a goal: ${aim.type} --who <you>` : ` Carry on: ${goOf(st)}`}`] : [],
    ...next ? ["", `Ask the owner: ${next.ask}`, `  then: ${next.type}`] : [],
    ...weighed.flatMap((rows) => ["", ...rows]),
    ...waits2.length ? ["", `The owner says yes to ${listed(titles(waits2))}, in their own terminal: ${RUN} foundation yes`] : []
  ].join("\n");
}
var refuse = (why2, fix) => {
  console.log(`refused: ${why2}
  fix: ${fix}`);
  return 1;
};
function typed({ args, flag, who, evidence: evidence2 }, st) {
  const [part2, ...words4] = args;
  if (part2 === "yes") return { kind: "foundation", who, yes: waiting(st).map((r) => r.id), text: `yes to ${listed(titles(waiting(st)))}` };
  if (part2 === "still") return { kind: "foundation", who, still: true, text: "looked at again: still true" };
  const phases = flag("--phase"), who_for = flag.one("--for");
  const text2 = part2 === "journey" ? `${who_for ? `${who_for}: ` : ""}${phases.map((p) => phase(p).name).join(", ")}` : words4.join(" ").trim();
  return { kind: "foundation", who, part: part2, text: text2, ...part2 === "journey" ? { phases, people: who_for } : {}, why: flag.one("--why"), evidence: evidence2.length ? evidence2 : void 0 };
}
function checkPlace(st, l, bad2) {
  const j = journeyOf(st);
  if (!j) bad2("bad-foundation", "no journey is signed yet, so there is no phase to name", `leave --phase out, or propose one, for the owner to sign: ${FIVE.find((x) => x.id === "journey").type}`);
  if (!placeOf2(j.phases, l.phase)) bad2("bad-foundation", `"${l.phase}" is in no phase`, `name one of: ${j.phases.map((p) => p.name).join(", ")}; or one of their areas`);
}
function checkYes(st, l, bad2) {
  const ids = [l.yes].flat(), odd = ids.find((id) => !waiting(st).some((r) => r.id === id));
  if (odd || !ids.length) bad2("bad-foundation", odd ? `${odd} does not wait for a yes` : "nothing is proposed", "see what waits: ldgr foundation");
}
function checkProposal(st, l, { bad: bad2, replay: replay2 }) {
  if (!OWN.includes(l.part)) bad2("bad-foundation", `"${l.part}" is not one of: ${OWN.join(", ")}`, 'ldgr foundation pitch "..."; goals and the stack have their own: ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200"; ldgr decision "why this one, max 15 words" --pick "<tool>" --area <area> --evidence url:<page>');
  if (!replay2 && l.part === "journey" && released(st, "journey")) bad2("bad-foundation", `the journey is in contract ${st.contract.version}`, "change it there: ldgr draft, then the owner releases it");
  if (!replay2 && !l.why && rowsOf(st, l.part).some((r) => r.signed && !r.replaced)) bad2("bad-foundation", `the owner signed a ${l.part}, so what replaces it says why`, 'add --why "what changed"');
  const wrong = l.part === "journey" ? wrongJourney(l.phases) : null;
  if (wrong) bad2("bad-foundation", ...wrong);
  if (!/^F\d+$/.test(l.row) || st.mod.foundation.rows.some((r) => r.id === l.row)) bad2("bad-foundation", `id "${l.row}" is taken or not F<number>`, "leave the id out");
}
function propose(rows, l) {
  for (const r of rows) if (r.part === l.part && !r.signed && !r.replaced) r.replaced = l.row;
  rows.push(rowOf(l));
}
function sign2(rows, l) {
  for (const id of [l.yes].flat()) {
    const now2 = rows.find((r) => r.id === id);
    if (!now2) continue;
    for (const r of rows) if (r.part === now2.part && r.signed && !r.replaced) r.replaced = id;
    now2.signed = { who: l.who, ts: l.ts, line: l.id };
  }
}
var foundation_default = {
  id: "foundation",
  on: { runs: ["agents"] },
  kinds: ["foundation"],
  dayOne: ["bad-foundation"],
  /** `goals` are those the owner signed; `at` is the phase or area each task names; `looked` is when the five were last said to be still true. */
  init: () => ({ rows: [], goals: bare(), at: bare(), looked: null, closed: null }),
  /** What the owner signs, in their own words' text: a yes binds to the very lines that were shown. */
  approvalForms: { yes: (v, l) => l.kind === "foundation" && Array.isArray(v) && v.length > 0 && v.every((x) => /^[DFG]\d+$/.test(x)) },
  needsOwner(st, l) {
    if (l.kind !== "foundation" || l.yes === void 0) return null;
    return `make this the project's foundation: ${[l.yes].flat().map((id) => {
      const r = waiting(st).find((x) => x.id === id);
      return r ? `${titled(r.part)}, "${r.text}" ${r.from}` : id;
    }).join("; ")}`;
  },
  assignId(st, l) {
    if (l.kind === "foundation" && l.yes === void 0 && !l.still && !l.row) l.row = nextId("F", st.mod.foundation.rows.map((r) => r.id));
  },
  check(st, l, { bad: bad2, replay: replay2 }) {
    if (l.kind === "task" && l.phase !== void 0 && !replay2) checkPlace(st, l, bad2);
    if (l.kind !== "foundation" || l.still) return;
    if (l.yes !== void 0) {
      if (!replay2) checkYes(st, l, bad2);
    } else checkProposal(st, l, { bad: bad2, replay: replay2 });
  },
  commit(st, l) {
    const m = st.mod.foundation;
    if (l.kind === "task" && l.phase !== void 0) m.at[l.task] = l.phase;
    if (l.kind === "ceremony") m.closed = (l.closes ?? []).at(-1) ?? null;
    if (l.kind !== "foundation") return;
    if (l.still) m.looked = { ts: l.ts, who: l.who, after: m.closed };
    else if (l.yes === void 0) propose(m.rows, l);
    else {
      sign2(m.rows, l);
      for (const id of [l.yes].flat()) if (id.startsWith("G")) m.goals[id] = true;
    }
  },
  extend: {
    task: { flags: ["--phase"], usage: "[--phase <a phase or an area of the journey>]", line: ({ flag }) => flag.one("--phase") === void 0 ? {} : { phase: flag.one("--phase") } }
  },
  /** Why the project exists reaches whoever works; the world it is in, whoever researches, or how to propose it. */
  brief(st, t) {
    const at = placed(st, t.id), recon2 = isOpen(t) && st.mod.standards?.tasks[t.id]?.recon, pitch = words(st, "pitch"), domain = recon2 ? words(st, "domain") : null;
    return [
      ...pitch ? wrapped("for", pitch) : [],
      ...recon2 ? wrapped("world", domain || `Nobody has said it. Ask the owner, then: ${FIVE.find((x) => x.id === "domain").type}`) : [],
      ...at ? wrapped("phase", at.area ? `${at.phase}: ${at.area}` : at.phase) : []
    ];
  },
  /** The phases and areas work is counted by, where the owner signed a journey here and the contract holds none. */
  places(st) {
    const j = released(st, "journey") ? null : journeyOf(st);
    return j && { phases: j.phases.map((p) => ({ id: p.name, name: p.name, areas: p.areas.map((a) => ({ id: a, name: a })) })), of: (t) => placed(st, t.id) ?? { phase: null, area: null } };
  },
  /** A wave has closed: what the owner signed is looked at again. */
  next(st, line) {
    const rest = restOfList(st, line);
    if (rest) return rest;
    const signed = OWN.filter((id) => rowsOf(st, id).some((r) => r.signed && !r.replaced)).map(titled);
    return line.kind === "ceremony" && signed.length ? `Repeat. Ask the owner: ${listed(signed)}, still true? Yes: ldgr foundation still. Changed: ldgr foundation <name> "..." --why "..."` : null;
  },
  verbs: {
    foundation: {
      usage: 'foundation    the five things the project stands on, and what to ask next   |   foundation pitch|domain "..." --evidence file:<where you saw it>   |   foundation journey --phase "Find: search, compare" --for "riders"   |   foundation still    looked at again, nothing changed   |   foundation yes    the owner',
      flags: ["--phase", "--for", "--evidence", "--why"],
      lists: true,
      run(ctx) {
        if (!ctx.args.length) {
          console.log(screen(ctx.st));
          return 0;
        }
        if (ctx.args[0] === "yes" && !waiting(ctx.st).length) return refuse("nothing is proposed, so there is nothing to say yes to", "see how it stands: ldgr foundation");
        const r = ctx.append(ctx.project, (st) => typed(ctx, st), { who: ctx.who });
        if (!r.ok) return refuse(r.why, r.fix);
        const [l] = r.lines, hit = l.why ? touched(ctx.st, l) : [];
        if (hit.length) console.log(`It touches: ${listed(hit)}. Ask about each.`);
        if (l.yes) {
          console.log(`${l.text}: recorded (${r.ids.join(", ")})
next: ${goOf(ctx.st)}`);
          return 0;
        }
        console.log(`${l.row ?? "foundation"} recorded (${r.ids.join(", ")})
next: ldgr foundation`);
        return 0;
      }
    }
  },
  /** An agent that joins is sent to what is here before it files anything. */
  moves: joined,
  /** A planner reads the words themselves. Said to whoever leads when something is missing, and only while no work is open: with work to hand out, that comes first. */
  go(st, { level }) {
    if (level === "planner") {
      const said2 = OWN.filter((id) => words(st, id)).map((id) => `  ${titled(id)}: ${words(st, id)}`);
      return said2.length ? ["Foundation", ...said2] : [];
    }
    const idle = Object.values(st.tasks).every((t) => ["passed", "dropped"].includes(t.status));
    const all2 = level === "lead" && idle ? standings(st) : [];
    return all2.some((x) => x.state === "open") ? [`Foundation: ${settled2(all2)}, next: ldgr foundation`] : [];
  },
  unsigned: (st) => waiting(st).map((r) => ({ id: r.id, title: titled(r.part) })),
  attention(st) {
    const waits2 = waiting(st), called2 = waits2.filter((r) => r.part !== "goals"), only = called2.length > 0 && called2.every((r) => r.part === "stack");
    if (!waits2.length || !called2.length && !passedAll(st)) return [];
    const why2 = only ? `The stack waits for the owner's yes: ${few2(called2.map((r) => r.text))}` : `The foundation waits for the owner's yes: ${titles(waits2).join(", ")}`;
    return [{ type: "Approve", tone: "warn", why: why2, href: only ? "#/built" : `#/${waits2[0].part}`, id: "", ...only && !st.decisionLog.some((d) => d.instead && !d.superseded) ? {} : { see: "ldgr foundation" } }];
  },
  view: (st) => ({ parts: standings(st) })
};

// modules/journey.mjs
var COVERAGE = ["full", "partial", "unknown"];
function spaceOf(c) {
  if (!c?.journey.domains?.length) return null;
  return {
    stages: new Set(c.journey.stages.map((s) => s.id)),
    domains: new Map(c.journey.domains.map((d) => [d.id, d.stage])),
    capabilities: new Map(c.journey.domains.flatMap((d) => (d.capabilities ?? []).map((id) => [id, d.id]))),
    goals: new Map(Object.values(c.capabilities).flatMap((x) => (x.goals ?? []).map((g) => [g.id, x.id]))),
    order: c.order
  };
}
function checkSpace(st, l, S3, { bad: bad2, soft }) {
  const unknown = (what, id, where) => bad2("unknown-space", `${what} "${id}" is not in the contract`, `use a ${what} id from ${where}`);
  if (l.kind === "focus") {
    for (const x of l.order) if (!S3.domains.has(x) && !S3.capabilities.has(x) && !st.tasks[x] && !st.waves[x]) unknown("domain or capability", x, "the contract");
    return;
  }
  const goal = l.kind === "wave" ? void 0 : l.goal;
  if (l.stage && !S3.stages.has(l.stage)) unknown("stage", l.stage, "the contract journey");
  if (l.domain && !S3.domains.has(l.domain)) unknown("domain", l.domain, "the contract journey");
  for (const c of [l.capability, ...l.capabilities ?? []].filter(Boolean)) if (!S3.capabilities.has(c)) unknown("capability", c, "the contract");
  if (goal && !S3.goals.has(goal)) unknown("goal", goal, "a capability in the contract");
  if (!["wave", "task"].includes(l.kind)) return;
  if (goal && l.capability && S3.goals.get(goal) !== l.capability) soft("space-mismatch", `goal ${goal} belongs to ${S3.goals.get(goal)}, not ${l.capability}`, "name the goal's own capability");
  if (l.capability && l.domain && S3.capabilities.get(l.capability) !== l.domain) soft("space-mismatch", `capability ${l.capability} sits in ${S3.capabilities.get(l.capability)}, not ${l.domain}`, "name the capability's own domain");
  if (l.domain && l.stage && S3.domains.get(l.domain) !== l.stage) soft("space-mismatch", `domain ${l.domain} sits in stage ${S3.domains.get(l.domain)}, not ${l.stage}`, "name the domain's own stage");
}
function capability(st, c, id) {
  const k = c.capabilities[id] ?? {};
  const work = Object.values(st.tasks).filter((t) => t.capability === id);
  return {
    id,
    name: k.name ?? id,
    definition: k.definition ?? "",
    tier: k.tier ?? "",
    entities: k.entities ?? [],
    goals: (k.goals ?? []).map((g) => ({
      id: g.id,
      title: g.title ?? g.id,
      why: g.why ?? "",
      acceptance: g.acceptance ?? [],
      future: st.mod.journey.drafts[g.id]?.future ?? g.future ?? "",
      functions: g.functions ?? [],
      tasks: work.filter((t) => t.goal === g.id).map((t) => t.id)
    })),
    tasks: work.map((t) => t.id),
    ...tallied(work),
    active: work.filter((t) => ["in_progress", "blocked"].includes(shown(st, t))).length,
    stories: Object.entries(c.experience.stories ?? {}).filter(([, s]) => s.area === id).map(([sid, s]) => ({ id: sid, story: s.story ?? "", outcome: s.outcome ?? "" }))
  };
}
var flags = (names2) => ({
  flags: names2.map((n) => `--${n}`),
  usage: names2.map((n) => `[--${n} <id>]`).join(" "),
  line: ({ flag }) => Object.fromEntries(names2.map((n) => [n, flag.one(`--${n}`)]))
});
var journey_default = {
  id: "journey",
  on: { journey: ["yes"] },
  kinds: ["goal", "draft", "proof", "answer"],
  dayOne: ["unknown-space", "bad-coverage"],
  rules: ["space-mismatch", "spans-capabilities", "wave-spans-domains", "no-area", "no-future"],
  // Contract files this module needs. Setup copies them from the template into a new, unreleased contract version to be filled in.
  seeds: ["journey.yaml", "capabilities", "experience.yaml", "north-star.yaml"],
  init: ({ contract: contract2 }) => ({ space: spaceOf(contract2), goals: bare(), drafts: bare(), proof: bare(), answers: null }),
  check(st, l, ctx) {
    const { bad: bad2, soft, replay: replay2 } = ctx;
    if (l.kind === "goal" || l.kind === "draft") {
      if (!l.goal) bad2("unknown-space", `a ${l.kind} line names its goal`, "add the goal id");
      if (l.coverage !== void 0 && !COVERAGE.includes(l.coverage)) bad2("bad-coverage", `coverage "${l.coverage}"`, `use one of: ${COVERAGE.join(", ")}`);
    }
    if (replay2) return;
    if (l.kind === "draft" && !l.draft?.future) soft("no-future", "a draft needs a future", "say what the goal looks like when it is met");
    if (l.kind === "task") {
      if (/^B\d+$/.test(l.task) && !l.capability) soft("no-area", "a bug names the capability it is in", "add --capability <id>");
      if ((l.capabilities ?? []).length > 1) soft("spans-capabilities", `${l.task} spans ${l.capabilities.join(", ")}`, "split it into one task per capability");
      const wave = l.wave && st.waves[l.wave]?.domain;
      if (wave && l.domain && wave !== l.domain) soft("wave-spans-domains", `${l.task} is in ${l.domain} but wave ${l.wave} works in ${wave}`, "put it in a wave for its own domain");
    }
    const S3 = st.mod.journey.space;
    if (S3 && ["wave", "task", "opportunity", "goal", "draft", "focus"].includes(l.kind)) checkSpace(st, l, S3, ctx);
  },
  commit(st, l) {
    const m = st.mod.journey;
    if (l.kind === "goal") {
      const g = m.goals[l.goal] ??= { current: "", tasks: [], coverage: "unknown" };
      for (const k of ["current", "tasks", "coverage", "coverage_note"]) if (l[k] !== void 0) g[k] = l[k];
    }
    if (l.kind === "draft") m.drafts[l.goal] = l.draft;
    if (l.kind === "proof") m.proof[l.title] = l.tasks ?? [];
    if (l.kind === "answer") m.answers = l.answers;
  },
  // The phases and areas work is counted by, and where a task sits: by the area it names, or the area of its capability.
  places(st, { contract: contract2 }) {
    const space = st.mod.journey.space;
    if (!space) return null;
    const { stages, domains } = contract2.journey;
    return {
      phases: stages.map((s) => ({ id: s.id, name: s.name ?? s.id, areas: domains.filter((d) => d.stage === s.id).map((d) => ({ id: d.id, name: d.name ?? d.id })) })),
      of: (t) => {
        const area2 = t.domain ?? space.capabilities.get(t.capability) ?? null;
        return { area: area2, phase: space.domains.get(area2) ?? t.stage ?? null };
      }
    };
  },
  // Work is taken in journey order (stage, domain, capability) unless a focus line says otherwise.
  rank(st, t) {
    const i = st.mod.journey.space?.order.indexOf(t.capability) ?? -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  },
  extend: {
    task: flags(["stage", "domain", "capability", "goal"]),
    wave: flags(["stage", "domain"]),
    opportunity: flags(["capability"])
  },
  verbs: {},
  view(st, { contract: c }) {
    const x = c?.experience ?? {};
    const list3 = (o) => Object.entries(o ?? {}).map(([id, v]) => ({ id, ...v }));
    return {
      stages: st.mod.journey.space ? c.journey.stages.map((s) => ({
        id: s.id,
        name: s.name ?? s.id,
        question: s.question ?? "",
        goal: s.goal ?? "",
        domains: c.journey.domains.filter((d) => d.stage === s.id).map((d) => ({
          id: d.id,
          name: d.name ?? d.id,
          goal: d.goal ?? "",
          definition: d.definition ?? "",
          capabilities: (d.capabilities ?? []).map((id) => capability(st, c, id))
        }))
      })) : [],
      people: { personas: list3(x.personas), outcomes: list3(x.outcomes), moments: list3(x.moments) }
    };
  },
  attention: (st) => st.mod.journey.space ? [] : [{ type: "Note", tone: "info", why: "The journey is on but no released contract holds one yet: fill in the unreleased version and run ldgr release --by <who>", href: "#/journey" }]
};

// modules/standards.mjs
var MANY = 7;
var CONFIDENCE = { here: "proven here", elsewhere: "proven elsewhere", new: "new: try it first" };
var LAB = "tried once, in a lab";
var START = "starting point";
var PACKS = {
  base: ["all", LAB, [
    ["The spec decides. Report a gap as an unknown; never fill it with a rule or a gate of your own", "every refusal traces to the spec"],
    ["A failure, a repeat, or two at once never leaves a wrong or a double record", "fail a save, repeat a request, send two together; count the records"],
    ["Anything about people or money can be explained later: who, what, when", "do each action once; find its entry"],
    ["Refuse bad input with a clear reason and save nothing", "try missing, empty, wrong and impossible values"],
    ["Prove it from an empty start, using only what the spec gives, as a stranger would", "the first test sets nothing up by hand"]
  ]],
  money: ["money", LAB, [["Count money in whole cents", "add 0.10 and 0.20 a hundred times"], ["Every balance can be rebuilt from its records", "add up the records; compare to the cent"]]],
  ui: ["ui", START, [["One main action on each screen", "a stranger says what to do in five seconds"], ["Works by keyboard, on a phone and in dark mode", "do the main task each way"], ["Empty, loading and error states say what to do next", "force each one and read it"]]],
  database: ["database", START, [["A change to a live table can be undone", "apply it, undo it, compare"], ["Rules that must hold live in the database", "write a bad row directly; it is refused"]]],
  architecture: ["architecture", START, [["A new part needs a recorded decision", "compare what runs with the decisions"], ["Parts talk through an agreed contract", "break one side; its contract test fails first"]]],
  ai: ["ai", START, [["Judge quality on cases never used for tuning", "count the cases both sets share: 0"], ["Every answer points to its source", "find each quote word for word"], ["Running it again never pays twice", "rerun finished items; count paid calls: 0"]]],
  "new-ground": ["new-ground", START, [["Answer first the question that could end the project", "wave 1 is one trial with a limit"], ["No, because: a failed idea is a result", "each miss has its figure and its cause"]]]
};
var S = (st) => st.mod.standards;
var active = (rows) => rows.filter((r) => !r.superseded && !r.proposed);
var proposals = (rows, task) => rows.filter((r) => !r.superseded && r.proposed && (!task || r.proposed === task));
var figures = (s) => [...String(s).replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
var size = (s) => {
  const [a, b] = figures(s);
  return a === void 0 ? null : /\d\s*(of|in|out of)\s*\d/i.test(String(s).replace(/,/g, "")) && b ? a / b : a;
};
function met(now2, target) {
  const a = size(now2), b = size(target);
  if (a === null || b === null) return null;
  if (a === b) return true;
  if (/or more|at least|more than|over|above|\bmin/i.test(target)) return a > b;
  if (b === 0 || /or fewer|or less|at most|under|below|fewer than|less than|within|\bmax/i.test(target)) return a < b;
  return null;
}
var answers = (st) => st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed && !d.instead);
var rivals = (st) => st.decisionLog.filter((d) => d.instead && !d.superseded);
var unapproved = (st) => answers(st).filter((d) => d.pick !== "none" && !d.approved);
var unanswered = (st) => {
  const m = S(st), named3 = [...Object.entries(m.tasks).filter(([id]) => st.tasks[id]?.status !== "dropped").map(([, t]) => t), ...Object.values(m.waves)].flatMap((x) => x.areas ?? []);
  return [...new Set(named3)].filter((a) => a !== "all" && !answers(st).some((d) => d.areas.includes(a)));
};
var open = (st) => Object.values(st.tasks).filter((t) => !["passed", "dropped"].includes(shown(st, t)));
var aimless = (st) => !S(st).goals.some((g) => !g.superseded);
var lastPass = (st) => Object.values(st.tasks).filter((t) => t.status === "passed").map((t) => t.verdict.ts).sort().at(-1) ?? "";
var due = (st) => open(st).length || !lastPass(st) ? [] : active(S(st).goals).filter((g) => !g.measured || g.measured < lastPass(st));
var unsigned = (st) => st.on.flatMap((m) => m.unsigned?.(st) ?? []);
function stage(st) {
  const { goals: goals2, locked: locked2 } = S(st), held = active(goals2);
  if (locked2) return { name: "locked", why: `by ${locked2.who}, ${locked2.ts.slice(0, 10)}` };
  const blank = held.find((g) => g.now === null);
  if (!held.length || blank) return { name: "learning", why: blank ? `${blank.id} has not been measured` : "no goal yet" };
  const short = held.find((g) => met(g.now, g.target) !== true);
  if (short) return { name: "proving", why: `${short.id} is ${short.now}, target ${short.target}${met(short.now, short.target) === null ? ' (say "or more" or "or fewer")' : ""}` };
  const left2 = open(st)[0], old = due(st)[0];
  if (left2 || old) return { name: "proving", why: left2 ? `${left2.id} is not finished` : `${old.id} was measured before the last work passed` };
  const [bare3] = unanswered(st);
  if (bare3) return { name: "proving", why: `nothing is chosen for ${bare3}` };
  const tool = unapproved(st)[0];
  if (tool) return { name: "proving", why: `${tool.pick} for ${tool.areas[0]} waits for the owner's yes` };
  const waits2 = [...new Set(unsigned(st).map((x) => x.title))];
  if (waits2.length) return { name: "proving", why: `the owner has not said yes to ${listed2(waits2)}` };
  return { name: "ready to lock", why: "every goal is met and nothing is open" };
}
var changesRules = (l, st) => ["approach", "exception", "release"].includes(l.kind) || l.kind === "aim" && !l.from && (l.measure !== void 0 || l.target !== void 0 || l.now === void 0) || l.kind === "practice" && !/^[TB]\d+$/.test(l.from ?? "") || l.kind === "decision" && (l.pick !== void 0 || l.approves !== void 0) || l.kind === "decision" && st?.decisionLog.some((d) => (d.rule || d.pick || d.approves.length) && !d.superseded && (d.id === l.decision || (l.supersedes ?? []).includes(d.id))) || l.kind === "decision" && !l.lock && (l.rule !== void 0 || l.guard !== void 0 || (l.evidence ?? []).some((e) => e?.type === "config"));
var area = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
var areas = (list3) => [...new Set(list3.map(area))].filter(Boolean);
var bare2 = (x) => x.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
var same = (a, b) => bare2(a) === bare2(b);
var drawn = (st, id, field) => {
  const own2 = S(st).tasks[id]?.[field] ?? [];
  return own2.length ? own2 : S(st).waves[st.tasks[id]?.wave]?.[field] ?? [];
};
var areasOf = (st, id) => drawn(st, id, "areas");
var sameArea = (a, b) => area(a) === area(b);
var applying = (st, id) => active(S(st).practices).filter((p) => p.area === "all" || areasOf(st, id).some((a) => sameArea(a, p.area)));
var settled3 = (st, id) => st.decisionLog.filter((d) => !d.superseded && !d.pick && !d.approves.length && d.areas.some((a) => a === "all" || areasOf(st, id).some((b) => sameArea(a, b))));
var isTask = (id) => /^[TB]\d+$/.test(id ?? "");
var answer = (st, a) => answers(st).findLast((d) => sameArea(d.areas[0], a)) ?? null;
var pickOf = (st, id) => id ? st.decisionLog.findLast((d) => d.id === id && d.pick) ?? null : null;
var isTool = (d) => d.pick !== "none";
var toolOf = (d) => isTool(d) ? d.pick : "no tool";
var standing3 = (st, id) => [...active(S(st).goals).filter((g) => movesOf(st, id).includes(g.id)), ...settled3(st, id)];
function afterYes(st, l, go2) {
  const bound = answers(st).filter((d) => d.approved?.id === l.decision).map(toolFor);
  return `Do. ${bound.length ? `The owner's yes is on record for ${listed2(bound)}` : "Nothing there waited for a yes"}. Carry on: ${go2}`;
}
var DECIDED = 5;
function decidedRows(st, t) {
  const all2 = settled3(st, t.id), older2 = all2.length - DECIDED, area2 = areasOf(st, t.id)[0] ?? "all";
  return [
    ...all2.slice(-DECIDED).flatMap((d) => [...wrapped("decided", `${d.id} ${d.text}`), ...sinceStart(st, t, d)]),
    ...older2 > 0 ? wrapped("", `and ${older2} more decision${older2 > 1 ? "s" : ""}, before you go against one: ldgr brief ${area2}`) : []
  ];
}
function decidedFor(st, word) {
  const held = st.decisionLog.filter((d) => !d.superseded && !d.pick && !d.approves.length && d.areas.some((a) => a === "all" || sameArea(a, area(word))));
  return held.some((d) => d.areas.some((a) => sameArea(a, area(word)))) ? { text: "what was decided, newest first", rows: held.reverse().map((d) => `${d.id} ${d.text}`) } : null;
}
function besides(st, l) {
  const others = l.measure === void 0 || l.supersedes?.length ? [] : active(S(st).goals).filter((g) => g.id !== l.aim).slice(-2);
  return others.length ? `Learn. Can it and ${listed2(others.map((g) => `${g.id} (${g.text})`))} ${others.length > 1 ? "all" : "both"} hold? If not, ask the owner which stands, and replace the other: ${GOAL} --supersedes <the one that goes>` : null;
}
function beginWith(st, id) {
  const m = S(st);
  m.used[id] ??= applying(st, id).map((p) => p.id);
  m.built[id] = areasOf(st, id).map((a) => answer(st, a)?.id ?? null);
  m.knew[id] = standing3(st, id).map((r) => r.id);
}
var sinceStart = (st, t, r) => {
  const knew = S(st).knew[t.id];
  return !knew || t.status === "passed" || knew.includes(r.id) ? [] : wrapped("", `New since the start${r.replaces.length ? `, in place of ${r.replaces.join(", ")}` : ""}`);
};
var toolFor = (d) => `${d.pick} for ${d.areas[0]}`;
var offered = (st, task) => st.decisionLog.filter((d) => d.pick && d.proposed && !d.superseded && (!task || d.proposed === task));
var listed2 = (xs) => xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
var few3 = (xs) => xs.length > 3 ? `${xs.slice(0, 3).join(", ")} and ${xs.length - 3} more` : listed2(xs);
var members = (st, w) => Object.values(st.tasks).filter((t) => t.wave === w && t.status !== "dropped" && !S(st).tasks[t.id]?.recon);
var touched2 = (st, w) => [.../* @__PURE__ */ new Set([...S(st).waves[w]?.areas ?? [], ...members(st, w).flatMap((t) => S(st).tasks[t.id]?.areas ?? [])])].filter((a) => a !== "all");
function aimed(st, named3) {
  const { goals: goals2 } = S(st), now2 = (id) => {
    const g = goals2.find((x) => x.id === id);
    return !g ? null : g.superseded ? now2(g.replaced_by) : g.proposed ? null : g.id;
  };
  const ids = [...new Set(named3.map(now2).filter(Boolean))];
  return ids.length ? ids : active(goals2).map((g) => g.id);
}
function movesOf(st, id) {
  const own2 = drawn(st, id, "moves"), all2 = aimed(st, own2), t = st.tasks[id];
  if (own2.length || t?.status !== "passed") return all2;
  const filed = (g) => S(st).goals.find((x) => x.id === g).filed, then = all2.filter((g) => filed(g) <= t.verdict.ts);
  return then.length ? then : all2.filter((g) => filed(g) === all2.map(filed).sort()[0]);
}
var aims = (st, w) => {
  const own2 = S(st).waves[w]?.moves ?? [], team = members(st, w);
  if (!own2.length && team.length && team.every((t) => t.status === "passed")) return [...new Set(team.flatMap((t) => movesOf(st, t.id)))];
  return aimed(st, own2.length ? own2 : members(st, w).flatMap((t) => S(st).tasks[t.id]?.moves ?? []));
};
function missing(st, areas2, goals2) {
  const { practices } = S(st), aimless2 = !goals2.length;
  const loose2 = areas2.length ? areas2.filter((a) => !active(practices).some((p) => sameArea(p.area, a))) : active(practices).length ? [] : ["this work"];
  const open2 = areas2.filter((a) => !answer(st, a)), unsaid = areas2.map((a) => answer(st, a)).filter((d) => d && isTool(d) && !d.approved);
  const out = [
    ...aimless2 ? ["no goal that can be measured"] : [],
    ...loose2.length ? [`no practices for ${loose2.join(", ")}`] : [],
    ...open2.length ? [`nothing chosen for ${open2.join(", ")}`] : [],
    ...unsaid.length ? [`no yes from the owner for ${unsaid.map((d) => `${d.areas[0]} (${d.pick})`).join(", ")}`] : []
  ];
  return { out, aimless: aimless2, loose: loose2, open: open2, unsaid, locked: Boolean(S(st).locked), bare: areas2.filter((a) => loose2.includes(a) || open2.includes(a)), research: aimless2 || loose2.length > 0 || open2.length > 0 };
}
var ASKS = `one goal, then for each area a tool, its source and at most ${MANY} practices`;
function recon(areas2, wave) {
  const names2 = areas2.filter((a) => a !== "all"), title = names2.join(", ");
  return `ldgr task "Recon: ${!names2.length ? "the project" : `Recon: ${title}`.length > LIMITS.title ? wave ?? "the project" : title}" --recon ${names2.join(",") || "all"}${wave ? ` --wave ${wave}` : ""} --accept "${names2.length ? ASKS : `one goal and at most ${MANY} practices`}" --step "ask, look, propose"`;
}
var GOAL = 'ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200"';
var UNLOCK_FIX = "ask the owner: only they unlock it, in their own terminal; the Decisions page gives the command";
var yes = (st, list3) => st.on.some((m) => m.id === "foundation") ? `${RUN} foundation yes` : `ldgr decision "the owner's words" --approves ${list3.join(",")} --evidence file:<notes> --who <you>`;
var BY_OWNER = "nothing to type: the owner does this in their own terminal";
var packs = ({ loose: loose2, aimless: aimless2, open: open2, locked: locked2 }) => {
  const known2 = loose2.filter((a) => Object.hasOwn(PACKS, a)), helps = known2.length === loose2.filter((a) => a !== "this work").length;
  const ways = [...aimless2 ? [GOAL] : [], ...loose2.length && helps ? [`ldgr standards --start ${["base", ...known2].join(",")}`] : []];
  return ways.length && helps && !open2.length && !locked2 ? `; or, if you already know: ${ways.join(" and ")}` : "";
};
var underWay = (t) => !(["passed", "dropped"].includes(t.status) || t.status === "failed" && !t.pendingRetry && t.unexplained === 0);
function lack(st, w, list3) {
  const wave = S(st).waves[w];
  if (!wave || st.waves[w]?.closed) return null;
  const areas2 = list3.filter((a) => a !== "all" && !wave.begun?.some((b) => sameArea(a, b)));
  if (wave.begun && !areas2.length) return null;
  const gap = missing(st, areas2, aimed(st, []));
  return gap.out.length ? { ...gap, areas: areas2 } : null;
}
function sentFor(st, w, gap) {
  const m = S(st), recons = Object.values(st.tasks).filter((t) => m.tasks[t.id]?.recon && underWay(t));
  const covers2 = (t) => !gap.bare.length || !m.tasks[t.id].areas.length || m.tasks[t.id].areas.some((a) => gap.bare.includes(a));
  return recons.find((t) => t.wave === w && covers2(t)) ?? recons.find((t) => areasOf(st, t.id).some((a) => gap.bare.includes(a)));
}
var blind = (st) => Object.values(st.tasks).filter((t) => S(st).tasks[t.id]?.blind).sort((a, b) => a.verdict.ts.localeCompare(b.verdict.ts));
function filling({ aimless: aimless2, loose: loose2, open: open2 }) {
  if (aimless2) return `${GOAL} --who <you>`;
  if (!loose2.length) return `ldgr decision "why, max 15 words" --pick "<tool or none>" --area ${open2[0]} --evidence file:<notes> --who <you>`;
  const areas2 = loose2.filter((a) => a !== "this work");
  return areas2.every((a) => Object.hasOwn(PACKS, a)) ? `ldgr standards --start ${["base", ...areas2].join(",")} --who <you>` : `ldgr practice "a rule an agent can follow, max 15 words" --check "how someone else tests it, max 12 words" --area ${areas2.find((a) => !Object.hasOwn(PACKS, a))} --who <you>`;
}
function way(st, gap, on, wave) {
  const seen = blind(st), unseen = gap.bare.filter((a) => !seen.some((t) => areasOf(st, t.id).some((b) => sameArea(a, b))));
  const first2 = seen.length ? unseen : on;
  if (!seen.length || unseen.length || S(st).locked) return { on: first2, command: recon(first2, wave) };
  const wants = gap.aimless ? "a goal" : gap.loose.length ? "a practice" : `a choice for ${gap.open.join(", ")}`;
  return { wants, looked: `${few3(seen.map((t) => t.id))} looked and ${gap.aimless ? "filed" : "left"} none (ldgr brief ${seen.at(-1).id})`, command: filling(gap) };
}
function leftNone(m, id, passed) {
  if (passed && m.tasks[id]?.recon && !active(m.goals).length) m.tasks[id].blind = true;
}
function unmetRows(st, t) {
  const m = S(st), none = t.status === "completed" && m.tasks[t.id]?.recon && !active(m.goals).length && !proposals(m.goals, t.id).length;
  return none ? wrapped("unmet", `${t.id} filed no goal, and none is held: it has not met its rule.`) : [];
}
var QUESTION = "What must be true, and what number shows it?";
function askLine(st, w, who) {
  const held = members(st, w).filter((t) => t.status !== "passed");
  if (!blockTypes(st).includes("decision") || held.some((t) => t.status === "blocked" && t.blockedBy === QUESTION)) return null;
  const best = held.sort((a, b) => (b.id === who) - (a.id === who) || unmet(st, a).length - unmet(st, b).length);
  const on = best.find((t) => !refusal(st, { kind: "block", task: t.id, who: "reader", text: QUESTION, type: "decision" }));
  return on ? ["Ask the owner", `ldgr block ${on.id} "${QUESTION}" --type decision --who <you>`] : ["File a task to ask the owner on", `ldgr task "The goal, as the owner names it" --accept "the owner's goal is on record" --wave ${w} --who <you>`];
}
var nobody = (ask4) => ask4 ? ` Nobody can name one? ${ask4[0]}: ${ask4[1]}` : "";
var owes = (st, w, held) => unbegun(st, w) || Boolean(held.looked) && !st.waves[w].closed && !members(st, w).length;
function paused({ who, gap, looked, command, ask: ask4 }) {
  const what = `Learn. ${who} is paused: ${gap.out.join(", and ")}.`;
  return looked ? `${what} No second recon, ${looked}: ${command}.${nobody(ask4)}` : `${what} A short recon first: ${command}${packs(gap)}`;
}
function told2(st, w, who, gap) {
  const says = (rest) => `${who[0].toUpperCase()}${who.slice(1)} ${rest}`, held = { gap, who };
  const going = S(st).locked ? "to go anyway, only the owner can unlock it" : `to go anyway, the owner says so: ldgr exception <task> --rule wave-not-ready --evidence type:ref "why"`;
  if (S(st).locked && (gap.open.length || gap.unsaid.length)) return { ...held, state: 2, says: says("waits for the owner to unlock"), command: null, fix: UNLOCK_FIX };
  if (!gap.research) {
    const ask5 = yes(st, gap.unsaid.map((d) => d.areas[0]));
    return { ...held, state: 5, says: says(`waits for the owner's yes to ${few3(gap.unsaid.map(toolFor))}`), command: null, fix: `the owner says yes, in their own terminal: ${ask5}; ${going}` };
  }
  const sent = sentFor(st, w, gap), whose = sent?.wave === w ? "its recon" : `the recon of ${sent ? areasOf(st, sent.id).join(", ") : ""}`;
  if (sent) return { ...held, state: 3, says: says(`waits for ${sent.id}, ${whose}`), command: null, fix: `${sent.id} is ${whose}: ldgr brief ${sent.id}; ${going}` };
  const { on, command, looked, wants } = way(st, gap, gap.bare.length ? gap.bare : gap.areas, w);
  if (!looked) return { ...held, state: 4, says: says(`waits for research${on.length ? ` on ${on.join(", ")}` : ""}`), command, fix: `do a short recon: ${command}${packs(gap)}; ${going}` };
  const ask4 = gap.aimless ? askLine(st, w, who) : null;
  return { ...held, state: 4, looked, ask: ask4, says: says(`waits for ${wants}: ${looked}`), command, fix: `no second recon, ${looked}: ${command};${ask4 ? ` nobody can name one? ${ask4[0]}: ${ask4[1]};` : ""} ${going}` };
}
var excepted = (st, id) => st.exceptions.some((x) => x.task === id && x.rule === "wave-not-ready");
function taskWaits(st, id) {
  const w = st.tasks[id]?.wave, mine2 = S(st).tasks[id];
  if (!w || mine2?.recon || excepted(st, id)) return null;
  const gap = lack(st, w, areasOf(st, id));
  return gap && told2(st, w, mine2?.areas.length ? id : w, gap);
}
function waitsForGoal(st, id) {
  const w = st.tasks[id]?.wave;
  if (!w || S(st).tasks[id]?.recon || excepted(st, id)) return false;
  const gap = lack(st, w, areasOf(st, id));
  return Boolean(gap?.aimless && way(st, gap, gap.bare, w).command.startsWith(GOAL));
}
function waveWaits(st, w) {
  const open2 = members(st, w).filter((t) => t.status !== "passed"), held = open2.filter((t) => lack(st, w, areasOf(st, t.id)));
  if (open2.length && !held.length) return null;
  const gap = lack(st, w, held.length ? [...new Set(held.flatMap((t) => areasOf(st, t.id)))] : touched2(st, w)), whole2 = held.length === open2.length;
  return gap && { ...told2(st, w, whole2 ? w : `part of ${w}`, gap), whole: whole2 };
}
function begin(st, id) {
  const w = st.tasks[id]?.wave, wave = S(st).waves[w];
  if (!wave) return;
  const goals2 = aimed(st, []), complete = touched2(st, w).filter((a) => !missing(st, [a], goals2).out.length);
  wave.begun = [.../* @__PURE__ */ new Set([...wave.begun ?? [], ...areasOf(st, id), ...complete])];
}
var unfinished = (st, w) => Object.values(st.tasks).some((t) => t.wave === w && !["passed", "dropped"].includes(t.status));
var unbegun = (st, w) => !st.waves[w].closed && !Object.values(st.tasks).some((t) => t.wave === w);
var waits = (st) => Object.keys(S(st).waves).map((w) => [w, waveWaits(st, w)]).filter(([, held]) => held);
var putForward = (st, task, who) => (S(st).proposers[task] ?? []).includes(normWho(who));
var moved = (st, only = ["in_progress", "blocked", "completed"]) => Object.values(st.tasks).filter((t) => only.includes(t.status)).flatMap((t) => areasOf(st, t.id).flatMap((a, i) => {
  const was = pickOf(st, S(st).built[t.id]?.[i]), now2 = answer(st, a);
  return was && now2 && was.pick !== now2.pick ? [{ task: t.id, area: a, was, now: now2 }] : [];
}));
var some = (list3) => list3.length ? list3 : void 0;
var evidence = (flag) => some(flag("--evidence").map((x) => {
  const at = x.indexOf(":");
  return at > 0 ? { type: x.slice(0, at), ref: x.slice(at + 1) } : { type: x, ref: "" };
}));
var proven = (e) => Array.isArray(e) && e.length > 0 && e.every((x) => x?.type && x.ref);
var figure = (g) => `${g.measure}: ${g.now ?? "not measured yet"}, target ${g.target}`;
var record = (p) => p.judged ? `held on ${p.judged} checked ${p.judged === 1 ? "task" : "tasks"}, ${p.first} passed first time` : p.basis;
var proposal = (r) => `${r.id} ${r.text}${r.measure ? `; ${r.measure}, target ${r.target}` : `; [${r.area}] check: ${r.check}`}${r.replaces.length ? `; replaces ${r.replaces.join(", ")}` : ""}`;
var chosen = (d) => `${d.id} ${d.areas[0]}: ${isTool(d) ? d.pick : "no tool needed"}, because ${d.text}${d.over.map((o) => `; not ${o.name}: ${o.why}`).join("")}; source ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(", ")}`;
function parts(st) {
  const m = S(st), picks = st.decisionLog.filter((d) => d.pick), tasks = Object.values(st.tasks).filter((t) => t.status !== "dropped").map((t) => [t.id, areasOf(st, t.id)]), waves = Object.keys(m.waves).map((w) => [w, touched2(st, w)]);
  const names2 = [...new Set([...tasks, ...waves].flatMap(([, own2]) => own2).concat(picks.map((d) => d.areas[0])))].filter((a) => a && a !== "all").sort();
  const collected = st.on.some((x) => x.id === "sources") ? st.mod.sources.items : [];
  return names2.map((a) => {
    const here = ([, own2]) => own2.some((x) => sameArea(x, a)), mine2 = picks.filter((d) => sameArea(d.areas[0], a)), now2 = answer(st, a);
    const earlier = mine2.filter((d) => d.superseded && !d.proposed).reverse(), its = { tasks: tasks.filter(here).map(([id]) => id), waves: waves.filter(here).map(([w]) => w) };
    const cites = (src) => [now2, ...earlier].some((d) => d && (d.evidence.some((e) => e.type === "url" && e.ref === src.url) || d.from && d.from === src.task));
    return {
      area: a,
      state: !now2 ? "open" : isTool(now2) ? "chosen" : "none",
      id: now2?.id ?? null,
      pick: now2 && isTool(now2) ? now2.pick : null,
      why: now2?.text ?? "",
      over: now2?.over ?? [],
      evidence: now2?.evidence ?? [],
      who: now2?.who ?? null,
      ts: now2?.ts ?? null,
      from: now2?.from ?? null,
      approved: now2?.approved ?? null,
      proposed: mine2.filter((d) => (d.proposed || d.instead) && !d.superseded).map((d) => d.id),
      earlier: earlier.map((d) => d.id),
      goals: [.../* @__PURE__ */ new Set([...its.tasks.flatMap((id) => movesOf(st, id)), ...its.waves.flatMap((w) => aims(st, w))])],
      practices: active(m.practices).filter((p) => sameArea(p.area, a)).map((p) => p.id),
      ...its,
      waits: its.waves.filter((w) => {
        const gap = waveWaits(st, w)?.gap;
        return gap && (gap.open.includes(a) || gap.unsaid.includes(now2));
      }),
      sources: [...new Set(collected.filter(cites).map((src) => src.url))]
    };
  });
}
function list(st) {
  const { goals: goals2, approach: a } = S(st), out = [];
  out.push("Goals", ...active(goals2).length ? active(goals2).map((g) => `  ${g.id}  ${g.text}
      ${figure(g)}`) : ['  none yet: ldgr goal "..." --measure "what is counted" --target "0 of 200"']);
  out.push("", "Approach", a ? `  ${a.text} (${CONFIDENCE[a.confidence]})
  tests: ${a.tests}${a.unknown.map((u) => `
  unknown: ${u}`).join("")}${a.principles.map((x) => `
  principle: ${x}`).join("")}` : '  none yet: ldgr approach "..." --tests "..." --confidence new');
  const built = parts(st), wide = Math.max(0, ...built.map((x) => x.area.length));
  const unsigned3 = (id) => st.decisionLog.some((d) => d.id === id && d.signed === false) ? ", not signed" : "";
  const stands = (x) => x.state === "open" ? "not chosen yet" : `${x.pick ?? "no tool needed"} (${x.id})${x.state === "none" ? "" : x.approved ? `, approved in ${x.approved.id}${unsigned3(x.approved.id)}` : ", waits for the owner's yes"}`;
  out.push("", "Built on", ...built.length ? built.map((x) => `  ${x.area.padEnd(wide)}  ${stands(x)}`) : ['  nothing recorded yet: ldgr decision "why this one" --pick "<tool>" --area <area> --evidence url:<page>']);
  out.push("", "Practices", ...active(S(st).practices).length ? active(S(st).practices).map((p) => `  ${p.id}  [${p.area}] ${p.text}
      check: ${p.check}; ${record(p)}`) : ["  none yet: ldgr standards --start base"]);
  const graded = [...[...proposals(goals2), ...proposals(S(st).practices)].map((r) => [proposal(r), r.proposed]), ...offered(st).map((d) => [chosen(d), d.proposed])];
  if (graded.length) out.push("", "Proposed, waiting for a grade", ...graded.map(([text2, task]) => `  ${text2} (${task})`));
  return out.join("\n");
}
var GO = {
  lead: (st) => active(S(st).goals).map((g) => `Goal   ${g.id} ${g.text}: ${g.now ?? "not measured"}, target ${g.target}`),
  worker(st, { who }) {
    const goals2 = active(S(st).goals);
    if (!Object.keys(st.tasks).length) return goals2.length ? ["Goals", ...goals2.map((g) => `  ${g.id} ${g.text}: ${g.now ?? "not measured"}, target ${g.target}`)] : [];
    const t = Object.values(st.tasks).find((x) => x.status === "in_progress" && normWho(x.who) === normWho(who));
    const moved2 = t ? movesOf(st, t.id).slice(0, 2).map((id) => `${id} ${S(st).goals.find((g) => g.id === id).text}`) : [];
    return moved2.length ? [`moves ${moved2.join(", ")}`] : [];
  },
  planner(st) {
    const goals2 = active(S(st).goals).map((g) => `  ${g.id} ${g.text}. ${figure(g)}`), built = parts(st).map(builtRow), held = active(S(st).practices);
    const areas2 = [...new Set(held.map((p) => p.area))].map((a) => `  ${a}: ${held.filter((p) => p.area === a).map((p) => p.id).join(" ")}`);
    return [...goals2.length ? ["Goals", ...goals2] : [], ...built.length ? ["Built on", ...built] : [], ...areas2.length ? ["Practices", ...areas2] : []];
  }
};
var builtRow = (x) => `  ${x.area}: ${x.state === "open" ? "not chosen yet" : `${x.pick ?? "no tool needed"} (${x.id})`}`;
function ownersYes(st, tools2) {
  const all2 = Object.values(st.tasks), done = all2.some((t) => t.status === "passed") && all2.every((t) => ["passed", "dropped"].includes(t.status)) && !S(st).locked;
  const rest = done ? unsigned(st).filter((x) => !tools2.some((d) => d.id === x.id)).map((x) => x.title) : [];
  const named3 = [...new Set(rest), ...tools2.map(toolFor)];
  return named3.length ? [[`The owner says yes to ${listed2(named3)}`, BY_OWNER]] : [];
}
function gradePick(st, d, passed) {
  const stands = passed ? answer(st, d.areas[0]) : null;
  if (passed && !stands) d.proposed = null;
  else if (stands && d.replaces.includes(stands.id)) {
    for (const old of rivals(st)) if (old.instead === stands.id) Object.assign(old, { superseded: true, replaced_by: d.id });
    Object.assign(d, { proposed: null, instead: stands.id });
  } else Object.assign(d, { superseded: true, replaced_by: stands?.id ?? null });
}
function signPick(st, id, l) {
  const d = pickOf(st, id);
  if (!d) return;
  if (d.instead) {
    Object.assign(pickOf(st, d.instead), { superseded: true, replaced_by: id });
    delete d.instead;
  }
  if (isTool(d)) d.approved = { id: l.id, who: l.who, ts: l.ts, whole: true };
}
var hasOffered = (st, id, area2) => offered(st, id).some((d) => sameArea(d.areas[0], area2));
var argueRows = (st, t, own2) => own2.map((a) => answer(st, a)).filter((d) => d?.approved).flatMap((d) => [
  ...wrapped("argue", `Better than ${toolFor(d)}, or asked about another? Compare them, and pick the one you advise:`),
  ...wrapped("", `ldgr decision "why, max 15 words" --pick "<tool>" --area ${d.areas[0]} --over "<other>: why not" --evidence url:<page> --supersedes ${d.id} --from ${t.id}`)
]);
function reconRows(st, t, own2) {
  const m = S(st), out = [], say2 = (label, text2) => out.push(...wrapped(label, text2));
  const open2 = m.locked ? [] : own2.filter((a) => !answer(st, a) && !hasOffered(st, t.id, a)), one2 = own2.length === 1 ? own2[0] : null;
  say2("recon", `Find what ${own2.length > 1 ? own2.join(", ") : "this area"} should aim for${open2.length ? ", be built on" : ""} and hold to. Do not start the work itself.`);
  say2("ask", "The owner, at most three questions: who is it for, how will we know it worked, what must never go wrong?");
  const learned = st.on.some((x) => x.id === "knowledge") ? `${["ldgr lessons", own2[0]].filter(Boolean).join(" ")}, ` : "";
  say2("look", `First here: ${learned}ldgr standards, the code. Then outside, if the owner allows it.`);
  return ["completed", "passed", "dropped"].includes(t.status) ? out : [...out, ...proposeRows(st, t, own2, open2, one2)];
}
function proposeRows(st, t, own2, open2, one2) {
  const m = S(st), out = [], say2 = (label, text2) => out.push(...wrapped(label, text2));
  if (open2.length) {
    say2("choose", `For ${open2.length > 1 ? `each of ${open2.join(", ")}` : one2 ? "this area" : open2[0]}: up to three options, one recommended, and the page that says so. The owner picks the tool; you recommend.`);
    say2("", "Already in the code? Record what is there, with the file as evidence.");
    say2("propose", `ldgr decision "why this one, max 15 words" --pick "<tool>" --area ${open2.length === 1 ? open2[0] : "<area>"} --over "<other>: why not, max 12 words" --evidence url:<page> --from ${t.id}`);
    say2("", "No tool needed: --pick none, and say why.");
  }
  out.push(...argueRows(st, t, m.locked ? [] : own2.filter((a) => !hasOffered(st, t.id, a))));
  say2(open2.length ? "" : "propose", `${GOAL} --from ${t.id}`);
  say2("", `ldgr practice "a rule, max 15 words" --check "how to test it, max 12 words" --area ${one2 ?? (own2.length ? "<area>" : "all")} --from ${t.id}, at most ${MANY}`);
  say2("", "To argue with one already held, add --supersedes and its id.");
  say2("unknown", "Write what nobody has decided as a note. Never fill a gap with a rule of your own.");
  return out;
}
function nowHeld(st, id, gap) {
  const rival = rivals(st).find((d) => d.from === id);
  if (rival) return `Learn. ${pickOf(st, rival.instead).pick} stays until the owner says yes to what ${id} advises: ldgr foundation`;
  return gap.out.length ? null : `Do. What ${id} proposed is now held: ldgr standards. The work it was for can start`;
}
function sideBySide(st, d) {
  const now2 = pickOf(st, d.instead), a = d.areas[0], keeps = d.pick === now2.pick, other = keeps ? d.over.map((o) => o.name).join(" or ") || "another" : toolOf(d);
  const aims2 = active(S(st).goals).filter((g) => parts(st).find((p) => p.area === a)?.goals.includes(g.id)).slice(0, 2);
  return [
    `${a.padEnd(7)} ${now2.pick} (${now2.id}, yours) or ${other}`,
    ...aims2.map((g) => `  ${g.id} ${figure(g)}`),
    `  advice: ${keeps ? "keep" : "change to"} ${toolOf(d)}, because ${d.text}`,
    ...d.over.slice(0, 2).map((o) => `  not ${o.name}: ${o.why}`),
    `  source: ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(", ")} (${d.id}, by ${d.who})`,
    `  to leave it as it is: ldgr decision "why" --supersedes ${d.id} --evidence file:<notes> --who <you>`
  ];
}
function proposedRows(st, t) {
  const rules = [...proposals(S(st).goals, t.id), ...proposals(S(st).practices, t.id)].map(proposal), facts3 = offered(st, t.id).map(chosen);
  const each = (label, texts) => texts.flatMap((text2) => wrapped(label, text2, LIMITS.field));
  if (t.status !== "completed") return each("proposes", [...rules, ...facts3]);
  const under2 = (label, said2, texts) => texts.length ? [...wrapped(label, said2), ...each("", texts)] : [];
  return [...under2("to check", "Facts: is each true? Open its page and the code.", facts3), ...under2("to judge", "New rules: is each useful, and can it be tested?", rules)];
}
var standards_default = {
  id: "standards",
  on: { runs: ["agents"] },
  kinds: ["aim", "approach", "practice"],
  dayOne: ["bad-standard", "wave-not-ready", "locked"],
  rules: ["many-practices", "no-aim"],
  // `built` is, for each task, the answers in force for its areas when it was last started, in the order of those areas.
  init: () => ({ goals: [], practices: [], approach: null, tasks: {}, waves: {}, used: {}, built: {}, knew: {}, proposers: {}, locked: null }),
  /** The rules are locked and unlocked by the owner, and a yes to what an area is built on is the owner's, named by tool: a yes binds
   *  whichever pick stands. So is another tool in place of an approved one. */
  approvalForms: {
    lock: (v, l) => l.kind === "decision" && ["on", "off"].includes(v),
    approves: (v, l) => l.kind === "decision" && listOfWords(v),
    pick: (v, l) => l.kind === "decision" && typeof v === "string" && listOfWords(l.areas)
  },
  needsOwner(st, l) {
    if (l.kind !== "decision") return null;
    const out = [];
    if (l.lock !== void 0) out.push(l.lock === "on" ? "lock the rules" : "unlock the rules");
    if (l.approves !== void 0) out.push(`say yes to ${listed2([].concat(l.approves).map((a) => {
      const d = answer(st, a);
      return d ? toolFor(d) : a;
    }))}`);
    if (l.pick !== void 0 && !isTask(l.from) && answers(st).some((d) => d.approved && (l.supersedes ?? []).includes(d.id))) out.push(`use ${l.pick === "none" ? "no tool" : l.pick} for ${listed2(l.areas ?? [])}`);
    return out.join(" and ") || null;
  },
  /** Why the module cannot be switched off now, and what to do first. Off, it would hold neither the lock nor what waits for a grade. */
  busy(st) {
    if (S(st).locked) return ["the project is locked, and the lock is kept here", UNLOCK_FIX];
    const task = [...proposals(S(st).goals), ...proposals(S(st).practices), ...offered(st)][0]?.proposed;
    if (task) return [`${task} has proposals waiting for a grade`, "grade or drop that task first"];
    const held = waits(st).find(([w]) => unfinished(st, w));
    if (held) return [held[1].says, held[1].command ?? "ldgr go"];
    const whole2 = answers(st).find((d) => d.approved?.whole);
    if (whole2) return [
      `the owner's signed yes to ${toolFor(whole2)} is on record (${whole2.approved.id})`,
      `the owner puts another in its place first, in their own terminal: ${RUN} decision "why" --pick "<tool or none>" --area ${whole2.areas[0]} --supersedes ${whole2.id} --evidence file:<notes> --who owner`
    ];
    const yes2 = answers(st).map((d) => st.decisionLog.find((x) => x.id === d.approved?.id)).find((x) => x?.signed);
    return yes2 ? [
      `the owner's signed yes to ${listed2(answers(st).filter((d) => d.approved?.id === yes2.id).map(toolFor))} is on record (${yes2.id})`,
      `the owner takes it back first, in their own terminal: ${RUN} decision "why" --supersedes ${yes2.id} --evidence file:<notes> --who owner`
    ] : null;
  },
  assignId(st, l) {
    if (l.kind === "aim" && !l.aim) l.aim = nextId("G", S(st).goals.map((g) => g.id));
    if (l.kind === "practice" && !l.practice) l.practice = nextId("S", S(st).practices.map((p) => p.id));
  },
  check(st, l, { bad: bad2, soft, replay: replay2 }) {
    const { goals: goals2, practices } = S(st);
    const wrong = (why2, fix) => bad2("bad-standard", why2, fix);
    const need = (field, why2, fix) => {
      if (typeof l[field] !== "string" || !l[field].trim()) wrong(why2, fix);
    };
    if (!replay2 && S(st).locked && changesRules(l, st)) bad2("locked", "the project is locked, so its rules do not change", UNLOCK_FIX);
    if (l.lock !== void 0 && !["on", "off"].includes(l.lock)) wrong(`lock "${l.lock}"`, "use --lock on or --lock off");
    if (l.lock === "on" && !replay2 && stage(st).name !== "ready to lock") wrong(S(st).locked ? "the project is locked already" : `not ready to lock: ${stage(st).why}`, "see ldgr go");
    const picks = l.kind === "decision" && l.pick !== void 0 && !replay2, [spot, ...others] = picks ? l.areas ?? [] : [];
    if (l.kind === "decision" && !replay2) {
      if (st.decisionLog.some((d) => d.id === l.decision && (d.pick || d.approves.length || picks || l.approves))) wrong(`${l.decision} is on record: a pick or a yes is replaced, never reopened`, `leave the id out and add --supersedes ${l.decision}`);
      if (l.approves && !l.approves.length) wrong("--approves names no area", "name each area the owner said yes to: --approves database,api");
      if (picks && l.approves) wrong("a pick and its yes are two lines", `file the pick, then: ldgr decision "the owner's words" --approves ${l.approves.join(",")} --evidence file:<notes>`);
      const lost = (l.supersedes ?? []).map((id) => pickOf(st, id)).find((d) => d?.approved && d === answer(st, d.areas[0]) && !(picks && sameArea(d.areas[0], spot ?? "")));
      if (lost) wrong(`${lost.areas[0]} is built on ${lost.pick} (${lost.id}), and this puts nothing in its place`, `say what takes its place: ldgr decision "why" --pick "<tool or none>" --area ${lost.areas[0]} --supersedes ${lost.id} --evidence file:<notes>`);
      for (const f of picks ? [] : ["over", "from"]) if (l[f] !== void 0) wrong(`--${f} belongs to a pick`, 'add --pick "<tool>" --area <area>, or leave it out');
    }
    if (picks) {
      if (!spot) wrong("a pick says which area it answers", "add --area database");
      if (others.length || spot === "all") wrong("a pick answers one area", "file it once for each area; two tools for two needs are two areas");
      if (typeof l.pick !== "string" || !l.pick.trim() || l.pick.length > 60 || /[:<>\p{C}]/u.test(l.pick)) wrong("a pick is the tool's name: 1 to 60 characters, no colon", 'put the reason in the sentence: ldgr decision "why this one" --pick Postgres --area database --evidence url:<page>');
      const vague = (l.over ?? []).find((o) => typeof o !== "string" || !/^[^:]*[^:\s][^:]*:\s*\S/.test(o) || /[<>]/.test(o));
      if (vague !== void 0) wrong(`--over "${vague}" does not say why not`, 'write it as --over "SQLite: one writer at a time", or leave --over out');
    }
    if ((l.kind === "aim" || picks) && l.from && !isTask(l.from) && !replay2) wrong(`"${l.from}" is not a task`, "name the task that proposes it, such as --from T7, or none");
    if ((["aim", "practice"].includes(l.kind) || picks) && isTask(l.from) && !replay2 && st.tasks[l.from]?.status !== "in_progress") {
      const from = st.tasks[l.from], over = from && !["open", "failed", "blocked"].includes(from.status);
      wrong(`${l.from} ${from ? "is not in progress" : "does not exist"}, so it cannot propose anything`, from && !over ? takeUp(st, from, l.who) : `file a new recon: ${recon([spot ?? (l.area ? area(l.area) : "all")])}`);
    }
    if (picks) {
      const replaced2 = l.supersedes ?? [], own2 = isTask(l.from) ? offered(st, l.from) : [], now2 = answer(st, spot);
      const swap = isTask(l.from) && replaced2.find((id) => !own2.some((d) => d.id === id) && !(now2?.id === id && now2.approved));
      if (swap) wrong(`${swap} is in force: a recon proposes, the owner swaps`, `leave --from out: ldgr decision "why" --pick "<tool>" --area ${spot} --supersedes ${swap} --evidence url:<page>`);
      if (now2 && !replaced2.includes(now2.id)) wrong(`${spot} ${isTool(now2) ? `is built on ${now2.pick}` : "needs no tool"} (${now2.id})`, `to change it, add --supersedes ${now2.id}; a second tool for another need is another area`);
      const twin = own2.find((d) => sameArea(d.areas[0], spot) && !replaced2.includes(d.id));
      if (twin) wrong(`${l.from} already proposes ${toolOf(twin)} for ${spot} (${twin.id})`, `to change it, add --supersedes ${twin.id}`);
    }
    for (const a of replay2 ? [] : l.approves ?? []) {
      const waits2 = offered(st).find((d) => sameArea(d.areas[0], a));
      if (!answer(st, a)) wrong(waits2 ? `${toolFor(waits2)} waits for a grade on ${waits2.proposed}` : `nothing is chosen for ${a} yet`, waits2 ? `ldgr brief ${waits2.proposed}` : `choose first: ldgr decision "why this one" --pick "<tool>" --area ${a} --evidence url:<page>`);
    }
    if (l.kind === "aim") {
      if (!/^G\d+$/.test(l.aim)) wrong(`goal id "${l.aim}"`, "leave the id out, or use G<number>");
      const known2 = goals2.find((g) => g.id === l.aim);
      if (known2) {
        need("now", `${l.aim} exists; what is its latest figure?`, `ldgr goal ${l.aim} --now "0 of 200" --evidence type:ref (to change the goal itself, file a new one with --supersedes ${l.aim})`);
        if (l.measure || l.target) wrong(`the measure of ${l.aim} does not move`, `file a new goal with --supersedes ${l.aim}`);
      } else {
        need("measure", "a goal says what is counted", 'add --measure "wrong balances"');
        need("target", "a goal says what is good enough", 'add --target "0 of 200"');
      }
      if (l.now !== void 0 && !proven(l.evidence)) wrong("a figure needs evidence", "add --evidence type:ref");
      for (const id of l.supersedes ?? []) if (!goals2.some((g) => g.id === id)) wrong(`no goal "${id}" to supersede`, "name an existing goal");
    }
    if (l.kind === "practice") {
      if (!/^S\d+$/.test(l.practice) || practices.some((p) => p.id === l.practice)) wrong(`practice id "${l.practice}" is taken or not S<number>`, "leave the id out");
      need("check", "a practice nobody can check is only a wish", 'add --check "how someone else would test it"');
      need("area", "a practice says where it applies", "add --area <area>, or --area all");
      if (l.area.includes(",") && !replay2) wrong("a practice has one area", "file it once for each, or use --area all");
      for (const id of l.supersedes ?? []) if (!practices.some((p) => p.id === id)) wrong(`no practice "${id}" to supersede`, "name an existing practice");
      if (l.from && !isTask(l.from) && !st.mod.knowledge?.lessons?.some((k) => k.id === l.from)) wrong(`no lesson "${l.from}"`, "name the lesson it came from, the task that proposes it, or none");
      const held = [...active(practices), ...isTask(l.from) ? proposals(practices, l.from) : []];
      const twin = held.find((p) => p.area === l.area && same(p.text, l.text) && !(l.supersedes ?? []).includes(p.id));
      if (twin && !replay2) wrong(`${twin.id} already says this`, "nothing to do: it is held");
      if (held.filter((p) => p.area === l.area && !(l.supersedes ?? []).includes(p.id)).length >= MANY) soft("many-practices", `"${l.area}" already holds ${MANY} practices`, "supersede one that has not helped; a short list gets followed");
    }
    if (l.kind === "approach") {
      need("tests", "an approach says how it will be tested", 'add --tests "test first", "trial with a limit", "old against new" or "people try it"');
      if (!Object.hasOwn(CONFIDENCE, l.confidence ?? "")) wrong(`confidence "${l.confidence ?? ""}"`, `use one of: ${Object.keys(CONFIDENCE).join(", ")}`);
      if ((l.principles ?? []).length > 3 && !replay2) wrong("an approach has at most three principles", 'keep the three that settle arguments; one that can be checked is a practice: ldgr practice "..." --check "..." --area all');
    }
    if (l.kind === "verdict" && !replay2 && putForward(st, l.task, l.who)) bad2("self-verdict", `${l.who} proposed some of what ${l.task} brings, so cannot grade it`, "have a different agent give the verdict");
    if (l.kind === "wave" && !replay2) {
      for (const id of l.moves ?? []) if (!active(goals2).some((g) => g.id === id)) wrong(`no goal "${id}"`, "see ldgr standards");
    }
    if (l.kind === "start" && !replay2 && !l.imported) {
      const held = taskWaits(st, l.task);
      if (held) bad2("wave-not-ready", `${held.who} is paused: ${held.gap.out.join(", and ")}`, held.fix.replace("<task>", l.task));
    }
    if (l.kind === "task" && !replay2) {
      for (const id of l.moves ?? []) if (!active(goals2).some((g) => g.id === id)) wrong(`no goal "${id}"`, "see ldgr standards");
      if (active(goals2).length > 1 && !l.moves?.length && !l.recon && !S(st).waves[l.wave]?.moves.length) soft("no-aim", "a task names the goal it moves", `add ${active(goals2).map((g) => `--moves ${g.id}`).join(" or ")}, or ask why the task is here`);
    }
  },
  /** A goal filed again while it still stands is the same goal. A reading of one (`--now`, with no measure) is a new measurement. */
  repeats(st, l) {
    if (l.kind !== "aim" || l.measure === void 0) return null;
    const on = onRecordAs(st, l, (x) => !S(st).goals.find((g) => g.id === x.aim).superseded);
    return on ? { id: on.aim, line: on } : null;
  },
  commit(st, l) {
    const m = S(st), retire = (rows, ids, by) => {
      for (const r of rows) if (ids.includes(r.id) && !r.superseded) Object.assign(r, { superseded: true, replaced_by: by });
    };
    const row = l.kind === "decision" ? st.decisionLog.at(-1) : null, replaces = l.supersedes ?? [];
    const proposed = isTask(l.from) && (["aim", "practice"].includes(l.kind) || row?.pick) ? l.from : null;
    if (proposed) (m.proposers[proposed] ??= []).push(normWho(l.who));
    if (l.lock) m.locked = l.lock === "on" ? { id: l.decision, who: l.who, ts: l.ts } : null;
    if (row) {
      row.proposed = proposed;
      for (const d of st.decisionLog) if (d.approved && !d.approved.whole && !st.decisionLog.some((x) => x.id === d.approved.id && x.approves.length && !x.superseded)) d.approved = null;
      for (const d of rivals(st)) if (pickOf(st, d.instead).superseded) Object.assign(d, { superseded: true, replaced_by: row.id });
      for (const a of row.approves) {
        const d = answer(st, a);
        if (d && isTool(d) && !d.approved) d.approved = { id: row.id, who: row.who, ts: row.ts };
      }
    } else if (l.kind === "foundation") for (const id of [l.yes ?? []].flat()) signPick(st, id, l);
    else if (l.kind === "aim") {
      const known2 = m.goals.find((g) => g.id === l.aim);
      if (known2) Object.assign(known2, { now: l.now, measured: l.ts, evidence: l.evidence ?? [], by: l.who });
      else {
        if (!proposed) retire(m.goals, replaces, l.aim);
        m.goals.push({
          filed: m.goals.filter((g) => replaces.includes(g.id)).map((g) => g.filed).sort()[0] ?? l.ts,
          id: l.aim,
          text: l.text,
          measure: l.measure,
          target: l.target,
          now: l.now ?? null,
          measured: l.now ? l.ts : null,
          evidence: l.now ? l.evidence ?? [] : [],
          by: l.now ? l.who : null,
          superseded: false,
          proposed,
          replaces,
          replaced_by: null
        });
      }
    } else if (l.kind === "practice") {
      if (!proposed) retire(m.practices, replaces, l.practice);
      m.practices.push({ id: l.practice, text: l.text, check: l.check, area: l.area, basis: l.basis ?? "from this project", from: l.from ?? null, judged: 0, first: 0, broken: [], superseded: false, proposed, replaces, replaced_by: null });
    } else if (l.kind === "approach") m.approach = { text: l.text, tests: l.tests, confidence: l.confidence, unknown: l.unknown ?? [], principles: l.principles ?? [], ts: l.ts, who: l.who };
    else if (l.kind === "wave") m.waves[l.wave] = { areas: l.areas ?? [], moves: l.moves ?? [], begun: null };
    else if (l.kind === "task") m.tasks[l.task] = { areas: l.areas ?? [], moves: l.moves ?? [], recon: Boolean(l.recon), judged: false };
    else if (l.kind === "start") {
      beginWith(st, l.task);
      if (!m.tasks[l.task]?.recon) begin(st, l.task);
    }
    if (l.kind === "verdict" || l.kind === "drop") {
      const passed = l.kind === "verdict" && l.result === "pass";
      for (const rows of [m.goals, m.practices]) for (const r of proposals(rows, l.task)) {
        if (passed) {
          const twin = active(rows).find((x) => same(x.text, r.text) && (x.area ?? "") === (r.area ?? ""));
          Object.assign(r, { proposed: null, superseded: Boolean(twin), replaced_by: twin?.id ?? null });
          retire(rows, r.replaces, (twin ?? r).id);
        } else r.superseded = true;
      }
      for (const d of offered(st, l.task)) gradePick(st, d, passed);
      leftNone(m, l.task, passed);
    }
    if (l.kind === "verdict" && l.result === "fail") {
      for (const p of m.practices) if ((l.broke ?? []).includes(p.id) && !p.broken.includes(l.task)) p.broken.push(l.task);
    }
    if (l.kind === "verdict" && m.tasks[l.task] && !m.tasks[l.task].judged) {
      m.tasks[l.task].judged = true;
      for (const p of m.practices) if ((m.used[l.task] ?? []).includes(p.id)) {
        p.judged += 1;
        if (l.result === "pass") p.first += 1;
      }
    }
  },
  extend: {
    task: {
      flags: ["--area", "--moves", "--recon"],
      usage: "[--area money --moves G1] [--recon money,api]",
      line: ({ flag }) => ({ areas: some(areas([...flag.list("--area"), ...flag.list("--recon")]).filter((a) => a !== "all")), moves: some(flag.list("--moves")), recon: flag("--recon").length ? true : void 0 })
    },
    wave: {
      flags: ["--area", "--moves"],
      usage: "[--area money --moves G1]",
      line: ({ flag }) => ({ areas: some(areas(flag.list("--area"))), moves: some(flag.list("--moves")) })
    },
    decision: {
      flags: ["--area", "--lock", "--pick", "--over", "--from", "--approves"],
      usage: '[--area money|all] [--lock on|off] [--pick <tool>|none --over "other: why not" --from T1] [--approves database,api]',
      // What was turned down is read whole: its reason may hold a comma. No tool needed is `none`, however it is typed.
      // Reopened with no area named, a decision keeps the ones it had, so the briefs that showed it still do.
      line: ({ flag, st, id }) => ({ areas: some(areas(flag.list("--area"))) ?? (flag.one("--for") ? some(st.decisionLog.findLast((d) => d.id === id && !d.pick)?.areas ?? []) : void 0), lock: flag.one("--lock"), pick: flag.one("--pick")?.trim().replace(/^none$/i, "none"), over: some(flag("--over")), from: flag.one("--from"), approves: flag("--approves").length ? areas(flag.list("--approves")) : void 0 })
    }
  },
  verbs: {
    goal: {
      usage: 'goal "what must be true" --measure "what is counted" --target "0 of 200" [--supersedes G1] [--from T1]   |   goal G1 --now "3 of 200" --evidence type:ref',
      flags: ["--measure", "--target", "--now", "--evidence", "--supersedes", "--from"],
      id: /^G\d+$/,
      line: ({ id, who, text: text2, flag }) => ({
        kind: "aim",
        who,
        aim: id,
        text: text2 || (id ? `${id} is now ${flag.one("--now") ?? ""}` : ""),
        measure: flag.one("--measure"),
        target: flag.one("--target"),
        now: flag.one("--now"),
        from: flag.one("--from"),
        evidence: evidence(flag),
        supersedes: some(flag.list("--supersedes"))
      })
    },
    approach: {
      usage: 'approach "how we will do it" --tests "how we will know" --confidence new|elsewhere|here [--unknown "what nobody has decided"] [--principle "what settles an argument"]',
      flags: ["--tests", "--confidence", "--unknown", "--principle"],
      line: ({ who, text: text2, flag }) => ({ kind: "approach", who, text: text2, tests: flag.one("--tests"), confidence: flag.one("--confidence"), unknown: some(flag("--unknown")), principles: some(flag("--principle")) })
    },
    practice: {
      usage: 'practice "a rule an agent can follow" --check "how someone else tests it" --area <area>|all [--from K1|T1] [--supersedes S1]',
      flags: ["--check", "--area", "--from", "--supersedes"],
      id: /^S\d+$/,
      line: ({ id, who, text: text2, flag }) => ({ kind: "practice", who, practice: id, text: text2, check: flag.one("--check"), area: flag.one("--area")?.includes(",") ? flag.one("--area") : flag.one("--area") ? area(flag.one("--area")) : void 0, from: flag.one("--from"), supersedes: some(flag.list("--supersedes")) })
    },
    standards: {
      usage: `standards    the goals, the approach, what it is built on and the practices   |   standards --start base,money    begin from: ${Object.keys(PACKS).join(", ")}`,
      flags: ["--start"],
      lists: true,
      run: ({ project, st, flag, who, append: append2 }) => {
        const names2 = flag.list("--start");
        if (!names2.length) {
          console.log(list(st));
          return 0;
        }
        const odd = names2.find((n) => !Object.hasOwn(PACKS, n));
        if (odd) {
          console.log(`refused: no pack "${odd}"
  fix: choose from ${Object.keys(PACKS).join(", ")}`);
          return 1;
        }
        const r = append2(project, (now2) => names2.flatMap((n) => {
          const [where, basis, rows] = PACKS[n];
          return rows.map(([text2, check3]) => ({ kind: "practice", who, text: text2, check: check3, area: where, basis }));
        }).filter((l) => !active(S(now2).practices).some((p) => p.area === l.area && same(p.text, l.text))), { who });
        if (!r.ok) {
          console.log(`refused: ${r.why}${r.fix ? `
  fix: ${r.fix}` : ""}`);
          return 1;
        }
        console.log(r.lines.length ? `${r.lines.length} practices held (${r.lines[0].practice} to ${r.lines.at(-1).practice})` : "already held");
        return 0;
      }
    }
  },
  /** A goal or a practice by its id. */
  named(st, id) {
    const g = S(st).goals.find((x) => x.id === id), p = S(st).practices.find((x) => x.id === id);
    return g ? { ...g, rows: [figure(g)] } : p ? { ...p, rows: [`check: ${p.check}`, `area ${p.area} · ${record(p)}`] } : decidedFor(st, id);
  },
  brief(st, t) {
    const m = S(st), out = [], moves2 = movesOf(st, t.id), own2 = areasOf(st, t.id);
    if (m.tasks[t.id]?.recon) out.push(...reconRows(st, t, own2));
    out.push(...proposedRows(st, t));
    out.push(...unmetRows(st, t));
    for (const g of active(m.goals).filter((x) => moves2.includes(x.id))) out.push(...wrapped("aim", `${g.id} ${g.text}`), ...sinceStart(st, t, g), ...wrapped("", figure(g)));
    if (m.approach) {
      out.push(...wrapped("approach", `${m.approach.text} (${CONFIDENCE[m.approach.confidence]})`), ...wrapped("tests", m.approach.tests));
      for (const u of m.approach.unknown) out.push(...wrapped("unknown", u), ...wrapped("", "Not decided: do not guess; say what you assumed."));
      for (const p of m.approach.principles) out.push(...wrapped("guide", p));
    }
    own2.forEach((a, i) => {
      const d = answer(st, a), was = pickOf(st, m.built[t.id]?.[i]);
      if (!d) return;
      out.push(...wrapped("built on", `${a}: ${isTool(d) ? d.pick : "no tool needed"} (${d.id})${isTool(d) && !d.approved ? ", not approved yet" : ""}`), ...wrapped("", `why: ${d.text}`), ...d.over.flatMap((o) => wrapped("", `not ${o.name}: ${o.why}`)));
      if (was && was.pick !== d.pick && t.status !== "passed") out.push(...wrapped("", `Started on ${toolOf(was)} (${was.id}): ${isTool(d) ? `check the work against ${d.pick}` : "it needs no tool now"}`));
    });
    out.push(...decidedRows(st, t));
    for (const p of applying(st, t.id)) out.push(...wrapped("hold to", `${p.id} ${p.text}`), ...wrapped("", `check: ${p.check}`));
    return out;
  },
  /** Under a failure in a brief: the practices its verdict said were broken. */
  failed: (st, t) => t.failed.broke.flatMap((id) => wrapped("", `broke: ${id} ${S(st).practices.find((p) => p.id === id)?.text ?? ""}`)),
  /** What a failed verdict may name: the practices the task started with, and those its brief shows now. */
  heldTo: (st, id) => [...S(st).used[id] ?? [], ...applying(st, id).map((p) => p.id)],
  /** The words for work its wave holds back: `go` does not offer it, and its brief sends back to `go`. */
  waits: (st, t) => taskWaits(st, t.id)?.says ?? null,
  /** Whether the owner may be asked about a task nobody has taken: it waits for a goal that a recon did not find. */
  asks: (st, t, l) => l.type === "decision" && waitsForGoal(st, t.id),
  /** A recon in hand is told what its areas still lack, one thing at a time, counting what it has already proposed; nothing once it has it all. */
  lacks(st, t) {
    const m = S(st), id = t.id, from = `--from ${id} --who <you>`, mine2 = (rows) => [...active(rows), ...proposals(rows, id)];
    if (!m.tasks[id]?.recon) return [];
    if (!mine2(m.goals).length) return [[`${id} has found the goal`, `${GOAL} ${from}`]];
    const own2 = areasOf(st, id);
    for (const a of own2.length ? own2 : ["all"]) {
      if (a !== "all" && !m.locked && !answer(st, a) && !hasOffered(st, id, a)) return [
        [`${id} has found what ${a} is built on`, `ldgr decision "why this one, max 15 words" --pick "<tool>" --area ${a} --over "<other>: why not, max 12 words" --evidence url:<page> ${from}`],
        [`${id} has found that ${a} needs no tool`, `ldgr decision "why none is needed, max 15 words" --pick none --area ${a} --evidence file:<notes> ${from}`]
      ];
      if (!mine2(m.practices).some((p) => a === "all" || sameArea(p.area, a))) return [[`${id} has found a practice for ${a}`, `ldgr practice "a rule an agent can follow, max 15 words" --check "how someone else tests it, max 12 words" --area ${a} ${from}`]];
    }
    return [];
  },
  /** Says so when a new task or wave has nothing to aim for, hold to or be built on, before anyone starts; and what follows a pick, a yes and a proposal. */
  next(st, l) {
    const m = S(st), t = m.tasks[l.task], go2 = goOf(st);
    if (isTask(l.from) && (["aim", "practice"].includes(l.kind) || l.pick)) return `Do. It holds once a different agent passes ${l.from}. What is still missing: ${go2} --who <you>`;
    if (l.kind === "aim") return besides(st, l);
    if (l.kind === "decision" && l.approves) return afterYes(st, l, go2);
    if (l.kind === "decision" && l.pick) {
      const [a] = l.areas, on = moved(st).filter((x) => x.area === a), olds = [...new Set(on.map((x) => toolOf(x.was)))];
      const told3 = on.length ? `${olds.map((old) => `${on.filter((x) => toolOf(x.was) === old).map((x) => x.task).join(", ")} started on ${old}`).join(", ")}: their briefs say so. ` : "";
      return l.pick === "none" ? `Learn. ${a} needs no tool: on record. ${told3}Carry on: ${go2}` : `Learn. ${a} is now ${l.pick}. ${told3}It waits for the owner's yes, given in their own terminal. Carry on: ${go2}`;
    }
    if (l.kind === "decision") return l.areas || l.rule || l.lock ? null : `Learn. No brief will show ${l.decision}: it names no area. To show it, file it again with --area <area>|all --supersedes ${l.decision}`;
    if (l.kind === "start" && t?.recon) {
      const now2 = st.tasks[l.task], left2 = now2.steps.map((_, i) => i + 1).filter((i) => i > now2.step).map((i) => `ldgr step ${l.task} ${i} --who <you>`);
      return `Learn. ldgr brief ${l.task} says what to ask, where to look and how to propose. ${left2.length ? `Close each step (${left2.join(", ")}), then` : "Then"} see what is still missing: ${go2} --who <you>`;
    }
    if (l.kind === "verdict" && t?.recon && l.result === "pass") {
      const w = st.tasks[l.task].wave, own2 = areasOf(st, l.task), held2 = w ? waveWaits(st, w) : null, gap = held2?.gap ?? (w && !m.waves[w]?.begun ? { out: [] } : missing(st, own2, aimed(st, [])));
      const brought = nowHeld(st, l.task, gap);
      if (brought) return brought;
      if (held2 && held2.state !== 4) {
        if (held2.state === 5) return `Learn. What ${l.task} proposed is now held. It waits for the owner's yes to ${listed2(gap.unsaid.map(toolFor))}, given in their own terminal. Carry on: ${go2}`;
        return `Learn. ${l.task} passed. ${held2.says}${held2.state === 2 ? `, in their own terminal. Carry on: ${go2}` : `: ${held2.command ?? go2}`}`;
      }
      if (!gap.research) return `Learn. What ${l.task} proposed is now held. It waits for the owner's yes to ${listed2(gap.unsaid.map(toolFor))}, given in their own terminal. Carry on: ${go2}`;
      const on = held2 ?? way(st, gap, gap.bare.length ? gap.bare : own2, w), stays = `Learn. ${l.task} passed, but ${held2 ? `${held2.who} is still paused` : "still missing"}: ${gap.out.join(", and ")}.`;
      return on.looked ? `${stays} No second recon, ${on.looked}: ${on.command}.${nobody(on.ask)}` : `${stays} Another recon: ${on.command}${packs(gap)}`;
    }
    if (l.kind !== "wave" && (l.kind !== "task" || t.recon || !l.wave)) return null;
    const held = l.kind === "task" ? taskWaits(st, l.task) : waveWaits(st, l.wave);
    if (!held) return null;
    return held.state === 4 ? paused(held) : `Learn. ${held.says}${[2, 5].includes(held.state) ? `, in their own terminal. Carry on: ${go2}` : `: ${held.command ?? go2}`}`;
  },
  /** What the lines of `go` that file new work also carry: the goal it moves, once there is more than one to choose from. */
  filed: (st) => active(S(st).goals).length > 1 ? "--moves <goal>" : "",
  /** The moves this module adds to `go`: a wave that waits and the owner's part in the stack, then count a goal whose work has passed, set one where there is none, lock when it is time. */
  moves(st) {
    const held = waits(st), shut = held.find(([, h]) => h.state === 2), away = held.find(([, h]) => h.state === 5), tools2 = S(st).locked ? [] : unapproved(st);
    const tooled = S(st).locked ? [] : answers(st).filter(isTool), free = tooled.filter((d) => !d.approved);
    const swap = free.length ? free : tooled, one2 = swap.length === 1 ? swap[0] : null;
    const due4 = held.filter(([w, h]) => h.state === 4 && (unfinished(st, w) || owes(st, w, h)));
    const stack2 = [
      ...due4.flatMap(([, h]) => [[h.says, h.command], ...h.ask ? [[`Nobody can name one? ${h.ask[0]}`, h.ask[1]]] : []]),
      ...shut ? [[`The owner says to unlock it, so ${shut[0]} can choose what it is built on`, BY_OWNER]] : [],
      ...ownersYes(st, tools2),
      ...away ? [["The owner has not said yes yet", `nothing to type: tell the owner ${away[0]} waits for it`]] : [],
      ...swap.length ? [[
        `The owner wants another tool for ${one2 ? one2.areas[0] : `one of ${swap.map((d) => `${d.areas[0]} (${d.id})`).join(", ")}`}`,
        !free.length ? BY_OWNER : `ldgr decision "why" --pick "<tool>" --area ${one2 ? one2.areas[0] : "<area>"} --supersedes ${one2 ? one2.id : "<its decision>"} --evidence file:<notes> --who <you>`
      ]] : []
    ];
    const passed = Object.values(st.tasks).some((t) => t.status === "passed"), idle = Object.values(st.tasks).every((t) => ["passed", "dropped"].includes(t.status));
    const [bare3] = passed && idle && !S(st).locked ? unanswered(st) : [];
    if (bare3) stack2.push([`The owner says what ${bare3} is built on`, `ldgr decision "why, max 15 words" --pick "<tool or none>" --area ${bare3} --evidence file:<notes> --who <you>`]);
    if (stage(st).name === "ready to lock") return [...stack2, ["The owner says to lock it", BY_OWNER]];
    if (idle && aimless(st) && !due4.some(([, h]) => h.looked && h.gap.aimless)) return [...stack2, [passed ? "The owner can say what number shows it worked" : "What must be true, and the number that shows it", `${GOAL} --who <you>`]];
    return [...stack2, ...due(st).map((g) => [`You have counted "${g.measure}"`, `ldgr goal ${g.id} --now "<count>" --evidence test:<file> --who <you>`])];
  },
  step: (st) => {
    const g = due(st)[0], [, held] = waits(st).find(([w, h]) => h.state === 4 && owes(st, w, h)) ?? [];
    if (held) return held.says;
    return g ? `${g.id}: count ${g.measure}, target ${g.target}` : null;
  },
  unchosen: unanswered,
  weighed: (st) => rivals(st).map((d) => sideBySide(st, d)),
  /** A round of work goes toward a goal; locked, none begins. */
  toward: (st) => !S(st).locked && (active(S(st).goals).length > 0 || Object.keys(st.waves).length > 0),
  onlyLooked: (st, w) => {
    const did2 = Object.values(st.tasks).filter((t) => t.wave === w && t.status !== "dropped");
    return did2.length > 0 && did2.every((t) => S(st).tasks[t.id]?.recon);
  },
  stage,
  go: (st, ctx) => GO[ctx.level](st, ctx),
  cannotGrade: (st, t, who) => putForward(st, t.id, who),
  /** On a task: its areas, the goals it moves, the practices it started with (before it starts, those that apply now) and, for each area,
   *  the answer it was last started on, or else the one in force. */
  task(st, t) {
    const m = S(st), own2 = areasOf(st, t.id);
    return {
      areas: own2,
      moves: movesOf(st, t.id),
      practices: m.used[t.id] ?? applying(st, t.id).map((p) => p.id),
      parts: own2.map((a, i) => {
        const now2 = answer(st, a), d = pickOf(st, m.built[t.id]?.[i]) ?? now2;
        return { area: a, id: d?.id ?? null, pick: d && isTool(d) ? d.pick : null, current: d === now2 };
      })
    };
  },
  wave(st, w) {
    const own2 = touched2(st, w.id), held = waveWaits(st, w.id);
    return {
      areas: own2,
      moves: aims(st, w.id),
      practices: active(S(st).practices).filter((p) => p.area === "all" || own2.some((a) => sameArea(a, p.area))).map((p) => p.id),
      gate: held?.whole ? "waiting" : S(st).waves[w.id]?.begun || w.closed ? "started" : "ready",
      waits: held?.gap.out ?? []
    };
  },
  view: (st) => ({ goals: S(st).goals.map(({ filed, ...g }) => ({ ...g, met: g.now === null ? null : met(g.now, g.target) })), approach: S(st).approach, practices: S(st).practices, parts: parts(st), stage: stage(st), lock: S(st).locked }),
  attention(st) {
    const tools2 = st.on.some((m) => m.id === "foundation") ? [] : unapproved(st).map(toolFor);
    return [
      ...tools2.length ? [{ type: "Approve", tone: "warn", why: `The stack waits for the owner's yes: ${few3(tools2)}`, href: "#/built", id: "" }] : [],
      ...moved(st).map((x) => ({ type: "Fix", tone: "warn", why: `${x.task} was started on ${toolOf(x.was)}, and ${x.area} ${isTool(x.now) ? `is now ${x.now.pick}` : "now needs no tool"}`, href: `#/task/${x.task}`, id: x.task })),
      ...waits(st).filter(([, h]) => h.state === 4).map(([w, h]) => ({ type: "Note", tone: "info", why: h.says, href: `#/timeline/${w}`, id: w })),
      ...active(S(st).goals).filter((g) => g.now === null).map((g) => ({ type: "Note", tone: "info", why: `Goal ${g.id} has never been measured: ${g.measure}`, href: "#/goals", id: g.id }))
    ];
  }
};

// modules/knowledge.mjs
var REPEATED = 3;
var LISTED = 10;
var BRIEFED = 3;
var TYPES = { lesson: { list: "lessons", prefix: "K" }, assumption: { list: "assumptions", prefix: "A" } };
var active2 = (rows) => rows.filter((r) => !r.superseded);
function patterns(st) {
  const n = /* @__PURE__ */ new Map();
  for (const l of active2(st.mod.knowledge.lessons)) if (l.pattern) n.set(l.pattern, (n.get(l.pattern) ?? 0) + 1);
  return [...n].map(([pattern2, count2]) => ({ pattern: pattern2, count: count2 })).sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern));
}
var entry = (kind) => ({
  usage: `${kind} "one sentence"${kind === "lesson" ? " --pattern <tag>" : ""} [--scope <where>] [--supersedes ${TYPES[kind].prefix}1]`,
  flags: ["--pattern", "--scope", "--supersedes"].filter((f) => kind === "lesson" || f !== "--pattern"),
  id: new RegExp(`^${TYPES[kind].prefix}\\d+$`),
  line: ({ id, who, text: text2, flag }) => ({
    kind,
    who,
    [kind]: id,
    text: text2,
    pattern: flag.one("--pattern"),
    scope: flag.one("--scope"),
    supersedes: flag("--supersedes").length ? flag("--supersedes") : void 0
  })
});
var standing4 = (m, id) => {
  const s = m.scores[id];
  return s ? (s.passed + 1) / (s.shown + 2) : 0.5;
};
var record2 = (m, id) => {
  const s = m.scores[id];
  return s ? `${s.passed} of ${s.shown} passed first time` : "";
};
function helpedFirst(m, newest, seats) {
  const ranked = [...newest].sort((a, b) => standing4(m, b.id) - standing4(m, a.id));
  const untried = ranked.indexOf(newest.find((r) => !m.scores[r.id]));
  if (untried >= seats) ranked.splice(seats - 1, 0, ...ranked.splice(untried, 1));
  return ranked;
}
function briefed(st, t, rows) {
  const m = st.mod.knowledge;
  if (!m[rows].length) return [];
  const areas2 = areasOf(st, t.id), own2 = /* @__PURE__ */ new Map();
  const inArea = (scope) => own2.get(scope) ?? own2.set(scope, areas2.some((a) => sameArea(a, scope))).get(scope);
  const near = (r) => [t.id, t.capability, t.domain].includes(r.scope) || inArea(r.scope);
  const newest = [...active2(m[rows])].reverse();
  return [newest.filter((r) => r.scope !== "project" && near(r)), newest.filter((r) => r.scope === "project")].flatMap((group) => helpedFirst(m, group, BRIEFED)).slice(0, BRIEFED);
}
function score(st, l) {
  const m = st.mod.knowledge;
  if (l.kind === "start") m.read[l.task] = briefed(st, st.tasks[l.task], "lessons").map((r) => r.id);
  if (l.kind !== "verdict") return;
  const first2 = !m.held[l.task];
  m.held[l.task] = m.read[l.task] ?? [];
  for (const id of first2 ? m.held[l.task] : []) {
    const s = m.scores[id] ??= { shown: 0, passed: 0 };
    s.shown += 1;
    if (l.result === "pass") s.passed += 1;
  }
}
var knowledge_default = {
  id: "knowledge",
  on: { runs: ["agents"] },
  kinds: ["lesson", "assumption"],
  dayOne: ["bad-entry"],
  rules: ["no-pattern"],
  init: () => ({ lessons: [], assumptions: [], read: bare(), held: bare(), scores: bare() }),
  assignId(st, l) {
    const t = TYPES[l.kind];
    if (t && !l[l.kind]) l[l.kind] = nextId(t.prefix, st.mod.knowledge[t.list].map((r) => r.id));
  },
  check(st, l, { bad: bad2, soft }) {
    const t = TYPES[l.kind];
    if (!t) return;
    const rows = st.mod.knowledge[t.list];
    const id = l[l.kind];
    if (!new RegExp(`^${t.prefix}\\d+$`).test(id) || rows.some((r) => r.id === id)) bad2("bad-entry", `${l.kind} id "${id}" is taken or not ${t.prefix}<number>`, "leave the id out");
    for (const old of l.supersedes ?? []) if (!rows.some((r) => r.id === old)) bad2("bad-entry", `no ${l.kind} "${old}" to supersede`, `name an existing ${l.kind} id`);
    if (l.kind === "lesson" && !l.pattern) soft("no-pattern", "a lesson names the pattern it shows, so repeats can be counted", "add --pattern <short-tag>");
  },
  /** A lesson typed again while it still stands is the same lesson. */
  repeats(st, l) {
    if (l.kind !== "lesson") return null;
    const on = onRecordAs(st, l, (x) => !st.mod.knowledge.lessons.find((r) => r.id === x.lesson).superseded);
    return on ? { id: on.lesson, line: on } : null;
  },
  commit(st, l) {
    score(st, l);
    const t = TYPES[l.kind];
    if (!t) return;
    const rows = st.mod.knowledge[t.list];
    for (const r of rows) if ((l.supersedes ?? []).includes(r.id) && !r.superseded) Object.assign(r, { superseded: true, replaced_by: l[l.kind] });
    rows.push({ id: l[l.kind], ts: l.ts, text: l.text, ...l.kind === "lesson" ? { pattern: l.pattern ?? "" } : {}, scope: l.scope ?? "project", superseded: false, replaced_by: null });
  },
  verbs: {
    lesson: entry("lesson"),
    assumption: entry("assumption"),
    lessons: {
      usage: `lessons [word]    what was learned, what helped first (at most ${LISTED}); a word narrows it by pattern, scope or text`,
      run: ({ st, args }) => {
        const word = args.join(" ").toLowerCase(), m = st.mod.knowledge;
        const hits = helpedFirst(m, active2(m.lessons).filter((l) => [l.pattern, l.scope, l.text].some((x) => String(x).toLowerCase().includes(word))).reverse(), LISTED);
        for (const l of hits.slice(0, LISTED)) console.log([`${l.id}  [${l.pattern || "no pattern"}] ${l.text.slice(0, LIMITS.text)}${l.scope === "project" ? "" : ` (${l.scope})`}`, record2(m, l.id)].filter(Boolean).join(" · "));
        if (hits.length > LISTED) console.log(`and ${hits.length - LISTED} more: narrow it with a word`);
        if (!hits.length) console.log("no lesson matches");
        return 0;
      }
    }
  },
  /** A lesson or an assumption by its id. */
  named(st, id) {
    const m = st.mod.knowledge, r = [...m.lessons, ...m.assumptions].find((x) => x.id === id);
    return r ? { ...r, rows: [[r.pattern, record2(m, id)].filter(Boolean).join(" · ")].filter(Boolean) } : null;
  },
  /** A few lessons, the ones that helped first, then the newest few assumptions. */
  brief(st, t) {
    return Object.entries({ lesson: "lessons", assumed: "assumptions" }).flatMap(([label, rows]) => briefed(st, t, rows).flatMap((r) => {
      const counts = record2(st.mod.knowledge, r.id), tail = counts ? ` (${counts})` : "";
      return wrapped(label, `${r.id} ${r.text}${tail}`, LIMITS.text + tail.length);
    }));
  },
  go: (st, { level }) => {
    const top = level === "planner" ? patterns(st).slice(0, 3) : [];
    return top.length ? [`Lesson patterns: ${top.map((p) => `${p.pattern} x${p.count}`).join(", ")}`] : [];
  },
  view(st) {
    const { lessons, assumptions } = st.mod.knowledge;
    return { lessons: [...lessons].reverse(), assumptions: [...assumptions].reverse(), patterns: patterns(st) };
  },
  attention: (st) => patterns(st).filter((p) => p.count >= REPEATED).map((p) => ({ type: "Note", tone: "info", why: `The "${p.pattern}" lesson has repeated ${p.count} times: fix the cause or make it a rule`, href: "#/lessons", id: p.pattern }))
};

// modules/patterns.mjs
import { createHash as createHash3 } from "node:crypto";
import { readFileSync as readFileSync2, readdirSync as readdirSync3, realpathSync as realpathSync2, statSync } from "node:fs";
import { basename as basename2, dirname as dirname3, join as join4, sep as sep2 } from "node:path";
var KINDS2 = ["teams", "skills", "workers", "tools", "workflows"];
var NAME = /^(teams|skills|workers|tools|workflows)\/([a-z0-9][a-z0-9-]*)\.yaml$/;
var MOST_LINES = 30;
var MOST_BYTES = 8192;
var MODELS = ["light", "standard", "strong", "top"];
var SOLO = "solo";
var isMap2 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var called = (at) => typeof at.at(-1) === "number" ? `${at.at(-2).replace(/s$/, "")} ${at.at(-1) + 1}` : at.at(-1);
var must = (at, what) => [{ at, why: `wrong ${called(at)}`, fix: `${called(at)} is ${what}` }];
var is = (test, what) => (v, at) => test(v) ? [] : must(at, what);
var words2 = (most) => is((v) => typeof v === "string" && v.trim() !== "" && v.length <= most && !v.includes("\n"), `one line of words, at most ${most} characters`);
var one = (list3) => is((v) => list3.includes(v), `one of: ${list3.join(", ")}`);
var list2 = (rule, min, max) => (v, at) => Array.isArray(v) && v.length >= min && v.length <= max ? v.flatMap((x, i) => rule(x, [...at, i])) : must(at, `a list of ${min} to ${max}`);
var record3 = (what, fields, needed) => (v, at) => {
  const has2 = `${what} has: ${Object.keys(fields).join(", ")}`;
  if (!isMap2(v)) return [{ at, why: `not ${what}`, fix: has2 }];
  return [
    ...needed.filter((k) => v[k] === void 0).map((k) => ({ at, why: `${what} has no ${k}`, fix: `add ${k}:` })),
    ...Object.entries(v).flatMap(([k, x]) => Object.hasOwn(fields, k) ? fields[k](x, [...at, k]) : [{ at: [...at, k], why: `unknown field "${k}"`, fix: has2 }])
  ];
};
var sentence = words2(90);
var outcomes = list2(words2(60), 1, 4);
var role = record3("a role", {
  model: one([...MODELS, "same"]),
  effort: one(["low", "medium", "high", "same"]),
  count: is((v) => /^[1-9](-[1-9])?$/.test(String(v)), "a number, or a range such as 2-5")
}, ["model"]);
var roles = (v, at) => isMap2(v) && Object.keys(v).length >= 1 && Object.keys(v).length <= 3 ? Object.entries(v).flatMap(([name, x]) => role(x, [...at, name])) : must(at, "1 to 3 roles, each with its model");
var move = is((v) => isMap2(v) && Object.keys(v).length === 1 && typeof Object.values(v)[0] === "string", 'one "role: what it does"');
var SHAPES = {
  teams: record3("a team", { use_when: sentence, not_when: sentence, roles, flow: list2(move, 1, 8) }, ["use_when", "roles", "flow"]),
  skills: record3("a skill", { use_when: sentence, not_when: sentence, steps: outcomes, proof: sentence, tool: words2(30) }, ["use_when", "steps", "proof"]),
  workers: record3("a worker", {
    share: one(["fork", "prefix", "none"]),
    share_minutes: is((v) => Number.isInteger(v) && v >= 1 && v <= 1440, "a whole number of minutes, up to 1440"),
    models: record3("models", Object.fromEntries(MODELS.map((m) => [m, words2(40)])), MODELS)
  }, ["models"]),
  // The command is the project's own, so a tool may come with none: the core ones do.
  tools: record3("a tool", { use_when: sentence, run: words2(200) }, ["use_when"]),
  workflows: record3("a workflow", {
    use_when: sentence,
    not_when: sentence,
    tasks: list2(record3("a task", { title: words2(30), accept: words2(90), skill: words2(30), steps: outcomes }, ["title", "accept"]), 2, 6)
  }, ["use_when", "tasks"])
};
var STEP_WORDS = ["read wave", "read task", "tell task", "do task"];
var choices = (kind, all2) => [`${kind}s here: ${Object.keys(all2).sort().join(", ")}`, Object.keys(all2).sort().map((n) => `  ${n}: ${all2[n]?.use_when ?? ""}`).join("\n")];
var missing2 = (all2, name, kind, at) => name === void 0 || Object.hasOwn(all2, name) ? [] : [{ at, why: `no ${kind} "${name}"`, fix: choices(kind, all2).join("\n") }];
function followable({ roles: here, flow }) {
  const steps = flow.map((s) => Object.entries(s)[0]), read5 = /* @__PURE__ */ new Set();
  for (const [i, [who, what]] of steps.entries()) {
    if (what.startsWith("read ")) {
      read5.add(who);
      continue;
    }
    if (!read5.has(who)) return [{ at: ["flow", i], why: `${who} is to ${what.split(" ")[0]} before reading, or being shared with`, fix: `put - ${who}: read task first` }];
    if (what.startsWith("share ")) read5.add(what.slice("share ".length));
  }
  const idle = Object.keys(here).find((name) => !steps.some(([who]) => who === name));
  if (idle) return [{ at: ["roles", idle], why: `role "${idle}" has no step`, fix: `give ${idle} a step, or take the role out` }];
  return steps.at(-1)[1] === "do task" ? [] : [{ at: ["flow", steps.length - 1], why: 'the last step is not "do task"', fix: "end the flow with - <role>: do task" }];
}
function teamLinks(team) {
  const here = Object.keys(team.roles);
  const wrong = team.flow.flatMap((s, i) => {
    const [[who, what]] = Object.entries(s), at = ["flow", i];
    if (!here.includes(who)) return [{ at, why: `no role "${who}"`, fix: `roles here: ${here.join(", ")}` }];
    const shares = here.some((other) => other !== who && what === `share ${other}`);
    return STEP_WORDS.includes(what) || shares ? [] : [{ at, why: `"${what}" is not a step`, fix: "a step is: read wave, read task, share <role>, tell task, do task" }];
  });
  return wrong.length ? wrong : followable(team);
}
var LINKS = {
  teams: teamLinks,
  skills: (skill, all2) => missing2(all2.tools, skill.tool, "tool", ["tool"]),
  workflows: (flow, all2) => flow.tasks.flatMap((t, i) => missing2(all2.skills, t.skill, "skill", ["tasks", i, "skill"]))
};
function lineAt(doc, counter, at) {
  let node = doc.contents, start2 = node?.range?.[0] ?? 0;
  for (const key of at) {
    const pair = node?.items?.find((p) => p?.key && String(p.key.value) === String(key));
    node = pair ? pair.value : node?.items?.[key];
    start2 = (pair ? pair.key : node)?.range?.[0] ?? start2;
  }
  return counter.linePos(start2).line;
}
var fault = (file, line, why2, fix) => ({ file, faults: [{ line, why: why2, fix }] });
function parsed(root, file) {
  const named3 = NAME.exec(file);
  if (!named3) return fault(file, 1, "not a pattern file", `name it ${KINDS2.join("|")}/<name>.yaml, in small letters`);
  const [, kind, name] = named3, path = join4(root, file);
  const bad2 = (line, why2, fix) => ({ ...fault(file, line, why2, fix), kind, name });
  const long = () => bad2(MOST_LINES + 1, `over ${MOST_LINES} lines`, "cut it: a pattern is read in ten seconds");
  if (statSync(path).size > MOST_BYTES) return long();
  const bytes = readFileSync2(path), text2 = bytes.toString("utf8");
  if (text2.trimEnd().split("\n").length > MOST_LINES) return long();
  const unreadable2 = (line) => bad2(line, "not readable YAML", "correct the YAML on that line, or the one before it");
  try {
    const counter = new browser_default.LineCounter(), doc = browser_default.parseDocument(text2, { lineCounter: counter, prettyErrors: false, logLevel: "error" });
    if (doc.errors.length) return unreadable2(counter.linePos(doc.errors[0].pos[0]).line);
    const said2 = doc.toJS(), data = kind === "tools" && isMap2(said2) && Object.hasOwn(core().tools, name) ? { ...core().tools[name], ...said2 } : said2;
    const at = (f) => ({ ...f, line: lineAt(doc, counter, f.at) });
    const print2 = createHash3("sha256").update(bytes).digest("hex").slice(0, 12);
    return { file, kind, name, data, print: print2, at, faults: SHAPES[kind](data, []).map(at) };
  } catch {
    return unreadable2(1);
  }
}
function found(root) {
  let names2;
  try {
    names2 = readdirSync3(root, { recursive: true });
  } catch {
    return [];
  }
  return names2.map((n) => String(n).replaceAll("\\", "/")).filter((n) => !isLitter(`patterns/${n}`) && statSync(join4(root, n), { throwIfNoEntry: false })?.isFile()).sort();
}
var byKind2 = () => Object.fromEntries(KINDS2.map((k) => [k, bare()]));
var shipped;
function core() {
  if (!shipped) {
    shipped = byKind2();
    for (const [file, text2] of carried("patterns")) {
      const [, kind, name] = NAME.exec(file);
      shipped[kind][name] = browser_default.parse(text2);
    }
  }
  return shipped;
}
function pluggedFiles(dir) {
  const inside2 = join4(realpathSync2(dirname3(dir)), basename2(dir)) + sep2;
  const here = (path) => realpathSync2(path).startsWith(inside2);
  return KINDS2.flatMap((kind) => {
    let files;
    try {
      files = here(join4(dir, kind)) ? readdirSync3(join4(dir, kind)).sort().map((n) => `${kind}/${n}`) : [];
    } catch {
      return [];
    }
    return files.filter((file) => {
      try {
        return NAME.test(file) && statSync(join4(dir, file)).isFile() && here(join4(dir, file));
      } catch {
        return false;
      }
    });
  });
}
var prints = /* @__PURE__ */ new WeakMap();
function plugins(dir, contract2) {
  const good = byKind2(), there3 = byKind2();
  for (const kind of KINDS2) Object.assign(there3[kind], core()[kind], contract2?.patterns?.[kind]);
  const all2 = pluggedFiles(dir).flatMap((file) => {
    try {
      const f = parsed(dir, file);
      return f.faults.length ? [] : [f];
    } catch {
      return [];
    }
  });
  for (const kind of ["tools", "workers", "teams", "skills", "workflows"]) {
    for (const f of all2.filter((x) => x.kind === kind)) {
      if (LINKS[kind]?.(f.data, there3).length) continue;
      good[kind][f.name] = there3[kind][f.name] = f.data;
      prints.set(f.data, f.print);
    }
  }
  return good;
}
var plugged = (st, kind) => st.plugins?.patterns?.[kind] ?? {};
var released2 = (st, kind) => st.contract?.patterns?.[kind] ?? {};
function pattern(st, kind, name) {
  if (Object.hasOwn(plugged(st, kind), name)) {
    const is2 = plugged(st, kind)[name];
    return { is: is2, from: "yours", print: prints.get(is2) };
  }
  if (Object.hasOwn(released2(st, kind), name)) return { is: released2(st, kind)[name], from: "yours", version: st.contract.version };
  return Object.hasOwn(core()[kind], name) ? { is: core()[kind][name], from: "core" } : null;
}
var names = (st, kind) => [...new Set([plugged(st, kind), released2(st, kind), core()[kind]].flatMap((x) => Object.keys(x)))];
function read(dir) {
  const root = join4(dir, "patterns"), all2 = found(root).map((file) => parsed(root, file)), there3 = byKind2(), good = byKind2();
  for (const kind of KINDS2) Object.assign(there3[kind], core()[kind]);
  for (const f of all2) if (f.kind) there3[f.kind][f.name] = f.data;
  for (const f of all2) if (!f.faults.length) f.faults = (LINKS[f.kind]?.(f.data, there3) ?? []).map(f.at);
  for (const f of all2) if (!f.faults.length) good[f.kind][f.name] = f.data;
  return { files: all2.length, good, problems: all2.flatMap((f) => f.faults.map((x) => `patterns/${f.file} line ${x.line}: ${x.why}
  fix: ${x.fix}`)) };
}
var skillsOf = (st, t) => [...new Set([st.waves[t.wave]?.skills, t.skills].flatMap((x) => Array.isArray(x) ? x : []))];
var skillsHere = (st, list3) => list3.map((name) => ({ name, is: pattern(st, "skills", name)?.is })).filter((s) => s.is);
function fill(st, l) {
  if (l.kind !== "task" || l.imported) return;
  const used = skillsHere(st, [l.skills ?? []].flat()).map((s) => s.is);
  if (used.length && !l.steps?.length) l.steps = [...used[0].steps];
  const tool = used.find((s) => s.tool)?.tool, run = tool && pattern(st, "tools", tool)?.is.run;
  if (run && !l.rerun && st.on.some((m) => m.id === "recheck")) l.rerun = run;
}
function workflowTasks(st, line) {
  const steps = pattern(st, "workflows", line.workflow)?.is.tasks;
  if (!steps) return null;
  const made = [];
  for (const [i, step] of steps.entries()) {
    const id = i === 0 && line.task ? line.task : nextId("T", [...Object.keys(st.tasks), ...made.map((x) => x.task)]);
    const title = [step.title, line.title].filter(Boolean).join(": ");
    made.push({
      ...line,
      task: id,
      title,
      text: title,
      acceptance: [step.accept, ...i === steps.length - 1 ? line.acceptance : []],
      steps: step.steps ?? line.steps,
      skills: step.skill ? [step.skill] : line.skills,
      needs: i ? [made[i - 1].task] : line.needs
    });
  }
  const first2 = { ...made[0], task: line.task };
  fill(st, first2);
  return repeatOf(st, first2) ? [first2] : made;
}
function count(records3, name, result) {
  const r = records3[name] ??= { judged: 0, first: 0 };
  r.judged += 1;
  if (result === "pass") r.first += 1;
}
var score2 = (r) => r ? `${r.first} of ${r.judged} passed first time` : "";
var after = (r) => r ? `: ${score2(r)}` : "";
function commit2(st, l) {
  const m = st.mod.patterns, t = st.tasks[l.task];
  if (l.kind === "start") m.team[l.task] = typeof l.team === "string" ? l.team : SOLO;
  if (l.kind !== "verdict" || !t || m.graded[l.task]) return;
  m.graded[l.task] = true;
  for (const skill of skillsOf(st, t)) count(m.skills, skill, l.result);
  count(m.teams, m.team[l.task] ?? SOLO, l.result);
}
function took(st, team, tasks) {
  const uses = (t) => added(st.uses.filter((u) => u.task === t.id), "work"), teamOf = (t) => st.mod.patterns.team[t.id] ?? SOLO;
  const counted3 = tasks.filter((t) => {
    const { used, unknown } = uses(t);
    return used && !unknown.length;
  });
  if (!counted3.length) return null;
  const waves = [...new Set(counted3.map((t) => t.wave).filter(Boolean))];
  const read5 = new Map(waves.map((w) => [w, Object.values(st.tasks).every((t) => t.wave !== w || t.status === "dropped" || teamOf(t) === team && counted3.includes(t)) ? added(st.uses.filter((u) => u.wave === w), "shared").used : null]));
  const all2 = together([...counted3.map((t) => uses(t).used), ...[...read5.values()].filter(Boolean)]), out = waves.filter((w) => !read5.get(w));
  const cached = all2.counts && all2.tokens ? `, ${Math.round(100 * all2.counts.cached / all2.tokens)}% cached` : "";
  return `${team} ${many(Math.round(all2.tokens / counted3.length))}${cached} (${counted3.length} of ${tasks.length} counted${out.length ? `, lead's read of ${out.length > 3 ? `${out.length} waves` : out.join(", ")} left out` : ""})`;
}
function tookRow(st) {
  const passed = Object.values(st.tasks).filter((t) => t.status === "passed"), teamOf = (t) => st.mod.patterns.team[t.id] ?? SOLO;
  if (passed.every((t) => teamOf(t) === SOLO) && !st.contract?.patterns && !KINDS2.some((k) => Object.keys(plugged(st, k)).length)) return [];
  const teams = [...new Set(passed.map(teamOf))].sort((a, b) => (a === SOLO) - (b === SOLO) || a.localeCompare(b));
  const rows = teams.map((team) => took(st, team, passed.filter((t) => teamOf(t) === team))).filter(Boolean);
  return rows.length ? [`Tokens for a passed task: ${rows.join("; ")}`] : [];
}
function nameless(st, kind, name) {
  const [here, each] = choices(kind, Object.fromEntries(names(st, `${kind}s`).map((n) => [n, pattern(st, `${kind}s`, n).is])));
  return [`no ${kind} "${name}"; ${here}`, `name one of them, or leave --${kind} out
${each.replace(/^/gm, "     ")}`];
}
var known = (st, kind, name) => pattern(st, `${kind}s`, name) !== null;
function staffed(st, { model, effort, count: number3 }) {
  const workers = names(st, "workers");
  const models = workers.map((worker) => {
    const m = pattern(st, "workers", worker).is.models[model];
    return workers.length > 1 ? `${m} on ${worker}` : m;
  });
  const which = model === "same" ? "same model" : models.join(", ");
  return [which, effort && `${effort} effort`, number3 && `${number3} of them`].filter(Boolean).join(", ");
}
var SHARED = { fork: (who) => `start ${who} as forks of this session`, prefix: (who) => `give ${who} the same opening, word for word` };
function share(st, who) {
  const w = pattern(st, "workers", names(st, "workers")[0])?.is, how = SHARED[w?.share];
  if (!how) return `tell ${who} what you read`;
  return `${how(who)}${w.share_minutes ? `, within ${w.share_minutes} min` : ""}`;
}
var CALLS = {
  "read wave": (t) => [`ldgr go ${t.wave ?? "all"}`],
  "read task": (t) => [`ldgr brief ${t.id}`],
  "tell task": (t) => [`ldgr note ${t.id} "what you found" --who <you>`],
  // The finish follows only where a start does.
  "do task": (t, team, st, who, own2) => {
    const take3 = takeUp(st, t, who, ` --team ${team}`, own2 ? void 0 : "<you>");
    if (!take3) return [`nothing to do: ${t.id} is ${t.status}`];
    return /ldgr start /.test(take3) ? [take3, `ldgr done ${t.id} --who <you> --evidence test:<file>`] : [take3];
  }
};
function theirs(t, role2, what, reader2) {
  const name = normWho(reader2), word = normWho(role2);
  if (name.startsWith(word) && !new RegExp("^\\p{L}", "u").test(name.slice(word.length))) return true;
  return what === "do task" && ["in_progress", "blocked"].includes(t.status) && name === normWho(t.who);
}
function teamRows(st, t, name, reader2) {
  const found2 = pattern(st, "teams", name);
  if (!found2) throw new Violation("unknown-team", ...nameless(st, "team", name));
  const team = found2.is, records3 = st.mod.patterns.teams, base = records3[SOLO];
  const solo = name !== SOLO && records3[name] && base ? ` (${SOLO} ${base.first} of ${base.judged})` : "";
  const whose = [found2.from, found2.version].filter(Boolean).join(", ");
  const wide = Math.max(...Object.keys(team.roles).map((r) => r.length));
  const rows = [
    `team     ${name} (${whose})${after(records3[name])}${solo}`,
    ...Object.entries(team.roles).map(([who, r]) => `         ${who.padEnd(wide)}  ${staffed(st, r)}`)
  ];
  team.flow.forEach((s, i) => {
    const [[role2, what]] = Object.entries(s);
    const own2 = theirs(t, role2, what, reader2);
    const calls = CALLS[what]?.(t, name, st, reader2, own2) ?? [share(st, what.slice("share ".length))];
    const signed = own2 ? calls : calls.map((c) => c.replace(/\b(ldgr (?:start|done|note) .*?--who )<you>/, `$1<${role2}>`));
    rows.push(...signed.map((c, n) => `         ${n ? "  " : `${i + 1}.`} ${(n ? "" : role2).padEnd(wide)}  ${c}`));
  });
  return rows;
}
function teamStart(st, l, bad2) {
  if (!known(st, "team", l.team)) bad2("unknown-team", ...nameless(st, "team", l.team));
  const t = st.tasks[l.task], had = st.mod.patterns.team[l.task] ?? SOLO;
  if (t?.status === "in_progress" && normWho(l.who) === normWho(t.who) && l.team !== had) bad2("already-started", `${l.task} is already started, with the team ${had}`, `go on with it: ldgr brief ${l.task} --who ${shellWord(l.who)}`);
}
function check2(st, l, { bad: bad2, replay: replay2 }) {
  if (replay2 || l.imported) return;
  if (l.kind === "start" && l.team !== void 0) teamStart(st, l, bad2);
  if (l.kind === "task" && l.workflow !== void 0 && !known(st, "workflow", l.workflow)) bad2("unknown-workflow", ...nameless(st, "workflow", l.workflow));
  if (!["task", "wave"].includes(l.kind)) return;
  const own2 = (s) => [...Object.values(st.tasks), ...Object.values(st.waves)].some((x) => x.skills.includes(s)), odd = [l.skills ?? []].flat().find((s) => !known(st, "skill", s) && !own2(s));
  if (odd !== void 0) bad2("unknown-skill", ...nameless(st, "skill", odd));
}
var teamAsked = (flag) => flag.one("--team");
var patterns_default = {
  id: "patterns",
  core: true,
  reads: (dir) => {
    const r = read(dir);
    return r.files ? r.good : null;
  },
  problems: (dir) => read(dir).problems,
  plugins,
  dayOne: ["already-started", "unknown-team", "unknown-workflow", "unknown-skill"],
  /** A start typed again says the same only with the same team, or with none. */
  sameStart: (st, l) => l.team === void 0 || l.team === st.mod.patterns.team[l.task],
  init: () => ({ team: bare(), graded: bare(), skills: bare(), teams: bare() }),
  check: check2,
  commit: commit2,
  fill,
  extend: {
    task: {
      flags: ["--workflow"],
      usage: "[--workflow name]",
      line: ({ flag }) => {
        const workflow = flag.one("--workflow");
        return workflow === void 0 ? {} : { workflow };
      },
      lines: ({ st }, line) => workflowTasks(st, line)
    },
    start: {
      flags: ["--team"],
      usage: "[--team name]",
      // Whose the team is goes with the name, with the version it is from, or for a plugin, which has none, the print of its file: so the
      // line itself tells what was used after a file changes.
      line: ({ flag, st }) => {
        const team = teamAsked(flag);
        if (team === void 0) return {};
        const { from, version, print: print2 } = pattern(st, "teams", team) ?? {};
        return { team, from, print: print2, contract: from === "core" ? st.contract?.version : version, ...from === "core" ? { ldgr: VERSION } : {} };
      }
    },
    brief: { flags: ["--team"], line: ({ flag }) => ({ team: teamAsked(flag) }) }
  },
  brief(st, t, { team } = {}, who) {
    const skills = skillsHere(st, skillsOf(st, t)).map((s) => s.is);
    const proofs = skills.flatMap((s) => wrapped("proof", s.proof));
    const empty2 = skills.map((s) => s.tool).filter((tool) => tool && !pattern(st, "tools", tool)?.is.run);
    const fills = [...new Set(empty2)].flatMap((tool) => wrapped("check", `${tool} has no command. ldgr draft; in patterns/tools/${tool}.yaml write run: <command that prints one line of JSON, 0 when right>; the owner releases${st.on.some((m) => m.id === "recheck") ? "" : "; ldgr module on recheck"}; new tasks run it`));
    return [...proofs, ...fills, ...team === void 0 ? [] : teamRows(st, t, team, who)];
  },
  /** In a project with a plugins folder, brief says of each skill whose it is. */
  whose(st, name) {
    const found2 = st.plugins && pattern(st, "skills", name);
    return found2 ? ` (${found2.from})` : "";
  },
  listed(st, id) {
    return skillsHere(st, skillsOf(st, st.tasks[id])).map(({ name }) => ` · ${name}${after(st.mod.patterns.skills[name])}`).join("");
  },
  go: (st, { level }) => level === "lead" ? tookRow(st) : [],
  view: () => ({})
};

// modules/recheck.mjs
import { spawn } from "node:child_process";
var CLAIM_MAX = 4e3;
var OUTPUT_MAX = 1024 * 1024;
var TIMEOUT_MAX_S = 2147483;
var INSIDE = "LDGR_IN_RERUN";
var SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };
var refuse2 = (message, fix) => {
  throw new Violation("rerun", message, fix);
};
var outside = (verb) => {
  if (process.env[INSIDE]) refuse2(`${verb} was called from inside a rerun command`, "a rerun command only looks and prints; report work done from the session");
};
function words3(command) {
  const out = [];
  let cur = null, quote = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && c === "\\" && '"\\'.includes(command[i + 1] ?? "")) cur += command[++i];
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      cur ??= "";
    } else if (c === "\\" && i + 1 < command.length) cur = (cur ?? "") + command[++i];
    else if (/\s/.test(c)) {
      if (cur !== null) out.push(cur);
      cur = null;
    } else cur = (cur ?? "") + c;
  }
  if (quote) refuse2(`the command has an unclosed quote: ${command}`, "close the quote");
  if (cur !== null) out.push(cur);
  return out;
}
function parts2(command) {
  const args = words3(command);
  const env = {};
  while (args.length && /^[A-Za-z_]\w*=/.test(args[0])) {
    const a = args.shift();
    env[a.slice(0, a.indexOf("="))] = a.slice(a.indexOf("=") + 1);
  }
  if (!args[0] || args.some((a) => a.includes("\0"))) refuse2("the rerun command names no program", "give a command that prints one JSON line");
  return { args, env };
}
var canonical = (v) => Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v;
function runRerun(command, { cwd, timeoutMs = 3e5 }) {
  const { args, env } = parts2(command);
  const fix = "fix the command: exit 0 and print exactly one line holding a JSON object (send other output to stderr)";
  return new Promise((done, fail) => {
    const group = process.platform !== "win32";
    let child;
    try {
      child = spawn(args[0], args.slice(1), { cwd, env: { ...process.env, ...env, [INSIDE]: "1" }, stdio: ["ignore", "pipe", "pipe"], detached: group });
    } catch (e) {
      fail(new Violation("rerun", `'${command}' could not run: ${e.message}`, fix));
      return;
    }
    let out = "", err = "", size3 = 0, over = false, settled5 = false;
    const kill = () => {
      if (!child.pid) return;
      try {
        if (group) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
      }
    };
    const signalled = (name) => {
      kill();
      process.exit(128 + SIGNALS[name]);
    };
    for (const name of Object.keys(SIGNALS)) process.on(name, signalled);
    process.on("exit", kill);
    const finish2 = (error, value) => {
      if (settled5) return;
      settled5 = true;
      clearTimeout(timer);
      kill();
      for (const name of Object.keys(SIGNALS)) process.removeListener(name, signalled);
      process.removeListener("exit", kill);
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
      if (error) fail(new Violation("rerun", error, fix));
      else done(value);
    };
    const judge2 = (code, signal) => {
      if (over) return finish2(`'${command}' printed more than ${OUTPUT_MAX} bytes`);
      if (code !== 0) return finish2(`'${command}' ${signal ? `was stopped by ${signal}` : `exited ${code}`}${err.trim() ? `: ${err.trim().split("\n").at(-1).slice(0, 200)}` : ""}`);
      const lines = out.split("\n").filter((l) => l.trim());
      if (lines.length !== 1) return finish2(`'${command}' printed ${lines.length} lines; it must print exactly one JSON line`);
      let value = null;
      try {
        value = JSON.parse(lines[0]);
      } catch {
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) return finish2(`'${command}' printed a line that is not a JSON object`);
      const claim = JSON.stringify(canonical(value));
      if (claim.length > CLAIM_MAX) return finish2(`'${command}' printed ${claim.length} characters, limit ${CLAIM_MAX}`);
      return finish2(null, claim);
    };
    const timer = setTimeout(() => finish2(`'${command}' did not finish within ${timeoutMs / 1e3} s and was stopped`), timeoutMs);
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (d) => {
      size3 += Buffer.byteLength(d);
      if (size3 > OUTPUT_MAX) {
        over = true;
        out = "";
        kill();
      } else out += d;
    });
    child.stderr?.on("data", (d) => {
      err = (err + d).slice(-4e3);
    });
    child.on("error", (e) => finish2(`'${command}' could not run: ${e.message}`));
    child.on("close", judge2);
    child.on("exit", (code, signal) => setTimeout(() => judge2(code, signal), 1e3).unref());
  });
}
var timeoutOf = (config) => Math.min(Number(config.rerun_timeout_s) > 0 ? Number(config.rerun_timeout_s) : 300, TIMEOUT_MAX_S) * 1e3;
async function verifyAll({ project, st, config, who, append: append2 }) {
  outside("verify-all");
  const { commands: commands3, claims } = st.mod.recheck;
  const ids = Object.keys(claims).filter((id) => commands3[id] && st.tasks[id] && st.tasks[id].status !== "dropped");
  const changed2 = [];
  for (const id of ids) {
    try {
      const now2 = await runRerun(commands3[id], { cwd: project.root, timeoutMs: timeoutOf(config) });
      if (now2 !== claims[id]) {
        changed2.push(id);
        console.log(`changed: ${id}
  claimed ${claims[id]}
  now     ${now2}`);
      }
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      changed2.push(id);
      console.log(`changed: ${id}
  ${e.message}`);
    }
  }
  const matched = ids.length - changed2.length;
  const r = append2(project, { kind: "recheck", who, total: ids.length, matched, changed: changed2, text: `verify-all: ${matched} of ${ids.length} claims hold` });
  if (!r.ok) {
    console.log(`refused: ${r.why}`);
    return 1;
  }
  console.log(JSON.stringify({ total: ids.length, matched, changed: changed2 }));
  return changed2.length ? 1 : 0;
}
var changed = (st) => {
  const { last, doneAt } = st.mod.recheck;
  return last ? last.changed.filter((id) => (doneAt[id] ?? 0) < last.n) : [];
};
var recheck_default = {
  id: "recheck",
  on: { recheck: ["yes"] },
  kinds: ["recheck"],
  dayOne: ["bad-rerun", "no-claim", "bad-recheck"],
  init: () => ({ commands: bare(), claims: bare(), doneAt: bare(), last: null }),
  check(st, l, { bad: bad2, replay: replay2 }) {
    if (l.rerun !== void 0 && (typeof l.rerun !== "string" || !l.rerun.trim())) bad2("bad-rerun", "rerun is a command", 'add --rerun "<command printing one JSON line>"');
    if (l.rerun !== void 0 && !replay2) parts2(l.rerun);
    if (l.kind === "done" && !replay2 && !l.imported && st.mod.recheck.commands[l.task] && typeof l.claim !== "string") {
      bad2("no-claim", `${l.task} has a rerun command and this done carries no claim`, `report it with ldgr done ${l.task} --who <you> --evidence test:<file>, which runs the command`);
    }
    if (l.kind === "recheck" && !(Number.isInteger(l.total) && Number.isInteger(l.matched) && Array.isArray(l.changed))) bad2("bad-recheck", "a recheck line holds total, matched and changed", "run ldgr verify-all");
  },
  commit(st, l) {
    const m = st.mod.recheck;
    if (l.kind === "task" && l.rerun) m.commands[l.task] = l.rerun;
    if (l.kind === "done" && typeof l.claim === "string") {
      m.claims[l.task] = l.claim;
      m.doneAt[l.task] = st.n;
    }
    if (l.kind === "recheck") m.last = { total: l.total, matched: l.matched, changed: l.changed, checked: l.ts, n: st.n };
  },
  extend: {
    task: {
      flags: ["--rerun"],
      usage: '[--rerun "<command printing one JSON line>"]',
      line: ({ flag }) => ({ rerun: flag.one("--rerun") })
    },
    done: {
      // Runs before the line is written, outside the lock: only when the line would otherwise be accepted.
      async prepare({ project, st, config, id, ev }) {
        outside("done");
        const command = st.mod.recheck.commands[id];
        if (!command || st.tasks[id]?.status !== "in_progress" || !ev.length) return {};
        return { claim: await runRerun(command, { cwd: project.root, timeoutMs: timeoutOf(config) }) };
      }
    }
  },
  verbs: {
    "verify-all": { usage: "verify-all    run every rerun command again and list the claims that changed", run: verifyAll }
  },
  task: (st, t) => ({ rerun: st.mod.recheck.commands[t.id] ?? null, claim: st.mod.recheck.claims[t.id] ?? null, claim_changed: changed(st).includes(t.id) }),
  brief: (st, t) => st.mod.recheck.commands[t.id] ? [`rerun    ${st.mod.recheck.commands[t.id]}`] : [],
  view(st) {
    const l = st.mod.recheck.last;
    return { total: l?.total ?? 0, matched: l?.matched ?? 0, changed: l?.changed ?? [], checked: l?.checked ?? null, says: "Finished tasks whose own check still gives the same answer." };
  },
  attention(st) {
    return changed(st).map((id) => ({ type: "Fix", tone: "stop", why: `${id}: its claim no longer holds (last verify-all)`, href: `#/task/${id}`, id, stands: "claim" }));
  }
};

// modules/reports.mjs
import { createHash as createHash4 } from "node:crypto";
import { isAbsolute as isAbsolute2, relative, resolve as resolve4, sep as sep3 } from "node:path";

// adapters/claude-code.mjs
import { existsSync as existsSync3, readFileSync as readFileSync3, readdirSync as readdirSync4 } from "node:fs";
import { dirname as dirname4, isAbsolute, join as join5 } from "node:path";
var KINDS3 = { PreToolUse: "before", PostToolUse: "after", PostToolUseFailure: "failed", SubagentStop: "helper-ended", Stop: "idle", SessionEnd: "ended" };
var text = (x) => typeof x === "string" && x ? x : null;
var CHANGES = /* @__PURE__ */ new Map([["Edit", "file_path"], ["Write", "file_path"], ["NotebookEdit", "notebook_path"]]);
function changedFile(kind, input) {
  const field = kind === "after" ? CHANGES.get(input.tool_name) : void 0;
  const path = field ? text(input.tool_input?.[field]) : null;
  return path && isAbsolute(path) ? path : null;
}
function read2(file, into) {
  for (const line of readFileSync3(file, "utf8").split("\n")) {
    if (!line.includes('"usage"')) continue;
    try {
      const { message: m } = JSON.parse(line);
      if (m?.id && m.usage) into.set(m.id, m);
    } catch {
    }
  }
}
var KINDS_OF_TOKEN = { fresh: "input_tokens", written: "cache_creation_input_tokens", cached: "cache_read_input_tokens", output: "output_tokens" };
function byKind3(all2) {
  const fields = Object.entries(KINDS_OF_TOKEN);
  if (!all2.every(({ usage: u }) => fields.every(([, f]) => Number.isInteger(u[f])))) return null;
  return Object.fromEntries(fields.map(([kind, f]) => [kind, all2.reduce((n, { usage: u }) => n + u[f], 0)]));
}
var claude_code_default = {
  id: "claude-code",
  /** The longest one command of Claude Code may take. */
  callMs: 6e5,
  hooks: () => [{ event: "PreToolUse", matcher: "Bash" }, ...["PostToolUse", "PostToolUseFailure", "SubagentStop", "Stop", "SessionEnd"].map((event) => ({ event }))],
  read(input, env = {}) {
    const kind = KINDS3[input?.hook_event_name], session = text(input?.session_id);
    if (!kind || !session || input.is_interrupt) return null;
    const pid = Number(env.CLAUDE_PID), out = input.tool_response;
    return {
      kind,
      event: input.hook_event_name,
      session,
      helper: text(input.agent_id),
      pid: Number.isInteger(pid) && pid > 1 ? pid : null,
      command: text(input.tool_input?.command) ?? `${input.tool_name ?? ""} ${JSON.stringify(input.tool_input ?? null)}`,
      failed: kind === "failed" ? String(input.error ?? "").split("\n")[0] : null,
      output: text(out) ?? text(out?.stdout) ?? "",
      changed: changedFile(kind, input)
    };
  },
  /**
   * Turns, tokens, their four kinds and model so far: a helper's own transcript, or the session's with those of its helpers that are not told apart
   * (`skip`). The transcript's format is the program's own and may change, so anything unreadable is null, which reads as unknown.
   */
  usage(input, { helper = null, skip = [] } = {}) {
    try {
      const helpers = join5(dirname4(input.transcript_path), input.session_id, "subagents"), of = (id) => join5(helpers, `agent-${id}.jsonl`);
      const files = helper ? [of(helper)] : [input.transcript_path, ...existsSync3(helpers) ? readdirSync4(helpers).filter((f) => f.endsWith(".jsonl") && !skip.some((id) => f === `agent-${id}.jsonl`)).map((f) => join5(helpers, f)) : []];
      const messages = /* @__PURE__ */ new Map();
      for (const f of files) read2(f, messages);
      const all2 = [...messages.values()];
      const tokens = all2.reduce((n, { usage: u }) => n + (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), 0);
      const prices2 = new Set(all2.map(({ usage: u }) => u.service_tier === "batch" ? "batch" : ["standard", "priority"].includes(u.service_tier) ? "realtime" : null));
      return { turns: all2.length, tokens, counts: byKind3(all2), model: all2.map((m) => m.model).filter((m) => m && !m.startsWith("<")).at(-1) ?? null, price: prices2.size === 1 ? [...prices2][0] : null };
    } catch {
      return null;
    }
  },
  /** `say` is put where the agent reads it; `timeoutMs` gives a command about to run the time it needs, and decides no permission. */
  reply(event, { say: say2, timeoutMs, input }) {
    if (say2) return { hookSpecificOutput: { hookEventName: event, additionalContext: say2 } };
    if (timeoutMs) return { hookSpecificOutput: { hookEventName: event, updatedInput: { ...input.tool_input, timeout: timeoutMs } } };
    return null;
  }
};

// modules/reports.mjs
var FILE = "now.json";
var SURE = ["high", "medium", "low"];
var SURE_ASKED = `<${SURE.join("|")}>`;
var ADAPTERS = { "claude-code": claude_code_default };
var STATE = { working: "TASK_STATE_WORKING", input: "TASK_STATE_INPUT_REQUIRED", completed: "TASK_STATE_COMPLETED", failed: "TASK_STATE_FAILED", canceled: "TASK_STATE_CANCELED" };
var OVER = /* @__PURE__ */ new Set([STATE.completed, STATE.failed, STATE.canceled]);
var KEEP_MS = 864e5;
var SESSION_MS = 30 * KEEP_MS;
var READY_MS = 6e5;
var WAITS = /ldgr(?:\.mjs)?["']?\s+block\b[\s\S]*\s--wait(?=\s|$)/;
var SPOKEN = ["start", "step", "block", "reply", "done", "verdict", "drop", "note", "handoff"];
var LEAVING = ["note", "handoff"];
var number2 = (from, name) => setting(from, `reports.${name}`);
var alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};
var same2 = (a, b) => normWho(a) === normWho(b);
var forOwner = (type) => type === "decision";
var namesOwner = (st, who) => ["owner", st.owner?.who].some((name) => name && same2(name, who));
var unsigned2 = (st, t, answer2) => answer2.signed ? "" : answerMark(st, t.blockType);
var minutes = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 6e4);
var since = (at, now2) => Math.max(0, minutes(at, now2));
var print = (s) => createHash4("sha256").update(String(s)).digest("hex").slice(0, 16);
function typed2(command) {
  return String(command).split(/[;&|\n()]+/).flatMap((part2) => {
    const words4 = part2.trim().split(/\s+/).map((w) => w.replace(/["']/g, ""));
    const at = words4.findIndex((w) => /(^|\/)ldgr(\.mjs)?$/.test(w));
    if (at < 0 || !words4.slice(0, at).every((w) => /^((\S*\/)?(node|env|time|timeout|nohup)|\d+[smhd]?|[A-Za-z_]\w*=.*)$/.test(w))) return [];
    const rest = words4.slice(at + 1), plain2 = rest.filter((w, i) => w !== "ldgr" && !w.startsWith("-") && !(rest[i - 1]?.startsWith("--") && !rest[i - 1].includes("=")));
    return [plain2];
  });
}
function parse2(text2) {
  try {
    const { agents } = JSON.parse(text2);
    return Object.fromEntries(Object.entries(agents ?? {}).filter(([, e]) => e?.metadata?.ldgr?.task && e.status?.timestamp));
  } catch {
    return {};
  }
}
function sessionsIn(text2) {
  try {
    return JSON.parse(text2).sessions ?? {};
  } catch {
    return {};
  }
}
function write(agents, text2, sessions = sessionsIn(text2)) {
  const kept3 = Object.entries(sessions).filter(([, s]) => Date.now() - Date.parse(s.at) < SESSION_MS);
  return `${JSON.stringify({ v: 1, agents, ...kept3.length ? { sessions: Object.fromEntries(kept3) } : {} })}
`;
}
var facts = (e) => e.metadata.ldgr;
var mine = (agents, task, who) => Object.values(agents).find((e) => facts(e).task === task && same2(facts(e).who, who));
function mark(e, state, said2, at) {
  const text2 = said2 ?? e.status.message.parts[0].text;
  e.status = { state: STATE[state] ?? state, message: { messageId: `${e.id}:${Date.parse(at)}`, taskId: e.id, role: "ROLE_AGENT", parts: [{ text: text2 }] }, timestamp: at };
}
function entry2(who, task, st, at) {
  const t = st.tasks[task];
  const e = { id: `${task}:${who}`, contextId: who, status: { message: { parts: [{ text: "" }] } }, metadata: { ldgr: {
    who,
    task,
    step: t?.step ?? 0,
    steps: t?.steps.length ?? 0,
    started: at,
    stepAt: at,
    every: number2(st, "every_calls"),
    checkin: number2(st, "checkin_minutes"),
    types: blockTypes(st),
    card: t?.touches.length ? t.touches : void 0
  } } };
  mark(e, "working", `started ${task}`, at);
  return e;
}
function note(agents, st, l, at) {
  if (LEAVING.includes(l.kind)) {
    for (const e2 of Object.values(agents)) if (same2(facts(e2).who, l.who) && (!l.task || facts(e2).task === l.task)) {
      facts(e2).left = true;
      mark(e2, e2.status.state, null, at);
    }
    return;
  }
  const t = st.tasks[l.task];
  if (!t) return;
  if (l.kind === "verdict" || l.kind === "drop") {
    for (const e2 of Object.values(agents)) if (facts(e2).task === l.task) mark(e2, l.kind === "drop" ? "canceled" : l.result === "pass" ? "completed" : "failed", l.kind === "drop" ? "dropped" : `graded: ${l.result}`, at);
    return;
  }
  const who = l.kind === "reply" ? t.who : l.who;
  if (!who) return;
  const key = Object.keys(agents).find((k) => same2(k, who)) ?? who;
  if (l.kind === "start") {
    for (const [k, e2] of Object.entries(agents)) if (k !== key && facts(e2).task === l.task) delete agents[k];
    const was = agents[key] && facts(agents[key]).task === l.task ? facts(agents[key]) : null;
    agents[key] = entry2(key, l.task, st, at);
    if (was?.session) facts(agents[key]).before = { session: was.session, base: was.base, toolCalls: was.toolCalls, callsAt: was.toolCalls, outside: was.outside, turns: was.turns, tokens: was.tokens, counts: was.counts, model: was.model };
    return;
  }
  if (l.kind === "reply") {
    if (mine(agents, l.task, who)) mark(mine(agents, l.task, who), "input", `answered by ${l.who}`, at);
    return;
  }
  if (!agents[key] || facts(agents[key]).task !== l.task) agents[key] = entry2(key, l.task, st, at);
  const e = agents[key], m = facts(e);
  delete m.ended;
  delete m.left;
  if (l.kind === "step") {
    Object.assign(m, { step: l.step, stepAt: at, sure: l.sure, fails: [] });
    delete m.checked;
    mark(e, l.sure === "low" ? "input" : "working", `step ${l.step} of ${m.steps}${l.sure ? `, sure ${l.sure}` : ""}`, at);
  } else if (l.kind === "block") mark(e, "input", l.text, at);
  else {
    m.done = true;
    mark(e, "working", "done, waits for a grade", at);
  }
}
function countFromHere(agents, l) {
  if (![...LEAVING, "block"].includes(l.kind)) return;
  for (const m of Object.values(agents).map(facts)) if (same2(m.who, l.who) && (!l.task || m.task === l.task)) m.callsAt = m.toolCalls ?? 0;
}
function prune(agents, at) {
  for (const [k, e] of Object.entries(agents)) if (OVER.has(e.status.state) || Date.parse(at) - Date.parse(e.status.timestamp) > KEEP_MS) delete agents[k];
}
var ask2 = (id, types, who) => `ldgr block ${id} "the exact question, max 15 words" --wait --who ${shellWord(who)} --type <${types.join("|")}>`;
var SLOTS = ["your answer", "the answer, max 15 words"];
var answerWith = (id) => `ldgr answer ${id} "${SLOTS[1]}" --who <you>`;
var ownerTypes = (id) => `${RUN} answer ${id} "${SLOTS[0]}" --who owner`;
var stepWith = (m) => `ldgr step ${m.task} ${m.step + 1} --sure ${SURE_ASKED} --who ${shellWord(m.who)}`;
var checkIn = (m, late2, types) => `no step of ${m.task} has finished for ${late2} minutes.${m.step < m.steps ? ` When step ${m.step + 1} is finished, say how sure you are: ${stepWith(m)}.` : ""} If the plan is not working, ask one question and wait: ${ask2(m.task, types, m.who)}`;
var usedOf = ({ tokens, counts }) => ({ tokens, counts: counts ?? null });
var newSession = () => ({ taken: NOTHING, helpers: [], from: {}, said: {} });
function countAsked(ev, commands3) {
  const of = (verb) => commands3.filter(([v]) => v === verb).map(([, id]) => id);
  return { read: ev.kind === "after" && of("brief").length > 0, grades: ev.kind === "before" ? of("verdict") : [], cost: ev.kind === "before" && of("cost").length > 0 };
}
var anyAsked = (wants) => wants.read || wants.grades.length > 0 || wants.cost;
function helpersOf(session, kept3, seen, reader2) {
  const working = Object.values(seen).map(facts).filter((m) => m.session === session && m.helper).map((m) => m.helper);
  return [.../* @__PURE__ */ new Set([...kept3?.helpers ?? [], ...reader2 ? [reader2] : [], ...working])];
}
function keepCount(sessions, { ev, helper, wants, agents, usage: usage2, all: all2 }) {
  const key = helper ?? "", s = sessions[ev.session] ??= newSession(), at = (/* @__PURE__ */ new Date()).toISOString();
  s.at = at;
  if (helper && !s.helpers.includes(helper)) s.helpers.push(helper);
  const used = wants.read || wants.grades.length ? usage2(helper) : null;
  if (wants.read) s.from[key] = used ? usedOf(used) : helper ? NOTHING : void 0;
  if (used && s.from[key]) for (const id of wants.grades) s.said[`verdict ${id}`] = { ...less(used, s.from[key]), model: used.model, price: used.price, key, now: usedOf(used), at };
  if (!wants.cost || !all2) return;
  const inHand2 = Object.values(agents).map(facts).filter((m) => m.session === ev.session && m.base && !m.done).flatMap((m) => {
    const u = usage2(m.helper ?? null);
    return u ? [less(u, m.base)] : [];
  });
  s.said.cost = { ...less(all2, inHand2.reduce(plus, s.taken)), at };
}
var countFor = (sessions, name) => Object.values(sessions).filter((s) => Date.now() - Date.parse(s.said[name]?.at) < READY_MS).sort((a, b) => b.said[name].at.localeCompare(a.said[name].at))[0];
function record4(sessions, agents, { session, key, used, now: now2 }) {
  const s = sessions[session], past = (from) => plus(from, within(used, less(now2, from)));
  s.taken = plus(s.taken, used);
  if (s.from[key]) s.from[key] = past(s.from[key]);
  for (const m of Object.values(agents).map(facts)) if (m.session === session && (m.helper ?? "") === key && m.base && !m.done) Object.assign(m.base, past(m.base));
}
var isFigure = (m) => Number.isInteger(m?.tokens);
function taken(sessions, agents, l) {
  if (l.kind === "done") {
    const e = mine(agents, l.task, l.who), m = e && facts(e);
    if (sessions[m?.session] && m.base && isFigure(m)) record4(sessions, agents, { session: m.session, key: m.helper ?? "", used: usedOf(m), now: plus(m.base, usedOf(m)) });
    return;
  }
  const name = l.kind === "cost" ? "cost" : `verdict ${l.task}`, s = ["cost", "verdict"].includes(l.kind) && countFor(sessions, name), said2 = s && s.said[name];
  if (!said2) return;
  delete s.said[name];
  if (l.kind === "cost" && l.tokens !== said2.tokens) return;
  if (!said2.now) {
    s.taken = plus(s.taken, usedOf(said2));
    return;
  }
  record4(sessions, agents, { session: Object.keys(sessions).find((k) => sessions[k] === s), key: said2.key, used: usedOf(said2), now: said2.now });
  s.from[said2.key] = said2.now;
}
function asFields(st, said2, flag) {
  if (!said2) return {};
  const typed4 = flag.one("--tokens") !== void 0;
  const fields = { tokens: said2.tokens || void 0, counts: said2.tokens && !typed4 ? kindsOf(said2.counts, said2.tokens) : void 0, model: said2.model?.slice(0, LIMITS.model), price: prices(st).includes(said2.price) ? said2.price : void 0 };
  return Object.fromEntries(Object.entries(fields).filter(([k, v]) => v && flag.one(`--${k}`) === void 0));
}
var fromRoot = (root, path) => relative(root, resolve4(root, path)).split(sep3).join("/");
var onCard = (root, card, file) => card.some((name) => {
  const named3 = fromRoot(root, name);
  return !named3 || covers(named3, file);
});
var nameOf = (path) => path.split("/").at(-1);
function cardsTest(root, card, file) {
  const tested = nameOf(file).replace(/^test[_-]|[._-](test|spec|check)(?=\.[^.]+$)/, "");
  return tested !== nameOf(file) && card.some((name) => nameOf(fromRoot(root, name)) === tested);
}
var ELSEWHERE = /^(\.\.(\/|$)|\.(ledger|ldgr)\/|\.claude\/worktrees\/)/;
function sawChange(m, path, root) {
  if (!path || !m.card || m.card.some((name) => /[*?]|\{.*\}/.test(name))) return;
  const file = fromRoot(root, path);
  if (ELSEWHERE.test(file) || isAbsolute2(file) || onCard(root, m.card, file) || cardsTest(root, m.card, file)) return;
  m.outside = [.../* @__PURE__ */ new Set([file.slice(0, 60), ...m.outside ?? []])].slice(0, 3);
}
function keepSeen(m, ev, root) {
  if (ev.facts) m.facts = Object.fromEntries(Object.entries({ ...m.facts, ...ev.facts }).slice(0, 8).map(([k, v]) => [k.slice(0, 30), String(v).slice(0, 60)]));
  sawChange(m, ev.changed, root);
}
function started(commands3, output) {
  const asked = commands3.filter(([verb]) => verb === "start").map(([, task]) => task);
  return [...String(output ?? "").matchAll(/^(?:([TB]\d+) start recorded|already recorded as ([TB]\d+))/gm)].map((x) => x[1] ?? x[2]).filter((task) => asked.includes(task));
}
var due2 = (ev, m) => ["idle", "ended", "helper-ended"].includes(ev.kind) || ["after", "failed"].includes(ev.kind) && ((m.toolCalls ?? 0) + 1) % (m.every ?? SETTINGS["reports.every_calls"].core) === 0;
function countNow(adapter, input, { helpers, now: now2, whole: whole2 }) {
  const counted3 = /* @__PURE__ */ new Map();
  const usage2 = (of) => {
    const k = of ?? "";
    if (!counted3.has(k)) counted3.set(k, adapter.usage(input, { helper: of, skip: helpers }));
    return counted3.get(k);
  };
  for (const of of now2) usage2(of);
  return { counted: counted3, usage: usage2, all: whole2 ? adapter.usage(input, { helper: null, skip: [] }) : null };
}
function hear(tools2, adapter, input, env) {
  const ev = adapter.read(input, env);
  if (!ev) return null;
  const at = (/* @__PURE__ */ new Date()).toISOString(), helper = ev.helper ?? null;
  const wait = ev.kind === "before" && WAITS.test(ev.command) ? Math.min(adapter.callMs ?? Infinity, (number2(tools2.rules(), "wait_seconds") + 60) * 1e3) : null;
  const seen = parse2(tools2.kept(FILE));
  const commands3 = typed2(ev.command), starts = ev.kind === "after" ? started(commands3, ev.output) : [];
  const bound = (e) => facts(e).session === ev.session && (ev.kind === "ended" || (facts(e).helper ?? null) === helper);
  const wants = countAsked(ev, commands3), counting = starts.length > 0 || anyAsked(wants);
  const helpers = helpersOf(ev.session, sessionsIn(tools2.kept(FILE))[ev.session], seen, wants.read && helper);
  if (!counting && !Object.values(seen).some(bound)) return adapter.reply(ev.event, { timeoutMs: wait, input });
  const finishing = ev.kind === "before" ? commands3.filter(([verb]) => verb === "done").map(([, task]) => task) : [];
  const now2 = Object.values(seen).filter(bound).map(facts).filter((m) => starts.length || due2(ev, m) || finishing.includes(m.task)).map((m) => m.helper ?? null);
  const { counted: counted3, usage: usage2, all: all2 } = countNow(adapter, input, { helpers, now: counting ? [helper, ...now2] : now2, whole: wants.cost });
  let say2 = null;
  tools2.keep(FILE, (text2) => {
    const agents = parse2(text2), sessions = sessionsIn(text2);
    if (counting) keepCount(sessions, { ev, helper, wants, agents, usage: usage2, all: all2 });
    for (const task of starts) {
      const e = Object.values(agents).find((x) => facts(x).task === task && !facts(x).session);
      if (!e) continue;
      const m = facts(e), was = m.before?.session === ev.session ? m.before : null, used = usage2(helper);
      delete m.before;
      Object.assign(
        m,
        was ?? { base: used ? { turns: used.turns, ...usedOf(used) } : helper ? { turns: 0, ...NOTHING } : null, model: used?.model ?? void 0 },
        { session: ev.session, helper: helper ?? void 0, pid: ev.pid ?? void 0, program: adapter.id, bound: at }
      );
      e.contextId = ev.session;
    }
    const held = Object.values(agents).filter(bound).sort((a, b) => String(facts(b).bound).localeCompare(String(facts(a).bound)));
    for (const e of ["ended", "helper-ended"].includes(ev.kind) ? held : held.filter((x, i) => i === 0 || finishing.includes(facts(x).task))) {
      const m = facts(e);
      if (ev.pid) m.pid = ev.pid;
      m.busy = ev.kind === "before" ? true : void 0;
      if (["before", "after", "failed"].includes(ev.kind)) {
        delete m.ended;
        if (!commands3.length) delete m.left;
      }
      if (ev.kind === "ended" || ev.kind === "helper-ended") m.ended = at;
      if ((ev.kind === "after" || ev.kind === "failed") && !starts.includes(m.task)) m.toolCalls = (m.toolCalls ?? 0) + 1;
      const used = counted3.get(m.helper ?? "");
      if (used && m.base) {
        Object.assign(m, { turns: Math.max(0, used.turns - m.base.turns), ...less(used, m.base), model: used.model ?? m.model, price: used.price ?? void 0 });
      }
      keepSeen(m, ev, tools2.root);
      const working = e.status.state === STATE.working && !m.done;
      if (ev.kind === "after") m.fails = m.fails?.filter((f) => f.of !== print(ev.command));
      if (ev.kind === "failed") {
        const of = print(ev.command), how = print(ev.failed), before = m.fails?.find((f) => f.of === of && f.how === how);
        if (before && !before.said && working) say2 = `LDGR: the same command has failed twice on ${m.task}. If the plan is not working, ask one question and wait: ${ask2(m.task, m.types, m.who)}`;
        if (before) before.said = true;
        else m.fails = [...m.fails ?? [], { of, how }].slice(-10);
      }
      if (ev.kind === "after" && working) {
        const late2 = minutes(m.stepAt, at);
        if (late2 >= m.checkin && !(m.checked && minutes(m.checked, at) < m.checkin)) {
          m.checked = at;
          say2 = `LDGR: ${checkIn(m, late2, m.types)}`;
        }
      }
      mark(e, e.status.state, null, at);
    }
    return write(agents, text2, sessions);
  });
  return adapter.reply(ev.event, { say: say2, timeoutMs: wait, input });
}
var gone = (m) => Boolean(m.ended || m.pid && !alive(m.pid));
var inHand = (m, quiet, limit) => gone(m) ? m.left ? "left" : "ended" : quiet >= limit ? "silent" : m.sure === "low" ? "unsure" : "working";
function agentsNow(st, now2 = (/* @__PURE__ */ new Date()).toISOString()) {
  const quiet = number2(st, "silent_minutes");
  return Object.values(parse2(st.files?.[FILE])).flatMap((e) => {
    const m = facts(e), t = st.tasks[m.task];
    if (!t || !["in_progress", "blocked", "completed"].includes(t.status) || t.status === "in_progress" && !same2(t.who, m.who)) return [];
    const silent = since(e.status.timestamp, now2), q = st.mod.reports.asked[t.id];
    const state = t.status === "blocked" ? q?.answer ? "answered" : "asking" : t.status === "completed" ? "done" : inHand(m, silent, quiet);
    if (state === "left" || state === "done" && silent >= quiet) return [];
    return [{
      who: m.who,
      task: m.task,
      state,
      silent,
      busy: Boolean(m.busy),
      step: t.step,
      steps: t.steps.length,
      sure: m.sure ?? null,
      stepAt: m.stepAt,
      question: state === "asking" ? t.blockedBy : null,
      answer: state === "answered" ? { ...q.answer, ...unsigned2(st, t, q.answer) ? { signed: false } : {} } : null,
      program: m.program ?? null,
      started: m.started,
      heard: e.status.timestamp,
      toolCalls: m.toolCalls ?? null,
      turns: m.turns ?? null,
      tokens: m.tokens ?? null,
      model: m.model ?? null,
      facts: m.facts ?? {}
    }];
  });
}
function holderRuns(st, t) {
  const e = mine(parse2(st.files?.[FILE]), t.id, t.who), m = e && facts(e);
  if (!m) return void 0;
  if (gone(m)) return false;
  return m.pid ? true : void 0;
}
function tell(tasks, l, n) {
  const task = tasks.get(l.task) ?? { by: /* @__PURE__ */ new Map() }, who = normWho(l.who), own2 = task.by.get(who) ?? {};
  tasks.set(l.task, task);
  task.by.set(who, own2);
  own2.last = { l, n };
  if (l.kind === "note") own2.note = l.text;
  if (l.kind === "step" || l.kind === "start") own2.sure = l.sure;
  if (l.kind === "block") task.asked = l.ts;
  if (l.kind === "done") task.done = l;
}
var records = /* @__PURE__ */ new WeakMap();
function onRecord(st) {
  const kept3 = records.get(st.lines);
  if (kept3?.of === st.lines.size) return kept3;
  const tasks = /* @__PURE__ */ new Map(), handoffs = /* @__PURE__ */ new Map();
  let n = 0;
  for (const l of st.lines.values()) {
    n += 1;
    if (l.kind === "warning") continue;
    if (l.task) tell(tasks, l, n);
    else if (l.kind === "handoff") handoffs.set(normWho(l.who), { l, n });
  }
  const record5 = { of: st.lines.size, tasks, handoffs };
  records.set(st.lines, record5);
  return record5;
}
function hand(record5, t, e, now2) {
  const own2 = record5.tasks.get(t.id)?.by.get(normWho(t.who)), over = record5.handoffs.get(normWho(t.who));
  const last = over && over.n > (own2?.last.n ?? 0) ? over : own2?.last;
  const unsaid = since(last?.l.ts ?? t.lastTs, now2);
  return {
    t,
    m: e ? facts(e) : { sure: own2?.sure },
    last: last?.l,
    note: own2?.note ?? null,
    unsaid,
    // A tool call that was heard is a word too.
    quiet: e ? Math.min(unsaid, since(e.status.timestamp, now2)) : unsaid
  };
}
function hands(st, record5, now2) {
  const heard2 = new Map(Object.values(parse2(st.files?.[FILE])).filter((e) => same2(facts(e).who, st.tasks[facts(e).task]?.who)).map((e) => [facts(e).task, e]));
  return new Map(Object.values(st.tasks).filter((t) => t.status === "in_progress").map((t) => [t.id, hand(record5, t, heard2.get(t.id), now2)]));
}
function seenBy(m) {
  if (!m.program) return {};
  return { calls: (m.toolCalls ?? 0) - (m.callsAt ?? 0), ...m.card ? { outside: m.outside ?? [] } : {} };
}
function running(st, { now: now2 }) {
  const limit = number2(st, "silent_minutes");
  return [...hands(st, onRecord(st), now2).values()].map(({ t, m, note: note2, quiet }) => ({
    task: t.id,
    title: t.title,
    who: t.who,
    state: inHand(m, quiet, limit),
    step: t.step,
    steps: t.steps.length,
    sure: m.sure ?? null,
    quiet,
    busy: Boolean(m.busy),
    program: m.program ?? null,
    note: note2,
    ...seenBy(m)
  }));
}
var wasLine = (l) => l?.kind === "step" ? `step ${l.step}` : l?.kind === "block" ? "question" : l?.kind ?? "start";
function unsaidOf({ t, m, last, unsaid }, limit) {
  if (LEAVING.includes(last?.kind)) return [];
  return [{ kind: "unsaid", task: t.id, title: t.title, who: t.who, quiet: unsaid, after: wasLine(last), late: unsaid >= limit || gone(m) && !m.left }];
}
function asksOf(st, record5, t, now2) {
  const q = st.mod.reports.asked[t.id];
  if (q?.answer) return [];
  return [{
    kind: "asks",
    task: t.id,
    title: t.title,
    who: q?.who ?? t.who,
    quiet: since(record5.tasks.get(t.id)?.asked ?? t.lastTs, now2),
    type: t.blockType,
    question: t.blockedBy,
    owner: !AGENTS_CLEAR.includes(t.blockType)
  }];
}
function ungradedOf(record5, t, now2) {
  const done = record5.tasks.get(t.id)?.done;
  return [{ kind: "ungraded", task: t.id, title: t.title, who: done?.who ?? t.who, quiet: since(done?.ts ?? t.lastTs, now2) }];
}
function loose(st, { now: now2 }) {
  const record5 = onRecord(st), held = hands(st, record5, now2), limit = number2(st, "silent_minutes");
  return Object.values(st.tasks).flatMap((t) => {
    if (t.status === "in_progress") return unsaidOf(held.get(t.id), limit);
    if (t.status === "blocked") return asksOf(st, record5, t, now2);
    return t.status === "completed" ? ungradedOf(record5, t, now2) : [];
  });
}
async function waitFor(tools2, { id, who }) {
  const from = Date.now(), name = shellWord(who);
  console.log(forOwner(tools2.load().st.tasks[id]?.blockType) ? `${id} waits for the owner, who types: ${ownerTypes(id)}` : `waiting for an answer. Whoever knows it types: ${answerWith(id)}`);
  const limit = number2(tools2.rules(), "wait_seconds") * 1e3;
  const pid = () => {
    const e = mine(parse2(tools2.kept(FILE)), id, who);
    return e && facts(e).pid;
  };
  const asker = pid() && alive(pid()) ? pid() : null;
  for (let beat = from; ; await new Promise((r) => setTimeout(r, 1e3))) {
    const { st, chain } = tools2.load();
    if (chain.ok) {
      const t = st.tasks[id], q = st.mod.reports.asked[id];
      if (q?.answer) {
        console.log(`answered by ${q.answer.who}${unsigned2(st, t, q.answer)}: ${q.answer.text}
next: Do. Go on with it: ${takeUp(st, t, who)}`);
        return 0;
      }
      if (t.status !== "blocked") {
        console.log(`${id} is no longer waiting for an answer
next: Learn. ${goOf(st)}`);
        return 0;
      }
    }
    if (asker && !alive(asker)) {
      console.log("the program that asked has ended: the question is saved");
      return 0;
    }
    if (Date.now() - from >= limit) {
      console.log(`no answer yet: the question is saved
next: Learn. Take other work: ${chain.ok ? goOf(st) : "ldgr go"}
      To wait again: ldgr block ${id} --wait --who ${name}`);
      return 0;
    }
    if (Date.now() - beat >= 3e4) {
      beat = Date.now();
      tools2.keep(FILE, (text2) => {
        const agents = parse2(text2), e = mine(agents, id, who);
        if (!e) return null;
        mark(e, e.status.state, null, (/* @__PURE__ */ new Date()).toISOString());
        return write(agents, text2);
      });
    }
  }
}
function checkStart2(st, l, bad2) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (l.imported || l.whenAnswered || t?.status !== "blocked" || !q || q.answer) return;
  bad2("unanswered", `${t.id} waits for ${forOwner(t.blockType) ? "the owner" : "an answer"}`, `take other work: ${goOf(st)}`);
}
function checkOverrule(st, l, q, bad2) {
  const had = `${l.task} is already answered by ${q.answer.who}`;
  if (!st.owner) bad2("bad-answer", `${had}, and with no owner key nobody can overrule it`, `the owner sets one, once, in their own terminal: ${RUN} key`);
  if (!namesOwner(st, l.who)) bad2("bad-answer", had, `whoever asked goes on: ${takeUp(st, st.tasks[l.task], q.who)}`);
}
function whichAnswer(st, l) {
  const waits2 = Object.keys(st.mod.reports.asked).filter((id) => st.tasks[id]?.status === "blocked" && !st.mod.reports.asked[id].answer);
  if (!waits2.length) return null;
  const typed4 = l.task ?? /^[tb]\d+\b/i.exec(l.text)?.[0];
  const meant2 = typed4 ? waits2.find((id) => id === typed4.toUpperCase()) : waits2.length === 1 && waits2[0];
  const line = ((meant2 ? [meant2] : waits2).every((id) => forOwner(st.tasks[id].blockType)) ? ownerTypes : answerWith)(meant2 || "<id>");
  if (meant2) return `name the task whose question you answer: ${line}`;
  const those = waits2.length > 1 ? `${waits2.slice(0, -1).join(", ")} and ${waits2.at(-1)} wait` : `${waits2[0]} waits`;
  return `${those}; name the one you answer: ${line}`;
}
function checkReply(st, l, bad2) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (!t) bad2("unknown-task", l.task ? `no task "${l.task}"` : "no task was named", whichAnswer(st, l) ?? 'name the task whose question you answer: ldgr answer T1 "..."');
  if (t.status !== "blocked" || !q) bad2("bad-answer", `${t.id} is not waiting for an answer`, whichAnswer(st, l) ?? "ldgr go says what is");
  if (q.answer) checkOverrule(st, l, q, bad2);
  if (SLOTS.some((s) => same2(s, l.text))) bad2("bad-answer", `"${l.text}" only shows where the answer goes`, `put your own answer in its place: ldgr answer ${t.id} "..." --who ${shellWord(l.who)}`);
  if (normWho(l.who) === "agent") bad2("bad-answer", "an answer says who gave it", `ldgr answer ${t.id} "..." --who <your name>`);
  if (same2(l.who, q.who)) bad2("bad-answer", `${q.who} asked it, so the answer comes from someone else`, `ldgr answer ${t.id} "..." --who <whoever answers>`);
}
function afterAsking(st, { task: id, type, who }) {
  const [waits2, answers2] = forOwner(type) ? [`${id} waits for the owner. `, `The owner types: ${ownerTypes(id)}`] : ["", `Whoever knows the answer types: ${answerWith(id)}`];
  return `Learn. ${waits2}Take other work: ${goOf(st)}
      ${answers2}
      Or wait here for it: ldgr block ${id} --wait --who ${shellWord(who)}`;
}
var reports_default = {
  id: "reports",
  on: { runs: ["agents"] },
  kinds: ["reply"],
  dayOne: ["bad-answer", "bad-sure"],
  files: [FILE],
  // Each program's settings get that program's own hooks.
  agentHooks: (program) => Object.hasOwn(ADAPTERS, program) ? ADAPTERS[program].hooks().map((h) => ({ ...h, run: `report ${program}` })) : [],
  init: () => ({ asked: bare() }),
  check(st, l, { bad: bad2, replay: replay2 }) {
    if (replay2) return;
    if (l.kind === "step" && l.sure !== void 0 && !SURE.includes(l.sure)) bad2("bad-sure", `"${l.sure}" is not how sure you are`, `use one of: ${SURE.join(", ")}`);
    if (l.kind === "start") checkStart2(st, l, bad2);
    if (l.kind === "reply") checkReply(st, l, bad2);
  },
  // An answer in place of another is the owner's: no agent's word takes the place of one already given.
  needsOwner(st, l) {
    const had = l.kind === "reply" && st.mod.reports.asked[l.task]?.answer;
    return had ? `replace the answer of ${had.who} on ${l.task}` : null;
  },
  commit(st, l) {
    const { asked } = st.mod.reports;
    if (l.kind === "block") asked[l.task] = { who: l.who, answer: null };
    else if (l.kind === "reply" && asked[l.task]) asked[l.task].answer = { who: l.who, text: l.text, ts: l.ts, ...l.sig ? { signed: true } : {} };
    else if (["start", "done", "verdict", "drop"].includes(l.kind)) delete asked[l.task];
  },
  answered: (st, t) => t.status === "blocked" ? st.mod.reports.asked[t.id]?.answer ?? null : null,
  extend: {
    step: { flags: ["--sure"], usage: `[--sure ${SURE_ASKED}]`, line: ({ id, text: text2, flag }) => {
      const sure = flag.one("--sure");
      return sure === void 0 ? {} : { sure, text: `${id} step ${text2}, sure ${sure}` };
    } },
    // What the agent's program counted since the task was taken goes on its finish. What was typed wins, and nothing counted is left unsaid.
    done: { prepare({ st, id, who, flag }) {
      const e = mine(parse2(st.files?.[FILE]), id, who);
      return asFields(st, e && facts(e), flag);
    } },
    // What a grader used since it read the card, or since its last grade.
    verdict: { prepare({ st, id, flag }) {
      return asFields(st, countFor(sessionsIn(st.files?.[FILE]), `verdict ${id}`)?.said[`verdict ${id}`], flag);
    } },
    // A wave's cost with no money: what its lead's session used that no task and no grade has. Beside money typed, nothing is filled in.
    cost: { prepare({ st, flag }) {
      const typed4 = flag.one("--usd") !== void 0 || flag.one("--tokens") !== void 0 || flag.one("--wave") === void 0;
      return typed4 ? {} : asFields(st, countFor(sessionsIn(st.files?.[FILE]), "cost")?.said.cost, flag);
    } },
    block: {
      flags: ["--wait"],
      boolean: ["--wait"],
      usage: "[--wait]",
      // Asked already, by the same agent: only wait. Another question is refused, never dropped.
      already(st, { id, who, text: text2 }) {
        if (st.tasks[id]?.status !== "blocked" || !same2(st.mod.reports.asked[id]?.who, who)) return false;
        const first2 = st.tasks[id].blockedBy;
        if (text2 && text2 !== first2) bad("bad-transition", `${id} already waits on "${first2}": one question at a time`, `wait for that one: ldgr block ${id} --wait --who ${shellWord(who)}`);
        return true;
      },
      then: (flag) => flag.one("--wait") ? waitFor : null
    }
  },
  verbs: {
    answer: {
      usage: 'answer <id> "the answer"    answer the question a blocked task waits on',
      id: /^[TB]\d+$/,
      says: "answer",
      // One line wherever it is read: a break in it could pass for the tool's own next line.
      line: ({ id, who, text: text2 }) => ({ kind: "reply", who, task: id, text: text2.replace(/\s+/g, " ").trim() })
    }
  },
  // Typed by an agent program's hooks, never by a person or an agent: in no help, and it ends quietly whatever happens.
  hooked: {
    report({ tools: tools2, args, input, env }) {
      const adapter = Object.hasOwn(ADAPTERS, args[0]) ? ADAPTERS[args[0]] : null;
      const reply = adapter && hear(tools2, adapter, JSON.parse(input()), env);
      if (reply) process.stdout.write(JSON.stringify(reply));
    }
  },
  written(tools2, st, lines) {
    const told3 = lines.filter((l) => l.kind === "cost" || SPOKEN.includes(l.kind) && (l.task || l.kind === "handoff"));
    if (!told3.length) return;
    tools2.keep(FILE, (text2) => {
      const agents = parse2(text2), sessions = sessionsIn(text2), at = (/* @__PURE__ */ new Date()).toISOString();
      prune(agents, at);
      for (const l of told3) {
        if (l.kind !== "cost") {
          note(agents, st, l, at);
          countFromHere(agents, l);
        }
        taken(sessions, agents, l);
      }
      return write(agents, text2, sessions);
    }, { waitMs: 1e4 });
  },
  stepped: () => ` --sure ${SURE_ASKED}`,
  next(st, line) {
    const id = line.task;
    if (line.kind === "step" && line.sure === "low") return `Do. You are not sure, so ask one question and wait: ${ask2(id, blockTypes(st), line.who)}`;
    if (line.kind === "block") return afterAsking(st, line);
    const q = line.kind === "reply" && st.mod.reports.asked[id];
    return q ? `Do. ${q.who} goes on: ${takeUp(st, st.tasks[id], q.who)}` : null;
  },
  // Shown where a question waits, to anyone but the one who asked it.
  // A decision is the owner's to make, so an agent with a name is not offered it.
  moves(st, who) {
    const open2 = (x) => x.status === "blocked" && st.mod.reports.asked[x.id] && !st.mod.reports.asked[x.id].answer;
    const theirs2 = (x) => who && (same2(st.mod.reports.asked[x.id].who, who) || forOwner(x.blockType) && !same2(who, "owner"));
    const t = Object.values(st.tasks).find((x) => open2(x) && !theirs2(x));
    return t ? [[`You can answer the question on ${t.id}`, answerWith(t.id)]] : [];
  },
  brief(st, t) {
    if (t.status !== "blocked" || !st.mod.reports.asked[t.id]) return [];
    const { answer: answer2 } = st.mod.reports.asked[t.id];
    if (answer2) return wrapped("answer", `by ${answer2.who}${unsigned2(st, t, answer2)}: ${answer2.text}`);
    return forOwner(t.blockType) ? [...wrapped("answer", `none yet: ${t.id} waits for the owner`), `         ${ownerTypes(t.id)}`] : wrapped("answer", `none yet: ${answerWith(t.id)}`);
  },
  task: (st, t) => {
    const a = t.status === "blocked" && st.mod.reports.asked[t.id]?.answer;
    return a ? { detail: `answered by ${a.who}${unsigned2(st, t, a)}: ${a.text}` } : {};
  },
  /** Said by go beside a question that waits, so that whoever reads it can pass it to the owner as it is. */
  toAnswer: (st, id) => st.tasks[id]?.status === "blocked" && st.mod.reports.asked[id] && !st.mod.reports.asked[id].answer ? `the owner answers: ${ownerTypes(id)}` : null,
  // What no hook can say to a program without them: its own agent, long without a step, is told in `go`.
  go(st, { now: now2, who }) {
    const own2 = who && agentsNow(st, now2).find((a) => same2(a.who, who) && ["working", "unsure"].includes(a.state));
    const late2 = own2 ? minutes(own2.stepAt, now2) : 0;
    return own2 && late2 >= number2(st, "checkin_minutes") ? ["Check in", `  - ${checkIn(own2, late2, blockTypes(st))}`] : [];
  },
  attention(st, { now: now2 }) {
    const agents = agentsNow(st, now2);
    const waiting2 = Object.values(st.tasks).filter((t) => t.status === "blocked" && st.mod.reports.asked[t.id]?.answer && !agents.some((a) => a.task === t.id)).map((t) => ({ type: "Note", tone: "info", why: `${t.id} is ${ANSWERED}: ${st.mod.reports.asked[t.id].who} goes on with it (answered by ${st.mod.reports.asked[t.id].answer.who}${unsigned2(st, t, st.mod.reports.asked[t.id].answer)})`, href: `#/task/${t.id}`, id: t.id }));
    return [...waiting2, ...agents.flatMap((a) => a.state === "silent" ? [{ type: "Late", tone: "warn", why: `${a.task} is silent: no word from ${a.who} for ${a.silent} minutes${a.busy ? ", in a command" : ""}`, href: `#/task/${a.task}`, id: a.task, stands: "quiet" }] : a.state === "ended" ? [{ type: "Fix", tone: "warn", why: `${a.task} ended without a report from ${a.who}`, href: `#/task/${a.task}`, id: a.task, stands: "quiet" }] : [])];
  },
  view: (st, { now: now2 }) => ({ agents: agentsNow(st, now2) }),
  alive: holderRuns,
  running,
  loose
};

// modules/runs.mjs
var FAR = 100 * 365 * 864e5;
var STATES = ["running", "done", "failed", "stopped"];
var ended = (r) => r.state !== "running";
var late = (r, now2) => !ended(r) && r.est_end != null && Date.parse(r.est_end) < Date.parse(now2);
var all = (st) => Object.values(st.mod.runs.runs);
var justFailed = (r, now2) => r.state === "failed" && Date.parse(now2) - Date.parse(r.ended) < 864e5;
function eta(x) {
  if (x === void 0) return void 0;
  const rel = /^\+(\d+)([mhd])$/.exec(x);
  if (rel) {
    const after2 = Number(rel[1]) * { m: 6e4, h: 36e5, d: 864e5 }[rel[2]];
    return after2 <= FAR ? new Date(Date.now() + after2).toISOString() : x;
  }
  return Number.isNaN(Date.parse(x)) ? x : new Date(x).toISOString();
}
var runs_default = {
  id: "runs",
  on: { runs: ["jobs", "paid-models"] },
  kinds: ["run"],
  dayOne: ["bad-run"],
  init: () => ({ runs: bare() }),
  busy(st) {
    const live = all(st).filter((r) => !ended(r));
    return live.length ? [`${live.length} ${live.length === 1 ? "run is" : "runs are"} still running (${live.map((r) => r.id).join(", ")})`, `record how it ended first: ldgr run ${live[0].id} --state done`] : null;
  },
  assignId(st, l) {
    if (l.kind === "run" && !l.run) l.run = nextId("R", Object.keys(st.mod.runs.runs));
  },
  check(st, l, { bad: bad2 }) {
    if (l.kind !== "run") return;
    const known2 = st.mod.runs.runs[l.run];
    if (typeof l.run !== "string" || !/^\S{1,60}$/.test(l.run)) bad2("bad-run", "a run id is one word of at most 60 characters", "give an id without spaces, or leave it out");
    if (!STATES.includes(l.state)) bad2("bad-run", `run state "${l.state}"`, `use one of: ${STATES.join(", ")}`);
    if (known2 && ended(known2)) bad2("bad-run", `run ${l.run} already ended (${known2.state})`, "record a new run with a new id");
    if (!known2 && (typeof l.what !== "string" || !l.what.trim())) bad2("bad-run", "a new run says what runs", 'add --what "..."');
    if (l.est_end !== void 0 && Number.isNaN(Date.parse(l.est_end))) bad2("bad-run", `"${l.est_end}" is not a time`, "use --eta +30m, +2h, +1d or a date-time");
    if (l.task && !st.tasks[l.task]) bad2("unknown-task", `no task "${l.task}"`, "name a task that exists, or none");
  },
  commit(st, l) {
    const m = st.mod.runs;
    if (l.kind === "run") {
      const r = m.runs[l.run] ??= { id: l.run, what: "", where: "", task: null, state: "running", started: l.ts, ended: null, est_end: null, collect: null };
      for (const k of ["what", "where", "task", "est_end", "collect"]) if (l[k] !== void 0) r[k] = l[k];
      r.state = l.state;
      if (ended(r)) r.ended = l.ts;
    }
  },
  verbs: {
    run: {
      usage: 'run [id] --what "..." [--where "..."] [--state running|done|failed|stopped] [--eta +30m] [--collect "cmd"] [--task T1]',
      flags: ["--what", "--where", "--state", "--eta", "--collect", "--task"],
      id: /^\S+$/,
      line: ({ id, who, text: text2, flag, st }) => {
        const known2 = st.mod.runs.runs[id];
        const state = flag.one("--state") ?? known2?.state ?? "running";
        return {
          kind: "run",
          who,
          run: id,
          what: flag.one("--what") ?? (known2 ? void 0 : text2 || void 0),
          where: flag.one("--where"),
          state,
          est_end: eta(flag.one("--eta")),
          collect: flag.one("--collect"),
          task: flag.one("--task"),
          text: text2 || `run ${id ? `${id} ` : ""}${state}`
        };
      }
    },
    runs: {
      usage: "runs    what is running now, and what is late",
      writesNothing: true,
      run: ({ st }) => {
        const now2 = (/* @__PURE__ */ new Date()).toISOString();
        const live = all(st).filter((r) => !ended(r));
        for (const r of live) console.log(`${r.id}  ${late(r, now2) ? "LATE" : "running"}  ${r.what}${r.where ? ` (${r.where})` : ""}${r.collect ? `  collect: ${r.collect}` : ""}`);
        if (!live.length) console.log("nothing is running");
        return 0;
      }
    }
  },
  brief: (st, t) => all(st).filter((r) => r.task === t.id && !ended(r)).map((r) => `running  ${r.id} ${r.what}${r.collect ? `; collect: ${r.collect}` : ""}`),
  go: (st, { now: now2 }) => {
    const live = all(st).filter((r) => !ended(r));
    return live.length ? ["Running now", ...live.map((r) => `  ${r.id} ${late(r, now2) ? "(late) " : ""}${r.what}${r.collect ? `; collect: ${r.collect}` : ""}`)] : [];
  },
  view(st, { now: now2 }) {
    const running2 = all(st).filter((r) => !ended(r)).map((r) => ({ id: r.id, what: r.what, where: r.where, task: r.task, started: r.started, est_end: r.est_end, late: late(r, now2), collect: r.collect }));
    const recent = all(st).filter(ended).sort((a, b) => b.ended.localeCompare(a.ended)).slice(0, 20).map((r) => ({ id: r.id, what: r.what, task: r.task, state: r.state, started: r.started, ended: r.ended }));
    const failed = all(st).filter((r) => justFailed(r, now2)).map((r) => ({ id: r.id, what: r.what, where: r.where, task: r.task, started: r.started, ended: r.ended, collect: r.collect }));
    return { running: running2, failed, recent };
  },
  attention(st, { now: now2 }) {
    return [
      ...all(st).filter((r) => late(r, now2)).map((r) => ({ type: "Late", tone: "warn", why: `Run ${r.id} is late: ${r.what}`, href: "#/overview/runs", id: r.id })),
      ...all(st).filter((r) => justFailed(r, now2)).map((r) => ({ type: "Fix", tone: "warn", why: `Run ${r.id} failed: ${r.what}`, href: "#/overview/runs", id: r.id }))
    ];
  }
};

// modules/sessions.mjs
var LIMITS2 = { lead: 400, worker: 250, planner: 1200 };
var cut = (s, n = 100) => String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s);
var isBlocked = (h) => h.blocked && h.blocked.toLowerCase() !== "none";
var tasksOf = (st) => Object.values(st.tasks);
var same3 = (a, b) => normWho(a) === normWho(b);
var isOpen2 = (t) => !["passed", "dropped"].includes(t.status);
var setAside2 = (t) => t.status === "failed" && !t.pendingRetry && t.unexplained === 0;
var fresh = (st, h) => !!h && (!h.task || ![...st.lines.values()].slice(h.n).some((l) => l.task === h.task && ["step", "done", "verdict", "drop"].includes(l.kind)));
var toHandOut = (st) => [...ready(st).map((r) => st.tasks[r.task]), ...tasksOf(st).filter((t) => setAside2(t) && !unmet(st, t).length && !heldBy(st, t))].filter((t) => !stuck(st, t.id));
var part = (rank, head, rows, name = head) => rows.length || head ? [{ rank, head, rows, name }] : [];
var size2 = (line) => line.length + 1;
var MORE = 16;
var LEFT = 120;
var wholeOf = (parts3) => parts3.flatMap((p) => [...p.head ? [p.head] : [], ...p.rows]).join("\n");
function cutTo(parts3, limit) {
  const taken2 = /* @__PURE__ */ new Map(), urgent = [...parts3].sort((a, b) => a.rank - b.rank), more = (p, n) => p.rows.length > n ? MORE : 0;
  let room = limit * 4 - LEFT;
  const take3 = (p, n, cost) => {
    if (cost <= room) {
      room -= cost;
      taken2.set(p, n);
    }
    return taken2.get(p) === n;
  };
  for (const p of urgent) {
    const n = Math.min(1, p.rows.length);
    take3(p, n, [p.head, ...p.rows.slice(0, n)].reduce((sum2, line) => sum2 + (line ? size2(line) : 0), more(p, n)));
  }
  const grow = (p) => {
    const n = taken2.get(p);
    return n !== void 0 && n < p.rows.length && take3(p, n + 1, size2(p.rows[n]) - more(p, n) + more(p, n + 1));
  };
  for (const p of urgent.filter((x) => x.keep)) while (grow(p)) ;
  for (let grew = true; grew; ) {
    grew = false;
    for (const p of urgent) if (grow(p)) grew = true;
  }
  return taken2;
}
function shown2(parts3, taken2, rest, tail) {
  const lines = parts3.filter((p) => taken2.has(p)).flatMap((p) => [...p.head ? [p.head] : [], ...p.rows.slice(0, taken2.get(p)), ...p.rows.length > taken2.get(p) && !p.spare ? [`  and ${p.rows.length - taken2.get(p)} more`] : []]);
  const left2 = parts3.filter((p) => !taken2.has(p) && !p.spare).map((p) => `${p.name}${p.rows.length ? ` ${p.rows.length}` : ""}`);
  const short = parts3.some((p) => !p.spare && taken2.get(p) < p.rows.length);
  return [...lines, ...left2.length ? [`Not shown: ${left2.join(", ")} (${rest})`] : tail && short ? [tail] : []].join("\n");
}
function fill2(parts3, limit, rest, tail) {
  if (size2(wholeOf(parts3)) <= limit * 4) return wholeOf(parts3);
  const kept3 = parts3.filter((p) => !p.spare);
  const taken2 = size2(wholeOf(kept3)) <= limit * 4 ? new Map(kept3.map((p) => [p, p.rows.length])) : cutTo(kept3, limit);
  for (const p of parts3.filter((x) => x.spare)) {
    for (let n = 1; n <= p.rows.length; n++) {
      if (size2(shown2(parts3, new Map(taken2).set(p, n), rest)) > limit * 4) break;
      taken2.set(p, n);
    }
  }
  return shown2(parts3, taken2, rest, tail);
}
function sections(rank, lines) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith("  ") && out.length) out.at(-1).rows.push(line);
    else out.push({ rank, head: line, rows: [], name: line.split(":")[0] });
  }
  return out;
}
var spendParts = (rank, lines) => sections(rank, lines).map((p) => p.name.startsWith("Budget ") ? { ...p, rank: 0 } : p);
var saidBy = (st, ctx) => Object.fromEntries(st.on.map((m) => [m.id, m.go?.(st, ctx) ?? []]));
var named = (all2) => all2.length > 3 ? `${all2.slice(0, 2).join(", ")} and ${all2.length - 2} more` : all2.join(", ");
function safeToClear(loose2) {
  const [unsaid, asks, grade2] = ["unsaid", "asks", "ungraded"].map((kind) => loose2.filter((x) => x.kind === kind && (kind !== "unsaid" || x.late)).length);
  const what = [...unsaid ? [`${unsaid} no note`] : [], ...asks ? [`${asks} question${asks > 1 ? "s" : ""}`] : [], ...grade2 ? [`${grade2} to grade`] : []];
  if (what.length) return `no, ${unsaid + asks + grade2} loose (${what.join(", ")})`;
  const holding = [...new Map(loose2.map((x) => [normWho(x.who), x.who])).values()];
  return holding.length ? `yes, but not ${named(holding)}: no note yet` : "yes";
}
function safeForWorker(loose2, who) {
  const [first2, ...others] = loose2.filter((x) => x.kind === "unsaid" && same3(x.who, who));
  return first2 ? `no, ${first2.task} has no note since ${first2.after}${others.length ? `, and ${others.length} more` : ""}` : "yes";
}
function firstLine(name, level, loose2, who) {
  const safe = !loose2 ? "not known, the reports module is off" : level === "worker" ? safeForWorker(loose2, who) : safeToClear(loose2);
  return part(0, null, [`${name} · ${level} · safe to clear: ${safe}`]);
}
var unprotected = (st) => part(0, null, st.owner ? [] : ["Approvals are not protected: no owner key is set"]);
var withAnswer = (st, id, row) => [row, ...st.on.map((m) => m.toAnswer?.(st, id)).filter(Boolean).map((x) => `    ${x}`)].join("\n");
function questionRow(st, t, loose2) {
  const asker = loose2?.find((x) => x.kind === "asks" && x.task === t.id)?.who ?? t.who;
  return withAnswer(st, t.id, `  ${t.id} ${asker} asks (${t.blockType}): ${cut(t.blockedBy, 90)}`);
}
function attentionRow(st, a) {
  const t = st.tasks[a.id], how = a.type === "Fix" && t?.status === "failed" && t.unexplained > 0 ? `: ${movesFor(st, t).at(-1)[1]}` : a.see ? `: ${a.see}` : "";
  return `  ${cut(a.why)}${how}`;
}
function troubles(st, { loose: loose2 }, now2) {
  const on = st.on.map((m) => m.running ? { ...m, attention: void 0 } : m);
  const owner3 = [], stopped = [];
  const all2 = attention({ ...st, on }, { now: now2 }).filter(needsSomeone), signs2 = all2.filter((a) => a.sign), signed = new Set(signs2.map((a) => a.id));
  const stops = all2.filter((a) => !a.sign);
  for (const a of stops) {
    const t = st.tasks[a.id];
    if (a.type === "Grade" || a.type === "Late" && t?.status === "in_progress") continue;
    const theirs2 = a.type === "Approve" || a.owner === true || a.type === "Blocked" && a.owner !== false;
    (theirs2 ? owner3 : stopped).push(a.type === "Blocked" && t?.status === "blocked" ? questionRow(st, t, loose2) : attentionRow(st, a));
  }
  const twice = tasksOf(st).filter((t) => stuck(st, t.id) && !signed.has(t.id)).map((t) => movesFor(st, t)[0].join(": "));
  const thrice = tasksOf(st).map((t) => [t.id, failedOut(st, t)]).filter(([, said2]) => said2).map(([id, said2]) => `${said2}: ldgr brief ${id}`);
  return { signs: signs2, signed, owner: owner3, stopped: [...stopped, ...[...twice, ...thrice].map((row) => `  ${row}`)] };
}
var ENDED = ["ended", "left"];
var lastWord = (a) => ({ silent: `silent ${a.quiet} min`, ended: "ended without a report", left: "left a note and ended" })[a.state] ?? `last word ${a.quiet} min`;
function runningRow(a, ledgerOnly) {
  const facts3 = [
    ...a.steps ? [`step ${a.step} of ${a.steps}`] : [],
    ...a.sure ? [`sure ${a.sure}`] : [],
    lastWord(a),
    ...a.busy ? ["in a command"] : [],
    ...ledgerOnly && !a.program ? ["ledger only"] : [],
    ...a.note ? [`note: ${cut(a.note, 60)}`] : []
  ];
  return `  ${a.who}  ${a.task} ${cut(a.title, 40)} · ${facts3.join(" · ")}${ENDED.includes(a.state) ? `: ldgr brief ${a.task}` : ""}`;
}
function runningParts(running2) {
  const none = running2.every((a) => !a.program);
  const rows = (some3) => some3.map((a) => runningRow(a, !none));
  const live = rows(running2.filter((a) => !ENDED.includes(a.state)));
  return {
    live: part(6, live.length ? `Running${none ? " · ledger lines only" : ""}` : null, live, "Running"),
    ended: rows(running2.filter((a) => ENDED.includes(a.state)))
  };
}
function looseRows({ loose: loose2, running: running2 }, signed) {
  const gone2 = running2.filter((a) => ENDED.includes(a.state)).map((a) => a.task);
  return (loose2 ?? []).filter((x) => x.kind === "unsaid" && x.late && !gone2.includes(x.task) && !signed.has(x.task)).map((x) => `  ${x.task} ${x.who}: ${x.quiet} min since its last line, no note: ldgr note ${x.task} "what is done, what is next" --who ${shellWord(x.who)}`);
}
function countsOf(st, tasks) {
  const takable = new Set(toHandOut(st).map((t) => t.id)), count2 = (test) => tasks.filter(test).length;
  const all2 = count2((t) => t.status !== "dropped");
  const rest = [
    [count2((t) => t.status === "in_progress"), "in hand"],
    [count2((t) => t.status === "blocked" && !answered(st, t)), "asks"],
    [count2((t) => t.status === "blocked" && answered(st, t)), "answered"],
    [count2((t) => t.status === "completed"), "to grade"],
    [count2((t) => t.status === "failed" && !takable.has(t.id)), "failed"],
    [count2((t) => takable.has(t.id)), "ready"],
    [count2((t) => t.status === "open" && !takable.has(t.id)), "waiting"]
  ];
  return [`${count2((t) => t.status === "passed")} of ${all2} passed`, ...rest.filter(([n]) => n).map(([n, word]) => `${n} ${word}`)].join(" · ");
}
function waveRow(st) {
  const tasks = tasksOf(st);
  if (!tasks.length) return [];
  const under2 = Object.keys(st.waves).filter((id) => !st.waves[id].closed && tasks.some((t) => t.wave === id)), w = under2.find((id) => tasks.some((t) => t.wave === id && isOpen2(t))) ?? under2[0];
  if (!w) return [`Work   ${countsOf(st, tasks)}`];
  const elsewhere2 = tasks.filter((t) => t.wave !== w && isOpen2(t)).length;
  return [`Wave   ${w} ${cut(st.waves[w].title, 30)}: ${countsOf(st, tasks.filter((t) => t.wave === w))}${elsewhere2 ? ` · ${elsewhere2} open elsewhere` : ""}`];
}
var closeable = (st) => Object.keys(st.waves).filter((w) => waveStatus(st, w) === "completed").map((w) => onlyLooked(st, w) ? `${w} has its research, and no work yet: file it` : `wave ${w} is complete: close it`)[0];
function idleStep(st) {
  const busy = tasksOf(st).some((t) => ["in_progress", "blocked", "completed"].includes(t.status) || t.status === "failed" && t.unexplained > 0) || toHandOut(st).length;
  if (busy) return [];
  const spent2 = (t) => failedOut(st, t) || st.on.some((m) => m.holds?.(st, t)), held = tasksOf(st).filter((t) => heldBy(st, t)), waits2 = held.find((t) => !spent2(t));
  if (held.length && !waits2) return [];
  return [`  ${(waits2 && heldBy(st, waits2)) ?? closeable(st) ?? st.on.map((m) => m.step?.(st)).find(Boolean) ?? "nothing is open: file the next piece of work"}`];
}
var answeredRow = (st, t, goesOn) => `  ${t.id} is ${ANSWERED}: ${t.who ? `${goesOn} on with it` : `ldgr brief ${t.id}`} (answered by ${answered(st, t).who}${answerMark(st, t.blockType)})`;
function handoffRows(st, most) {
  const h = st.mod.sessions.handoff;
  if (!h) return [];
  return [`  handoff by ${h.who}, ${h.ts.slice(0, 10)}${h.task ? `, on ${h.task}` : ""}: did ${cut(h.did, most)}; next ${cut(h.next, most)}${h.why ? `; why ${cut(h.why, most)}` : ""}${isBlocked(h) ? `; blocked ${cut(h.blocked, most)}` : ""}`];
}
function stoppedRows(st) {
  const work = [...st.lines.values()].filter((l) => ["start", "step", "done", "verdict", "block"].includes(l.kind)).slice(-3);
  const rows = [...handoffRows(st), ...work.map((l) => `  ${l.ts.slice(0, 10)} ${l.who}: ${cut(l.task && !String(l.text).startsWith(l.task) ? `${l.task} ${l.text}` : l.text, 90)}`)];
  return rows.length ? rows : ["  no work recorded yet"];
}
var stageOf = (st) => st.on.map((m) => m.stage?.(st)).find(Boolean);
function stagePart(st, rank) {
  const at = stageOf(st);
  return part(rank, at ? "Stage" : null, at ? [`  ${at.name}: ${cut(at.why, 90)}`] : [], "Stage");
}
var commandRows = (list3) => list3.map(([when, type]) => `  ${when}: ${type}`);
var commands = (rank, list3) => part(rank, list3.length ? "Next" : null, commandRows(list3), "Next");
var under = (rank, head, rows) => part(rank, rows.length ? head : null, rows, head);
var stateOf = (st, t) => answered(st, t) ? ANSWERED : stateSaid(stateNow(st, t));
var afterRow = (st, t) => {
  const needs = t.status === "open" ? unmet(st, t) : [];
  return needs.length ? ` · after ${needs.join(", ")}` : "";
};
var openRow = (st, t) => `  ${t.id} [${stateOf(st, t)}] ${cut(t.title, 70)}${afterRow(st, t)}`;
var runningOf = (st, now2) => st.on.flatMap((m) => m.running?.(st, { now: now2 }) ?? []);
var openWaves = (st) => Object.keys(st.waves).filter((w) => waveStatus(st, w) === "open");
var listed3 = (all2, most) => all2.length > most ? `${all2.slice(0, most).join(", ")} and ${all2.length - most} more` : all2.join(", ");
function crewOf(st, w, but) {
  const crew = /* @__PURE__ */ new Map();
  for (const t of tasksOf(st)) {
    if (t.wave !== w || t.status !== "in_progress" || t.id === but) continue;
    const key = normWho(t.who), had = crew.get(key) ?? { who: t.who, tasks: [] };
    crew.set(key, { who: had.who, tasks: [...had.tasks, t] });
  }
  return crew;
}
function isQuiet(st, t, running2, now2) {
  const a = running2.find((x) => x.task === t.id);
  return a ? a.state === "silent" || ENDED.includes(a.state) : Boolean(holdOf(st, t, now2)?.free);
}
var agentSaid = (st, { who, tasks }, running2, now2) => `${who} ${tasks.map((t) => t.id).join(" ")}${tasks.every((t) => isQuiet(st, t, running2, now2)) ? " quiet" : ""}`;
function mostSaid(most, n) {
  if (most === void 0) return "most not said";
  if (n < most) return `most ${most}`;
  return `most ${most}: ${n === most ? "full" : `${n - most} over`}`;
}
function startable(st) {
  const open2 = new Set(openWaves(st)), all2 = toHandOut(st), free = [];
  return [...all2.filter((t) => open2.has(t.wave)), ...all2.filter((t) => !open2.has(t.wave))].map((t) => {
    const beside = [...sharedWith(st, t).map((x) => x.id), ...free.filter((x) => sharedFiles(t, x).length).map((x) => x.id)];
    if (!beside.length) free.push(t);
    return { t, beside };
  });
}
function freeSaid(ready2, w) {
  const free = [], beside = /* @__PURE__ */ new Map();
  for (const { t, beside: held } of ready2.filter((x) => x.t.wave === w)) {
    if (!held.length) free.push(t.id);
    else {
      const by = listed3(held, 2);
      beside.set(by, [...beside.get(by) ?? [], t.id]);
    }
  }
  const waits2 = [...beside].map(([by, ids]) => `${listed3(ids, 3)} ${ids.length > 1 ? "wait" : "waits"} beside ${by}`);
  const more = [...beside.values()].slice(2).reduce((n, ids) => n + ids.length, 0);
  return [`free now: ${listed3(free, 5) || "none"}`, ...waits2.slice(0, 2), ...more ? [`${more} more ${more > 1 ? "wait" : "waits"}`] : []].join(" · ");
}
function crewSaid(st, w, ready2, { running: running2, now: now2 }) {
  const crew = [...crewOf(st, w).values()], names2 = listed3(crew.map((a) => agentSaid(st, a, running2, now2)), 4);
  return `${crew.length} working${names2 ? ` (${names2})` : ""}, ${mostSaid(st.mod.sessions.most[w], crew.length)} · ${freeSaid(ready2, w)}`;
}
var LEAD_CREWS = 3;
function crewRows(st, { level, wave, now: now2 }, running2) {
  const open2 = openWaves(st), all2 = wave ? open2.filter((w) => w === wave) : open2, ready2 = startable(st);
  const busy = (w) => Number(crewOf(st, w).size > 0 || ready2.some((x) => x.t.wave === w));
  const kept3 = level === "lead" ? [...all2].sort((a, b) => busy(b) - busy(a)).slice(0, LEAD_CREWS) : all2, more = all2.length - kept3.length;
  return [...all2.filter((w) => kept3.includes(w)).map((w) => `Agents ${w}: ${crewSaid(st, w, ready2, { running: running2, now: now2 })}`), ...more ? [`  and ${more} more open wave${more > 1 ? "s" : ""}: ldgr go all`] : []];
}
var agentParts = (rank, st, ctx, f) => ctx.agents === false ? [] : part(rank, null, crewRows(st, ctx, f.running), "Agents").map((p) => ({ ...p, spare: !ctx.wave }));
function typedMost(flag) {
  const v = flag.one("--agents");
  if (v === void 0) return void 0;
  if (v === "none") return null;
  return /^\d+$/.test(v) ? Number(v) : v;
}
function movedMost({ st, id, who, text: text2, ev, flag }) {
  if (!st.waves[id] || flag.one("--agents") === void 0 || ["--title", "--goal", "--skill", "--budget"].some((f) => flag(f).length)) return null;
  const most = typedMost(flag), said2 = most ?? "none";
  return { kind: "decision", who, agents_of: id, agents: most, text: `agents of ${id} set to ${said2}${text2 ? `: ${text2}` : ""}`, evidence: [{ type: "config", ref: `agents ${id}=${said2}` }, ...ev] };
}
var mostOf = (l) => l.kind === "decision" ? l.agents_of : l.kind === "wave" && l.agents !== void 0 ? l.wave : void 0;
function checkMost(st, l, bad2, replay2) {
  const w = mostOf(l);
  if (w === void 0) return;
  const moved2 = l.kind === "decision";
  if (!(moved2 && l.agents === null || Number.isInteger(l.agents) && l.agents >= 1)) bad2("bad-amount", `the most agents is a whole number of 1 or more, or none, not ${JSON.stringify(l.agents)}`, `ldgr wave ${w} --agents 3`);
  if (!moved2) return;
  if (!st.waves[w]) bad2("unknown-wave", `no wave "${w}"`, "name one that exists: ldgr go");
  if (!replay2 && st.waves[w].closed) bad2("bad-transition", `${w} is closed, so its agents no longer count`, `open a new wave with its own most: ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --agents ${l.agents ?? 3}`);
}
function warnOver(st, l, soft) {
  const t = st.tasks[l.task], most = st.mod.sessions.most[t?.wave];
  if (most === void 0 || t.status === "in_progress" && same3(t.who, l.who)) return;
  const crew = crewOf(st, t.wave, t.id), n = crew.size + 1;
  if (!crew.has(normWho(l.who)) && n > most) soft("over-agents", `${t.id} makes ${n} agents on ${t.wave}, and its most is ${most}`, `see who is on it, ldgr go ${t.wave}, or move the most: ldgr wave ${t.wave} --agents ${n}`);
}
function keepMost(st, l) {
  const w = mostOf(l), kept3 = st.mod.sessions.most;
  if (w === void 0) return;
  if (l.agents === null) delete kept3[w];
  else kept3[w] = l.agents;
}
function gradeRows(st, signs2) {
  const done = tasksOf(st).filter((t) => t.status === "completed"), ids = new Set(done.map((t) => t.id));
  const under2 = new Map(signs2.filter((a) => a.over?.includes("grade") && ids.has(a.id)).map((a) => [a.id, a]));
  const row = (t) => [`  ${t.id} ${cut(t.title, 40)} (${t.who} did it): ldgr brief ${t.id}`, ...under2.has(t.id) ? [`    ${under2.get(t.id).said}`] : []].join("\n");
  return { grade: [...done].sort((a, b) => under2.has(b.id) - under2.has(a.id)).map(row), rest: signs2.filter((a) => under2.get(a.id) !== a).map((a) => `  ${a.why}`) };
}
function handOutRows(st) {
  const beside = new Map(startable(st).map((x) => [x.t.id, x.beside])), waits2 = (t) => Number(beside.get(t.id).length > 0);
  return toHandOut(st).sort((a, b) => waits2(a) - waits2(b)).map((t) => `  ${t.id} ${cut(t.title, 40)}${waits2(t) ? ` (waits beside ${listed3(beside.get(t.id), 2)})` : ""}: ldgr brief ${t.id}`);
}
function goalRows(lines) {
  return lines.length > 2 ? [...lines.slice(0, 2), `  and ${lines.length - 2} more goals`] : lines;
}
function leadParts(st, ctx, f) {
  const { standards = [], runs = [], spend = [], ...others } = saidBy(st, ctx);
  const { signs: signs2, signed, owner: owner3, stopped } = troubles(st, f, ctx.now);
  const { grade: grade2, rest } = gradeRows(st, signs2);
  const { live, ended: ended2 } = runningParts(f.running.filter((a) => !(ENDED.includes(a.state) && signed.has(a.task))));
  const asked = tasksOf(st).filter((t) => t.status === "blocked" && answered(st, t));
  return [
    ...part(0, null, goalRows(standards), "Goals"),
    ...part(0, null, waveRow(st), "Wave"),
    ...agentParts(1.5, st, ctx, f),
    ...stagePart(st, 10),
    ...under(1, "Next step", idleStep(st)),
    ...under(1, "Needs the owner", owner3),
    ...under(2, "Signs", rest),
    ...live,
    ...sections(6.5, runs),
    ...under(2, "Stuck", [...ended2, ...stopped]),
    ...under(5, "Answered", asked.map((t) => answeredRow(st, t, `${t.who} goes`))),
    ...under(4, "To grade", grade2),
    ...under(7, "Hand out next", handOutRows(st)),
    ...under(3, "Loose", looseRows(f, signed)),
    ...under(9, "Where we stopped", handoffRows(st, 60)),
    ...spendParts(11, spend),
    ...sections(12, Object.values(others).flat()),
    ...commands(8, otherMoves(st, ctx.who))
  ];
}
var ownAsked = (st, t) => answered(st, t) ? answeredRow(st, t, "go") : withAnswer(st, t.id, `  ${t.id} ${cut(t.title, 40)} · waits for an answer (${t.blockType}): ${cut(t.blockedBy, 90)}`);
var taskLine = (t, moved2) => `${t.id} ${cut(t.title, 50)}${t.wave ? ` · wave ${t.wave}` : ""}${moved2 ? ` · ${moved2}` : ""}`;
function inHandRow(t, at) {
  const step = !t.steps.length ? [] : [t.step < t.steps.length ? `step ${t.step + 1} of ${t.steps.length}: ${t.steps[t.step]}` : `all ${t.steps.length} steps closed`];
  return `  ${["in hand", ...step, ...at?.sure ? [`sure ${at.sure}`] : [], ...at ? [`last word ${at.quiet} min ago`] : []].join(" · ")}`;
}
var STILL = /^ {2}(Going dark|In isolation|Drifting: no step)/;
function underSign(checkIn2, signs2) {
  const still = checkIn2.length ? signs2.find((line) => STILL.test(line)) : void 0;
  return still ? { checkIn: [still.trim().split(":")[0], ...checkIn2.slice(1)], signs: signs2.filter((line) => line !== still) } : { checkIn: checkIn2, signs: signs2 };
}
function handParts(st, ctx, f, held, asked) {
  const [t, ...more] = held, { standards = [], reports = [], runs = [], watch = [] } = saidBy(st, ctx);
  const { checkIn: checkIn2, signs: signs2 } = underSign(reports, watch);
  const also = more.length ? [`  also in hand: ${more.slice(0, 5).map((x) => x.id).join(", ")}${more.length > 5 ? ` and ${more.length - 5} more` : ""}`] : [];
  const h = st.mod.sessions.handoff;
  const { work, asking, stopping } = handMoves(st, t, ctx.who, reports.length > 0);
  const others = [...filled(asked.flatMap((x) => movesFor(st, x, ctx.who)), ctx.who), ...otherMoves(st, ctx.who)];
  const [read5, ...rest] = work;
  return [
    ...part(1, taskLine(t, standards[0]), [inHandRow(t, f.running.find((a) => a.task === t.id)), ...also], t.id),
    ...sections(2, checkIn2),
    ...under(2.5, "Signs", signs2),
    ...under(4, "Yours, asked", asked.map((x) => ownAsked(st, x))),
    ...sections(5, runs),
    ...under(6, "Where we stopped", fresh(st, h) ? handoffRows(st, 60) : []),
    // Each on its own, so that a full screen cuts a long list of what the work lacks and never the way to ask or to stop.
    ...commands(1.5, [read5]),
    ...part(3.2, null, commandRows(rest), "Next"),
    ...part(3, null, commandRows(asking), "Next"),
    ...part(1.6, null, commandRows(stopping), "Next"),
    ...part(6, null, commandRows(others), "Next")
  ];
}
function idleRow(st, t, running2) {
  const quiet = running2.find((a) => a.task === t.id && a.state === "silent");
  return `${openRow(st, t)}${quiet ? ` · ${quiet.who}, silent ${span(quiet.quiet)}` : ""}`;
}
function emptyRows(st) {
  if (!tasksOf(st).length) return ["  nothing is filed yet"];
  if (tasksOf(st).some(isOpen2)) return [];
  const step = idleStep(st);
  return step.some((row) => row.startsWith("  nothing is open")) ? step : ["  nothing is open", ...step];
}
function wholeParts(st) {
  const tasks = tasksOf(st), shown4 = tasks.length && (!tasks.some(isOpen2) || stageOf(st)?.name === "locked");
  return [...under(0.5, "Next step", emptyRows(st)), ...shown4 ? stagePart(st, 0.7) : []];
}
function idleParts(st, ctx, f, asked) {
  const { standards = [], reports = [], runs = [], ...others } = saidBy(st, ctx);
  const h = st.mod.sessions.handoff, mine2 = new Set(asked.map((t) => t.id));
  const waiting2 = tasksOf(st).filter((t) => t.status === "blocked" && !answered(st, t) && !mine2.has(t.id));
  const forOwner2 = (t) => !AGENTS_CLEAR.includes(t.blockType);
  return [
    ...wholeParts(st),
    ...sections(1, standards),
    ...under(1, "Yours, asked", asked.map((x) => ownAsked(st, x))),
    ...sections(2, reports),
    ...under(5, "Needs the owner", waiting2.filter(forOwner2).map((t) => questionRow(st, t, f.loose))),
    ...under(4, "Stuck", waiting2.filter((t) => !forOwner2(t)).map((t) => questionRow(st, t, f.loose))),
    ...under(6, "Open tasks", tasksOf(st).filter((t) => isOpen2(t) && !waiting2.includes(t)).map((t) => idleRow(st, t, f.running))),
    ...sections(7, runs),
    ...under(8, "Where we stopped", fresh(st, h) ? handoffRows(st, 60) : []),
    ...sections(9, Object.values(others).flat()),
    ...commands(3, moves(st, ready(st)[0]?.task, ctx.who))
  ];
}
function workerParts(st, ctx, f) {
  const own2 = tasksOf(st).filter((t) => same3(t.who, ctx.who));
  const held = own2.filter((t) => t.status === "in_progress"), asked = own2.filter((t) => t.status === "blocked");
  return held.length ? handParts(st, ctx, f, held, asked) : idleParts(st, ctx, f, asked);
}
function decisionRows(st) {
  const built = (d) => d.pick ? `${d.areas[0]}: ${d.pick === "none" ? "no tool needed" : d.pick}, because ` : "";
  const held = st.decisionLog.filter((d) => !d.superseded && !d.proposed && !d.instead && !d.approves.length).reverse();
  return held.length ? held.map((d) => `  ${d.id} ${cut(built(d) + d.text)}`) : ["  none"];
}
var WAVE_STATE = { open: "open", completed: "complete", closed: "closed" };
var waveLine = (st, w) => `  ${w} ${cut(st.waves[w].title, 30)} (${WAVE_STATE[waveStatus(st, w)]}): ${countsOf(st, tasksOf(st).filter((t) => t.wave === w))}`;
var CLOSED_LISTED = 3;
function waveRows(st, only) {
  if (only) return [waveLine(st, only)];
  const all2 = Object.keys(st.waves), closed = all2.filter((w) => st.waves[w].closed).reverse(), before = closed.slice(CLOSED_LISTED);
  return [...all2.filter((w) => !st.waves[w].closed), ...closed.slice(0, CLOSED_LISTED)].map((w) => waveLine(st, w)).concat(before.length ? [`  ${before.length} closed before these; one of them: ldgr go ${before[0]}`] : []);
}
function closedParts(st, ctx) {
  const w = st.waves[ctx.wave], end = st.ceremonies.find((c) => c.ceremony === w.closedBy), tasks = tasksOf(st).filter((t) => t.wave === w.id);
  const passed = tasks.filter((t) => t.status === "passed"), dropped = tasks.filter((t) => t.status === "dropped").length;
  const went = `${passed.length} of ${tasks.length - dropped} passed, ${passed.filter((t) => !t.fails).length} first time${dropped ? `, ${dropped} dropped` : ""}`;
  const rows = [...w.goal ? [`  for: ${w.goal}`] : [], `  went: ${went}`, ...end?.text ? [`  learned: ${end.text}`] : []];
  const took2 = saidBy(st, ctx).spend ?? [], at = took2.findIndex((l) => l.includes(` ${w.id}:`));
  return [...part(1, `${w.id} ${w.title} (closed${end ? ` ${String(end.ts).slice(0, 10)}` : ""})`, rows), ...at < 0 ? [] : sections(2, took2.slice(at))];
}
var sendRow = (st, t) => !ready(st).some((r) => r.task === t.id) ? "" : `
    ${t.send ? `send ${t.send.who}: ${t.send.why}` : "send: not said"}`;
var LEAD_OWN = { "Next step": { rank: 0.5 }, "Needs the owner": { rank: 0.5, keep: true }, Stuck: { rank: 0.6, keep: true }, Loose: { rank: 3 }, Answered: { rank: 4 }, Running: { rank: 5 } };
function leadOwn(st, ctx, f, said2) {
  const lead = { ...ctx, level: "lead" }, work = waveRow(st).filter((row) => row.startsWith("Work "));
  const { standards, runs, spend, ...others } = saidBy(st, lead), heard2 = new Set(Object.values(said2).flat());
  return [
    ...part(0, null, work, "Wave"),
    ...leadParts(st, lead, f).filter((p) => Object.hasOwn(LEAD_OWN, p.name)).map((p) => ({ ...p, ...LEAD_OWN[p.name] })),
    ...sections(9, Object.values(others).flat().filter((line) => !heard2.has(line)))
  ];
}
function plannerParts(st, ctx, f) {
  if (st.waves[ctx.wave]?.closed) return closedParts(st, ctx);
  const said2 = saidBy(st, ctx), { standards = [], runs = [], spend = [], knowledge = [], ...others } = said2;
  const all2 = !ctx.wave, own2 = all2 ? leadOwn(st, ctx, f, said2) : [];
  const told3 = sections(9, Object.values(others).flat()).map((p) => all2 && p.name === "Signs" ? { ...p, rank: 2 } : p);
  const open2 = tasksOf(st).filter((t) => isOpen2(t) && (!ctx.wave || t.wave === ctx.wave));
  const why2 = ctx.wave ? open2.filter((t) => t.status === "failed" && t.unexplained).flatMap((t) => movesFor(st, t, ctx.who)) : [];
  return [
    ...stagePart(st, 1),
    ...own2,
    ...sections(1, standards),
    ...agentParts(2.5, st, ctx, f),
    ...under(2, "Waves", waveRows(st, ctx.wave)),
    ...part(3, "Active decisions", decisionRows(st)),
    ...sections(4, knowledge),
    ...under(6, "Where we stopped", stoppedRows(st)),
    ...under(5, "Open tasks", open2.map((t) => `${openRow(st, t)}${t.who && t.status !== "open" ? ` · ${t.who}` : ""}${t.wave ? ` · ${t.wave}` : ""}${ctx.sends === false ? "" : sendRow(st, t)}`)),
    ...sections(7, runs),
    ...spendParts(8, spend),
    ...told3,
    ...commands(9, [...filled(why2, ctx.who), ...otherMoves(st, ctx.who, ctx.wave, true)])
  ];
}
var PARTS = { lead: leadParts, worker: workerParts, planner: plannerParts };
var REST = { lead: "ldgr go all", worker: "ldgr go all", planner: "ldgr ready" };
var ALL_REST = "ldgr view";
function levelOf(st, args, who) {
  if (!args.length) return { level: who ? "worker" : "lead" };
  const [word, ...extra] = args;
  if (extra.length) return null;
  if (word === "all") return { level: "planner" };
  return Object.hasOwn(st.waves, word) ? { level: "planner", wave: word } : null;
}
var overfull = (parts3, limit) => wholeOf(parts3.filter((p) => !p.spare)).length > limit * 4;
function screen2(st, ctx) {
  const { now: now2, who, level, wave, config } = ctx;
  const loose2 = st.on.some((m) => m.loose) ? st.on.flatMap((m) => m.loose?.(st, { now: now2 }) ?? []) : null;
  const read5 = { loose: loose2, running: runningOf(st, now2) };
  const build = (sends) => [...firstLine(level === "worker" ? who : config.name, wave ? `${level} ${wave}` : level, loose2, who), ...level === "worker" ? [] : unprotected(st), ...part(0, null, ownRows(st)), ...PARTS[level](st, { ...ctx, sends }, read5)];
  const withSends = build(true);
  const parts3 = level === "planner" && overfull(withSends, LIMITS2[level]) ? build(false) : withSends;
  const all2 = level === "planner" && !wave;
  return fill2(parts3, ctx.limit ?? LIMITS2[level], all2 ? ALL_REST : REST[level], all2 ? `Cut to fit, all of it: ${ALL_REST}` : void 0);
}
function go({ st, config, who, args = [] }) {
  const name = who === "agent" ? void 0 : who, at = levelOf(st, args, name);
  if (!at) {
    console.error(`refused: go takes "all" or a wave, not "${args.join(" ")}"
  fix: ldgr go, ldgr go all, or ldgr go W1 for a wave that exists`);
    return 2;
  }
  const ctx = { ...at, who: name, config, now: (/* @__PURE__ */ new Date()).toISOString() };
  console.log(screen2(st, ctx));
  return 0;
}
var sessions_default = {
  id: "sessions",
  on: { runs: ["agents"] },
  kinds: ["handoff"],
  screen: screen2,
  // the text of a go screen, for one who plays it (the dry run)
  dayOne: ["bad-handoff"],
  rules: ["over-agents"],
  advice: ["over-agents"],
  init: () => ({ handoff: null, most: bare() }),
  check(st, l, { bad: bad2, soft, replay: replay2 }) {
    checkMost(st, l, bad2, replay2);
    if (l.kind === "start" && !replay2) warnOver(st, l, soft);
    if (l.kind !== "handoff") return;
    for (const f of ["did", "next"]) if (typeof l[f] !== "string" || !l[f].trim()) bad2("bad-handoff", `a handoff says what was done and what comes next; "${f}" is missing`, 'ldgr handoff [T1] --did "..." --next "..."');
    if (l.task && !st.tasks[l.task]) bad2("unknown-task", `no task "${l.task}"`, "name a task that exists, or none");
  },
  /** A handoff typed again, with nothing else written by its writer since, is the one on record. */
  repeats(st, l) {
    if (l.kind !== "handoff") return null;
    const last = [...st.lines.values()].findLast((x) => x.kind !== "warning" && same3(x.who, l.who));
    return last && alike(l, last) ? { id: last.id, line: last } : null;
  },
  commit(st, l) {
    keepMost(st, l);
    if (l.kind !== "handoff") return;
    st.mod.sessions.handoff = { ts: l.ts, who: l.who, task: l.task ?? null, did: l.did, next: l.next, why: l.why ?? "", blocked: l.blocked ?? "none", n: st.n };
  },
  extend: {
    wave: { flags: ["--agents"], usage: "[--agents <n|none>]", line: ({ flag }) => typedMost(flag) == null ? {} : { agents: typedMost(flag) }, lines: movedMost }
  },
  verbs: {
    handoff: {
      usage: 'handoff [T1] --did "..." --next "..." [--why "..."] [--blocked "..."]',
      flags: ["--did", "--next", "--why", "--blocked"],
      id: /^[TB]\d+$/,
      line: ({ id, who, flag }) => ({
        kind: "handoff",
        who,
        task: id,
        did: flag.one("--did"),
        next: flag.one("--next"),
        why: flag.one("--why"),
        blocked: flag.one("--blocked") ?? "none",
        text: cut(`handoff: ${flag.one("--next") ?? ""}`)
      })
    },
    go: {
      usage: "go [--who <you>]    where things stand and what to type: a lead's screen, or yours. go all, go W1: a planner's",
      run: go
    }
  },
  /** The agents of each open wave that has a most, as `go` says it: like a budget, shown only where one was said, so an older ledger
   *  reads as it did. The handoff is read in `go`; no page shows it. */
  view(st, { now: now2 }) {
    const said2 = openWaves(st).filter((w) => st.mod.sessions.most[w] !== void 0), running2 = said2.length ? runningOf(st, now2) : [];
    const ready2 = said2.length ? startable(st) : [];
    return said2.length ? { crew: Object.fromEntries(said2.map((w) => [w, crewSaid(st, w, ready2, { running: running2, now: now2 })])) } : {};
  },
  attention(st) {
    const h = st.mod.sessions.handoff;
    if (!h || !isBlocked(h) || !fresh(st, h)) return [];
    return [{ type: "Blocked", tone: "stop", why: `Waiting: ${h.blocked}`, href: h.task ? `#/task/${h.task}` : "#/overview", id: h.task ?? "" }];
  }
};

// modules/sources.mjs
import { createHash as createHash5 } from "node:crypto";
import { readFileSync as readFileSync4 } from "node:fs";
var norm = (h) => String(h ?? "").trim().toLowerCase();
var plain = (url) => `source ${url ?? ""}`.slice(0, LIMITS.text);
function fileHash(path) {
  try {
    return createHash5("sha256").update(readFileSync4(path)).digest("hex");
  } catch (e) {
    throw new Violation("bad-source", `cannot read ${path}: ${e.code}`, "give a readable file, or --hash");
  }
}
var sources_default = {
  id: "sources",
  on: { research: ["yes"] },
  kinds: ["source"],
  dayOne: ["bad-source-line", "duplicate-source"],
  init: () => ({ items: [] }),
  check(st, l, { bad: bad2 }) {
    if (l.kind !== "source") return;
    if (typeof l.url !== "string" || !l.url.trim()) bad2("bad-source-line", "a source line states its address", "add --url <address>");
    if (typeof l.content_hash !== "string" || !norm(l.content_hash)) bad2("bad-source-line", "a source line holds a hash of its content", "add --hash <hash> or --file <path>");
    const same4 = st.mod.sources.items.find((s) => norm(s.hash) === norm(l.content_hash));
    if (same4) bad2("duplicate-source", `this content is already recorded (${same4.url}, ${same4.ts.slice(0, 10)})`, "use the recorded source; do not collect it again");
    if (l.task && !st.tasks[l.task]) bad2("unknown-task", `no task "${l.task}"`, "name a task that exists, or none");
  },
  commit(st, l) {
    if (l.kind === "source") st.mod.sources.items.push({ ts: l.ts, url: l.url, hash: l.content_hash, task: l.task ?? null, note: l.text === plain(l.url) ? "" : l.text });
  },
  verbs: {
    source: {
      usage: 'source --url <address> (--hash <h> | --file <path>) [--task T1] ["note"]',
      flags: ["--url", "--hash", "--file", "--task"],
      line: ({ who, text: text2, flag }) => {
        const url = flag.one("--url");
        const hash = flag.one("--hash") ?? (flag.one("--file") ? fileHash(flag.one("--file")) : void 0);
        return { kind: "source", who, url, content_hash: hash, task: flag.one("--task"), text: text2 || plain(url) };
      }
    },
    "has-source": {
      usage: "has-source <address|hash>    exit 0 when already recorded, 1 when not",
      run: ({ st, args }) => {
        if (!args[0]) {
          console.log("usage: ldgr has-source <address|hash>");
          return 2;
        }
        const hits = st.mod.sources.items.filter((s) => s.url === args[0] || norm(s.hash) === norm(args[0]));
        for (const s of hits) console.log(`yes  ${s.url}  ${s.hash}  ${s.ts.slice(0, 10)}${s.task ? `  ${s.task}` : ""}`);
        if (!hits.length) console.log("no");
        return hits.length ? 0 : 1;
      }
    }
  },
  view(st) {
    const items = [...st.mod.sources.items].reverse();
    return { total: items.length, items };
  }
};

// modules/spend.mjs
var MONEY = ["usd", "est_usd", "budget", "cost"];
var EPS = 1e-9;
var PLAN_ID = /^[EP]\d+$/;
var round = (x) => Number(x.toPrecision(12));
var usd = (x) => `$${x !== 0 && Math.abs(x) < 1e-3 ? Number(x.toPrecision(3)) : x.toFixed(x && Math.abs(x) < 1 ? 3 : 2)}`;
var orNone = (x) => x == null ? "none" : usd(x);
var day = (ts) => new Date(ts).toISOString().slice(0, 10);
var total = (rows, key = "usd") => round(rows.reduce((a, r) => a + r[key], 0));
var sumOrNull = (rows, key) => {
  const known2 = rows.filter((r) => r[key] !== null);
  return known2.length ? total(known2, key) : null;
};
var S2 = (st) => st.mod.spend;
var entries = (st) => S2(st).rows.filter((r) => r.usd !== null);
var spent = (st, keep2 = () => true) => total(entries(st).filter(keep2));
var paidFor = (st, id) => entries(st).some((e) => e.task === id);
var reserved = (st, keep2 = () => true) => total(Object.values(S2(st).plans).filter((p) => p.open && keep2(p)), "est");
var taskSpent = (st, id) => spent(st, (e) => e.task === id);
var exhausted = (st, t) => t.budget != null && taskSpent(st, t.id) >= t.budget;
var waveOut = (st, w) => !w?.closed && w?.budget != null && spent(st, (e) => e.wave === w.id) >= w.budget - EPS;
var outOfMoney = (st, t) => exhausted(st, t) ? `${t.id} has spent its budget: the captain decides` : waveOut(st, st.waves[t.wave]) ? `${t.wave} has spent its budget: the owner decides` : null;
var guardOf = (st) => S2(st).guard !== void 0 ? S2(st).guard : st.config.budget ?? null;
var taskMoney = (st, t) => ({ usd: paidFor(st, t.id) ? taskSpent(st, t.id) : null, ...t.budget == null ? {} : { budget: t.budget } });
var withGaps = (st) => (row) => {
  const rows = S2(st).rows.filter((r) => r.task === row.name);
  const partial = ["usd", "tokens"].filter((k) => rows.some((r) => r[k] === null) && rows.some((r) => r[k] !== null));
  return partial.length ? { ...row, partial } : row;
};
var toMove = (id) => `ldgr budget ${id} <usd> "why"`;
var HAS_BUDGET = /^[WTB]\d+$/;
var budgeted = (st, id) => id[0] === "W" ? st.waves[id] : st.tasks[id];
function checkRoom(st, l, t, bad2) {
  const w = st.waves[t.wave];
  if (w?.closed || w?.budget == null || l.budget <= (t.budget ?? 0)) return;
  const room = round(w.budget - spent(st, (e) => e.wave === w.id) - reserved(st, (p) => p.wave === w.id && p.task !== t.id)), asks = round(l.budget - taskSpent(st, t.id));
  if (asks > room + EPS) bad2("plan-over-wave", `${t.id} would have ${usd(asks)} more to spend, and wave ${w.id} has ${usd(Math.max(room, 0))} left of ${usd(w.budget)}`, `give it less, or the owner raises the wave first: ${toMove(w.id)}`);
}
function checkBudget(st, l, bad2, replay2) {
  if (l.budget_of === void 0) return;
  const id = l.budget_of, x = budgeted(st, id), wave = id[0] === "W";
  if (!x) bad2(wave ? "unknown-wave" : "unknown-task", `no ${wave ? "wave" : "task"} "${id}"`, "name one that exists: ldgr go");
  if (l.budget === void 0) bad2("bad-amount", "a budget is an amount", toMove(id));
  if (replay2) return;
  if (wave ? x.closed : ["passed", "dropped"].includes(x.status)) bad2("bad-transition", `${id} is ${wave ? "closed" : x.status}, so its budget no longer counts`, "file new work, with a budget of its own");
  if (!wave) checkRoom(st, l, x, bad2);
}
var moveBudget = (st, l) => {
  if (l.kind === "decision" && l.budget_of !== void 0) budgeted(st, l.budget_of).budget = l.budget;
};
function raises(st, l) {
  if (typeof l.budget_of !== "string" || l.budget_of[0] !== "W") return null;
  const had = st.waves[l.budget_of]?.budget ?? null;
  return had !== null && l.budget > had ? `raise the budget of wave ${l.budget_of} from ${usd(had)} to ${usd(l.budget)}` : null;
}
function overBudget(st) {
  const out = [], fix = (why2, more) => out.push({ type: "Fix", tone: "warn", why: why2, ...more });
  for (const w of Object.values(st.waves)) {
    const x = spent(st, (e) => e.wave === w.id);
    const over = share2(x, w.budget).over, stops = waveOut(st, w) && Object.values(st.tasks).some((t) => t.wave === w.id && !["passed", "dropped"].includes(t.status));
    if (over || stops) fix(`Wave ${w.id} ${over ? "is over" : "has spent its"} budget: ${usd(x)} of ${usd(w.budget)}`, { ...w.closed ? {} : { see: `the owner raises it, ${toMove(w.id)}` }, href: "#/spend", id: w.id });
  }
  for (const t of Object.values(st.tasks).filter((x) => x.budget != null && x.status !== "dropped")) {
    const x = taskSpent(st, t.id), over = x > t.budget + EPS, sum2 = `${usd(x)} of ${usd(t.budget)}`, at = { href: `#/task/${t.id}`, id: t.id };
    if (exhausted(st, t) && !["completed", "passed"].includes(t.status)) fix(`${t.id} ${over ? "is over" : "has spent its"} budget, ${sum2}: the captain decides`, { see: toMove(t.id), ...at });
    else if (over) fix(`${t.id} is over budget: ${sum2}`, at);
  }
  return out;
}
var unpaid = (st, t) => ["completed", "passed", "failed"].includes(t.status) && !paidFor(st, t.id);
var unpaidTasks = (st, keep2 = () => true) => Object.values(st.tasks).filter((t) => keep2(t) && unpaid(st, t));
var uncosted = (st, keep2) => unpaidTasks(st, keep2).length;
var knownSpend = (st, rows = () => true, tasks = () => true) => entries(st).some(rows) || !uncosted(st, tasks) ? spent(st, rows) : null;
var share2 = (spentOn, budget) => ({ used: budget ? Math.round(100 * spentOn / budget) : null, over: budget != null && spentOn > budget + EPS });
var left = (st) => {
  const guard = guardOf(st);
  if (guard == null) return null;
  const x = round(guard - spent(st) - reserved(st));
  return Math.abs(x) < EPS ? 0 : x;
};
var FIGURES = [
  { id: "total", says: "Costs recorded so far.", of: (st) => knownSpend(st) },
  { id: "reserved", says: "What open plans hold back and has not been paid yet.", of: (st) => reserved(st) },
  { id: "guard", says: "The most the owner allows to be spent.", of: (st) => guardOf(st) },
  { id: "left", says: "The spending limit less what is spent and what open plans hold back.", of: left },
  { id: "day", says: "Costs recorded today.", of: (st, now2) => spent(st, (e) => e.date === day(now2)) },
  { id: "tokens", says: "Tokens recorded on costs, finished tasks and grades.", of: (st) => sumOrNull(S2(st).rows, "tokens") },
  { id: "uncosted", says: "Finished tasks with no recorded cost.", of: (st) => uncosted(st) }
];
var SHARE = { id: "used", says: "What a wave has spent, as a share of its budget." };
var settled4 = (st, l) => {
  if (l.kind === "cost" && l.usd === void 0) return [];
  const open2 = () => Object.values(S2(st).plans).filter((p) => p.open);
  if (l.kind === "cost") return open2().filter((p) => p.id === l.plan || !l.plan && l.run && p.run === l.run && (!l.task || p.task === l.task));
  return l.kind === "done" && l.usd !== void 0 ? open2().filter((p) => p.task === l.task && !p.run) : [];
};
function origin(st, l) {
  const m = S2(st);
  const plan = l.kind === "cost" && l.plan ? m.plans[l.plan] ?? null : null;
  const ofRun = l.kind === "cost" && !plan && l.run ? Object.values(m.plans).filter((p) => p.run === l.run) : [];
  const open2 = ofRun.filter((p) => p.open);
  const mine2 = (open2.length ? open2 : ofRun).filter((p) => !l.task || p.task === l.task);
  const only = (key) => {
    const all2 = [...new Set(mine2.map((p) => p[key]))];
    return all2.length === 1 ? all2[0] : null;
  };
  const runTask = l.run ? only("task") ?? m.runTasks[l.run] ?? null : null;
  const task = l.task ?? plan?.task ?? runTask;
  const wave = task && st.tasks[task] ? st.tasks[task].wave : l.wave ?? plan?.wave ?? only("wave");
  return { plan, ofRun, mine: mine2, runTask, task: task ?? null, wave: wave ?? null };
}
function checkOrigin(st, l, bad2) {
  const o = origin(st, l);
  if (o.plan?.task && l.task !== o.plan.task) bad2("bad-plan", `plan ${o.plan.id} is for ${o.plan.task}, not ${l.task}`, "leave --task out: the plan names it");
  if (l.run && !o.plan) {
    if (o.ofRun.length && !o.mine.length) bad2("bad-plan", `run ${l.run} was not planned for ${l.task}`, "leave --task out, or name the plan with --plan");
    if (new Set(o.mine.filter((p) => p.open).map((p) => `${p.task}/${p.wave}`)).size > 1) bad2("bad-plan", `run ${l.run} has open plans for more than one task or wave`, "name the plan with --plan");
    if (o.runTask && l.task && l.task !== o.runTask) bad2("bad-plan", `run ${l.run} is for ${o.runTask}, not ${l.task}`, "leave --task out: the run names it");
  }
  const t = o.task ? st.tasks[o.task] : null;
  if (t && l.wave && l.wave !== t.wave) bad2("wave-mismatch", `${o.task} is ${t.wave ? `in wave ${t.wave}` : "in no wave"}, not ${l.wave}`, "leave --wave out: the task decides it");
  if (o.plan?.wave && o.wave !== o.plan.wave) bad2("wave-mismatch", `plan ${o.plan.id} is for wave ${o.plan.wave}, not ${o.wave ?? "no wave"}`, "leave --wave and --task out: the plan names them");
  if (!t && !o.plan && l.wave && o.wave !== l.wave) bad2("wave-mismatch", `this money belongs to wave ${o.wave}, not ${l.wave}`, "leave --wave out");
}
function checkPlan(st, l, bad2) {
  const recorded = S2(st).guard ?? null;
  const set2 = st.config.budget ?? null;
  if (recorded !== set2) bad2("guard-unrecorded", `config.yaml sets the spending guard to ${orNone(set2)} and the ledger records ${orNone(recorded)}`, "the owner says which is right: ldgr budget <usd|none> records it");
  const fits = (rule, what, committed2, limit, fix) => {
    if (limit != null && committed2 + l.est_usd > limit + EPS) bad2(rule, `${what}: ${usd(committed2)} committed and ${usd(l.est_usd)} more is over ${usd(limit)}`, fix);
  };
  const o = origin(st, l);
  fits("plan-over-guard", "project guard", spent(st) + reserved(st), guardOf(st), "plan less, settle an open plan with its real cost, or have the owner raise the guard: ldgr budget <usd|none>");
  fits("plan-over-wave", `wave ${o.wave} budget`, spent(st, (e) => e.wave === o.wave) + reserved(st, (p) => p.wave === o.wave), st.waves[o.wave]?.budget, "plan less, or file the work in a wave with room");
  fits("plan-over-task", `task ${o.task} budget`, taskSpent(st, o.task) + reserved(st, (p) => p.task === o.task), st.tasks[o.task]?.budget, "plan less, or file the rest as its own task");
}
function warnCost(st, l, soft) {
  const o = origin(st, l);
  const gone2 = new Set(settled4(st, l).map((p) => p.id));
  const after2 = (keep2) => round(spent(st, keep2) + reserved(st, (p) => !gone2.has(p.id) && keep2(p)) + l.usd);
  const over = (rule, what, keep2, limit, fix) => {
    if (limit != null && after2(keep2) > limit + EPS) soft(rule, `${what}: ${usd(after2(keep2))} spent and reserved is over ${usd(limit)}`, fix);
  };
  over("cost-over-guard", "project guard", () => true, guardOf(st), "stop paid work until the owner raises the guard");
  if (o.wave) over("cost-over-wave", `wave ${o.wave} budget`, (x) => x.wave === o.wave, st.waves[o.wave]?.budget, st.waves[o.wave]?.closed ? "the wave is closed, so its budget no longer counts: nothing to type" : `stop paid work on this wave; the owner may raise it: ${toMove(o.wave)}`);
  if (o.task) over("cost-over-task", `task ${o.task} budget`, (x) => x.task === o.task, st.tasks[o.task]?.budget, `stop paid work on it; whoever leads may raise it: ${toMove(o.task)}`);
  const plan = S2(st).plans[l.plan];
  if (plan && l.usd > plan.est * 1.2 + EPS) soft("over-estimate", `${plan.id} was planned at ${usd(plan.est)} and cost ${usd(l.usd)}`, "estimate the next plan from this real figure");
}
var passedOver = (st, id) => modeOf(st, "over-budget") === "enforce" ? `fail a budget criterion, or whoever leads raises it: ${toMove(id)}` : "it has passed, so give the next task its own budget";
var LEAD_WAVES = 3;
function waveSaid(st, w) {
  const rows = S2(st).rows.filter((r) => r.wave === w.id), paid = rows.filter((r) => r.usd !== null), tokens = sumOrNull(rows, "tokens");
  const none = unpaidTasks(st, (t) => t.wave === w.id).length, short = (key) => none > 0 || rows.some((r) => r[key] === null);
  if (!rows.length && !none) return `nothing spent yet · ${usd(w.budget)} left of ${usd(w.budget)}`;
  const counted3 = tokens === null ? "tokens unknown" : `${short("tokens") ? "at least " : ""}${many(tokens)} tokens`;
  if (!paid.length) return `${counted3} · cost unknown`;
  const x = total(paid), room = round(w.budget - x), by = paid.every((r) => r.vendor === "subscription") ? ", subscription" : "", [least, most] = short("usd") ? ["at least ", "at most "] : ["", ""];
  return `${counted3} · ${least}${usd(x)} spent of ${usd(w.budget)} (calculated${by}) · ${room < -EPS ? `${least}${usd(-room)} over` : `${most}${usd(Math.max(room, 0))} left`}`;
}
function budgetRows(st, level, wave) {
  const all2 = (wave ? [st.waves[wave]] : Object.values(st.waves).filter((w) => !w.closed)).filter((w) => w?.budget != null);
  const shown4 = level === "lead" ? all2.slice(0, LEAD_WAVES) : all2, more = all2.length - shown4.length;
  return [...shown4.map((w) => `Budget ${w.id}: ${waveSaid(st, w)}`), ...more ? [`  and ${more} more with a budget: ldgr go all`] : []];
}
function wholeCost(st, wave) {
  const uses = st.uses.filter((u) => u.wave === wave);
  if (!uses.length) return [];
  const parts3 = [["work", "work"], ["grading", "grading"], ["lead and shared read", "shared"]].map(([name, part2]) => ({ name, part: part2, ...added(uses, part2) }));
  const all2 = together(parts3.flatMap((p) => p.used ?? []));
  if (!all2) return [`Whole cost of ${wave}: unknown`];
  const short = parts3.some((p) => !p.used || p.unknown.length);
  const figure2 = uses.some((u) => u.counts) ? "" : " --tokens <n>";
  const said2 = parts3.map((p) => `${p.name} ${!p.used ? "unknown" : `${many(p.used.tokens)}${p.unknown.length ? ` (unknown for ${p.unknown.join(", ")})` : ""}`}`).join(", ");
  return [
    `Whole cost of ${wave}: ${short ? "at least " : ""}${many(all2.tokens)} tokens (${kindsSaid(all2.counts)})`,
    `  ${said2}${parts3.at(-1).used || st.waves[wave]?.closed ? "" : `; the lead types: ldgr cost --wave ${wave}${figure2} "shared read"`}`
  ];
}
var spend_default = {
  id: "spend",
  on: { runs: ["paid-models"] },
  kinds: ["cost", "plan"],
  // Money already spent is never refused, so no decision can enforce these.
  advice: ["cost-over-guard", "cost-over-wave", "cost-over-task", "over-estimate", "cost-added"],
  dayOne: ["bad-amount", "bad-tokens", "bad-plan", "wave-mismatch", "guard-unrecorded", "plan-over-guard", "plan-over-wave", "plan-over-task"],
  rules: ["budget-exhausted", "over-budget", "cost-over-guard", "cost-over-wave", "cost-over-task", "over-estimate", "cost-added"],
  init: () => ({ rows: [], plans: bare(), runTasks: bare(), guard: void 0 }),
  /** Raising the limit, or taking it away, is the owner's, and so is raising the budget of a wave. Judged on the limit on record, not on today's settings. */
  approvalForms: { guard: (v, l) => l.kind === "decision" && (v === null || isAmount(v)), budget_of: (v, l) => l.kind === "decision" && typeof v === "string" && HAS_BUDGET.test(v) && isAmount(l.budget) },
  needsOwner(st, l) {
    if (l.kind !== "decision") return null;
    const more = raises(st, l);
    if (more || l.guard === void 0) return more;
    const was = S2(st).guard ?? null;
    if (was === null || l.guard !== null && l.guard <= was) return null;
    return l.guard === null ? `remove the spending limit of ${usd(was)}` : `raise the spending limit from ${usd(was)} to ${usd(l.guard)}`;
  },
  /** Off, nothing would hold the limit on record, and taking it away is the owner's. */
  busy(st) {
    const guard = guardOf(st);
    return guard == null ? null : [`a spending limit of ${usd(guard)} is recorded`, `the owner removes it first, in their own terminal: ${RUN} budget none`];
  },
  /** What a decision that switches this module on, or a new project, records about its settings. */
  opening: (config) => ({ guard: config.budget ?? null }),
  // The settings a line on record shows, for a config.yaml that has to be written again.
  recorded: (l) => l.kind === "decision" && l.guard !== void 0 ? { budget: l.guard } : null,
  assignId(st, l) {
    if (l.kind === "plan" && !l.plan) l.plan = nextId("E", Object.keys(S2(st).plans));
    if (l.kind !== "plan" && l.kind !== "cost") return;
    const o = origin(st, l);
    if (o.task && !l.task) l.task = o.task;
    if (o.wave && !l.wave) l.wave = o.wave;
  },
  check(st, l, { bad: bad2, soft, replay: replay2 }) {
    for (const f of MONEY) if (l[f] !== void 0 && !isAmount(l[f])) bad2("bad-amount", `${f} must be a number of zero or more, not ${JSON.stringify(l[f])}`, "give a plain figure in USD, such as 0.25");
    if (l.guard !== void 0 && l.guard !== null && !isAmount(l.guard)) bad2("bad-amount", `the guard is a number of zero or more, or none, not ${JSON.stringify(l.guard)}`, "ldgr budget <usd|none>");
    if (l.tokens !== void 0 && !(Number.isInteger(l.tokens) && l.tokens >= 0)) bad2("bad-tokens", `tokens must be a whole number, not ${JSON.stringify(l.tokens)}`, "give --tokens as a count");
    checkBudget(st, l, bad2, replay2);
    if (l.kind === "cost" || l.kind === "plan") {
      if (l.task && !st.tasks[l.task]) bad2("unknown-task", `no task "${l.task}"`, "name a task that exists, or none");
      if (l.wave && !st.waves[l.wave]) bad2("unknown-wave", `no wave "${l.wave}"`, "name a wave that exists, or none");
    }
    if (l.kind === "cost") {
      if (l.usd === void 0 && l.tokens === void 0) bad2("bad-amount", "a cost line states what was paid, or the tokens used", "add --usd <amount>, or --tokens <n>");
      if (l.plan && !S2(st).plans[l.plan]) bad2("bad-plan", `no plan "${l.plan}"`, "name the plan the cost settles, or none");
    }
    if (l.kind === "plan") {
      if (!(l.est_usd > 0)) bad2("bad-amount", "a plan reserves more than zero", "add --est <amount>");
      if (!PLAN_ID.test(l.plan) || S2(st).plans[l.plan]) bad2("bad-plan", `plan id "${l.plan}" is taken or not E<number>`, "leave the id out");
    }
    if (replay2) return;
    if (l.kind === "cost" || l.kind === "plan") checkOrigin(st, l, bad2);
    if (l.kind === "plan") checkPlan(st, l, bad2);
    if (["cost", "done"].includes(l.kind) && l.usd !== void 0) warnCost(st, l, soft);
    if (l.kind === "done" && l.usd !== void 0 && paidFor(st, l.task)) soft("cost-added", `${l.task} has ${usd(taskSpent(st, l.task))} already recorded: ${usd(l.usd)} is counted on top`, "give done only what was not recorded with ldgr cost");
    const t = st.tasks[l.task];
    if (l.kind === "start" && t && exhausted(st, t)) soft("budget-exhausted", `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, `do not keep spending: whoever leads decides, ${toMove(l.task)}`);
    if (l.kind === "verdict" && l.result === "pass" && t?.budget != null && taskSpent(st, t.id) > t.budget + EPS) soft("over-budget", `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, passedOver(st, l.task));
  },
  commit(st, l) {
    const m = S2(st);
    if (l.kind === "decision" && l.guard !== void 0) m.guard = l.guard;
    moveBudget(st, l);
    if (l.run && l.task && l.kind !== "cost") m.runTasks[l.run] = l.task;
    if (l.kind === "plan") {
      if (!isAmount(l.est_usd)) return;
      const o2 = origin(st, l);
      m.plans[l.plan] = { id: l.plan, est: l.est_usd, task: o2.task, wave: o2.wave, run: l.run ?? null, open: true };
      return;
    }
    const paid = l.usd ?? l.cost;
    const o = origin(st, l);
    const releases = settled4(st, l);
    const tokens = ["cost", "done", "verdict"].includes(l.kind) && Number.isInteger(l.tokens) && l.tokens >= 0 ? l.tokens : null;
    if (isAmount(paid) || tokens !== null) {
      m.rows.push({ usd: isAmount(paid) ? paid : null, tokens, date: day(l.ts), wave: o.wave, vendor: l.vendor ?? null, task: o.task, model: l.model ?? null, price: l.price ?? null });
    }
    for (const p of releases) p.open = false;
  },
  extend: {
    task: { flags: ["--budget"], usage: "[--budget <usd>]", line: ({ flag }) => ({ budget: toNumber(flag.one("--budget")) }) },
    wave: { flags: ["--budget"], usage: "[--budget <usd>]", line: ({ flag }) => ({ budget: toNumber(flag.one("--budget")) }) },
    // A finish that is refused over something else still spent its money.
    done: {
      flags: ["--cost", "--price", "--vendor"],
      usage: `[--cost <usd>] [--price <${PRICES.join("|")}>] [--vendor name]`,
      line: ({ flag }) => ({ usd: toNumber(flag.one("--cost")), ...flag.one("--price") === void 0 ? {} : { price: flag.one("--price") }, vendor: flag.one("--vendor") }),
      refused: ({ id, flag, st }) => {
        const x = flag.one("--cost"), had = st ? taskSpent(st, id) : 0;
        return !isAmount(toNumber(x)) ? null : had > 0 ? `${usd(had)} is recorded for ${id} already. Only if this is more money: ldgr cost --usd ${x} --task ${id}` : `the money was spent all the same, and can be recorded now: ldgr cost --usd ${x} --task ${id}`;
      }
    }
  },
  used: (st, l) => paidFor(st, l.task) ? null : `Cost of ${l.task} is unknown. If money was spent and you know how much: ldgr cost --usd <n> --task ${l.task}`,
  verbs: {
    cost: {
      usage: `cost --usd <n> | --tokens <n> [--task T1] [--wave W1] [--vendor name] [--model name] [--price <${PRICES.join("|")}>] [--plan E1] [--run R1] ["what"]`,
      flags: ["--usd", "--task", "--wave", "--vendor", "--tokens", "--model", "--price", "--plan", "--run"],
      line: ({ who, text: text2, flag }) => ({
        kind: "cost",
        who,
        usd: toNumber(flag.one("--usd")),
        task: flag.one("--task"),
        wave: flag.one("--wave"),
        vendor: flag.one("--vendor"),
        tokens: toNumber(flag.one("--tokens")),
        model: flag.one("--model"),
        price: flag.one("--price"),
        plan: flag.one("--plan"),
        run: flag.one("--run"),
        text: text2 || (flag.one("--usd") === void 0 ? "tokens used" : `cost ${flag.one("--usd")}`)
      })
    },
    plan: {
      usage: 'plan --est <usd> [--task T1] [--wave W1] [--run R1] ["what"]    reserve before spending',
      flags: ["--est", "--task", "--wave", "--run"],
      id: PLAN_ID,
      line: ({ id, who, text: text2, flag }) => ({
        kind: "plan",
        who,
        plan: id,
        est_usd: toNumber(flag.one("--est")),
        task: flag.one("--task"),
        wave: flag.one("--wave"),
        run: flag.one("--run"),
        text: text2 || `plan ${flag.one("--est") ?? ""}`
      })
    },
    budget: {
      usage: 'budget <usd|none> ["why"]    set the spending guard (ask the owner first)   |   budget <W1|T1> <usd> "why"    move the budget of a wave (the owner signs a raise) or a task',
      flags: ["--evidence"],
      run: ({ args, who, evidence: evidence2, reconfigure: reconfigure2, project, append: append2 }) => {
        const [value, ...why2] = args;
        if (HAS_BUDGET.test(value ?? "")) {
          const [figure2, ...said2] = why2, budget = toNumber(figure2);
          if (!isAmount(budget)) throw new Violation("bad-amount", `"${figure2 ?? ""}" is not an amount of zero or more`, toMove(value));
          if (!said2.length) throw new Violation("bad-amount", `say why the budget of ${value} moves`, toMove(value));
          const r = append2(project, { kind: "decision", who, budget_of: value, budget, text: `budget of ${value} set to ${usd(budget)}: ${said2.join(" ")}`, evidence: [{ type: "config", ref: `budget ${value}=${budget}` }, ...evidence2] }, { who });
          if (!r.ok) throw new Violation(r.why.split(": ")[0], r.why.split(": ").slice(1).join(": "), r.fix);
          console.log(`${r.lines[0].decision}: budget of ${value} set to ${usd(budget)}`);
          return 0;
        }
        const amount = value === "none" ? null : toNumber(value);
        if (amount !== null && !isAmount(amount)) throw new Violation("bad-amount", `"${value ?? ""}" is not an amount of zero or more`, "ldgr budget 50, or ldgr budget none");
        return reconfigure2(({ commit: commit3 }) => {
          const said2 = amount === null ? "removed" : `set to ${usd(amount)}`;
          const r = commit3({ budget: amount ?? void 0 }, {
            kind: "decision",
            who,
            guard: amount,
            text: `spending guard ${said2}${why2.length ? `: ${why2.join(" ")}` : ""}`,
            evidence: [{ type: "config", ref: `budget=${amount ?? "none"}` }, ...evidence2]
          });
          console.log(`${r.lines[0].decision}: spending guard ${said2}`);
          return 0;
        });
      }
    }
  },
  task: taskMoney,
  wave: (st, w) => ({ budget: w.budget ?? null, usd: spent(st, (e) => e.wave === w.id), ...w.budget == null ? {} : { said: waveSaid(st, w) } }),
  /** Why work is offered to nobody new: the owner says whether a wave gets more, whoever leads whether a task does. */
  holds: outOfMoney,
  brief: (st, t) => t.budget != null || paidFor(st, t.id) ? [`spend    ${unpaid(st, t) ? "unknown" : usd(taskSpent(st, t.id))}${t.budget != null ? ` of ${usd(t.budget)}` : ""}`] : [],
  go(st, { level, wave }) {
    if (level === "worker") return [];
    const sum2 = knownSpend(st), guard = guardOf(st), none = uncosted(st);
    const paid = sum2 === null ? `unknown${guard != null ? `, guard ${usd(guard)}` : ""}` : `${usd(sum2)}${guard != null ? ` of ${usd(guard)} guard` : ""}`;
    return [`Spend: ${paid}, ${usd(reserved(st))} reserved${none ? `, ${none} finished task${none === 1 ? " has" : "s have"} no recorded cost` : ""}`, ...budgetRows(st, level, wave), ...wave ? wholeCost(st, wave) : []];
  },
  view(st, { now: now2 }) {
    const money = entries(st);
    const by = (key) => [...S2(st).rows.reduce((m, r) => m.set(r[key] ?? "unknown", [...m.get(r[key] ?? "unknown") ?? [], r]), /* @__PURE__ */ new Map())].map(([name, rows]) => ({ name, usd: sumOrNull(rows, "usd"), tokens: sumOrNull(rows, "tokens") })).sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1) || (b.tokens ?? -1) - (a.tokens ?? -1));
    const waves = [...Object.values(st.waves), { id: null, budget: null }].map((w) => {
      const sum2 = knownSpend(st, (e) => e.wave === w.id, (t) => (t.wave ?? null) === w.id), budget = w.budget ?? null;
      return { wave: w.id ?? "no wave", usd: sum2, budget, ...sum2 === null ? { used: null, over: false } : share2(sum2, budget) };
    }).filter((w) => w.usd > 0 || w.budget != null);
    const sumBy = (key) => money.reduce((m, e) => m.set(key(e), round((m.get(key(e)) ?? 0) + e.usd)), /* @__PURE__ */ new Map());
    let cum = 0;
    const series = [...sumBy((e) => e.date)].sort((a, b) => a[0].localeCompare(b[0])).map(([date, x]) => ({ date, usd: x, cum: cum = round(cum + x) }));
    return {
      ...Object.fromEntries(FIGURES.map((f) => [f.id, f.of(st, now2)])),
      says: Object.fromEntries([...FIGURES, SHARE].map((f) => [f.id, f.says])),
      uncosted_tasks: unpaidTasks(st).map((t) => t.id),
      by_wave: waves,
      by_model: by("model"),
      by_price: by("price"),
      by_task: by("task").map(withGaps(st)),
      by_vendor: [...sumBy((e) => e.vendor ?? "unspecified")].map(([vendor, x]) => ({ vendor, usd: x })).sort((a, b) => b.usd - a.usd),
      series
    };
  },
  attention(st) {
    const out = [];
    const guard = guardOf(st);
    const set2 = st.config.budget ?? null;
    if ((S2(st).guard ?? null) !== set2) out.push({ type: "Approve", tone: "stop", why: `The spending limit in config.yaml (${orNone(set2)}) is not the recorded one (${orNone(S2(st).guard ?? null)}): plans are refused until ldgr budget records it`, href: "#/spend" });
    const committed2 = round(spent(st) + reserved(st));
    if (guard != null && left(st) < 0) out.push({ type: "Fix", owner: true, tone: "stop", why: `Spend and reservations are over the guard: ${usd(committed2)} of ${usd(guard)}`, href: "#/spend" });
    else if (guard > 0 && committed2 >= guard * 0.9) out.push({ type: "Approve", tone: "warn", why: `Spend and reservations are near the guard: ${usd(committed2)} of ${usd(guard)}`, href: "#/spend" });
    return [...out, ...overBudget(st)];
  }
};

// modules/tryout.mjs
var GRADER = "grader";
var PROOF = [{ type: "command", ref: "dry-run" }];
var AS_PROOF = "--evidence command:dry-run";
var INDENT = " ".repeat(22);
function call(d, who, command, answer2, told3 = []) {
  const tokens = Math.ceil(answer2.length / 4);
  d.read.set(who, (d.read.get(who) ?? 0) + tokens);
  d.out.push(`  ${who.padEnd(8)}reads ${String(tokens).padStart(4)}  ldgr ${command}`, ...told3.map((line) => `${INDENT}${line}`));
}
var now = (d) => new Date(d.at).toISOString();
function write2(d, who, command, line) {
  try {
    const { line: l, warnings } = apply(d.st, JSON.parse(serialise(d.st, { who, ts: now(d), ...line })));
    const next = nextAfter(d.st, l);
    const warned = warnings.map((w) => `warned: ${w.rule} (${w.text})`);
    call(d, who, command, [`${l.task} ${l.kind} recorded (${l.id})`, ...warned, ...next ? [`next: ${next}`] : []].join("\n"), warned);
    return true;
  } catch (e) {
    if (!(e instanceof Violation)) throw e;
    const refused = `refused: ${e.rule}: ${e.message}`;
    call(d, who, command, `${refused}
  fix: ${e.fix}`, [refused]);
    return false;
  }
}
function look(d, who, level, command, wave) {
  const ctx = { level, wave, who: level === "worker" ? who : void 0, config: d.config, now: now(d) };
  const screen3 = d.st.on.map((m) => m.screen?.(d.st, ctx)).find(Boolean);
  if (screen3) call(d, who, command, screen3);
}
function read3(d, who, id) {
  const next = nextFor(d.st, id, who);
  call(d, who, `brief ${id} --who ${who}`, `${brief(d.st, id)}${next ? `

next: ${next}` : ""}`);
}
function arrive(d, id) {
  const who = `a${++d.agents}`;
  look(d, who, "worker", `go --who ${who}`);
  read3(d, who, id);
  return who;
}
var start = (d, who, id) => write2(d, who, `start ${id} --who ${who}`, { kind: "start", task: id, text: `${id} started` });
function finish(d, who, id) {
  const t = d.st.tasks[id];
  for (let n = t.step + 1; n <= t.steps.length; n++) write2(d, who, `step ${id} ${n} --who ${who}`, { kind: "step", task: id, step: n, text: `${id} step ${n}` });
  const evidence2 = t.validator ? [...PROOF, { type: "validate", ref: "dry-run" }] : PROOF;
  return write2(d, who, `done ${id} --who ${who} ${AS_PROOF}`, { kind: "done", task: id, text: `${id} completed`, evidence: evidence2, claim: '{"dry_run":true}' });
}
function grade(d, id, result) {
  read3(d, GRADER, id);
  const t = d.st.tasks[id];
  const criteria = (t.acceptance.length ? t.acceptance : [t.title]).map((criterion) => ({ criterion, result }));
  return write2(d, GRADER, `verdict ${id} --result ${result} --who ${GRADER} ${AS_PROOF}`, { kind: "verdict", task: id, result, text: `${id} ${result}`, evidence: PROOF, criteria });
}
function goQuiet(d, first2, id) {
  d.out.push(`${INDENT}${first2} goes quiet`);
  const second = arrive(d, id);
  start(d, second, id);
  const minutes3 = (holdOf(d.st, d.st.tasks[id], now(d))?.minutes ?? 0) + 1;
  d.at += minutes3 * 6e4;
  d.out.push(`${INDENT}${minutes3} minutes pass`);
  return start(d, second, id) ? second : null;
}
function failOnce(d, id) {
  grade(d, id, "fail");
  const next = arrive(d, id);
  start(d, next, id);
  const why2 = "planted by the dry run";
  write2(
    d,
    GRADER,
    `postmortem ${id} --cause other --resolution retry --who ${GRADER} ${AS_PROOF} "${why2}"`,
    { kind: "postmortem", task: id, cause: "other", resolution: "retry", text: why2, evidence: PROOF }
  );
  return start(d, next, id) && finish(d, next, id) && grade(d, id, "pass");
}
function play(d, id, hard) {
  const t = d.st.tasks[id];
  d.out.push("", `${id} ${t.title}`);
  if (t.status === "completed") return grade(d, id, "pass");
  let who = arrive(d, id);
  if (!start(d, who, id)) return false;
  if (hard) who = goQuiet(d, who, id);
  if (!who || !finish(d, who, id)) return false;
  return hard ? failOnce(d, id) : grade(d, id, "pass");
}
var tasksOf2 = (st, wave) => Object.values(st.tasks).filter((t) => t.wave === wave && t.status !== "dropped");
function nextOf(st, wave, tried) {
  const toGrade = tasksOf2(st, wave).filter((t) => t.status === "completed").map((t) => t.id);
  return [...ready(st).map((x) => x.task), ...toGrade].find((id) => st.tasks[id].wave === wave && !tried.has(id));
}
function why(st, t) {
  if (t.status === "in_progress") return `is in hand by ${t.who}`;
  if (t.status === "blocked") return `waits for an answer to ${t.who}'s question`;
  if (t.status === "failed" && t.unexplained) return "failed, and why is not written";
  const needs = unmet(st, t);
  if (needs.length) return `waits for ${needs.join(", ")}`;
  return heldBy(st, t) ?? `is ${shown(st, t)}`;
}
function ending(d, wave) {
  const all2 = tasksOf2(d.st, wave), left2 = all2.filter((t) => t.status !== "passed");
  const read5 = [...d.read].map(([who, tokens]) => `${who} ${tokens}`).join(", ");
  const end = left2.length ? `${all2.length - left2.length} of ${all2.length} tasks of ${wave} passed.` : `All ${all2.length} tasks of ${wave} passed under the rules.`;
  return ["", ...left2.map((t) => `Not passed: ${t.id} ${why(d.st, t)}`), `Read in all: ${read5 || "nobody"} tokens (4 characters each)`, end];
}
function playWave(st, config, wave) {
  const d = { st, config, at: Date.now(), agents: 0, read: /* @__PURE__ */ new Map(), out: [
    `A dry run of ${wave}: the real rules, in memory, with stand-in agents. Nothing is written, and no card's command is run.`,
    "It shows what LDGR allows and refuses, not what a model would do.",
    ""
  ] };
  look(d, "lead", "planner", `go ${wave}`, wave);
  const tried = /* @__PURE__ */ new Set();
  let hard = true;
  for (let id = nextOf(st, wave, tried); id; id = nextOf(st, wave, tried)) {
    tried.add(id);
    const taken2 = st.tasks[id].status !== "completed";
    play(d, id, hard && taken2);
    if (taken2) hard = false;
  }
  return [...d.out, ...ending(d, wave)];
}
function tryWave({ st, config, args }) {
  const [wave, ...extra] = args;
  if (!wave || extra.length || !Object.hasOwn(st.waves, wave)) {
    console.error(`refused: ${wave && !extra.length ? `no wave "${wave}"` : "try takes one wave"}
  fix: ldgr try W1, for a wave that exists`);
    return 2;
  }
  console.log(playWave(st, config, wave).join("\n"));
  return 0;
}
var tryout_default = {
  id: "tryout",
  offer: { runs: ["agents"] },
  // off until asked for: it changes nothing about how work is done
  view: () => ({}),
  verbs: {
    try: { usage: "try W1    play a wave with stand-in agents, in memory: nothing is written", unsaid: true, run: tryWave }
  }
};

// modules/watch.mjs
var NAMES = { going_dark: "Going dark", in_isolation: "In isolation", deciding_alone: "Deciding alone", drifting: "Drifting", claiming_done: "Claiming done", repeating: "Repeating" };
var numbers = (st) => Object.fromEntries(Object.keys(NAMES).map((k) => [k, setting(st, `watch.${k}`)]));
var minutes2 = (from, to) => Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 6e4));
var cut2 = (s, most = 20) => String(s).length > most ? `${String(s).slice(0, most - 1)}…` : String(s);
var sign3 = (name, id, fact, more = {}) => ({ sign: name, id, fact, type: "Late", verb: "Read", command: `ldgr brief ${id}`, href: `#/task/${id}`, ...more });
function read4(f, l) {
  if (l.kind === "warning") {
    f.disordered ||= l.rule === "step-order";
    return;
  }
  if (l.kind === "done") f.doneAt = l.ts;
  if (l.kind === "note" && f.doneAt && normWho(l.who) !== f.who) f.looked.set(normWho(l.who), l.who);
  if (normWho(l.who) !== f.who) return;
  f.wrote = true;
  if (l.kind === "step") Object.assign(f, { stepAt: l.ts, unsure: l.sure === "low" ? l.step : null });
  if (l.kind === "block") Object.assign(f, { unsure: null, decided: null });
}
var onItsOwn = (l) => l.kind === "decision" && !l.pick && !l.from && !l.rule && !l.approves?.length;
var underWay2 = (t) => ["in_progress", "completed"].includes(t.status);
function sinceStarts(st) {
  const by = /* @__PURE__ */ new Map(), live = new Set(Object.values(st.tasks).filter(underWay2).map((t) => t.id));
  for (const l of st.lines.values()) {
    if (l.kind === "start" && live.has(l.task)) by.set(l.task, { who: normWho(l.who), at: l.ts, stepAt: l.ts, wrote: false, looked: /* @__PURE__ */ new Map() });
    else if (by.has(l.task)) read4(by.get(l.task), l);
    else if (onItsOwn(l)) {
      for (const f of by.values()) if (f.who === normWho(l.who)) f.decided = l.decision;
    }
  }
  return by;
}
function facts2(st, t, { record: record5, programs, n, now: now2 }) {
  const f = record5.get(t.id), heard2 = programs.get(t.id), said2 = st.said.get(normWho(t.who));
  const unsaid = minutes2(said2?.ts ?? t.lastTs, now2);
  return {
    st,
    t,
    f,
    heard: heard2,
    n,
    now: now2,
    name: cut2(t.who),
    quiet: heard2 ? Math.min(unsaid, heard2.quiet) : unsaid,
    // Work handed off, or left with a note by a program that then ended, has nobody to wait for.
    passed: heard2?.state === "left" || said2?.kind === "handoff" && [t.id, null].includes(said2.task)
  };
}
var subject = ({ t }) => t.id;
function darkSign(c, word) {
  const gone2 = c.heard?.state === "ended";
  return sign3(
    "going_dark",
    c.t.id,
    gone2 ? `${c.t.id} ended without a report from ${c.name}` : `${subject(c)}, no ${word} from ${c.name} for ${span(c.quiet)}`,
    { type: gone2 ? "Fix" : "Late", over: ["quiet", "stalled"], own: gone2 ? "your program ended with no note" : `no ${word} from you for ${span(c.quiet)}` }
  );
}
function isolationSign(c) {
  const waited = minutes2(c.f.at, c.now), calls = c.heard?.calls;
  return sign3(
    "in_isolation",
    c.t.id,
    `${subject(c)}, ${c.name} has written nothing since starting it, ${span(waited)}${calls ? `, ${calls} tool calls` : ""}`,
    { over: ["quiet", "stalled"], own: `nothing written since your start, ${span(waited)}` }
  );
}
function quietSign(c) {
  if (c.passed) return null;
  if (c.heard?.state === "ended" || c.heard && c.quiet >= c.n.going_dark) return darkSign(c, "word");
  if (c.f && !c.f.wrote && minutes2(c.f.at, c.now) >= c.n.in_isolation) return isolationSign(c);
  return c.quiet >= c.n.going_dark ? darkSign(c, "line") : null;
}
function driftSign(c) {
  const drift = (fact, own2) => sign3("drifting", c.t.id, `${c.t.id}, ${fact}`, { own: own2 });
  const [outside2] = c.heard?.outside ?? [];
  if (outside2) return drift(`${c.name} changed ${cut2(outside2, 30)}, which its card does not name`, `${cut2(outside2, 30)} is not on ${c.t.id}'s card`);
  if (c.f?.disordered) return drift("a step was closed out of order", "a step was closed out of order");
  if (c.passed || c.t.step >= c.t.steps.length) return null;
  const open2 = minutes2(c.f?.stepAt ?? c.t.lastTs, c.now);
  return open2 >= c.n.drifting ? drift(`no step closed for ${span(open2)}`, `no step closed for ${span(open2)}`) : null;
}
function aloneSign(c, isolated) {
  const alone = (fact, own2) => sign3("deciding_alone", c.t.id, `${c.t.id}, ${fact}`, { own: own2, ask: true });
  if (c.f?.unsure) return alone(`step ${c.f.unsure} closed unsure, no question asked`, `step ${c.f.unsure} closed unsure, no question asked`);
  if (c.f?.decided) return alone(`${c.name} wrote ${c.f.decided} mid-task and asked nothing`, `you wrote ${c.f.decided} and asked nothing`);
  const calls = c.heard?.calls;
  return !isolated && calls >= c.n.deciding_alone ? alone(`${calls} tool calls and no note or question`, `${calls} tool calls and no note or question`) : null;
}
function handSigns(c) {
  const time = quietSign(c) ?? driftSign(c);
  return [time, aloneSign(c, time?.sign === "in_isolation")];
}
var changedClaims = (st) => new Set(st.on.filter((m) => m.id === "recheck").flatMap((m) => m.attention?.(st) ?? []).map((a) => a.id));
function doneSign(st, t, { record: record5, n, now: now2 }) {
  const claim = (fact, verb = "Check") => sign3("claiming_done", t.id, fact, { type: "Grade", over: ["grade"], verb });
  const lost = st.root && missingProof(st.root, t.evidence);
  if (lost) return claim(`${t.id} is done, but ${cut2(`${lost.type}:${lost.ref}`, 30)} is not there`);
  const looked = [...record5.get(t.id)?.looked ?? []].filter(([key]) => !t.workers.has(key)).map(([, who]) => who);
  if (looked.length) return claim(looked.length > 1 ? `${t.id}, ${looked.length} agents looked and none graded it` : `${t.id}, ${cut2(looked[0])} left a note and no verdict`, "Read");
  if (t.step < t.steps.length) return claim(`${t.id} is done with ${t.steps.length - t.step} of ${t.steps.length} steps open`);
  const waited = minutes2(record5.get(t.id)?.doneAt ?? t.lastTs, now2);
  return waited >= n.claiming_done ? claim(`${t.id} is done, not graded for ${span(waited)}`, "Grade") : null;
}
function claimSign(st, t, shared) {
  if (shared.changed.has(t.id)) return sign3("claiming_done", t.id, `${t.id}'s claim no longer holds (verify-all)`, { type: "Fix", tone: "stop", over: ["claim", "grade"] });
  return t.status === "completed" ? doneSign(st, t, shared) : null;
}
var namesWord = (text2, word) => text2.toLowerCase().includes(word.toLowerCase()) && new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(text2);
function taggedLesson(st, id) {
  const held = st.mod.knowledge?.held?.[id] ?? [];
  const last = st.failures.findLast((x) => x.task === id);
  const said2 = [last?.text, last?.because?.text].filter((x) => x && !x.startsWith("see ")).join(" ");
  return st.mod.knowledge?.lessons.find((l) => held.includes(l.id) && l.pattern && namesWord(said2, l.pattern));
}
function failSign(st, t) {
  if (!t.failed || ["completed", "passed", "dropped"].includes(t.status)) return null;
  const again = (fact) => sign3("repeating", t.id, fact, { type: "Fix" });
  if (stuck(st, t.id)) return again(`${t.id} failed twice the same way`);
  const lesson = taggedLesson(st, t.id);
  return lesson ? again(`${t.id}'s fail names ${cut2(lesson.pattern)}, the tag of lesson ${lesson.id} its brief held`) : null;
}
function byCause(st, wave) {
  const causes = /* @__PURE__ */ new Map();
  for (const { task, because } of st.failures) {
    if (st.tasks[task].wave !== wave || !because || because.cause === "other") continue;
    causes.set(because.cause, (causes.get(because.cause) ?? /* @__PURE__ */ new Set()).add(task));
  }
  return [...causes];
}
function waveSigns(st, n) {
  const open2 = (id) => !["passed", "dropped"].includes(st.tasks[id].status);
  return Object.values(st.waves).filter((w) => !w.closed).flatMap((w) => byCause(st, w.id).filter(([, tasks]) => tasks.size >= n.repeating && [...tasks].some(open2)).map(([cause, tasks]) => sign3("repeating", w.id, `${w.id}, ${tasks.size} tasks failed from one cause, ${cause}`, { type: "Fix", command: `ldgr go ${w.id}`, href: `#/timeline/${w.id}` })));
}
function signs(st, now2) {
  const programs = new Map(st.on.flatMap((m) => m.running?.(st, { now: now2 }) ?? []).filter((a) => a.program || a.state === "ended").map((a) => [a.task, a]));
  const shared = { record: sinceStarts(st), programs, n: numbers(st), now: now2, changed: changedClaims(st) };
  const onTasks = Object.values(st.tasks).flatMap((t) => [...t.status === "in_progress" ? handSigns(facts2(st, t, shared)) : [], claimSign(st, t, shared), failSign(st, t)].filter(Boolean));
  return [...onTasks, ...waveSigns(st, shared.n)];
}
var item = (s) => {
  const said2 = `${NAMES[s.sign]}: ${s.fact}`;
  return { type: s.type, tone: s.tone ?? "warn", why: `${said2}. ${s.verb}: ${s.command}`, said: said2, href: s.href, id: s.id, sign: s.sign, ...s.over ? { over: s.over } : {} };
};
function ownCommand(st, s, who) {
  if (s.sign === "repeating") return s.command;
  if (s.ask) return `ldgr block ${s.id} "the exact question, max 15 words" --who ${shellWord(who)} --type <${blockTypes(st).join("|")}>`;
  return `ldgr note ${s.id} "what is done, what is next" --who ${shellWord(who)}`;
}
var watch_default = {
  id: "watch",
  on: { runs: ["agents"] },
  view: () => ({}),
  // each sign is in the view's attention list
  attention: (st, { now: now2 }) => signs(st, now2).map(item),
  /** For an agent with work in hand: the signs on it, said to it. For a planner: all of them, or those of one wave. A lead reads the most
   *  urgent from the attention list. */
  go(st, { level, who, now: now2, wave }) {
    if (level === "lead") return [];
    if (level === "planner") {
      const seen = signs(st, now2).filter((s) => !wave || s.id === wave || st.tasks[s.id]?.wave === wave);
      return seen.length ? ["Signs", ...seen.map((s) => `  ${item(s).why}`)] : [];
    }
    const mine2 = (s) => st.tasks[s.id]?.status === "in_progress" && normWho(st.tasks[s.id].who) === normWho(who);
    return signs(st, now2).filter(mine2).map((s) => `  ${NAMES[s.sign]}: ${s.own ?? s.fact}: ${ownCommand(st, s, who)}`);
  }
};

// modules/index.mjs
var modules_default = [foundation_default, journey_default, knowledge_default, patterns_default, recheck_default, reports_default, runs_default, sessions_default, sources_default, spend_default, standards_default, tryout_default, watch_default];

// core/store.mjs
var Refused = class extends Error {
  constructor(message, fix) {
    super(message);
    this.fix = fix;
  }
};
var NeedsOwner = class extends Refused {
  constructor(said2, key) {
    super(`this needs the owner: ${said2}`, "the owner runs it in their own terminal");
    this.said = said2;
    this.key = key;
  }
};
var owner2 = null;
function signWith(next) {
  owner2 = next;
}
var shellQuote = (s) => /^[\w@%+=:,./-]+$/.test(s) ? String(s) : `'${String(s).replace(/'/g, `'\\''`)}'`;
function parseYaml(file) {
  try {
    return browser_default.parse(readFileSync5(file, "utf8"));
  } catch (e) {
    throw new Refused(`${basename3(file)} is not valid YAML: ${e.message.split("\n")[0]}`, `fix ${shellQuote(file)}`);
  }
}
var moduleById = (id) => modules_default.find((m) => m.id === id);
var isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function linkTarget(file) {
  let p = file;
  for (let i = 0; i < 40; i++) {
    let s;
    try {
      s = lstatSync(p);
    } catch {
      return p;
    }
    if (!s.isSymbolicLink()) return p;
    p = resolve5(dirname5(p), readlinkSync(p));
  }
  throw new Refused(`${file} is a link that leads to itself`, "repair the link");
}
function writeAll(fd, data) {
  const buf = Buffer.from(data);
  for (let at = 0; at < buf.length; ) at += writeSync(fd, buf, at);
}
function durable(file, flags2, data, mode) {
  const fd = openSync(file, flags2, mode);
  try {
    writeAll(fd, data);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function writeAtomic(file, data) {
  const target = linkTarget(file);
  let mode = null;
  try {
    mode = statSync2(target).mode & 4095;
  } catch {
  }
  const tmp = `${target}.tmp-${process.pid}`;
  try {
    durable(tmp, "w", data, mode ?? 438);
    if (mode !== null) chmodSync(tmp, mode);
    renameSync(tmp, target);
  } catch (e) {
    try {
      rmSync(tmp, { force: true });
    } catch {
    }
    throw e;
  }
  let fd = null;
  try {
    fd = openSync(dirname5(target), "r");
    fsyncSync(fd);
  } catch {
  } finally {
    if (fd !== null) closeSync(fd);
  }
}
function projectIn(root, dir) {
  const ledger = join6(dir, "ledger.jsonl");
  return { root, dir, config: join6(dir, "config.yaml"), ledger, head: `${ledger}.head`, next: `${ledger}.next`, lock: `${ledger}.lock` };
}
function projectAt(root) {
  const r = whole(root);
  return projectIn(r, join6(r, ".ledger"));
}
var folderOf = (p) => `${relative2(p.root, p.dir) || "."}/`;
function programOf(p) {
  const folder2 = folderOf(p);
  return { folder: folder2, copy: folder2 !== `${NEW}/` && existsSync4(join6(p.dir, "ldgr.mjs")) ? `${folder2}ldgr.mjs` : null };
}
var NEW = ".ldgr";
var OLD = ".ledger";
var there = (path) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};
var has = (dir, ...files) => files.some((f) => existsSync4(join6(dir, f)));
var holdsLedger = (dir) => has(dir, "ledger.jsonl", "ledger.jsonl.head");
var isLedgerFolder = (dir) => has(dir, "ledger.jsonl.head");
var isWholeLedgerFolder = (dir) => isLedgerFolder(dir) && has(dir, "config.yaml");
function whereWeAre() {
  let now2;
  try {
    now2 = process.cwd();
  } catch {
    throw new Refused("the folder you are in no longer exists; nothing was changed", "cd to your project's folder, or name it whole: --project /path/to/your/project");
  }
  const typed4 = process.env.PWD ?? "";
  return isAbsolute3(typed4) && typed4.split(sep4).includes(NEW) && realOf(typed4) === realOf(now2) ? typed4 : now2;
}
var whole = (path) => isAbsolute3(path) ? resolve5(path) : resolve5(whereWeAre(), path);
function aboveLdgr(path) {
  for (const at of [whole(path), realOf(whole(path))]) {
    const parts3 = at.split(sep4), n = parts3.indexOf(NEW);
    if (n >= 0) return parts3.slice(0, n).join(sep4) || sep4;
  }
  return null;
}
var installs = () => [homeOf(), homeOf({})].map((at) => realOf(resolve5(at)));
var isInstall = (dir) => installs().includes(realOf(dir));
var ownsLdgr = (root) => there(join6(root, NEW)) && (holdsLedger(join6(root, NEW)) || has(join6(root, NEW), "config.yaml") || !isInstall(join6(root, NEW)));
var noLedger = (dir) => new Refused(`${dir}${sep4} holds no ledger`, "name the folder that holds it, such as --project .ldgr/v0, or put it back from version control");
function projectOf(above, dir) {
  const others = [dir, ...realOf(dir) === realOf(join6(above, NEW)) ? [above] : []].filter((at) => holdsLedger(join6(at, ".ledger")));
  if (others.length) throw new Refused(`${others[0]} holds two ledgers, .ldgr/ and .ledger/`, "move the one you do not use out of the folder");
  return projectIn(above, dir);
}
function refuseBeside(root) {
  const now2 = join6(root, NEW), old = join6(root, ".ledger");
  if (!ownsLdgr(root) || !holdsLedger(old) || holdsLedger(now2)) return;
  if (statSync2(now2, { throwIfNoEntry: false })?.isDirectory() && readdirSync5(now2).some((name) => holdsLedger(join6(now2, name)))) return;
  throw new Refused(`${now2} holds no ledger, and ${old}/ beside it does; nothing was changed`, `move the new one away: mv ${shellQuote(now2)} ${shellQuote(`${now2}.aside`)}`);
}
function projectHere(path) {
  const root = whole(path), above = aboveLdgr(root), now2 = join6(root, NEW), old = projectAt(root);
  if (holdsLedger(root) && above) return projectOf(above, root);
  if (isLedgerFolder(root) && basename3(root) !== basename3(old.dir)) throw new Refused(`${root} is a ledger's own folder`, "run it from the project this belongs to, or name that with --project <dir>");
  if (!ownsLdgr(root)) return there(old.dir) ? old : null;
  refuseBeside(root);
  if (!holdsLedger(now2) && !has(now2, "config.yaml")) throw noLedger(now2);
  return projectOf(root, now2);
}
function openProject(root) {
  const p = projectHere(root);
  if (!p && aboveLdgr(root)) throw noLedger(whole(root));
  if (!p) throw new Refused(`no .ldgr/ in ${whole(root)}`, `ldgr init --project ${shellQuote(whole(root))}`);
  if (basename3(p.dir) === OLD && !existsSync4(p.config)) throw new Refused(`${p.dir} has no config.yaml, so it is not an ldgr ledger; nothing was touched`, "point --project at a folder set up with ldgr init");
  if (settingsDamage(p)) throw damaged(p, damage(p));
  const { copy } = programOf(p);
  runsBy(copy && `node ${shellQuote(copy)}`);
  return p;
}
function nearestProject(from = whereWeAre()) {
  let d = resolve5(from);
  for (; ; ) {
    if (projectHere(d)) return openProject(d);
    const up = dirname5(d);
    if (up === d) return null;
    d = up;
  }
}
function findProject(from = whereWeAre()) {
  return nearestProject(from) ?? throwNone(from);
}
var throwNone = (from) => {
  throw new Refused(`no .ldgr/ here or above ${resolve5(from)}`, "run ldgr init, or name the project with --project <dir>");
};
var folderGone = () => new Refused("the ledger moved while this command waited, so nothing was written", "run it again");
function switchedOff(project, id) {
  let text2 = "";
  try {
    text2 = readFileSync5(project.ledger, "utf8");
  } catch {
  }
  if (!text2.includes(`"module ${id} off`)) return false;
  const turns = text2.split("\n").filter((line) => line.includes(`"module ${id} `)).flatMap((line) => {
    try {
      const l = JSON.parse(line);
      return l.kind === "decision" && l.evidence?.[0]?.type === "config" ? [l.text] : [];
    } catch {
      return [];
    }
  });
  return turns.at(-1)?.startsWith(`module ${id} off`) ?? false;
}
function readSound(project, cmd, given) {
  const config = readConfig(project);
  refuseDamaged(project, cmd, given);
  if (cmd === "check" || cmd === "verify") sayExtras(project);
  return config;
}
function readConfig(project) {
  if (!existsSync4(project.dir)) throw folderGone();
  const c = parseYaml(project.config);
  const wrong = (why2) => {
    throw new Refused(`config.yaml: ${why2}`, `fix ${shellQuote(project.config)}`);
  };
  if (!isObject(c)) wrong("it holds no settings");
  c.modules ??= [];
  if (!Array.isArray(c.modules)) wrong("modules is a list");
  for (const id of c.modules) if (!moduleById(id)) wrong(`unknown module "${id}" (known: ${modules_default.map((m) => m.id).join(", ")})`);
  const unlisted = modules_default.filter((m) => m.core && !c.modules.includes(m.id) && !switchedOff(project, m.id)).map((m) => m.id);
  c.modules.push(...unlisted);
  Object.defineProperty(c, "unlisted", { value: unlisted });
  if (c.budget != null && !isAmount(c.budget)) wrong(`budget must be a number of zero or more, not ${JSON.stringify(c.budget)}`);
  c.name = String(c.name ?? basename3(project.root));
  return c;
}
function updateConfig(project, changes) {
  const Y = browser_default;
  const doc = Y.parseDocument(readFileSync5(project.config, "utf8"), { intAsBigInt: true });
  for (const [k, v] of Object.entries(changes)) {
    if (v === void 0) doc.delete(k);
    else doc.set(k, v);
  }
  writeAtomic(project.config, doc.toString({ lineWidth: 0 }));
}
var RELEASE = "release.yaml";
var fingerprint = (file) => createHash6("sha256").update(readFileSync5(file)).digest("hex");
var isLitter = (file) => /(^|\/)(\.DS_Store|Thumbs\.db|\.[^/]*\.sw[a-p]|\.#[^/]*|#[^/]*#|[^/]*~)$/.test(file) || /(^|\/)\.(?!\.?(\/|$))/.test(file) && !file.startsWith("capabilities/");
var isRead = (file) => !isLitter(file) && /^((rules|capabilities)\/|patterns\/(.*\/)?)?[^/]*\.yaml$/.test(file);
function filesOf2(dir) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync5(d).sort()) {
      const p = join6(d, n);
      if (isLitter(relative2(dir, p).split(sep4).join("/"))) continue;
      let s;
      try {
        s = statSync2(p);
      } catch {
        throw new Refused(`${relative2(dirname5(dir), p)} is a link to nothing`, "remove the link, or restore the file it names");
      }
      if (s.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(dir);
  return out.map((p) => relative2(dir, p).split(sep4).join("/")).filter((p) => p !== RELEASE);
}
var versionNumbers = (v) => v.slice(1).split(".").map(Number);
function versions(project) {
  const dir = join6(project.dir, "contract");
  if (!existsSync4(dir)) return [];
  return readdirSync5(dir).filter((n) => /^v\d+\.\d+$/.test(n)).sort((a, b) => {
    const [x, y] = [versionNumbers(a), versionNumbers(b)];
    return x[0] - y[0] || x[1] - y[1];
  }).map((name) => ({ name, dir: join6(dir, name), release: existsSync4(join6(dir, name, RELEASE)) ? parseYaml(join6(dir, name, RELEASE)) : null }));
}
function nextVersion(project) {
  const last = versions(project).at(-1);
  if (!last) return "v1.0";
  const [major, minor] = versionNumbers(last.name);
  return `v${major}.${minor + 1}`;
}
function inside(dir, want, at = "") {
  return readdirSync5(join6(dir, at)).flatMap((n) => {
    const name = `${at}${n}`, path = join6(dir, name);
    const into = isDir(path) && (!isLink(path) || /^(rules$|capabilities$|patterns(\/|$))/.test(name) || Object.keys(want).some((f) => f.startsWith(`${name}/`)));
    return into ? inside(dir, want, `${name}/`) : [name];
  });
}
function compare(v, want = {}) {
  const now2 = inside(v.dir, want).filter((f) => f !== RELEASE);
  const wrong = (file) => {
    if (!now2.includes(file)) return "was removed after release";
    if (!isFile(join6(v.dir, file))) return "is a link to nothing";
    return fingerprint(join6(v.dir, file)) === want[file] ? null : "changed after release";
  };
  const more = now2.filter((f) => !Object.hasOwn(want, f)), added2 = more.filter(isRead);
  const faults = [
    ...Object.keys(want).filter((f) => !isLitter(f)).flatMap((f) => {
      const why2 = wrong(f);
      return why2 ? [`${v.name}/${f} ${why2}`] : [];
    }),
    ...added2.map((f) => `${v.name}/${f} ${isFile(join6(v.dir, f)) ? "was added after release" : "is a link to nothing"}`)
  ];
  return { faults, added: added2, extra: more.filter((f) => !added2.includes(f)).map((f) => `${v.name}/${f}`) };
}
var differences = (v, want) => compare(v, want).faults;
function verify2(project, releases = null) {
  const all2 = versions(project);
  const problems = [];
  for (const v of all2) {
    const record5 = releases?.[v.name];
    if (!record5 && !v.release) continue;
    if (releases && !record5) problems.push(`${v.name} is marked released but the ledger has no record of it (ldgr release ${v.name} --by <who> records it)`);
    if (record5 && !v.release) problems.push(`${v.name}/release.yaml was removed after release`);
    problems.push(...differences(v, record5?.files ?? v.release.files));
  }
  for (const name of Object.keys(releases ?? {})) if (!all2.some((v) => v.name === name)) problems.push(`${name} was released and its folder is gone`);
  return problems;
}
var draftProblems = (on, dir) => modules_default.filter((m) => on.includes(m.id)).flatMap((m) => m.problems?.(dir) ?? []);
var counted = (wrong) => `${wrong.length} problem${wrong.length > 1 ? "s" : ""} in its files
  ${wrong.join("\n").replaceAll("\n", "\n  ")}`;
function checkDraft(v, files, on, folder2) {
  const refuse3 = (why2, fix = `fix ${folder2}contract/${v.name}/ and release again`) => {
    throw new Refused(`not releasing ${v.name}: ${why2}`, fix);
  };
  const wrong = draftProblems(on, v.dir);
  if (wrong.length) refuse3(counted(wrong));
  const read5 = new Map(files.filter((f) => f.endsWith(".yaml")).map((f) => [f, parseYaml(join6(v.dir, f))]));
  const journey = read5.get("journey.yaml");
  if (read5.has("journey.yaml")) {
    if (!isObject(journey)) refuse3("journey.yaml holds no journey");
    for (const list3 of ["stages", "domains"]) {
      if (!Array.isArray(journey[list3]) || journey[list3].some((x) => !isObject(x) || !x.id)) refuse3(`journey.yaml: ${list3} is a list, each entry with an id`);
    }
    if (journey.domains.some((d) => d.capabilities !== void 0 && (!Array.isArray(d.capabilities) || d.capabilities.some((c) => typeof c !== "string")))) refuse3("journey.yaml: a domain lists capability ids");
  }
  for (const [file, data] of read5) if (file.startsWith("capabilities/") && !isObject(data)) refuse3(`${file} holds no capability`);
  const same4 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [file, data] of read5) {
    const template = file.startsWith("capabilities/") ? "capabilities/first-capability.yaml" : file;
    if (!["journey.yaml", "north-star.yaml", "experience.yaml", "capabilities/first-capability.yaml"].includes(template)) continue;
    if (same4(data, browser_default.parse(TEMPLATE.read(`contract-v1.0/${template}`)))) refuse3(`${file} is still the untouched placeholder`, "fill it in with your own words, or delete it if the project has none");
  }
}
var recordText = (name, { on, by, open: open2, files }) => `# Contract ${name} release record (written by ldgr; never edited).
${browser_default.stringify({ version: name.slice(1), released_on: on, released_by: by, open: open2, files }, { lineWidth: 0 })}`;
function releaseHeld(project, name, { by, open: open2 = [], ts, on = (ts ?? (/* @__PURE__ */ new Date()).toISOString()).slice(0, 10) }) {
  const { st, chain, config } = load(project);
  if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
  const all2 = versions(project);
  const drafts = all2.filter((v2) => !v2.release && !st.releases[v2.name]);
  const v = name ? all2.find((x) => x.name === name) : drafts.length === 1 ? drafts[0] : null;
  if (!v) throw new Refused(name ? `no contract/${name}/ to release` : `${drafts.length ? "more than one" : "no"} unreleased contract version`, drafts.length ? "name it: ldgr release v<n> --by <who>" : "make one with ldgr draft");
  const known2 = st.releases[v.name];
  if (known2) throw new Refused(`${v.name} was released on ${String(known2.ts).slice(0, 10)}; a change is a new version, never an edit`, "run ldgr draft, change that, release it");
  if (!by) throw new Refused("a release names who released it", "add --by <who>");
  refuseDamaged(project);
  const adopted = Boolean(v.release);
  let files;
  if (adopted) {
    const changed2 = differences(v, v.release.files);
    if (changed2.length) throw new Refused(`${v.name} was changed after release: ${changed2[0]}`, "restore it from version control");
    files = v.release.files ?? {};
  } else {
    const names2 = filesOf2(v.dir);
    checkDraft(v, names2, config.modules, folderOf(project));
    files = Object.fromEntries(names2.map((f) => [f, fingerprint(join6(v.dir, f))]));
    writeFileSync(join6(v.dir, RELEASE), recordText(v.name, { on, by, open: open2, files }), { flag: "wx" });
  }
  try {
    const r = appendHeld(project, { kind: "release", who: by, ts, version: v.name, files, ...open2.length ? { open: open2 } : {}, text: `contract ${v.name} released`.slice(0, 200) }, { who: by });
    if (!r.ok) throw new Refused(r.why, r.fix);
  } catch (e) {
    if (!adopted) rmSync(join6(v.dir, RELEASE), { force: true });
    throw e;
  }
  return { name: v.name, files: Object.keys(files).length, adopted };
}
var release = (project, name, options) => withLock(project.lock, () => releaseHeld(project, name, options));
var objects = (x) => Array.isArray(x) ? x.filter(isObject) : [];
var object = (x) => isObject(x) ? x : {};
var carried = (dir) => TEMPLATE.names().filter((n) => n.startsWith(`${dir}/`)).map((n) => [n.slice(dir.length + 1), TEMPLATE.read(n)]);
function readByModules(terms, on, dir) {
  for (const m of modules_default.filter((x) => x.reads && on.includes(x.id))) {
    let read5;
    Object.defineProperty(terms, m.id, { get: () => read5 === void 0 ? read5 = m.reads(dir) : read5 });
  }
  return terms;
}
function contract(project, on = []) {
  const v = versions(project).filter((x) => x.release).at(-1);
  if (!v) return null;
  const rd = (rel) => isRead(rel) && existsSync4(join6(v.dir, rel)) ? parseYaml(join6(v.dir, rel)) : null;
  const read5 = object(rd("journey.yaml"));
  const journey = {
    ...read5,
    stages: objects(read5.stages),
    domains: objects(read5.domains).map((d) => ({ ...d, capabilities: Array.isArray(d.capabilities) ? d.capabilities.filter((c) => typeof c === "string") : [] }))
  };
  const capDir = join6(v.dir, "capabilities");
  const files = existsSync4(capDir) ? readdirSync5(capDir).filter((f) => isRead(`capabilities/${f}`)).map((f) => f.slice(0, -5)).sort() : [];
  const placed2 = journey.domains.flatMap((d) => d.capabilities);
  const order = [.../* @__PURE__ */ new Set([...placed2.filter((id) => files.includes(id)), ...files])];
  const capabilities = /* @__PURE__ */ Object.create(null);
  for (const id of order) {
    const c = object(rd(`capabilities/${id}.yaml`));
    capabilities[id] = { ...c, goals: objects(c.goals), entities: Array.isArray(c.entities) ? c.entities : [] };
  }
  const experience = object(rd("experience.yaml"));
  const stories = Object.fromEntries(Object.entries(object(experience.stories)).filter(([, s]) => isObject(s)));
  const rules = rd("rules/ledger.yaml");
  return readByModules({
    version: v.name,
    journey,
    order,
    capabilities,
    experience: { ...experience, stories },
    northStar: object(rd("north-star.yaml")),
    rules: { ledger: isObject(rules) ? rules : null }
  }, on, v.dir);
}
function plugged2(project, on, terms) {
  const dir = join6(project.dir, "plugins");
  if (!existsSync4(dir)) return null;
  const found2 = {};
  for (const m of modules_default.filter((x) => x.plugins && on.includes(x.id))) {
    let read5;
    Object.defineProperty(found2, m.id, { get: () => read5 === void 0 ? read5 = m.plugins(dir, terms) : read5 });
  }
  return found2;
}
var RULES_BYTES = 8192;
function ownRules(project) {
  const file = join6(project.dir, "plugins", "rules.yaml");
  const wrong = (why2, fix) => ({ set: {}, faults: [{ file: "plugins/rules.yaml", why: why2, fix }] });
  try {
    lstatSync(file);
  } catch {
    return null;
  }
  try {
    const inside2 = join6(realpathSync3(project.dir), "plugins") + sep4;
    if (!statSync2(file).isFile() || !realpathSync3(file).startsWith(inside2)) return wrong("not a plain file in plugins/", "put the file itself there");
    if (statSync2(file).size > RULES_BYTES) return wrong(`over ${RULES_BYTES} bytes`, "keep in it only the numbers and lists you set");
    const counter = new browser_default.LineCounter(), doc = browser_default.parseDocument(readFileSync5(file, "utf8"), { lineCounter: counter, logLevel: "error" });
    if (doc.errors.length) return wrong(`line ${counter.linePos(doc.errors[0].pos[0]).line} is not readable YAML`, "correct the YAML on that line, or the one before it");
    return ownSettings(doc.toJS());
  } catch {
    return wrong("cannot be read", "make it a readable file of plain YAML");
  }
}
function settingsDamage(p) {
  const broken = (is2) => ({ said: [`${folderOf(p)}config.yaml ${is2}`], settings: true });
  let text2, read5;
  try {
    text2 = readFileSync5(p.config, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") return { said: [`${folderOf(p)}config.yaml cannot be read (${e.code})`], free: p.config, mode: "u+rw" };
    return { ...broken("is missing; without it this is not an ldgr ledger, and nothing was touched"), missing: true };
  }
  if (!text2.trim()) return broken("is empty");
  try {
    read5 = browser_default.parse(text2);
  } catch (e) {
    return broken(`is not valid YAML: ${e.message.split("\n")[0].replace(/:$/, "")}`);
  }
  return isObject(read5) ? null : broken("holds no settings");
}
function locked(path, said2, so) {
  try {
    accessSync(path, constants.W_OK);
  } catch (e) {
    if (e.code !== "ENOENT") return { said: [`${said2} cannot be written, so ${so}`], free: path, readable: true };
  }
  return null;
}
function ledgerLines(p, holding = "") {
  let text2 = "";
  try {
    text2 = readFileSync5(p.ledger, "utf8");
  } catch {
  }
  return text2.split("\n").filter((line) => line && line.includes(holding)).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}
var isFile = (path) => {
  try {
    return statSync2(path).isFile();
  } catch {
    return false;
  }
};
var isDir = (path) => {
  try {
    return statSync2(path).isDirectory();
  } catch {
    return false;
  }
};
var isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};
function blocker(p, path) {
  const parts3 = path.split("/");
  for (let i = 1; i <= parts3.length; i++) {
    const at = parts3.slice(0, i).join("/");
    let s;
    try {
      s = lstatSync(join6(p.dir, at));
    } catch {
      return null;
    }
    if (s.isSymbolicLink() || i < parts3.length && !s.isDirectory()) return at;
  }
  return null;
}
function releasedBytes(p, path, file, hash) {
  const is2 = (data) => data !== null && createHash6("sha256").update(data).digest("hex") === hash;
  const shipped2 = TEMPLATE.read(`contract-v1.0/${file}`);
  if (is2(shipped2)) return { data: shipped2, from: "the shipped one" };
  const held = shown3(p.dir, path);
  return is2(held) ? { data: held, from: "the one git holds" } : null;
}
function wayOf(p, name, record5) {
  const version = `contract/${name}`, dir = join6(p.dir, version), want = record5.files ?? {};
  const bad2 = Object.keys(want).filter((f) => !isLitter(f) && !(isFile(join6(dir, f)) && fingerprint(join6(dir, f)) === want[f]));
  const added2 = isDir(dir) ? compare({ name, dir }, want).added : [], unrecorded = !existsSync4(join6(dir, RELEASE));
  const links = [...new Set([...bad2, ...added2, ...unrecorded ? [RELEASE] : []].map((f) => blocker(p, `${version}/${f}`)).filter(Boolean))];
  if (links.includes("contract")) return { write: [], aside: [], lost: Object.keys(want) };
  const behind = (f) => links.some((l) => `${version}/${f}/`.startsWith(`${l}/`));
  const write3 = [], lost = [];
  for (const [file, hash] of Object.entries(want).filter(([f]) => bad2.includes(f) || behind(f))) {
    const back = isAbsolute3(file) || file.split("/").includes("..") ? null : releasedBytes(p, `${version}/${file}`, file, hash);
    if (back) write3.push({ file, ...back });
    else lost.push(file);
  }
  if (unrecorded || behind(RELEASE)) write3.push({ file: RELEASE, data: recordText(name, { on: String(record5.ts).slice(0, 10), by: record5.who, open: record5.open ?? [], files: want }), from: "from its record in the ledger" });
  const aside = [...links, ...[...bad2.filter((f) => there(join6(dir, f))), ...added2].filter((f) => !behind(f)).map((f) => `${version}/${f}`)];
  return lost.length ? { write: [], aside: [], lost } : { write: write3, aside, lost };
}
var records2 = (p) => [...new Map(ledgerLines(p, '"kind":"release"').filter((l) => l.kind === "release" && /^v\d+\.\d+$/.test(l.version)).map((l) => [l.version, l]))];
function contractDamage(p) {
  return records2(p).flatMap(([name, record5]) => {
    const dir = join6(p.dir, "contract", name);
    const said2 = !isDir(dir) ? [`${name} was released and its folder is gone`] : [...existsSync4(join6(dir, RELEASE)) ? [] : [`${name}/release.yaml was removed after release`], ...record5.files ? differences({ name, dir }, record5.files) : []];
    return said2.length ? [{ said: said2, version: name, way: () => wayOf(p, name, record5) }] : [];
  });
}
function sayExtras(p) {
  const extra = records2(p).flatMap(([name, { files }]) => {
    const dir = join6(p.dir, "contract", name);
    return files && isDir(dir) ? compare({ name, dir }, files).extra : [];
  });
  if (extra.length) console.log(`warned: in a released version, not released, and the contract does not read it: ${extra.slice(0, 6).join(", ")}${extra.length > 6 ? ` and ${extra.length - 6} more` : ""}`);
}
function damage(p) {
  const folder2 = folderOf(p);
  return [locked(p.ledger, `${folder2}ledger.jsonl`, "no work can be recorded"), settingsDamage(p) ?? locked(p.config, `${folder2}config.yaml`, "no module or setting can be changed"), ...contractDamage(p)].filter(Boolean);
}
var inGit = (dir) => {
  try {
    return String(execFileSync("git", ["-C", dir, "rev-parse", "--is-inside-work-tree"], { stdio: ["ignore", "pipe", "ignore"] })).trim() === "true";
  } catch {
    return false;
  }
};
function damaged(p, all2) {
  const folder2 = folderOf(p), at = dirname5(p.dir) === p.root ? p.root : p.dir;
  const ways = all2.filter((d) => d.way).map((d) => ({ version: d.version, ...d.way() }));
  const lost = ways.filter((w) => w.lost.length).map((w) => `${folder2}contract/${w.version}/`);
  const settings = all2.find((d) => d.settings);
  const mends = settings || ways.some((w) => w.write.length || w.aside.length);
  const fixes = [
    ...all2.filter((d) => d.free).map((d) => `chmod ${d.mode ?? "u+w"} ${shellQuote(d.free)}`),
    ...mends ? [`ldgr init --project ${shellQuote(at)}`] : [],
    ...lost.length ? [`put ${lost.join(" and ")} back from version control or a backup, in your own terminal: no copy here is the one released${inGit(p.dir) ? ` (git log --all -- ${lost.join(" ")} finds it)` : ""}`] : []
  ];
  const notes = [
    ...mends ? ["(init here writes back what is missing and writes over nothing: a file in the way is moved aside and kept)"] : [],
    ...settings && shown3(p.dir, "config.yaml") ? ["git holds the config.yaml last committed, and that is where it starts from"] : []
  ];
  const said2 = all2.flatMap((d) => d.said), more = said2.length - 6;
  return new Refused([...said2.slice(0, 6), ...more > 0 ? [`and ${more} more`] : []].join("\n  also: "), [fixes.join("\n  then: "), ...notes].join("\n  "));
}
var READS = /* @__PURE__ */ new Set(["go", "brief", "ready", "view", "serve", "check", "verify", "versions", "rules", "lessons", "has-source", "try"]);
var writesNothing = (cmd) => READS.has(cmd) || modules_default.some((m) => m.verbs?.[cmd]?.writesNothing);
var lists = (cmd) => cmd === "module" || modules_default.some((m) => m.verbs?.[cmd]?.lists);
var reading = (cmd, given) => writesNothing(cmd) || lists(cmd) && given.every((word) => ["list", "--who", "--project"].includes(word));
var SHOWS = /* @__PURE__ */ new Set(["view", "serve", "versions"]);
function refuseDamaged(p, cmd, given = []) {
  const all2 = cmd === "release" ? [] : damage(p);
  if (!all2.length) return;
  if (reading(cmd, given) && all2.every((d) => d.readable)) {
    const { message, fix } = damaged(p, all2);
    (cmd === "view" ? console.error : console.log)(`warned: ${message}
  fix: ${fix}`);
  } else if (!SHOWS.has(cmd)) throw damaged(p, all2);
}
var mendable = (d) => Boolean(d.settings) || Boolean(d.way && (({ write: write3, aside }) => write3.length + aside.length > 0)(d.way()));
function damagedAt(root) {
  let p;
  try {
    p = projectHere(root);
  } catch (e) {
    if (e instanceof Refused) return null;
    throw e;
  }
  if (!p || !holdsLedger(p.dir) || basename3(p.dir) === OLD && !existsSync4(p.config)) return null;
  const all2 = damage(p);
  if (!all2.length) return null;
  if (all2.some((d) => d.free) || !all2.some(mendable)) throw damaged(p, all2);
  return { project: p, all: all2 };
}
function heldSettings(p) {
  const text2 = shown3(p.dir, "config.yaml");
  try {
    const c = text2 && browser_default.parse(text2.toString("utf8"));
    return isObject(c) ? c : null;
  } catch {
    return null;
  }
}
var sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
var readOr = (file, dflt) => {
  try {
    return readFileSync5(file);
  } catch (e) {
    if (e.code === "ENOENT") return dflt;
    throw e;
  }
};
var readPin = (p) => readOr(p.head, null)?.toString("utf8").trim() ?? null;
var readIntent = (p) => readOr(p.next, null)?.toString("utf8").trim() ?? null;
var readLedger = (p) => readOr(p.ledger, Buffer.alloc(0));
var pinText = (n, last, size3) => `L${n} ${last ?? "-"} ${size3}`;
function createEmptyLedger(project) {
  writeFileSync(project.ledger, "");
  writeFileSync(project.head, `${pinText(0, null, 0)}
`);
}
function split(buf) {
  const lines = buf.toString("utf8").split("\n");
  const tail = lines.pop();
  return { lines, torn: tail !== "" };
}
var restore = (folder2) => `restore ${folder2} from version control (a person runs that, in their own terminal)`;
var wholePin = (project, fix) => fix?.replace(/ldgr pin-head( --adopt)?$/, (_, adopt = "") => {
  const at = dirname5(project.dir) === project.root ? project.root : project.dir;
  return `node ${shellQuote(TOOL)} pin-head${adopt} --project ${shellQuote(at)}`;
});
var wholeAdopt = (project, fix) => fix?.endsWith(" --adopt") ? wholePin(project, fix) : fix;
function halfLine(buf, pin) {
  const size3 = Number(pin?.split(" ")[2]), good = Number.isInteger(size3) && size3 < buf.length ? buf.subarray(0, size3) : null;
  return good && !buf.subarray(size3).includes(10) && judgePin(good, pin).ok ? buf.subarray(size3).toString("utf8") : null;
}
function judgePin(buf, pin, intent = null, folder2 = ".ldgr/") {
  const { lines, torn } = split(buf), RESTORE = restore(folder2);
  if (torn) {
    const half = halfLine(buf, pin);
    return { ok: false, torn: true, half, why: "the last line is cut off (a write did not finish, or the file was truncated)", fix: half ? "take the half line off, and keep every whole one: ldgr pin-head" : RESTORE };
  }
  if (pin === null) {
    return { ok: false, why: `the head pin ${folder2}ledger.jsonl.head is missing (every ledger has one from the start)`, fix: `${RESTORE}; if the ledger file is right, check its history and run ldgr pin-head --adopt` };
  }
  const n = lines.length;
  const want = pinText(n, n ? hashOf(lines[n - 1]) : null, buf.length);
  if (pin === want) return { ok: true };
  if (n >= 1 && pin === pinText(n - 1, n > 1 ? hashOf(lines[n - 2]) : null, buf.length - Buffer.byteLength(lines[n - 1]) - 1)) {
    if (intent === want) return { ok: false, behind: true, why: "the head pin is one line behind (a crash between writing the line and the pin)", fix: "run ldgr pin-head" };
    return { ok: false, why: "head pin mismatch: the file ends with a line ldgr was not writing, so it was added by hand", fix: RESTORE };
  }
  return {
    ok: false,
    why: `head pin mismatch: the pin says "${pin.slice(0, 80)}" but the file is "${want}" (a line was removed, added or edited outside ldgr)`,
    fix: `${RESTORE}; only if the file is right, delete ${folder2}ledger.jsonl.head by hand and run ldgr pin-head --adopt`
  };
}
function snapshot(p) {
  for (let i = 0; ; i++) {
    const pin = readPin(p);
    const intent = readIntent(p);
    const buf = readLedger(p);
    const s = judgePin(buf, pin, intent, folderOf(p));
    if (s.ok) return { buf, ...s };
    const holder = lockPid(p.lock);
    const writing = holder !== null && holder !== process.pid && alive2(holder);
    if (writing && pin) {
      const size3 = Number(pin.split(" ")[2]);
      if (Number.isInteger(size3) && size3 <= buf.length && judgePin(buf.subarray(0, size3), pin).ok) return { buf: buf.subarray(0, size3), ok: true };
    }
    if (i >= (writing ? 100 : 3)) return { buf, ...s };
    sleep(20);
  }
}
function load(project, { config = readConfig(project) } = {}) {
  const opts = { modules: modules_default, enabled: config.modules, config };
  let terms = null;
  let failure = null;
  try {
    terms = contract(project, config.modules);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    failure = { error: e.message, fix: e.fix };
  }
  opts.contract = terms;
  opts.plugins = plugged2(project, config.modules, terms);
  opts.own = ownRules(project);
  const snap = snapshot(project);
  const { lines } = split(snap.buf);
  let st = null;
  if (!failure && snap.torn) failure = { error: snap.why, fix: snap.fix };
  if (!failure) {
    try {
      st = replay(snap.buf.toString("utf8"), opts);
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      failure = { error: `line ${e.line}: ${e.rule}: ${e.message}`, fix: e.fix, rule: e.rule, line: e.line };
    }
  }
  if (!failure && !snap.ok) failure = { error: snap.why, fix: wholeAdopt(project, snap.fix) };
  const state = failure ? empty(opts) : st;
  state.files = Object.fromEntries(kept2().map((n) => [n, readKept(project, n)]));
  state.root = project.root;
  const chain = { ok: !failure, lines: lines.length, head: lines.length ? hashOf(lines.at(-1)).slice(0, 12) : "", error: failure?.error ?? null, fix: failure?.fix ?? null };
  return { st: state, chain, config, contract: terms, buf: snap.buf };
}
var kept2 = () => modules_default.flatMap((m) => m.files ?? []);
var lockFor = (name) => name.replace(/\.\w+$/, ".lock");
var readKept = (project, name) => {
  try {
    return readFileSync5(join6(project.dir, name), "utf8");
  } catch {
    return null;
  }
};
function keep(project, name, change, { waitMs = 500 } = {}) {
  const file = join6(project.dir, name);
  try {
    return withLock(join6(project.dir, lockFor(name)), () => {
      for (const n of readdirSync5(project.dir)) if (n.startsWith(`${name}.tmp-`) && !alive2(Number(n.slice(name.length + 5)))) rmSync(join6(project.dir, n), { force: true });
      const text2 = change(readKept(project, name));
      if (text2 != null) writeAtomic(file, text2);
      return true;
    }, { waitMs });
  } catch (e) {
    if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
    return false;
  }
}
var ignoredKept = () => kept2().flatMap((n) => [n, `${lockFor(n)}*`]);
function ignoreKept(project) {
  const file = join6(project.dir, ".gitignore"), now2 = readKept(project, ".gitignore") ?? "";
  const missing3 = ignoredKept().filter((l) => !now2.split(/\r?\n/).includes(l));
  if (missing3.length) writeAtomic(file, `${now2}${now2 && !now2.endsWith("\n") ? "\n" : ""}${missing3.join("\n")}
`);
}
var tools = (project) => ({
  root: project.root,
  load: () => load(project),
  /** What `setting` reads the project's numbers from, without a replay. */
  rules: () => {
    let terms = null;
    try {
      terms = contract(project);
    } catch {
    }
    return { contract: terms, own: ownRules(project) };
  },
  kept: (name) => readKept(project, name),
  keep: (name, change, opts) => keep(project, name, change, opts)
});
function alive2(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function lockPid(lock) {
  const text2 = readOr(lock, null)?.toString("utf8").trim();
  return text2 && /^\d+$/.test(text2) ? Number(text2) : null;
}
var ageMs = (file) => {
  try {
    return Date.now() - statSync2(file).mtimeMs;
  } catch {
    return 0;
  }
};
function tryLock(lock) {
  const mine2 = `${lock}.${process.pid}.${Math.random().toString(36).slice(2, 8)}`;
  writeFileSync(mine2, `${process.pid}
`);
  try {
    linkSync(mine2, lock);
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    if (!["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP"].includes(e.code)) throw e;
    try {
      writeFileSync(lock, `${process.pid}
`, { flag: "wx" });
      return true;
    } catch (x) {
      if (x.code === "EEXIST") return false;
      throw x;
    }
  } finally {
    unlinkSync(mine2);
  }
}
function take2(lock) {
  try {
    return tryLock(lock);
  } catch (e) {
    if (e.code === "ENOENT" && !existsSync4(dirname5(lock))) throw folderGone();
    throw e;
  }
}
var remove = (file) => {
  try {
    unlinkSync(file);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
};
var abandoned = (lock) => {
  const pid = lockPid(lock);
  return pid === null ? ageMs(lock) > 1e4 : !alive2(pid);
};
function reclaim(lock) {
  if (!existsSync4(lock) || !abandoned(lock)) return false;
  const gate = `${lock}.reclaim`;
  if (!tryLock(gate)) {
    if (abandoned(gate)) remove(gate);
    return false;
  }
  try {
    if (existsSync4(lock) && abandoned(lock)) remove(lock);
    return true;
  } finally {
    remove(gate);
  }
}
function withLock(lock, fn, { waitMs = Number(process.env.LDGR_LOCK_WAIT_MS) || 6e4 } = {}) {
  const start2 = Date.now();
  while (existsSync4(lock) || !take2(lock)) {
    if (reclaim(lock)) continue;
    if (Date.now() - start2 > waitMs) throw new Refused(`the ledger is locked by process ${lockPid(lock) ?? "unknown"} (${lock})`, "wait for it to finish; if no writer is running, remove the lock file");
    sleep(1 + Math.floor(Math.random() * Math.max(2, 24 - (Date.now() - start2) / 10)));
  }
  try {
    return fn();
  } finally {
    if (lockPid(lock) === process.pid) remove(lock);
  }
}
function unsignedContract(project, st) {
  const v = versions(project).filter((x) => x.release).at(-1);
  if (!v || !Object.keys(st.releases).length) return null;
  const record5 = st.releases[v.name];
  if (!record5) return { why: `the contract in use was not released by the owner: ${v.name} has no release on record`, fix: `remove ${folderOf(project)}contract/${v.name}/, or the owner releases it: ldgr release ${v.name} --by <name>` };
  const [changed2] = differences(v, record5.files);
  return changed2 ? { why: `the contract in use was not released by the owner: ${changed2}`, fix: `restore ${folderOf(project)}contract/${v.name}/ from version control` } : null;
}
function checkProof(project, l) {
  const lost = l.imported ? void 0 : missingProof(project.root, l.evidence);
  if (lost) throw new Violation("proof-missing", `${lost.type}:${lost.ref} is not there: looked for ${lost.looked}`, 'name a file that exists, from the project folder, or cite what you ran: --evidence command:"npm test"');
  checkCard(project.root, l);
}
function checkCard(root, l) {
  if (l.kind !== "task" || l.imported || l.card === void 0) return;
  const outside2 = (rel) => rel === ".." || rel.startsWith(`..${sep4}`) || isAbsolute3(rel);
  const path = resolve5(root, l.card);
  if (outside2(relative2(root, path))) throw new Violation("card-outside", "the card is outside the project", "keep it in the project, so whoever is sent can read it");
  if (!existsSync4(path)) throw new Violation("card-missing", `the card ${l.card} is not there`, "write it first, or name it by its path from the project's folder");
  if (outside2(relative2(realpathSync3(root), realpathSync3(path)))) throw new Violation("card-outside", "the card is outside the project", "keep it in the project, so whoever is sent can read it");
  if (statSync2(path).isDirectory()) throw new Violation("card-folder", `the card ${l.card} is a folder`, "name the file");
}
function judged(project, st, raw, said2) {
  const l = JSON.parse(raw);
  let r = null, unsigned3 = null;
  try {
    r = apply(st, l);
  } catch (e) {
    if (!(e instanceof Violation && ["needs-owner", "no-key"].includes(e.rule))) throw e;
    unsigned3 = new NeedsOwner(said2, st.owner?.key ?? null);
  }
  checkProof(project, l);
  if (unsigned3) throw unsigned3;
  return r;
}
function alreadyThere(st, l, ts) {
  const had = repeatOf(st, l);
  return had && { id: had.id, line: had.line ?? { ...l, ts } };
}
function completed(st, typed4) {
  const line = { ...typed4, ts: typed4.ts ?? (/* @__PURE__ */ new Date()).toISOString() };
  for (const m of st.on) m.fill?.(st, line);
  return line;
}
function appendHeld(project, lines, { who, once }) {
  const { st, chain, buf } = load(project);
  if (!chain.ok) return { ok: false, why: `${chain.error}`, fix: chain.fix, broken: true };
  const raws = [], done = [], warnings = [];
  const add = (line) => {
    const l = JSON.parse(serialise(st, line));
    const said2 = l.kind === "key" ? null : needsOwner(st, l);
    if (owner2 && (l.kind === "key" || said2 && st.owner)) {
      if (said2 && owner2.said !== null && owner2.said !== said2) throw new Refused("what you signed changed while you typed, so nothing was written", "run the command again and read it once more");
      l.sig = { key: l.kind === "key" ? st.owner?.key.key ?? l.key : st.owner.key.key, value: owner2.sign(signedBytes(st.owner?.project ?? l.project, l)) };
    }
    const raw = JSON.stringify(l);
    const r = judged(project, st, raw, said2);
    raws.push(raw);
    return r;
  };
  const repeated = [];
  try {
    const made = typeof lines === "function" ? lines(st) : lines;
    for (const typed4 of [made].flat()) {
      const l = completed(st, typed4), { ts } = l;
      const had = once && alreadyThere(st, l, ts);
      if (had) {
        repeated.push(had);
        continue;
      }
      const r = add(l);
      done.push(r.line);
      for (const w of r.warnings) {
        add({ kind: "warning", who, ts, rule: w.rule, text: w.text, fix: w.fix, about: r.line.id, ...r.line.task ? { task: r.line.task } : {} });
        warnings.push(w);
      }
    }
  } catch (e) {
    if (e instanceof Violation) return { ok: false, why: `${e.rule}: ${e.message}`, fix: e.fix, rule: e.rule };
    throw e;
  }
  const unreleased = st.owner && raws.length ? unsignedContract(project, st) : null;
  if (unreleased) return { ok: false, ...unreleased };
  writeLines(project, st, raws, buf.length);
  return { ok: true, ids: done.map((l) => l.id), lines: done, warnings, repeated, st };
}
function writeLines(project, st, raws, size3) {
  raws.forEach((raw, i) => {
    const after2 = size3 + Buffer.byteLength(raw) + 1;
    const pin = `${pinText(st.n - raws.length + i + 1, hashOf(raw), after2)}
`;
    try {
      writeAtomic(project.next, pin);
      durable(project.ledger, "a", `${raw}
`);
      writeAtomic(project.head, pin);
    } catch (e) {
      try {
        if (statSync2(project.ledger).size > size3) truncateSync(project.ledger, size3);
      } catch {
      }
      throw new Refused(`the line could not be written (${e.code ?? e.message})${i ? `; ${i} of ${raws.length} lines were` : "; the ledger is as it was"}`, "free disk space or fix the permissions, then run the command again");
    }
    size3 = after2;
  });
  if (raws.length) remove(project.next);
}
function append(project, lines, { who = "ldgr", once = false } = {}) {
  return withLock(project.lock, () => appendHeld(project, lines, { who, once }));
}
function reconfigure(project, fn, { who = "agent" } = {}) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const { st, chain } = load(project, { config });
    if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
    const commit3 = (changes, lines = []) => {
      const before = readFileSync5(project.config, "utf8");
      updateConfig(project, changes);
      if (![lines].flat().length) return { ok: true, lines: [] };
      try {
        const r = appendHeld(project, lines, { who });
        if (!r.ok) throw new Refused(r.why, r.fix);
        return r;
      } catch (e) {
        writeAtomic(project.config, before);
        throw e;
      }
    };
    return fn({ config, st, commit: commit3 });
  });
}
var shown3 = (dir, file) => {
  try {
    return execFileSync("git", ["-C", dir, "show", `HEAD:./${file}`], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 });
  } catch {
    return null;
  }
};
var committed = (project) => shown3(project.dir, "ledger.jsonl") ?? (project.dir === join6(project.root, NEW) ? shown3(project.root, ".ledger/ledger.jsonl") : null);
function mend(project, half, size3, pin) {
  const want = pinText(Number(pin.slice(1).split(" ")[0]) + 1, hashOf(half), size3 + 1);
  if (readIntent(project) === want) {
    durable(project.ledger, "a", "\n");
    writeAtomic(project.head, `${want}
`);
    remove(project.next);
    return "finished the last line: only its ending was missing";
  }
  truncateSync(project.ledger, size3 - Buffer.byteLength(half));
  remove(project.next);
  return `took off a half line that was never recorded; every whole line is kept. If it was yours, type it again: ${half.slice(0, 80)}`;
}
function pinHead(project, { adopt = false } = {}) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const buf = readLedger(project);
    const pin = readPin(project);
    const s = judgePin(buf, pin, readIntent(project), folderOf(project));
    if (s.torn && !s.half) throw new Refused(`not pinning: ${s.why}`, s.fix);
    const unmended = () => new Refused(s.why, wholeAdopt(project, s.fix));
    let st;
    try {
      st = replay(buf.subarray(0, buf.length - Buffer.byteLength(s.half ?? "")).toString("utf8"), { modules: modules_default, enabled: config.modules, config, contract: contract(project) });
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      throw new Refused(`not pinning a broken ledger: line ${e.line}: ${e.rule}: ${e.message}`, restore(folderOf(project)));
    }
    if (s.half) return mend(project, s.half, buf.length, pin);
    const want = pinText(st.n, st.last, buf.length);
    const write3 = () => {
      writeAtomic(project.head, `${want}
`);
      remove(project.next);
    };
    if (pin === want) return `pin already current: ${st.n} lines`;
    if (pin !== null) {
      if (!s.behind) throw unmended();
      write3();
      const l = [...st.lines.values()].at(-1);
      return `pin was one line behind; adopted ${l.id} (${l.kind} by ${l.who}: ${String(l.text ?? l.title).slice(0, 80)})`;
    }
    if (!adopt) throw unmended();
    const head = committed(project);
    if (head && !buf.subarray(0, head.length).equals(head)) throw new Refused("not pinning: the committed ledger is not the start of this file, so history was rewritten", restore(folderOf(project)));
    write3();
    return `pinned ${st.n} lines; ${head ? "they continue the copy committed in git" : "git could not confirm this history (there is no committed copy to compare)"}`;
  });
}

// core/terminal.mjs
function secretAsker() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return null;
  let early = "";
  return (question) => new Promise((done, stop) => {
    const keys = process.stdin;
    let typed4 = [], over = false;
    const end = (error) => {
      over = true;
      keys.off("data", take3);
      keys.setRawMode(false);
      keys.pause();
      process.stderr.write("\n");
      if (error) stop(error);
      else done(typed4.join(""));
    };
    const take3 = (chunk) => {
      if (String(chunk).startsWith("\x1B")) return;
      const chars = [...String(chunk)];
      for (let i = 0; i < chars.length && !over; i++) {
        const c = chars[i];
        if (c === "\r" || c === "\n") {
          early = chars.slice(i + 1).join("").replace(/^\n/, "");
          end();
        } else if (c === "" || c === "") end(new Refused("stopped: nothing was signed"));
        else if (c === "" || c === "\b") typed4.pop();
        else if (c >= " ") typed4.push(c);
      }
    };
    keys.setEncoding("utf8");
    keys.setRawMode(true);
    process.stderr.write(question);
    keys.on("data", take3);
    keys.resume();
    if (early) {
      const kept3 = early;
      early = "";
      take3(kept3);
    }
  });
}

// core/view.mjs
var FEED_MAX = 200;
var DAY2 = 864e5;
var textOf = (l) => `${l.pick ? `${l.areas?.[0]}: ${l.pick === "none" ? "no tool needed" : l.pick}. ` : l.approves?.length ? `yes to ${l.approves.join(", ")}. ` : ""}${l.text ?? l.title ?? ""}`;
function lookup(st, id) {
  const said2 = st.decisionLog.filter((x) => x.id === id), d = said2.at(-1), w = Object.hasOwn(st.waves, id ?? "") ? st.waves[id] : null;
  const found2 = d ? { ...d, text: textOf(d), rows: [`${String(d.ts).slice(0, 10)} by ${d.who}${d.areas.length ? ` · area ${d.areas.join(", ")}` : ""}`, `proof ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(", ")}`, ...said2.slice(-2, -1).map((x) => `before: ${textOf(x)}`)] } : w ? { text: w.title, rows: [w.goal, `ldgr go ${id} shows its work`] } : st.on.map((m) => m.named?.(st, id)).find(Boolean);
  if (!found2) return null;
  return [...wrapped(id, found2.text), ...found2.rows.filter(Boolean).flatMap((r) => wrapped("", r)), ...found2.replaced_by ? wrapped("", `replaced by ${found2.replaced_by}`) : []].join("\n");
}
var merged = (st, hook, base, item2) => st.on.reduce((out, m) => Object.assign(out, m[hook]?.(st, item2) ?? {}), base);
function reader(st) {
  const asked = /* @__PURE__ */ new Map(), marks = /* @__PURE__ */ new Map();
  for (const l of st.lines.values()) {
    if (l.kind === "block") asked.set(l.task, l.type);
    else if (l.kind === "reply") marks.set(l.id, l.sig ? "" : answerMark(st, asked.get(l.task)));
  }
  return (l) => `${textOf(l)}${marks.get(l.id) ?? ""}`;
}
function taskViews(st, now2, read5) {
  const late2 = stale(st, now2, staleHours(st));
  const histories = /* @__PURE__ */ new Map();
  for (const l of st.lines.values()) {
    if (!l.task) continue;
    if (!histories.has(l.task)) histories.set(l.task, []);
    histories.get(l.task).push({ ts: l.ts, kind: l.kind, who: l.who, text: read5(l), evidence: l.evidence ?? [] });
  }
  return Object.values(st.tasks).map((t) => {
    const told3 = answered(st, t), status = told3 ? "answered" : stateNow(st, t);
    const { tone, label, detail } = say(st, t, late2);
    return merged(st, "task", {
      id: t.id,
      title: t.title,
      why: t.why,
      status,
      lane: laneOf(st, t),
      tone,
      label,
      detail,
      blocker: status === "blocked" ? t.blockType : null,
      who: t.who,
      wave: t.wave,
      stage: t.stage,
      domain: t.domain,
      capability: t.capability,
      goal: t.goal,
      steps: t.steps.map((x, i) => ({ text: x, done: i < t.step })),
      acceptance: t.acceptance,
      needs: t.needs.map((n) => ({ id: n, title: st.tasks[n].title, label: say(st, st.tasks[n], late2).label })),
      validator: t.validator,
      priority: t.priority,
      severity: t.severity,
      blast: t.blast,
      attempts: t.attempts,
      notes: t.notes,
      evidence: t.evidence,
      verdict: t.verdict,
      used: { ...t.used },
      rerun: null,
      claim: null,
      claim_changed: false,
      usd: null,
      areas: [],
      moves: [],
      practices: [],
      parts: [],
      last: t.lastTs,
      history: histories.get(t.id) ?? []
    }, t);
  });
}
var lane = (id) => LANES.find((l) => l.id === id).says;
var COUNTS = [
  { id: "total", says: "Every task filed, except dropped ones.", of: (t) => TALLY.total(t) },
  { id: "passed", says: lane("passed"), of: (t) => TALLY.passed(t) },
  { id: "live", says: lane("in_progress"), of: (t) => t.status === "in_progress" },
  { id: "awaiting", says: lane("awaiting"), of: (t) => t.lane === "awaiting" },
  { id: "stuck", says: lane("needs"), of: (t) => t.lane === "needs" },
  { id: "ready", says: "Tasks that can be started now.", of: (t, next) => next.includes(t.id) }
];
var counted2 = (tasks, next) => Object.fromEntries(COUNTS.map((c) => [c.id, tasks.filter((t) => c.of(t, next)).length]));
var workOf = (tasks) => {
  const live = tasks.filter((t) => TALLY.total(t)), open2 = live.filter((t) => !TALLY.passed(t));
  const steps = (list3, done) => list3.reduce((n, t) => n + t.steps.filter((s) => s.done === done).length, 0);
  return { tasks: { passed: live.length - open2.length, left: open2.length }, steps: { closed: steps(live, true), open: steps(open2, false) } };
};
function leftOf(st, tasks, contract2) {
  const module = st.on.find((m) => m.places?.(st, { contract: contract2 }));
  const places = module?.places(st, { contract: contract2 });
  const at = new Map(places ? tasks.map((t) => [t.id, places.of(st.tasks[t.id])]) : []);
  const where = (keep2) => workOf(tasks.filter((t) => keep2(at.get(t.id))));
  const phases = (places?.phases ?? []).map((p) => ({ id: p.id, name: p.name, ...where((x) => x.phase === p.id), loose: where((x) => x.phase === p.id && !x.area), areas: p.areas.map((a) => ({ id: a.id, name: a.name, ...where((x) => x.area === a.id) })) }));
  return { ...workOf(tasks), phases, adrift: places ? where((x) => !x.area && !places.phases.some((p) => p.id === x.phase)) : null };
}
var first = (t, kind) => t.history.find((h) => h.kind === kind)?.ts;
var TYPICAL = [
  { id: "attempts", says: "How many times a task was started before it passed.", of: (t) => t.attempts || null },
  { id: "seconds", says: "From a task's first start to its last finish, waiting included.", of: (t) => {
    const from = first(t, "start"), to = t.history.findLast((h) => h.kind === "done")?.ts;
    return from && to ? Math.max(0, (Date.parse(to) - Date.parse(from)) / 1e3) : null;
  } },
  { id: "tokens", says: "Tokens recorded on a task.", of: (t) => t.used.tokens },
  { id: "usd", says: "Cost recorded on a task.", of: (t) => t.usd }
];
function typicalOf(tasks) {
  const done = tasks.filter((t) => TALLY.passed(t));
  const mid = (list3) => {
    const s = [...list3].sort((a, b) => a - b), at = s.length >> 1;
    return !s.length ? null : s.length % 2 ? s[at] : Number(((s[at - 1] + s[at]) / 2).toPrecision(12));
  };
  return {
    of: done.length,
    ...Object.fromEntries(TYPICAL.map((x) => {
      const got = done.map((t) => x.of(t)).filter((v) => v !== null && v !== void 0);
      return [x.id, { mid: mid(got), n: got.length }];
    })),
    says: Object.fromEntries(TYPICAL.map((x) => [x.id, x.says]))
  };
}
var byWave = (st, tasks) => Object.fromEntries([...Object.keys(st.waves), "~none"].map((id) => [id, tallied(tasks.filter((t) => (st.waves[t.wave] ? t.wave : "~none") === id))]));
var byGoal = (tasks) => Object.fromEntries([...new Set(tasks.flatMap((t) => t.moves ?? []))].map((id) => {
  const team = tasks.filter((t) => t.moves?.includes(id));
  return [id, { ...tallied(team), tasks: team.filter((t) => TALLY.total(t)).map((t) => t.id) }];
}));
function cited(st, rule) {
  const from = /* @__PURE__ */ new Map();
  for (const w of st.warnings) if (w.rule === rule && !from.has(w.task ?? w.about ?? w.id)) from.set(w.task ?? w.about ?? w.id, w.id);
  return [...from.values()].slice(0, READY_AFTER);
}
function warningViews(st) {
  const by = /* @__PURE__ */ new Map();
  for (const w of st.warnings) {
    if (ruleIsOff(st, w.rule)) continue;
    const g = by.get(w.rule) ?? { rule: w.rule, count: 0, tasks: /* @__PURE__ */ new Set(), text: "", fix: "" };
    g.count += 1;
    if (w.task) g.tasks.add(w.task);
    Object.assign(g, { text: w.text, fix: w.fix });
    by.set(w.rule, g);
  }
  const due3 = new Set(readyToEnforce(st).map((r) => r.rule));
  return [...by.values()].map((g) => ({ ...g, tasks: [...g.tasks], ready: due3.has(g.rule), cite: due3.has(g.rule) ? cited(st, g.rule) : [] })).sort((a, b) => b.count - a.count);
}
function view(project, { now: now2 = (/* @__PURE__ */ new Date()).toISOString() } = {}) {
  const { st, chain, config, contract: contract2 } = load(project);
  const read5 = reader(st), tasks = taskViews(st, now2, read5);
  const next = [...Object.values(st.tasks).filter((t2) => answered(st, t2)).map((t2) => t2.id), ...ready(st).map((t2) => t2.task)], waves = byWave(st, tasks);
  const lines = [...st.lines.values()].map((l, i) => ({ l, i, at: Date.parse(l.ts) }));
  const newest = lines.sort((a, b) => b.at - a.at || b.i - a.i);
  const passedIn = (from, to) => newest.filter(({ l, at }) => l.kind === "verdict" && l.result === "pass" && at > from && at <= to).length;
  const t = Date.parse(now2);
  const star = contract2?.northStar ?? {};
  let altered;
  try {
    altered = verify2(project, chain.ok ? st.releases : null);
  } catch (e) {
    altered = [e.message];
  }
  const wants = [
    ...chain.ok ? [] : [{ type: "Fix", owner: true, tone: "stop", why: `The ledger does not replay: ${chain.error}`, href: "#/overview", id: "" }],
    ...altered.slice(0, 3).map((why2) => ({ type: "Fix", owner: true, tone: "stop", why: `Contract altered: ${why2}`, href: "#/rules", id: "" })),
    ...chain.ok ? attention(st, { now: now2 }) : []
  ];
  const { error, ok, head, lines: count2 } = chain;
  const marked = (rows) => st.owner ? rows.map((r) => ({ ...r, signed: r.signed ?? null })) : rows;
  const listed4 = st.on.filter((m) => !config.unlisted.includes(m.id)), unshown = new Set(st.on.filter((m) => !listed4.includes(m)).flatMap((m) => m.dayOne ?? []));
  return {
    name: config.name,
    run: RUN,
    built: now2,
    contract: contract2?.version ?? null,
    last: newest[0]?.l.ts ?? null,
    chain: { ok, lines: count2, head, error },
    north_star: { name: String(star.name ?? config.name), statement: String(star.statement ?? ""), positioning: String(star.positioning ?? "") },
    modules_on: listed4.map((m) => m.id),
    counts: { ...counted2(tasks, next), waves, goals: byGoal(tasks), needs_you: wants.filter((a) => NEEDS_YOU.of(a)).length, says: Object.fromEntries([...COUNTS, NEEDS_YOU].map((c) => [c.id, c.says])) },
    velocity: { last7: passedIn(t - 7 * DAY2, t), prev7: passedIn(t - 14 * DAY2, t - 7 * DAY2), says: "Tasks a different agent passed in the last seven days." },
    // Marked: `you` needs the owner, and is what `needs_you` counts; `note` needs nobody. The rest is for the agents.
    attention: wants.map((a) => ({ type: a.type, tone: a.tone, why: a.why, href: a.href, id: a.id ?? "", ...NEEDS_YOU.of(a) ? { you: true } : needsSomeone(a) ? {} : { note: true } })),
    next,
    left: { ...leftOf(st, tasks, contract2), typical: typicalOf(tasks) },
    focus: { order: st.focus, text: st.focusText },
    tasks,
    lanes: LANES.map(({ id, title, says }) => ({ id, title, says })),
    waves: Object.values(st.waves).map((w) => {
      const members2 = tasks.filter((x) => x.wave === w.id);
      return merged(st, "wave", {
        id: w.id,
        title: w.title,
        goal: w.goal,
        status: waveStatus(st, w.id),
        tasks: members2.map((x) => x.id),
        passed: waves[w.id].passed,
        budget: null,
        usd: null,
        areas: [],
        moves: [],
        practices: [],
        gate: null,
        waits: []
      }, w);
    }),
    decisions: marked([...st.decisionLog].reverse()),
    exceptions: marked([...st.exceptions].reverse()),
    failures: [...st.failures].reverse(),
    feed: newest.slice(0, FEED_MAX).map(({ l }) => ({ id: l.id, ts: l.ts, kind: l.kind, who: l.who, text: read5(l), task: l.task ?? null })),
    rules: {
      five: contract2?.rules.ledger?.five_rules ?? [],
      day_one: [...st.dayOne].filter((r) => !ruleIsOff(st, r) && !unshown.has(r)),
      ready_after: READY_AFTER,
      enforced: Object.entries(st.modes).filter(([r, m]) => m === "enforce" && !st.advice.has(r) && !ruleIsOff(st, r)).map(([r]) => r),
      warnings: warningViews(st)
    },
    modules: Object.fromEntries(listed4.map((m) => [m.id, m.view(st, { config, now: now2, contract: contract2 })])),
    ...st.owner ? { owner: { fingerprint: fingerprintOf(st.owner.key), since: st.owner.since, who: st.owner.who, unsigned: st.approvals.filter((a) => a.row?.signed === false).length } } : {}
  };
}

// core/serve.mjs
import { createHash as createHash7 } from "node:crypto";
import { createServer } from "node:http";
import { existsSync as existsSync5, readdirSync as readdirSync6, statSync as statSync3 } from "node:fs";
import { extname, join as join7 } from "node:path";
import { pathToFileURL } from "node:url";
var TYPES2 = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};
var LOCAL = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;
function signature(project) {
  const seen = [];
  const add = (file) => {
    try {
      const s = statSync3(file);
      if (s.isDirectory()) for (const n of readdirSync6(file).sort()) add(join7(file, n));
      else seen.push(`${file}:${s.size}:${s.mtimeMs}`);
    } catch {
      seen.push(`${file}:none`);
    }
  };
  [project.config, project.ledger, project.head, join7(project.dir, "contract"), ...kept2().map((n) => join7(project.dir, n))].forEach(add);
  return createHash7("sha256").update(seen.join("\n")).digest("hex").slice(0, 16);
}
function createLedgerServer(project, { heartbeatMs = 2e4, pollMs = 1e3, files = CONSOLE, dev = null } = {}) {
  function send(req, res, code, body = "", headers = {}) {
    res.writeHead(code, {
      "content-type": TYPES2[".txt"],
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...body ? { "content-length": Buffer.byteLength(body) } : {},
      ...headers
    });
    res.end(req.method === "HEAD" ? void 0 : body);
  }
  function file(req, res, name) {
    const text2 = files.read(name);
    return text2 === null ? send(req, res, 404, "not found") : send(req, res, 200, text2, { "content-type": TYPES2[extname(name)] ?? TYPES2[".txt"] });
  }
  function state(req, res) {
    let v;
    try {
      v = view(project);
    } catch (e) {
      return send(req, res, 500, `${e.message}${e.fix ? ` (fix: ${e.fix})` : ""}`);
    }
    const etag = `"${createHash7("sha256").update(JSON.stringify({ ...v, built: null, tool: VERSION })).digest("hex").slice(0, 24)}"`;
    if (req.headers["if-none-match"] === etag) return send(req, res, 304, "", { etag });
    return send(req, res, 200, JSON.stringify({ ...v, tool: VERSION }), { "content-type": TYPES2[".json"], etag });
  }
  function events(req, res) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-content-type-options": "nosniff", connection: "keep-alive" });
    if (req.method === "HEAD") return res.end();
    let seen = signature(project);
    const emit = (event) => res.write(`id: ${seen}
event: ${event}
data: ${JSON.stringify({ at: (/* @__PURE__ */ new Date()).toISOString() })}

`);
    res.write("retry: 3000\n\n");
    const last = req.headers["last-event-id"];
    emit(last && last !== seen ? "change" : "heartbeat");
    const poll = setInterval(() => {
      const now2 = signature(project);
      if (now2 !== seen) {
        seen = now2;
        emit("change");
      }
    }, pollMs);
    const beat = setInterval(() => emit("heartbeat"), heartbeatMs);
    req.on("close", () => {
      clearInterval(poll);
      clearInterval(beat);
    });
    return void 0;
  }
  return createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return send(req, res, 405, "read only", { allow: "GET, HEAD" });
    if (!LOCAL.test(req.headers.host ?? "")) return send(req, res, 403, "this server answers only to localhost");
    let path;
    try {
      path = decodeURIComponent((req.url ?? "/").split("?")[0]);
    } catch {
      return send(req, res, 400, "bad path");
    }
    if (path.includes("\0")) return send(req, res, 400, "bad path");
    const added2 = dev?.(path, files);
    if (added2) return send(req, res, 200, added2.body, { "content-type": TYPES2[added2.ext] });
    if (path === "/") return file(req, res, "index.html");
    if (path === "/api/state") return state(req, res);
    if (path === "/api/events") return events(req, res);
    if (path.startsWith("/console/")) return file(req, res, path.slice("/console/".length));
    return send(req, res, 404, "not found");
  });
}
async function devAnswers() {
  if (!DEV || !existsSync5(DEV)) throw new Refused("--dev shows how LDGR itself is built, so it works only from its source", "in the LDGR source folder: node bin/ldgr.mjs serve --dev --project <a project>");
  return (await import(pathToFileURL(join7(DEV, "answers.mjs")).href)).default;
}
async function serve(project, { port = 18766, dev = false } = {}) {
  const server = createLedgerServer(project, { dev: dev ? await devAnswers() : null });
  return new Promise((done, fail) => {
    server.once("error", (e) => fail(e.code === "EADDRINUSE" ? new Refused(`port ${port} is in use`, "choose another with --port") : new Refused(`cannot listen on port ${port}: ${e.code}`, "choose another with --port")));
    server.listen(port, "127.0.0.1", () => {
      const at = `http://127.0.0.1:${server.address().port}/`;
      console.log(`console: ${at}   project ${project.root}   (Ctrl-C to stop)${dev ? `
architecture: ${at}#/dev` : ""}`);
      done(server);
    });
  });
}

// core/agents.mjs
import { accessSync as accessSync2, constants as constants2, existsSync as existsSync6, mkdirSync, readFileSync as readFileSync6, statSync as statSync4 } from "node:fs";
import { createHash as createHash8 } from "node:crypto";
import { dirname as dirname6, join as join8 } from "node:path";
var SKILL = ".claude/skills/ldgr/SKILL.md";
var GUARD = ".claude/skills/ldgr/guard.mjs";
var SETTINGS2 = ".claude/settings.json";
var GUARD_COMMAND = `node "$CLAUDE_PROJECT_DIR/${GUARD}"`;
var GUARD_MATCHER = "Bash|Edit|Write|MultiEdit|NotebookEdit";
var sha = (text2) => createHash8("sha256").update(text2).digest("hex");
var SHIPPED = { guard: ["0f5bce447a81670df79d3e10bacd9aae2a26bb4fb60476907c4a325aa9d496be", "c047487c538f72e04cef5ac3581f14afe1cfe174f7125e21a463f96ba10219ad", "b8c325d61723f9c068d09ab22792d60b8845a9038cda0b282d59c8f734d5f282"] };
var readText = (file) => existsSync6(file) ? readFileSync6(file, "utf8") : null;
var WRITING = `- One fact per line, at most ${LIMITS.text} characters. Put detail in a named file.
- Write only what changes what the next agent does, never what git shows.
- Use your own name; work your own task.`;
var LEVELS = "`go` shows where things stand: `ldgr go --who <you>` for your own work, `ldgr go` to lead, `ldgr go all` or `ldgr go W1` to plan. Its first line says whether it is safe to clear.";
var WORKING = `- A choice that touches a goal, the stack or another package's files, or no clear pass rule? Start the task and \`block\` it with the question. Any other choice: one \`note\`.
- Before you stop: \`note\` what is done and what is next. What was never written cannot be listed.
- After a fail, change the idea, not the pass rule.
- Checking? In a new file here, run cases the author did not use. Fail a proof that does not answer the question.
- Paid work: record what it cost, or say you do not know.`;
var AGENTS = "AGENTS.md";
var DOCS = [AGENTS, "CLAUDE.md"];
var INSTALL = "git clone https://github.com/mvp-scale/ldgr && node ldgr/dist/ldgr.mjs install";
var written2 = ({ copy, folder: folder2 } = { copy: null, folder: ".ldgr/" }) => ({ folder: folder2, ...copy ? { run: `\`node ${copy}\``, missing: "" } : { run: '`node ~/.ldgr/ldgr.mjs` (with `LDGR_HOME` set: `node "$LDGR_HOME/ldgr.mjs"`)', missing: ` Not installed? A person runs, in a terminal: \`${INSTALL}\`` } });
var pointer = (program) => {
  const { run, missing: missing3 } = written2(program);
  return `This project keeps its work in a ledger. Where you read \`ldgr\`, run ${run} from the project folder. Always start with \`ldgr go --who <your name>\` (or \`ldgr ready\`, if that is not there).${missing3}`;
};
var POINTER = pointer();
var neverEdit = (folder2) => `Never edit \`${folder2}/ledger.jsonl\` or a released contract. \`refused:\` means nothing was written: read the fix. \`warned:\` means it was.`;
var agentsText = () => `# Working in this project

${POINTER}

${LEVELS} Pick a line it prints, then do what \`next:\` says.

One agent finishes every step, then another grades it.

## How to work
${WORKING}

## What to write
${WRITING}

${neverEdit(".ldgr")}
`;
var RELEASED = new Map([
  ...[
    "Always start with `ldgr go --who <your name>` (or `ldgr ready`, if that is not there).",
    "Always start with `ldgr go` (or `ldgr ready`, if that is not there).",
    "Start with `ldgr go` (or `ldgr ready`); `ldgr help` shows the few commands you need.",
    "Start with `ldgr go` (or `ldgr ready`); `ldgr help` lists every verb."
  ].map((end) => [`This project keeps its work in a ledger. Where you read \`ldgr\`, run \`node .ledger/ldgr.mjs\` from the project folder. ${end}`, POINTER]),
  [neverEdit(".ledger"), neverEdit(".ldgr")]
]);
function newLines(text2) {
  let n = 0;
  const lines = text2.split("\n").map((line, i) => {
    const [, mark2 = "", words4, end] = (i ? /^()(.*?)(\r?)$/s : /^(\uFEFF|\xEF\xBB\xBF)?(.*?)(\r?)$/s).exec(line);
    if (!RELEASED.has(words4)) return line;
    n++;
    return `${mark2}${RELEASED.get(words4)}${end}`;
  });
  return { text: lines.join("\n"), n };
}
function skillText(ids, program) {
  const { run, folder: folder2, missing: missing3 } = written2(program);
  const on = modules_default.filter((m) => ids.includes(m.id));
  const added2 = on.flatMap((m) => Object.entries(m.verbs ?? {}).filter(([, v]) => !v.unsaid).map(([name]) => name));
  const flow = few((v) => added2.includes(v) || !modules_default.some((m) => m.verbs && Object.hasOwn(m.verbs, v))).filter((f) => f.id !== "Setup");
  const shownVerbs = new Set(flow.flatMap((f) => f.verbs));
  const rest = added2.filter((v) => !shownVerbs.has(v));
  return `---
name: ldgr
description: Record and read this project's work in its ledger (${folder2}). Use at the start of a session, and whenever work is planned, started, finished or judged.
---
# Ledger

Where you read \`ldgr\`, run ${run} from the project folder. Write the ledger only with it. Never edit \`${folder2}ledger.jsonl\` or a released contract version.${missing3}

## Learn, Do, Grade, Repeat
\`\`\`
${flow.map((f) => [`# ${f.head}: ${f.say}`, ...f.verbs.map((v) => `ldgr ${shortOf(v)[0]}`)].join("\n")).join("\n")}
\`\`\`
After each command the tool prints what comes next.
${added2.includes("go") ? `
${LEVELS}
` : ""}${rest.length ? `
Also on in this project, for when the work calls for it: ${rest.map((v) => `\`${v}\``).join(", ")}. \`ldgr help all\` shows how to type them.
` : ""}
## How to work
${WORKING}

## What to write
${WRITING}

## Rules
- Done needs evidence. Another agent gives the verdict, never one that worked on the task.
- \`warned:\` means the line was written; apply the fix next time. \`refused:\` means nothing was written; read the fix.
`;
}
function scanJson(text2) {
  let i = 0;
  const space = () => {
    while (/\s/.test(text2[i] ?? "")) i++;
  };
  const string2 = () => {
    const from = i++;
    while (text2[i] !== '"') i += text2[i] === "\\" ? 2 : 1;
    return JSON.parse(text2.slice(from, ++i));
  };
  const value = () => {
    space();
    const node = { start: i, end: i, size: 0, entries: /* @__PURE__ */ new Map() };
    const close = { "{": "}", "[": "]" }[text2[i]];
    if (close) {
      i++;
      for (space(); text2[i] !== close; space()) {
        if (close === "}") {
          const key = string2();
          space();
          i++;
          node.entries.set(key, value());
        } else value();
        node.size++;
        space();
        if (text2[i] === ",") i++;
      }
      i++;
    } else if (text2[i] === '"') string2();
    else while (i < text2.length && !/[\s,\]}]/.test(text2[i])) i++;
    node.end = i;
    return node;
  };
  return value();
}
function insert(text2, node, label, value) {
  const close = node.end - 1;
  const before = text2.slice(0, close).replace(/\s+$/, "");
  const comma = node.size ? "," : "";
  if (!text2.trim().includes("\n")) return `${before}${comma}${label}${JSON.stringify(value)}${text2.slice(close)}`;
  const unit = /^([ \t]+)\S/m.exec(text2)?.[1] ?? "  ";
  const eol = text2.includes("\r\n") ? "\r\n" : "\n";
  const outer = /^[ \t]*/.exec(text2.slice(text2.lastIndexOf("\n", node.start) + 1))[0];
  const body = JSON.stringify(value, null, unit).replace(/\n/g, `${eol}${outer}${unit}`);
  return `${before}${comma}${eol}${outer}${unit}${label}${body}${eol}${outer}${text2.slice(close)}`;
}
function withHook(text2, event, entry3) {
  const root = scanJson(text2);
  const hooks = root.entries.get("hooks");
  if (!hooks) return insert(text2, root, '"hooks": ', { [event]: [entry3] });
  const list3 = hooks.entries.get(event);
  return list3 ? insert(text2, list3, "", entry3) : insert(text2, hooks, `${JSON.stringify(event)}: `, [entry3]);
}
var reportHook = (h, copy) => {
  const report = (file) => `node ${file} ${h.run} --project "$CLAUDE_PROJECT_DIR" || true`;
  if (copy) return report(`"$CLAUDE_PROJECT_DIR/${copy}"`);
  return `L="\${LDGR_HOME:-$HOME/.ldgr}/ldgr.mjs"; [ -f "$L" ] || { echo "LDGR is not installed. Once, in your own terminal: ${INSTALL}" >&2; exit 1; }; ${report('"$L"')}`;
};
var hooksOf = (modules) => modules.flatMap((m) => m.agentHooks?.("claude-code") ?? []);
var COPIES = [".ledger/ldgr.mjs", ".ldgr/ldgr.mjs"];
var wanted = (root, ids, program) => [...hooksOf(modules_default.filter((m) => ids.includes(m.id))).map((h) => {
  const command = reportHook(h, program?.copy);
  const held = COPIES.filter((copy) => existsSync6(join8(root, copy)));
  return { event: h.event, matcher: h.matcher, command, forms: [command, reportHook(h, null), ...held.map((copy) => reportHook(h, copy))] };
}), { event: "PreToolUse", matcher: GUARD_MATCHER, command: GUARD_COMMAND, forms: [GUARD_COMMAND] }];
var movedHooks = () => hooksOf(modules_default).flatMap((h) => COPIES.map((copy) => [reportHook(h, copy), reportHook(h, null)]));
var kitFiles = (ids, program) => [["guard", GUARD, TEMPLATE.read("claude/guard.mjs")], ["skill", SKILL, skillText(ids, program)]];
var isKits = (key, current, recorded) => sha(current) === recorded[key] || Boolean(SHIPPED[key]?.includes(sha(current)));
function mustBeWritable(root, rel) {
  const refuse3 = (why2) => {
    throw new Refused(`${rel} ${why2}; nothing was written`, `make ${shellQuote(join8(root, rel))} writable, then run the command again`);
  };
  const file = linkTarget(join8(root, rel));
  let found2 = null;
  try {
    found2 = statSync4(file);
  } catch (e) {
    if (!["ENOENT", "ENOTDIR"].includes(e.code)) refuse3(`cannot be reached (${e.code})`);
  }
  let dir = dirname6(file);
  while (!existsSync6(dir) && dir !== dirname6(dir)) dir = dirname6(dir);
  try {
    if (found2?.isDirectory() && rel !== ".ldgr") refuse3("is a folder, not a file");
    if (found2 && !found2.isDirectory()) accessSync2(file, constants2.R_OK | constants2.W_OK);
    if (!statSync4(dir).isDirectory()) refuse3("cannot be made: a file is in the way of its folder");
    accessSync2(dir, constants2.W_OK | constants2.X_OK);
  } catch (e) {
    if (e instanceof Refused) throw e;
    refuse3(`cannot be written (${e.code})`);
  }
}
function planClaude(root, ids, recorded = {}, program) {
  for (const rel of [GUARD, SKILL, SETTINGS2]) mustBeWritable(root, rel);
  const old = readText(join8(root, SETTINGS2));
  const refuse3 = (why2) => {
    throw new Refused(`${SETTINGS2} ${why2}; nothing was written`, "repair the file, or answer no to the Claude Code question");
  };
  let settings = {};
  if (old !== null && old.trim()) {
    try {
      settings = JSON.parse(old);
    } catch (e) {
      refuse3(`is not valid JSON (${e.message.split("\n")[0]})`);
    }
  }
  if (!isObject(settings) || settings.hooks !== void 0 && !isObject(settings.hooks)) refuse3("does not hold settings as an object");
  const missing3 = [];
  for (const h of wanted(root, ids, program)) {
    const list3 = settings.hooks?.[h.event];
    if (list3 !== void 0 && !Array.isArray(list3)) refuse3(`has a ${h.event} that is not a list`);
    if (!(list3 ?? []).some((g) => Array.isArray(g?.hooks) && g.hooks.some((x) => h.forms.includes(x?.command)))) missing3.push(h);
  }
  let merged2 = null;
  if (missing3.length) {
    const entry3 = (h) => ({ ...h.matcher ? { matcher: h.matcher } : {}, hooks: [{ type: "command", command: h.command }] });
    const expected = structuredClone(settings);
    for (const h of missing3) ((expected.hooks ??= {})[h.event] ??= []).push(entry3(h));
    merged2 = old?.trim() ? missing3.reduce((text2, h) => withHook(text2, h.event, entry3(h)), old) : `${JSON.stringify(expected, null, 2)}
`;
    if (JSON.stringify(JSON.parse(merged2)) !== JSON.stringify(expected)) refuse3("cannot be changed in one place without altering something else; add the hooks by hand");
  }
  const added2 = missing3.length === 1 && missing3[0].command === GUARD_COMMAND ? "one guard hook" : `${missing3.length} hooks`;
  const files = kitFiles(ids, program).map(([key, path, text2]) => {
    const current = readText(join8(root, path));
    const write3 = current === null || current !== text2 && isKits(key, current, recorded);
    return { key, path, text: text2, current, write: write3 };
  });
  const record5 = { ...recorded };
  for (const f of files) if (f.write || f.current === f.text) record5[f.key] = sha(f.text);
  return { files, merged: merged2, added: added2, existed: old !== null, record: record5 };
}
function writeClaude(root, plan) {
  const out = [];
  for (const f of plan.files) {
    if (f.write) {
      mkdirSync(dirname6(linkTarget(join8(root, f.path))), { recursive: true });
      writeAtomic(join8(root, f.path), f.text);
      out.push(`${f.current === null ? "wrote" : "updated"} ${f.path}`);
    } else if (f.current !== f.text) out.push(`kept your ${f.path}: it differs from the kit's, so it was not overwritten`);
  }
  if (plan.merged) {
    mkdirSync(dirname6(linkTarget(join8(root, SETTINGS2))), { recursive: true });
    writeAtomic(join8(root, SETTINGS2), plan.merged);
    out.push(`${plan.existed ? `added ${plan.added} to` : "wrote"} ${SETTINGS2}`);
  }
  return out;
}
function claudeOn(project) {
  return reconfigure(project, ({ config, commit: commit3 }) => {
    const plan = planClaude(project.root, config.modules, config.claude ?? {}, programOf(project));
    const out = writeClaude(project.root, plan);
    ignoreKept(project);
    commit3({ claude: plan.record });
    return out.length ? out : ["the skill and guard are already in place"];
  });
}

// core/setup.mjs
import { chmodSync as chmodSync2, cpSync as cpSync2, existsSync as existsSync8, lstatSync as lstatSync4, mkdirSync as mkdirSync4, readdirSync as readdirSync9, renameSync as renameSync3, rmSync as rmSync4, statSync as statSync5, writeFileSync as writeFileSync4 } from "node:fs";
import { homedir as homedir3 } from "node:os";
import { basename as basename6, dirname as dirname9, join as join11, relative as relative5, resolve as resolve8, sep as sep7 } from "node:path";

// core/move.mjs
import { accessSync as accessSync3, closeSync as closeSync2, constants as constants3, existsSync as existsSync7, fsyncSync as fsyncSync2, lstatSync as lstatSync3, mkdirSync as mkdirSync3, openSync as openSync2, readFileSync as readFileSync8, readdirSync as readdirSync8, readlinkSync as readlinkSync2, realpathSync as realpathSync5, renameSync as renameSync2, rmSync as rmSync3, writeFileSync as writeFileSync3 } from "node:fs";
import { spawnSync as spawnSync2 } from "node:child_process";
import { basename as basename5, dirname as dirname8, isAbsolute as isAbsolute4, join as join10, relative as relative4, resolve as resolve7, sep as sep6 } from "node:path";

// core/gitmove.mjs
import { cpSync, lstatSync as lstatSync2, mkdirSync as mkdirSync2, mkdtempSync, readFileSync as readFileSync7, readdirSync as readdirSync7, realpathSync as realpathSync4, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir as homedir2, tmpdir } from "node:os";
import { basename as basename4, dirname as dirname7, join as join9, posix, relative as relative3, resolve as resolve6, sep as sep5 } from "node:path";
var OLD2 = ".ledger";
var NEW2 = ".ldgr";
var NAMES_OLD = /(^|[!/"])\.ledger(?![\w.-])/;
var BY_HAND = "settle it by hand, so that git treats both names alike";
var stat = (path) => {
  try {
    return lstatSync2(path);
  } catch {
    return null;
  }
};
var textOf2 = (path) => {
  try {
    return readFileSync7(path, "utf8");
  } catch {
    return "";
  }
};
var linesOf = (text2) => text2.replace(/^\uFEFF/, "").split(/\r?\n/);
var isRule = (line) => line.trim() !== "" && !line.trim().startsWith("#");
var gitAbove = (dir) => {
  for (let d = dir; ; d = dirname7(d)) {
    if (stat(join9(d, ".git"))) return true;
    if (d === dirname7(d)) return false;
  }
};
var gitIn = (root, flags2 = []) => (args, input) => {
  const r = spawnSync("git", ["-C", root, ...flags2, ...args], { cwd: root, encoding: "utf8", input, maxBuffer: 1e9 });
  const raw = String(r.stdout ?? "");
  return { ok: !r.error && r.status === 0, status: r.error ? null : r.status, raw, out: raw.replace(/\n$/, ""), list: raw.split("\0").slice(0, -1), why: String(r.stderr ?? "").split("\n")[0] };
};
function batch(git, args, paths) {
  const r = git([...args, "-z", "--stdin"], paths.map((p) => `${p}\0`).join(""));
  if (r.status !== 0 && !(r.status === 1 && args[0] === "check-ignore")) throw new Refused(`git could not say how it treats the ledger's folder (${r.why}); nothing was changed`, "see to what git says, then run upgrade again");
  return r.list;
}
function inTemp(kind, run) {
  for (const name of readdirSync7(tmpdir()).filter((n) => /^ldgr-(git|guard)-\d+-/.test(n) && !alive2(Number(n.split("-")[2])))) {
    try {
      rmSync2(join9(tmpdir(), name), { recursive: true, force: true });
    } catch {
    }
  }
  const dir = realpathSync4(mkdtempSync(join9(tmpdir(), `ldgr-${kind}-${process.pid}-`)));
  try {
    return run(dir);
  } finally {
    rmSync2(dir, { recursive: true, force: true });
  }
}
var UNDER_WAY = [
  ["MERGE_HEAD", "merge"],
  ["rebase-merge", "rebase"],
  ["rebase-apply/applying", "git am"],
  ["rebase-apply", "rebase"],
  ["CHERRY_PICK_HEAD", "cherry-pick"],
  ["REVERT_HEAD", "revert"],
  ["sequencer/todo", "cherry-pick"]
];
function judgeIdle(root, git) {
  const marks = git(["rev-parse", ...UNDER_WAY.flatMap(([file]) => ["--git-path", file])]).out.split("\n").map((path) => resolve6(root, path));
  const i = marks.findIndex((path) => stat(path)), what = i < 0 ? null : textOf2(marks[i]).startsWith("revert") ? "revert" : UNDER_WAY[i][1];
  if (what) throw new Refused(`a ${what} is under way in this repository; nothing was changed`, `finish or abort the ${what} first, then run upgrade again`);
  if (git(["ls-files", "--unmerged", "--", ":/"]).out) throw new Refused("files in this repository are in conflict; nothing was changed", "resolve the conflicts, then run upgrade again");
}
function filesIn(dir, linked, under2 = "") {
  if (linked) return [""];
  return readdirSync7(join9(dir, under2), { withFileTypes: true }).flatMap((e) => {
    const rel = under2 ? `${under2}/${e.name}` : e.name;
    if (e.isDirectory()) return e.name === ".git" ? [] : filesIn(dir, false, rel);
    return [rel];
  });
}
var named2 = (folder2, rel) => rel ? `${folder2}/${rel}` : folder2;
function scratch(rel) {
  const name = basename4(rel);
  return /^ledger\.jsonl\.(lock|next)|\.tmp-\d+/.test(name) || ignoredKept().some((n) => n.endsWith("*") ? name.startsWith(n.slice(0, -1)) : name === n);
}
function judged2(git, project, { linked, copyGoes }) {
  const heldNow = new Set([OLD2, NEW2].flatMap((folder2) => git(["ls-files", "-z", "--", folder2]).list));
  const first2 = (rel) => rel.startsWith("ledger.") ? 0 : 1;
  return filesIn(project.dir, linked).filter((rel) => !(copyGoes && rel === "ldgr.mjs") && (!scratch(rel) || heldNow.has(named2(OLD2, rel)) || heldNow.has(named2(NEW2, rel)))).sort((x, y) => first2(x) - first2(y) || (x < y ? -1 : 1));
}
function ruleFiles(root, git, { top, prefix }) {
  const folders = prefix.split("/").filter(Boolean).reduce((all2, step) => [posix.join(all2[0], step), ...all2], [""]);
  return [["exclude", ".gitignore", "core.excludesFile", "ignore"], ["attributes", ".gitattributes", "core.attributesFile", "attributes"]].flatMap(([kind, name, key, usual]) => {
    const set2 = git(["config", "--path", "--get", key]), own2 = resolve6(root, git(["rev-parse", "--git-path", `info/${kind}`]).out);
    const everywhere = set2.ok ? resolve6(top, set2.out) : join9(process.env.XDG_CONFIG_HOME || join9(homedir2(), ".config"), "git", usual);
    const files = [[own2, `.git/info/${kind}`], ...folders.map((f) => [join9(top, f, name), posix.join(f, name), true]), [everywhere, `.git/everywhere-${kind}`]];
    return files.map(([file, to, inTree]) => ({ kind, file, to, inTree, text: inTree && !stat(file)?.isFile() ? "" : textOf2(file) }));
  });
}
function writeRules({ tree, rules, ownLine }, more) {
  const marked = [];
  rules.forEach((r, rank) => {
    const mark2 = (text2, i) => r.kind === "attributes" && isRule(text2) && !text2.startsWith("[attr]") ? `${text2} ldgr-at-${marked.push({ rank, source: r.file, line: i + 1, pattern: text2 }) - 1}` : text2;
    const lines = [...linesOf(r.text), ...more.get(r.file) ?? []].filter((line) => !(r.to === ".git/info/exclude" && line === ownLine));
    mkdirSync2(dirname7(join9(tree, r.to)), { recursive: true });
    writeFileSync2(join9(tree, r.to), lines.map(mark2).join("\n"));
  });
  return marked;
}
function ask3(box, more, paths) {
  const { tree, top, rules, git } = box, marked = writeRules(box, more);
  const said2 = new Map(paths.map((p) => [p, { rule: null, attrs: {}, by: [] }]));
  const ignored = batch(git, ["check-ignore", "--no-index", "-v", "-n"], paths);
  for (let i = 0; i < ignored.length; i += 4) {
    const [source2, line, pattern2, path] = ignored.slice(i, i + 4), copy = resolve6(tree, source2);
    if (pattern2) said2.get(path).rule = { source: rules.find((r) => join9(tree, r.to) === copy)?.file ?? join9(top, relative3(tree, copy)), line: Number(line), pattern: pattern2 };
  }
  const attrs = batch(git, ["check-attr", "-a"], paths);
  for (let i = 0; i < attrs.length; i += 3) {
    const [path, name, value] = attrs.slice(i, i + 3);
    if (name.startsWith("ldgr-at-")) said2.get(path).by.push(marked[name.slice(8)]);
    else said2.get(path).attrs[name] = value;
  }
  return said2;
}
var hides = (rule) => Boolean(rule) && !rule.pattern.startsWith("!");
function compare2(said2, files) {
  const whole2 = hides(said2.get(OLD2).rule) && !said2.get(NEW2).rule;
  const differ = files.flatMap((rel) => {
    const was = said2.get(named2(OLD2, rel)), is2 = said2.get(named2(NEW2, rel));
    const names2 = [.../* @__PURE__ */ new Set([...Object.keys(was.attrs), ...Object.keys(is2.attrs)])].filter((n) => was.attrs[n] !== is2.attrs[n]);
    return names2.length || !whole2 && hides(was.rule) !== hides(is2.rule) ? [{ rel, names: names2 }] : [];
  });
  return { whole: whole2, differ };
}
function saidAgain(rules) {
  return new Map(rules.flatMap(({ file, text: text2 }) => {
    const lines = linesOf(text2), held = new Set(lines.map((l) => l.trimEnd()));
    const add = lines.filter((l) => isRule(l) && NAMES_OLD.test(l)).map((l) => l.replaceAll(OLD2, NEW2)).filter((l) => !held.has(l.trimEnd()));
    return add.length ? [[file, add]] : [];
  }));
}
var toType = (add) => [...add].map(([file, lines], i) => `${i ? "  and" : "add"} ${lines.length > 1 ? `these ${lines.length} lines` : "this line"} at the end of ${file}:
${lines.join("\n")}`).join("\n");
var deciding = (by, names2) => by.filter(({ pattern: pattern2 }) => pattern2.split(/\s+/).slice(1).some((word) => names2.includes(word.replace(/^[-!]/, "").split("=")[0]))).sort((a, b) => a.rank - b.rank || b.line - a.line)[0];
function whichRule({ rel, names: names2 }, said2) {
  const [old, now2] = [OLD2, NEW2].map((folder2) => said2.get(named2(folder2, rel))).map((s) => names2.length ? deciding(s.by, names2) : s.rule);
  const at = !old || !names2.length && hides(now2) ? now2 : old;
  return [names2.length ? `their attributes differ (${names2.join(", ")})` : "", at ? `the rule "${at.pattern}" at ${at.source} line ${at.line} decides ${named2(at === now2 ? NEW2 : OLD2, rel)}` : ""].filter(Boolean).join(": ");
}
function judgeNames(box, { dir, linked }, files, again) {
  const paths = [OLD2, NEW2, ...files.flatMap((rel) => rel ? [named2(OLD2, rel), named2(NEW2, rel)] : [])];
  box.git(["init", "-q", "--template="]);
  const rulesOnly = (from) => basename4(from) !== ".git" && (stat(from).isDirectory() || /^\.git(ignore|attributes)$/.test(basename4(from)));
  if (!linked) for (const name of [OLD2, NEW2]) cpSync(dir, join9(box.tree, box.prefix, name), { recursive: true, filter: rulesOnly });
  const said2 = ask3(box, /* @__PURE__ */ new Map(), paths), now2 = compare2(said2, files);
  if (!now2.differ.length) return now2.whole;
  const add = saidAgain(box.rules), then = compare2(ask3(box, add, paths), files);
  const [left2] = then.differ, one2 = left2 ?? now2.differ[0];
  const once = left2 && add.size ? ` once your rules for ${OLD2}/ are said again for ${NEW2}/` : "";
  throw new Refused(
    `git would treat ${named2(NEW2, one2.rel)} differently from ${named2(OLD2, one2.rel)}${once} (${whichRule(one2, said2)}); nothing was changed`,
    `${left2 ? BY_HAND : toType(add)}
  then: ${again}`
  );
}
function theirsOf(here, git, kit, rules) {
  const changed2 = (path) => git(["status", "--porcelain", "--", path]).out !== "";
  const edited = Object.entries(kit).filter(([path, makes]) => {
    if (!git(["ls-files", "--error-unmatch", "--", path]).ok || !changed2(path)) return false;
    const head = git(["cat-file", "--filters", `HEAD:./${path}`]);
    return !head.ok || readText(join9(here, path)) !== makes(head.raw);
  }).map(([path]) => path);
  const ruled = rules.filter((r) => r.inTree && linesOf(r.text).some((l) => isRule(l) && l.includes(NEW2)) && changed2(r.file)).map((r) => relative3(here, r.file));
  return [...edited, ...ruled];
}
function gitView(project, { linked, copyGoes, kit }) {
  const { root, dir } = project, git = gitIn(root);
  const where = git(["rev-parse", "--show-toplevel", "--show-prefix"]);
  if (!where.ok) return { git, unasked: gitAbove(root) };
  const [top, prefix] = where.out.split("\n"), here = join9(top, prefix);
  judgeIdle(root, git);
  const rules = ruleFiles(root, git, { top, prefix });
  const again = `node ${shellQuote(join9(homeOf(), "ldgr.mjs"))} upgrade --project ${shellQuote(root)}`;
  const inside2 = rules.find((r) => r.text && r.file.startsWith(`${join9(here, OLD2)}${sep5}`));
  if (inside2) throw new Refused(`git reads rules from ${inside2.file}, which would move with the folder; nothing was changed`, `${BY_HAND}
  then: ${again}`);
  const ownLine = `/${prefix}${NEW2}${linked ? "" : "/"}`, files = judged2(git, project, { linked, copyGoes });
  const whole2 = inTemp("git", (tree) => {
    mkdirSync2(join9(tree, prefix), { recursive: true });
    const flags2 = [
      `--git-dir=${join9(tree, ".git")}`,
      `--work-tree=${tree}`,
      "-c",
      `core.ignorecase=${git(["config", "--get", "core.ignorecase"]).out || "false"}`,
      "-c",
      `core.excludesFile=${join9(tree, ".git", "everywhere-exclude")}`,
      "-c",
      `core.attributesFile=${join9(tree, ".git", "everywhere-attributes")}`
    ];
    return judgeNames({ tree, top, prefix, rules, ownLine, git: gitIn(join9(tree, prefix), flags2) }, { dir, linked }, files, again);
  });
  return { git, theirs: theirsOf(here, git, kit, rules), exclude: rules[0].file, line: ownLine, whole: whole2 };
}
function keepIgnored({ exclude, line, whole: whole2 }) {
  const now2 = line ? readText(exclude) ?? "" : "", lines = now2.split("\n");
  if (!line || lines.includes(line) === whole2) return [];
  mkdirSync2(dirname7(exclude), { recursive: true });
  writeAtomic(exclude, whole2 ? `${now2}${now2 && !now2.endsWith("\n") ? "\n" : ""}${line}
` : lines.filter((l) => l !== line).join("\n"));
  return [whole2 ? `git ignored ${OLD2}/, so ${NEW2}/ is ignored too: added ${line} to ${exclude}` : `took ${line} out of ${exclude}: it is the line upgrade adds, and git did not ignore ${OLD2}/ as a whole`];
}
function fewest(others, mine2) {
  const up = (parts3, n) => parts3.slice(0, n).join("/");
  const holding = new Set(mine2.flatMap((file) => file.split("/").map((_, n, parts3) => up(parts3, n))));
  return [...new Set(others.map((path) => {
    const parts3 = path.split("/");
    for (let n = 2; n < parts3.length; n++) if (!holding.has(up(parts3, n))) return up(parts3, n);
    return path;
  }))].sort();
}
function toCommit(root, git) {
  const index = git(["ls-files", "-z", "--", OLD2, NEW2]).list, head = git(["ls-tree", "-r", "-z", "--name-only", "HEAD", "--", OLD2]).list;
  const inOld = index.filter((f) => f === OLD2 || f.startsWith(`${OLD2}/`));
  if (!inOld.length && !head.length) return null;
  const mine2 = [...new Set(index.map((f) => f.replace(OLD2, NEW2)))].filter((f) => stat(join9(root, f)));
  if (!mine2.length) return null;
  const ignored = new Set(git(["check-ignore", "--no-index", "-z", "--stdin"], mine2.map((f) => `${f}\0`).join("")).list);
  const held = new Set(mine2), others = git(["ls-files", "-z", "--others", "--exclude-standard", "--", NEW2]).list.filter((f) => !held.has(f));
  return {
    inOld: inOld.length > 0,
    inHead: head.length > 0,
    mine: mine2,
    forced: mine2.filter((f) => ignored.has(f)),
    left: fewest(others, mine2),
    ledger: index.some((f) => f === OLD2 || f === NEW2 || /^\.(ledger|ldgr)\/ledger\.jsonl$/.test(f))
  };
}
function commitLines(root, git, theirs2) {
  const move3 = toCommit(root, git);
  if (!move3) return [];
  const { inOld, inHead, mine: mine2, forced, left: left2, ledger } = move3;
  const kit = [SETTINGS2, GUARD, SKILL, ...DOCS].filter((path) => !theirs2.includes(path) && git(["ls-files", "--error-unmatch", "--", path]).ok && !git(["diff", "--quiet", "HEAD", "--", path]).ok);
  const words4 = (list3) => list3.map(shellQuote).join(" ");
  const plain2 = mine2.length > forced.length ? [NEW2, ...left2.map((f) => `:(exclude,literal)${f}`)] : [];
  const all2 = [...inOld ? [OLD2] : [], ...plain2, ...kit];
  const add = [...all2.length ? [`git add -A ${words4(all2)}`] : [], ...forced.length ? [`git add -f ${words4(forced)}`] : []];
  const paths = words4([...inHead ? [OLD2] : [], NEW2, ...kit]);
  return [
    `git holds ${ledger ? "the ledger as" : "files of"} ${OLD2}/ until you commit the move:`,
    `  cd ${[shellQuote(root), ...add].join(" && ")} && git commit -m "ldgr: ${OLD2}/ is now ${NEW2}/" -- ${paths}`,
    "  everyone who pulls it needs the program installed",
    ...left2.length ? [`left out of that line, as git did not hold them: ${left2.join(", ")}`] : []
  ];
}
function gitLines(root, { git, unasked, theirs: theirs2 = [] }, written3) {
  const way2 = written3.map((path) => `${path} keeps its new lines then: the installed program reads ${OLD2}/ too`);
  if (unasked !== void 0) return { commit: unasked ? [`git could not be asked about ${NEW2}/: look at git status before you commit`] : [], back: way2 };
  const commit3 = commitLines(root, git, theirs2);
  const meant2 = (path) => !DOCS.includes(path) || commit3.length > 0 && (written3.includes(path) || newLines(git(["cat-file", "--filters", `HEAD:./${path}`]).raw).n > 0);
  const own2 = theirs2.filter(meant2);
  return { commit: [...commit3, ...own2.length ? [`also commit, by hand and after a look, what held changes of your own before upgrade: ${own2.join(", ")}`] : []], back: way2 };
}

// core/move.mjs
var OLD3 = ".ledger";
var NEW3 = ".ldgr";
var AFTER = { copy: null, folder: `${NEW3}/` };
var versionIn = (text2) => /^\/\/ ldgr (\d+)\.(\d+)\.(\d+)$/m.exec(text2.slice(0, 300))?.slice(1).map(Number) ?? null;
var older = (a, b) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};
var MINE = VERSION.split(".").map(Number);
var there2 = (path) => {
  try {
    lstatSync3(path);
    return true;
  } catch {
    return false;
  }
};
var isLink2 = (path) => {
  try {
    return lstatSync3(path).isSymbolicLink();
  } catch {
    return false;
  }
};
var inLedger = (path) => path.split(sep6).some((part2) => part2 === OLD3 || part2 === NEW3);
var no = (why2, fix) => {
  throw new Refused(why2, fix);
};
var cannotMove = (old, why2) => no(`${old.dir} could not be moved (${why2}); it is where it was`, "it is read as it is through 3.x");
function judgePlace({ root }) {
  if (inLedger(root) || inLedger(realOf(root))) no(`${root} is inside a ledger's folder, so its ${OLD3}/ stays as it is; nothing was changed`, "it is read as it is through 3.x");
  const to = join10(root, NEW3);
  if (isInstall(to)) no(`${to} is where the program is installed, so ${OLD3}/ cannot move there; nothing was changed`, "it is read as it is through 3.x; to move it, put the project in a folder of its own");
}
function judgeCopy(project) {
  const file = join10(project.dir, "ldgr.mjs"), home = join10(homeOf(), "ldgr.mjs");
  if (!there2(file)) return null;
  if (realOf(TOOL) === realOf(file) && realOf(file) !== realOf(home)) {
    const run = `node ${shellQuote(home)} upgrade --project ${shellQuote(project.root)}`;
    no("this is the project's own copy of the tool; nothing was changed", existsSync7(home) ? `run the installed one: ${run}` : `node ${shellQuote(file)} install
  then: ${run}`);
  }
  const have = versionIn(readText(file) ?? "");
  if (have && older(MINE, have)) no(`the project has ${have.join(".")}, which is newer than this ${VERSION}; nothing was changed`, "upgrade with the newer tool");
  return { ours: Boolean(have) };
}
function judgeProgram() {
  const home = join10(homeOf(), "ldgr.mjs"), install2 = `in your own terminal: node ${shellQuote(TOOL)} install`;
  const text2 = existsSync7(home) ? readText(home) : null;
  if (text2 === null) no(`${home} is not there, so the project would be left with no program; nothing was changed`, install2);
  const have = versionIn(text2);
  if (!have) no(`${home} is not a copy of this tool; nothing was changed`, `move it away, then ${install2}`);
  if (older(have, MINE)) no(`${home} is ${have.join(".")}, older than this ${VERSION}; nothing was changed`, install2);
}
function judgeInside(old, dir = old.dir) {
  for (const entry3 of readdirSync8(dir, { withFileTypes: true })) {
    const path = join10(dir, entry3.name);
    if (entry3.isDirectory()) judgeInside(old, path);
    if (!entry3.isSymbolicLink()) continue;
    const text2 = readlinkSync2(path), leads = resolve7(dirname8(path), text2);
    if (leads.startsWith(`${old.dir}${sep6}`) && (isAbsolute4(text2) || text2.split(sep6).includes(OLD3))) cannotMove(old, `${relative4(old.dir, path)} is a link that leads through ${OLD3}/`);
  }
}
function judgeMove(old) {
  if (isLink2(old.dir) && inLedger(realpathSync5(old.dir))) {
    no(`${old.dir} leads into another ledger folder, ${realpathSync5(old.dir)}; nothing was changed`, "it is read as it is through 3.x; leave it, or give this project a folder of its own");
  }
  judgeInside(old);
}
function mustWrite(path) {
  try {
    accessSync3(path, constants3.W_OK | constants3.X_OK);
  } catch (e) {
    no(`${path} cannot be written (${e.code}); nothing was changed`, `make ${shellQuote(path)} writable, then run the command again`);
  }
}
var commandsIn = (settings) => Object.values(settings?.hooks ?? {}).flat().flatMap((group) => group?.hooks ?? []).map((hook) => String(hook?.command ?? ""));
function planHooks(root) {
  const old = readText(join10(root, SETTINGS2));
  if (old === null || !old.trim()) return { text: old, n: 0, left: [] };
  try {
    JSON.parse(old);
  } catch (e) {
    no(`${SETTINGS2} is not valid JSON (${e.message.split("\n")[0]}); nothing was written`, "repair the file, then run upgrade again");
  }
  const { text: text2, n } = movedIn(old);
  return { text: text2, n, left: commandsIn(JSON.parse(text2)).filter((c) => /\.(ledger|ldgr)\/ldgr\.mjs/.test(c)) };
}
var movedIn = (settings) => movedHooks().reduce(({ text: text2, n }, [was, now2]) => {
  const parts3 = text2.split(JSON.stringify(was));
  return { text: parts3.join(JSON.stringify(now2)), n: n + parts3.length - 1 };
}, { text: settings, n: 0 });
var keptNote = {
  guard: (path) => `kept your ${path}: it was edited; check that it guards ${NEW3}/`,
  skill: (path, text2) => text2.includes(`${OLD3}/`) ? `kept your ${path}: it was edited; it still names ${OLD3}/` : null
};
function guards(file) {
  return inTemp("guard", (probe) => {
    const ledger = join10(probe, NEW3, "ledger.jsonl");
    mkdirSync3(dirname8(ledger));
    writeFileSync3(ledger, "");
    const input = JSON.stringify({ tool_name: "Edit", tool_input: { file_path: ledger }, cwd: probe });
    return spawnSync2(process.execPath, [file], { cwd: probe, input, env: { ...process.env, CLAUDE_PROJECT_DIR: probe }, timeout: 1e4 }).status === 2;
  });
}
function asideOf(root, current) {
  for (let n = 1; ; n++) {
    const path = GUARD.replace(/\.mjs$/, `.yours${n > 1 ? `-${n}` : ""}.mjs`), there3 = readText(join10(root, path));
    if (there3 === null || there3 === current) return path;
  }
}
function planFiles(root, config) {
  const record5 = config.claude ?? {};
  return kitFiles(config.modules, AFTER).flatMap(([key, path, text2]) => {
    const current = readText(join10(root, path));
    if (current === null) return [];
    const write3 = current !== text2 && isKits(key, current, record5);
    if (key === "guard" && !write3 && current !== text2 && !guards(join10(root, path))) return [{ key, path, text: text2, current, write: true, same: true, aside: asideOf(root, current) }];
    return [{ key, path, text: write3 ? text2 : current, write: write3, same: write3 || current === text2, note: write3 || current === text2 ? null : keptNote[key](path, current) }];
  });
}
function planKit(project) {
  const { root } = project, config = readConfig(project);
  const hooks = planHooks(root), files = planFiles(root, config);
  for (const path of [...hooks.n ? [SETTINGS2] : [], ...files.filter((f) => f.write).flatMap((f) => [f.path, ...f.aside ? [f.aside] : []])]) mustBeWritable(root, path);
  const record5 = config.claude && { ...config.claude, ...Object.fromEntries(files.filter((f) => f.same).map((f) => [f.key, sha(f.text)])) };
  const changed2 = record5 && JSON.stringify(record5) !== JSON.stringify(config.claude);
  return { hooks, files, record: changed2 ? record5 : null };
}
function writeKit(project, { hooks, files, record: record5 }) {
  const out = [];
  const put = (path, text2, said2) => {
    writeAtomic(join10(project.root, path), text2);
    out.push(said2);
  };
  if (hooks.n) put(SETTINGS2, hooks.text, `updated ${SETTINGS2}: ${hooks.n} ${hooks.n === 1 ? "hook runs" : "hooks run"} the installed program`);
  for (const f of files.filter((f2) => f2.write)) {
    if (f.aside) writeAtomic(join10(project.root, f.aside), f.current);
    put(f.path, f.text, f.aside ? `your edited ${f.path} did not guard ${NEW3}/: the new guard is in its place, yours is kept beside it as ${f.aside}` : `updated ${f.path}`);
  }
  if (record5) updateConfig(project, { claude: record5 });
  return out;
}
function stillNaming(root, { hooks, files }) {
  const said2 = hooks.left.map((c) => JSON.stringify(c));
  const planned = { [SETTINGS2]: hooks.text, ...Object.fromEntries(files.map((f) => [f.path, f.note ? "" : f.text])) };
  const found2 = [...DOCS, SETTINGS2, ".claude/settings.local.json", SKILL].flatMap((path) => {
    const lines = String(planned[path] ?? readText(join10(root, path)) ?? "").split("\n").flatMap((line, i) => line.includes(`${OLD3}/`) && !said2.some((c) => line.includes(c)) ? [i + 1] : []);
    return lines.length ? [`${path} ${lines.length > 1 ? "lines" : "line"} ${lines.join(", ")}`] : [];
  });
  return found2.length ? [`still naming ${OLD3}/: ${found2.join("; ")}`] : [];
}
function renameLines(root) {
  return DOCS.flatMap((name) => {
    const path = join10(root, name);
    try {
      const is2 = lstatSync3(path);
      if (!is2.isFile() || is2.nlink > 1) return [];
      accessSync3(path, constants3.W_OK);
      const { text: text2, n } = newLines(readFileSync8(path, "latin1"));
      if (!n) return [];
      writeAtomic(path, Buffer.from(text2, "latin1"));
      return [{ name, said: `${name}: ${n} ${n === 1 ? "line now names" : "lines now name"} ${NEW3}/` }];
    } catch {
      return [];
    }
  });
}
function unreadable(project) {
  const { chain } = load(project);
  return chain.ok ? null : chain;
}
function mustRead(project) {
  const chain = unreadable(project);
  if (chain) no(`this version cannot read the ledger, so nothing was changed: ${chain.error}`, wholePin(project, chain.fix));
}
var madeBy = (project) => ({
  [SETTINGS2]: (was) => movedIn(was).text,
  ...Object.fromEntries(kitFiles(readConfig(project).modules, AFTER).map(([, path, text2]) => [path, () => text2])),
  ...Object.fromEntries(DOCS.map((path) => [path, (was) => newLines(was).text]))
});
function judge(project) {
  const moving = basename5(project.dir) === OLD3;
  if (moving) judgePlace(project);
  const copy = judgeCopy(project);
  judgeProgram();
  if (moving) judgeMove(project);
  if (moving) mustWrite(project.root);
  mustWrite(project.dir);
  planKit(project);
  mustRead(project);
  const link = isLink2(project.dir) ? realpathSync5(project.dir) : null;
  return { project, moving, copy, link, view: gitView(project, { linked: Boolean(link), copyGoes: Boolean(copy?.ours && !link), kit: madeBy(project) }) };
}
function rename(old) {
  const moved2 = projectIn(old.root, join10(old.root, NEW3));
  try {
    renameSync2(old.dir, moved2.dir);
  } catch (e) {
    cannotMove(old, e.code ?? e.message);
  }
  let fd = null;
  try {
    fd = openSync2(old.root, "r");
    fsyncSync2(fd);
  } catch {
  } finally {
    if (fd !== null) closeSync2(fd);
  }
  let why2;
  try {
    why2 = unreadable(moved2)?.error;
  } catch (e) {
    why2 = e.message;
  }
  if (why2) {
    renameSync2(moved2.dir, old.dir);
    cannotMove(old, why2);
  }
  rmSync3(moved2.lock, { force: true });
  return moved2;
}
function dropCopy(project, { copy, link }) {
  const file = join10(project.dir, "ldgr.mjs"), name = `${NEW3}/ldgr.mjs`;
  if (!copy || !there2(file)) return { removed: [], kept: [] };
  if (!copy.ours) return { removed: [], kept: [`kept ${name}: it is not a copy of this tool`] };
  if (link) return { removed: [], kept: [`kept ${name}: ${OLD3} was a link, so ${NEW3} is now the same link to ${link}, which others may use`] };
  try {
    rmSync3(file);
  } catch (e) {
    if (e.code === "ENOENT") return { removed: [], kept: [] };
    no(`the move is made, but ${name} could not be removed (${e.code ?? e.message})`, `make ${shellQuote(project.dir)} writable, then run upgrade again to finish`);
  }
  return { removed: [`removed ${name}: ${join10(homeOf(), "ldgr.mjs")} runs this project`], kept: [] };
}
function leftHooks(root, { left: left2 }) {
  if (!left2.length) return [];
  const [named3] = /\.(ledger|ldgr)\/ldgr\.mjs/.exec(left2[0]);
  return [`kept ${left2.length} hook(s) in ${SETTINGS2} that still run ${named3}: not as the kit wrote them. That file is gone: remove them, then: node ${shellQuote(join10(homeOf(), "ldgr.mjs"))} claude on --project ${shellQuote(root)}`];
}
function act(plan, told3) {
  const { moving, view: view2 } = plan;
  let { project } = plan;
  const { root } = project;
  if (moving && there2(join10(root, NEW3))) openProject(root);
  mustRead(project);
  const kit = planKit(project);
  const ignored = keepIgnored(view2);
  const out = writeKit(project, kit);
  if (moving) project = rename(project);
  ignoreKept(project);
  const lines = renameLines(root);
  const { removed, kept: kept3 } = dropCopy(project, plan);
  const notes = [...kept3, ...leftHooks(root, kit.hooks), ...kit.files.flatMap((f) => f.note ? [f.note] : []), ...stillNaming(root, kit)];
  const git = gitLines(root, view2, lines.map((l) => l.name));
  return [
    moving ? `moved: ${join10(root, OLD3)}/ is now ${project.dir}/; the ledger was not touched` : `finished the move to ${NEW3}/; the ledger was not touched`,
    ...out,
    ...lines.map((l) => l.said),
    ...removed,
    ...notes,
    ...ignored,
    ...git.commit,
    `to go back, a person types: mv ${shellQuote(project.dir)} ${shellQuote(join10(root, OLD3))}`,
    ...git.back,
    ...removed.length ? [`the program that folder held does not come back with it; the installed one reads ${OLD3}/ too: node ${shellQuote(join10(homeOf(), "ldgr.mjs"))} go --project ${shellQuote(root)}`] : [],
    ...told3(project),
    "restart any `serve` of this project"
  ];
}
function judged3(project) {
  try {
    return judge(project);
  } catch (e) {
    if (!there2(project.dir)) no("the ledger moved while this command waited, so nothing was written", "run it again");
    throw e;
  }
}
function move2(project, told3) {
  const plan = judged3(project);
  return withLock(project.lock, () => act(plan, told3));
}

// core/setup.mjs
var RUNS = ["people", "agents", "jobs", "paid-models"];
var Unanswered = class extends Refused {
};
var yesNo = (v) => {
  const s = String(v).trim().toLowerCase();
  if (["yes", "y", "true"].includes(s)) return "yes";
  if (["no", "n", "false"].includes(s)) return "no";
  throw new Unanswered(`"${v}" is not yes or no`, "answer yes or no");
};
var QUESTIONS = [
  { id: "name", ask: "What is this project called?", fallback: (ctx) => basename6(ctx.root), read: (v) => {
    const s = String(v).trim();
    if (!s || s.length > 80) throw new Unanswered("a project name has 1 to 80 characters");
    return s;
  } },
  { id: "runs", ask: `What runs here? (${RUNS.join(", ")}; pick any)`, fallback: () => "agents", read: (v) => {
    const list3 = (Array.isArray(v) ? v.map(String) : String(v).replace(/paid[ _]models/gi, "paid-models").split(/[,\s]+/)).map((x) => x.trim().toLowerCase()).filter((x) => x && x !== "none");
    for (const x of list3) if (!RUNS.includes(x)) throw new Unanswered(`"${x}" is not one of: ${RUNS.join(", ")}`);
    return [...new Set(list3)];
  } },
  { id: "budget", ask: "Spending limit in USD?", onlyIf: (a) => a.runs.includes("paid-models"), fallback: () => "none", read: (v) => {
    const s = String(v).trim().replace(/^\$/, "");
    if (s === "none" || s === "") return null;
    const n = typeof v === "number" ? v : toNumber(s);
    if (!isAmount(n)) throw new Unanswered(`"${v}" is not an amount of zero or more`, "give a figure such as 50, or none");
    return n;
  } },
  { id: "recheck", ask: "Can finished work be checked again by a command?", fallback: () => "yes", read: yesNo },
  { id: "research", ask: "Does the work collect outside pages or documents?", fallback: () => "no", read: yesNo },
  { id: "journey", ask: "Do you want work tied to a customer journey?", fallback: () => "no", read: yesNo },
  { id: "claude", ask: "Add the Claude Code skill and guard?", onlyIf: (a, ctx) => ctx.hasClaude, fallback: () => "no", read: yesNo }
];
function modulesFor(answers2, calls = (m) => m.on) {
  return modules_default.flatMap((m) => {
    for (const [q, values] of Object.entries(calls(m) ?? {})) {
      const hit = [answers2[q]].flat().find((v) => values.includes(v));
      if (hit) return [{ id: m.id, because: `${q} = ${hit}` }];
    }
    return [];
  });
}
var offered2 = (config) => modulesFor(config.answers ?? {}, (m) => m.on ?? m.offer).filter((m) => !config.modules.includes(m.id)).map((m) => `This version also has ${m.id}, which is off here (${m.because}). To turn it on: ldgr module on ${m.id}`);
async function collect(given, ctx, ask4) {
  const unknown = Object.keys(given).filter((k) => !QUESTIONS.some((q) => q.id === k));
  if (unknown.length) throw new Unanswered(`unknown answer "${unknown[0]}"`, `the answers are: ${QUESTIONS.map((q) => q.id).join(", ")}`);
  const answers2 = {};
  for (const q of QUESTIONS) {
    if (q.onlyIf && !q.onlyIf(answers2, ctx)) continue;
    if (given[q.id] !== void 0 && given[q.id] !== null) {
      answers2[q.id] = q.read(given[q.id]);
      continue;
    }
    const dflt = q.fallback(ctx);
    for (let tries = 1; ; tries++) {
      const typed4 = ask4 ? (await ask4(`${q.ask} [${dflt}] `)).trim() : "";
      try {
        answers2[q.id] = q.read(typed4 || dflt);
        break;
      } catch (e) {
        if (!ask4 || tries >= 3) throw e;
        console.log(`  ${e.message}`);
      }
    }
  }
  return answers2;
}
function copyTemplate(from, to) {
  for (const name of TEMPLATE.names().filter((n) => n === from || n.startsWith(`${from}/`))) {
    const file = join11(to, name.slice(from.length));
    if (existsSync8(file)) continue;
    mkdirSync4(dirname9(file), { recursive: true });
    writeFileSync4(file, TEMPLATE.read(name));
  }
}
function openDraft(project, releases) {
  const all2 = versions(project);
  const open2 = all2.find((v) => !v.release && !releases[v.name]);
  if (open2) return open2.name;
  const name = nextVersion(project);
  const base = all2.filter((v) => v.release).at(-1);
  const dir = join11(project.dir, "contract", name);
  if (base) cpSync2(base.dir, dir, { recursive: true, filter: (src) => basename6(src) !== "release.yaml" });
  else mkdirSync4(dir, { recursive: true });
  return name;
}
function draftFor(project, seeds, releases) {
  if (!seeds?.length || versions(project).some((v) => existsSync8(join11(v.dir, seeds[0])))) return null;
  const name = openDraft(project, releases);
  const dir = join11(project.dir, "contract", name);
  for (const s of seeds) copyTemplate(`contract-v1.0/${s}`, join11(dir, s));
  return name;
}
function draft(project) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const { st, chain } = load(project, { config });
    if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
    for (const id of config.modules) draftFor(project, moduleById(id).seeds, st.releases);
    const name = openDraft(project, st.releases);
    return [`${name} is open: change the files in ${folderOf(project)}contract/${name}/`, ...draftProblems(config.modules, join11(project.dir, "contract", name)), `then the owner, in their own terminal: ${RUN} release --by <who>`];
  });
}
var ATTRIBUTES = "* -text\n";
function theTool() {
  const text2 = toolText();
  if (text2 === null) throw new Refused("the one-file tool has not been built yet", "npm run bundle");
  return text2;
}
var MINE2 = VERSION.split(".").map(Number);
var POINTS = "This project keeps its work in a ledger";
function agentsLine(project, program) {
  const line = pointer(program), told3 = readText(join11(project.root, AGENTS));
  if (told3 === null || told3.includes(line)) return [];
  const has2 = told3.split("\n").some((l) => l.startsWith(POINTS));
  return [has2 ? `In ${AGENTS}, replace the line that starts "${POINTS}" with:
  ${line}` : `Add this line to your ${AGENTS}, so agents start right:
  ${line}`];
}
var toldToo = (project, program) => [...agentsLine(project, program), ...offered2(readConfig(project))];
function upgradeBare(project) {
  const installed = join11(homeOf(), "ldgr.mjs");
  const newer = exists(installed) && realOf(TOOL) === realOf(installed) ? [] : [`To put this ${VERSION} in its place, in your own terminal: node ${shellQuote(TOOL)} install`];
  return withLock(project.lock, () => {
    ignoreKept(project);
    const lines = project.dir === join11(project.root, ".ldgr") ? renameLines(project.root).map((l) => l.said) : [];
    return [`${folderOf(project)} holds no program, so none was put in it: the installed one runs this project`, ...lines, ...newer, ...toldToo(project, programOf(project))];
  });
}
function replaceCopy(project, file) {
  if (realOf(TOOL) === realOf(file)) throw new Refused("this is the project's own copy of the tool", `run the newer one: node <newer>/ldgr.mjs upgrade --project ${shellQuote(project.root)}`);
  const text2 = theTool(), copy = relative5(project.root, file), more = toldToo(project, { folder: folderOf(project), copy });
  return withLock(project.lock, () => {
    const now2 = readText(file);
    ignoreKept(project);
    if (now2 === text2) return [`already ${VERSION}`, ...more];
    const have = now2 === null ? null : versionIn(now2);
    if (now2 !== null && !have) throw new Refused(`${copy} is not a copy of this tool; nothing was changed`, "move it away first");
    if (have && older(versionIn(text2), have)) throw new Refused(`the project has ${have.join(".")}, which is newer than this ${VERSION}; nothing was changed`, "upgrade with the newer tool");
    const { chain } = load(project);
    if (!chain.ok) throw new Refused(`this version cannot read the ledger, so nothing was changed: ${chain.error}`, wholePin(project, chain.fix));
    writeAtomic(file, text2);
    if (!existsSync8(join11(project.dir, ".gitattributes"))) writeFileSync4(join11(project.dir, ".gitattributes"), `${ATTRIBUTES}ldgr.mjs linguist-generated
`);
    return [`${have ? `${have.join(".")} -> ` : ""}${VERSION}: ${copy} is in place; the ledger was not touched`, ...more];
  });
}
function upgrade(project) {
  const file = join11(project.dir, "ldgr.mjs"), [old, now2] = [".ledger", ".ldgr"].map((name) => project.dir === join11(project.root, name));
  if (old || now2 && exists(file)) return move2(project, (moved2) => toldToo(moved2, { copy: null, folder: ".ldgr/" }));
  return exists(file) ? replaceCopy(project, file) : upgradeBare(project);
}
var isLink3 = (p) => {
  try {
    return lstatSync4(p).isSymbolicLink();
  } catch {
    return false;
  }
};
var exists = (p) => {
  try {
    lstatSync4(p);
    return true;
  } catch {
    return false;
  }
};
var isFolder = (p) => {
  try {
    return statSync5(p).isDirectory();
  } catch {
    return null;
  }
};
var holdsProject = (dir) => ["ledger.jsonl", "ledger.jsonl.head", "config.yaml"].some((f) => existsSync8(join11(dir, f)));
var inLedgerFolder = (path) => resolve8(path).split(sep7).slice(0, -1).some((part2) => part2 === ".ldgr" || part2 === ".ledger");
function judgeHome(home) {
  const folder2 = exists(home) ? isFolder(home) : true;
  if (folder2 === null) throw new Refused(`${home} is a link that leads nowhere, so it cannot be the shared install; nothing was changed`, "remove the link, or name another place with LDGR_HOME");
  if (!folder2) throw new Refused(`${home} is not a folder, so it cannot be the shared install; nothing was changed`, "name another place with LDGR_HOME");
  if (holdsProject(home)) throw new Refused(`${home} holds a project, so it cannot be the shared install; nothing was changed`, "name another place with LDGR_HOME");
  if (inLedgerFolder(home) || inLedgerFolder(realOf(home))) throw new Refused(`${home} is inside a ledger's folder, so it cannot be the shared install; nothing was changed`, "name another place with LDGR_HOME");
}
function judgeFiles(home) {
  for (const name of ["ldgr.mjs", "ldgr.before.mjs"]) {
    const path = join11(home, name);
    if (!exists(path)) continue;
    if (isLink3(path)) throw new Refused(`${home}/${name} is a link, not a file; nothing was changed`, "move it away first");
    if (!statSync5(path).isFile()) throw new Refused(`${home}/${name} is a folder, not a file; nothing was changed`, "move it away first");
  }
}
function projectOrNull(dir) {
  try {
    return dir ? openProject(dir) : nearestProject();
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    throw new Refused(`the project here cannot be read, so nothing was installed: ${e.message}`, `${e.fix ?? "repair it"}
  or: install from a folder outside that project`);
  }
}
function readableProject(dir) {
  const project = projectOrNull(dir);
  if (!project) return;
  const { chain } = load(project);
  if (!chain.ok) throw new Refused(`this version cannot read the ledger in ${project.dir}, so nothing was installed: ${chain.error}`, `${wholePin(project, chain.fix)}
  or: install from a folder outside that project`);
}
function copyIn(now2, file, before) {
  const have = now2 === null ? null : versionIn(now2);
  if (now2 !== null && !have) throw new Refused(`${file} is not a copy of this tool; nothing was changed`, "move it away first");
  if (have && older(MINE2, have)) {
    throw new Refused(
      `${have.join(".")} is installed, which is newer than this ${VERSION}; nothing was changed`,
      exists(before) ? `install with the newer tool, or to go back to the one before it: mv ${shellQuote(before)} ${shellQuote(file)}` : "install with the newer tool"
    );
  }
  return have;
}
function installedLines(have, file, before) {
  const back = `the one before is kept; to go back: mv ${shellQuote(before)} ${shellQuote(file)}`;
  if (!have) return [`${VERSION} is installed: ${file}`, `next: in your project's folder, node ${shellQuote(file)} init`];
  return have.join(".") === MINE2.join(".") ? [`replaced ${VERSION}: ${file}`, back] : [`${have.join(".")} -> ${VERSION}: ${file}`, back];
}
function install({ dir = null, tty = false, env = process.env, user = homedir3() } = {}) {
  const home = homeToWrite({ env, user, tty });
  const file = join11(home, "ldgr.mjs"), before = join11(home, "ldgr.before.mjs");
  judgeHome(home);
  judgeFiles(home);
  const text2 = theTool();
  const now2 = exists(file) ? readText(file) : null;
  if (now2 === text2) return [`already ${VERSION}: ${file}`];
  const have = copyIn(now2, file, before);
  readableProject(dir);
  mkdirSync4(home, { recursive: true });
  if (now2 !== null) writeAtomic(before, now2);
  writeAtomic(file, text2);
  chmodSync2(file, 493);
  return installedLines(have, file, before);
}
function createLedger(project, config, seeds, by) {
  const tmp = `${project.dir}.tmp-${process.pid}`;
  rmSync4(tmp, { recursive: true, force: true });
  try {
    mkdirSync4(join11(tmp, "contract", "v1.0", "rules"), { recursive: true });
    const at = projectIn(project.root, tmp);
    writeFileSync4(at.config, `# Ledger project settings. Edit by hand, or switch modules with: ldgr module on|off <id>
${browser_default.stringify(config)}`);
    createEmptyLedger(at);
    writeFileSync4(join11(tmp, ".gitignore"), ["ledger.jsonl.lock*", "ledger.jsonl.next", "*.tmp-*", ...ignoredKept()].map((l) => `${l}
`).join(""));
    writeFileSync4(join11(tmp, ".gitattributes"), ATTRIBUTES);
    copyTemplate("contract-v1.0/rules/ledger.yaml", join11(tmp, "contract", "v1.0", "rules", "ledger.yaml"));
    release(at, "v1.0", { by });
    for (const id of config.modules) {
      const opening = moduleById(id).opening?.(config) ?? {};
      const set2 = Object.entries(opening).filter(([, v]) => v !== null);
      if (!set2.length) continue;
      const said2 = set2.map(([k, v]) => `${k} ${v}`).join(", ");
      const r = append(at, { kind: "decision", who: by, text: `set at init: ${said2}`, ...opening, evidence: [{ type: "config", ref: said2 }] }, { who: by });
      if (!r.ok) throw new Refused(r.why, r.fix);
    }
    const drafts = seeds.map((s) => draftFor(at, s, {})).filter(Boolean);
    renameSync3(tmp, project.dir);
    return drafts.at(-1) ?? null;
  } finally {
    rmSync4(tmp, { recursive: true, force: true });
  }
}
var filesToCreate = (seeds) => [
  "config.yaml",
  "ledger.jsonl",
  "ledger.jsonl.head",
  ".gitignore",
  ".gitattributes",
  "contract/v1.0/ (rules, released)",
  ...seeds.length ? ["contract/v1.1/ (placeholders to fill in, not released)"] : []
].map((f) => `.ldgr/${f}`);
var ledgerBelow = (dir) => isFolder(dir) === true ? readdirSync9(dir).find((name) => !name.startsWith(".") && isWholeLedgerFolder(join11(dir, name))) : void 0;
function toMove2(root) {
  const home = join11(homeOf(), "ldgr.mjs"), first2 = exists(home) ? "" : `node ${shellQuote(TOOL)} install
  then: `;
  return `it is read as it is; to move it to .ldgr/: ${first2}node ${shellQuote(home)} upgrade --project ${shellQuote(root)}`;
}
function toBegin(root) {
  const old = projectAt(root), top = old.root, another = "make it in another folder: ldgr init --project <dir>";
  if (aboveLdgr(top) || isLedgerFolder(top) || top.split(sep7).includes(".ledger")) throw new Refused(`${top} is a ledger's folder, or in one, where no project is made`, `make it in the folder that holds .ldgr/, or in another: ldgr init --project <dir>`);
  const below = ledgerBelow(top);
  if (below) throw new Refused(`${join11(top, below)} holds a ledger, so no project is made beside it`, another);
  refuseBeside(top);
  if (ownsLdgr(top)) throw new Refused(`${top} holds a project already, in .ldgr/`, "change modules with ldgr module on|off <id>");
  const project = projectIn(top, join11(top, ".ldgr"));
  if (isInstall(project.dir)) throw new Refused(`${project.dir} is where the program is installed, so no project is made in ${top}`, another);
  if (exists(old.dir)) throw new Refused(`${old.dir} already exists; nothing was changed`, exists(old.config) ? toMove2(top) : "move it away first, then run ldgr init again");
  return project;
}
function sayNext(root, ids, draftName) {
  const verbs = ids.map(moduleById).map((m) => m.verbs ?? {});
  let at = root;
  try {
    at = relative5(process.cwd(), root);
  } catch {
  }
  const next = [
    ...draftName ? [`${RUN} release ${draftName} --by owner    # after filling in .ldgr/contract/${draftName}/`] : [],
    ...verbs.some((v) => v.goal) ? [`${RUN} goal "what must be true" --measure "what is counted" --target "0 of 200"`] : [],
    `${RUN} task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"`,
    verbs.some((v) => v.go) ? `${RUN} go` : `${RUN} ready`,
    `${RUN} serve`
  ].slice(0, 3);
  if (!exists(join11(homeOf(), "ldgr.mjs"))) console.log(`
LDGR is not installed yet. Before the commands below, once, in your own terminal: node ${shellQuote(TOOL)} install`);
  console.log("\nNext:");
  if (at) console.log(`  cd ${shellQuote(root)}`);
  for (const n of next) console.log(`  ${n}`);
  console.log(`
Now, before any agent starts, set your owner key yourself, in your own terminal: cd ${shellQuote(root)} && ${RUN} key`);
}
async function init({ dir, flags: flags2 = {}, answersFile, yes: yes2 = false, dryRun = false, tty = false, ask: ask4 = null }) {
  const project = toBegin(dir ?? whereWeAre());
  if (existsSync8(project.root) && !statSync5(project.root).isDirectory()) throw new Refused(`${project.root} is not a folder`);
  if (!yes2 && !answersFile && !tty) throw new Unanswered("init needs answers and this is not a terminal", "pass --yes (with flags such as --runs agents) or --answers <file.yaml>");
  let given = {};
  if (answersFile) {
    if (!existsSync8(answersFile)) throw new Unanswered(`no answers file ${answersFile}`);
    given = parseYaml(answersFile) ?? {};
    if (!isObject(given)) throw new Unanswered('the answers file is a list of "question: answer" lines');
  }
  given = { ...given, ...flags2 };
  const ctx = { root: project.root, hasClaude: existsSync8(join11(project.root, ".claude")) };
  const answers2 = await collect(given, ctx, !yes2 && !answersFile ? ask4 : null);
  const on = modulesFor(answers2);
  const ids = on.map((m) => m.id);
  const seeds = ids.map((id) => moduleById(id).seeds).filter(Boolean);
  const agents = answers2.runs.includes("agents");
  const agentsFile = join11(project.root, AGENTS);
  const hasAgents = exists(agentsFile);
  mustBeWritable(project.root, ".ldgr");
  if (agents && !hasAgents) mustBeWritable(project.root, AGENTS);
  const claude = answers2.claude === "yes" ? planClaude(project.root, ids) : null;
  const config = {
    name: answers2.name,
    modules: ids,
    answers: { runs: answers2.runs, recheck: answers2.recheck, research: answers2.research, journey: answers2.journey, claude: answers2.claude ?? "no" },
    ...answers2.budget != null ? { budget: answers2.budget } : {},
    ...claude ? { claude: claude.record } : {}
  };
  console.log(`${dryRun ? "Would create" : "Creating"} in ${project.root}:`);
  for (const f of filesToCreate(seeds)) console.log(`  ${f}`);
  if (agents) console.log(`  ${AGENTS}${hasAgents ? " (exists: kept as it is)" : ""}`);
  if (claude) {
    for (const f of claude.files) console.log(`  ${f.path}${f.current === null ? "" : " (exists: kept as it is)"}`);
    if (claude.merged) console.log(`  ${SETTINGS2} (${claude.existed ? `${claude.added} added; every existing entry kept` : claude.added})`);
  }
  console.log(on.length ? "Modules on:" : "Modules on: none (the core only)");
  for (const m of on) console.log(`  ${m.id.padEnd(10)} because ${m.because}`);
  if (answers2.runs.includes("paid-models")) console.log(`Spending limit: ${answers2.budget == null ? "none" : `$${answers2.budget}`}`);
  if (given.claude !== void 0 && !ctx.hasClaude) console.log("No .claude/ folder here, so the skill and guard were skipped.");
  if (given.budget !== void 0 && !answers2.runs.includes("paid-models")) console.log("The spending limit was not used: it applies when what runs includes paid-models.");
  if (dryRun) return { answers: answers2, modules: ids, written: false };
  mkdirSync4(project.root, { recursive: true });
  const draftName = createLedger(project, config, seeds, "ldgr init");
  try {
    if (agents && !hasAgents) writeFileSync4(agentsFile, agentsText(), { flag: "wx" });
    if (agents && hasAgents) console.log(`Add this line to your ${AGENTS}, so agents find the ledger:
  ${POINTER}`);
    if (claude) for (const line of writeClaude(project.root, claude)) console.log(line);
  } catch (e) {
    throw new Refused(`the ledger is set up, but not every other file was written: ${e.message}`, `repair that, then run ${RUN} claude on`);
  }
  sayNext(project.root, ids, draftName);
  return { answers: answers2, modules: ids, written: true };
}
var switchOf = (l) => l.kind === "decision" && l.evidence?.[0]?.type === "config" && /^module \S+ o(n|ff)\b/.test(l.text ?? "") ? /^modules=(.*)$/.exec(l.evidence[0].ref)?.[1] : void 0;
var released3 = (l, seeds) => l.kind === "release" && Boolean(seeds?.some((seed) => Object.keys(l.files ?? {}).some((f) => f === seed || f.startsWith(`${seed}/`))));
function shownBy(lines, start2) {
  let on = new Set(start2);
  const said2 = {};
  for (const l of lines) {
    const list3 = switchOf(l);
    if (list3 !== void 0) on = new Set(list3.split(","));
    for (const m of modules_default) {
      const set2 = m.recorded?.(l);
      if (set2) Object.assign(said2, set2);
      if (set2 || m.kinds?.includes(l.kind) || released3(l, m.seeds)) on.add(m.id);
    }
  }
  return { modules: modules_default.map((m) => m.id).filter((id) => on.has(id)), said: said2 };
}
var goes = () => modules_default.find((m) => m.verbs?.go).id;
function settingsBack(project) {
  const held = heldSettings(project), lines = ledgerLines(project);
  const switched = lines.some((l) => switchOf(l) !== void 0), way2 = modules_default.find((m) => m.id === goes());
  const assumed = !held && !switched && !lines.some((l) => way2.kinds?.includes(l.kind)) ? [way2.id] : [];
  const { modules, said: said2 } = shownBy(lines, Array.isArray(held?.modules) ? held.modules : assumed);
  const config = { ...held, name: held?.name ?? basename6(project.root), modules, ...said2 };
  for (const [k, v] of Object.entries(config)) if (v === null) delete config[k];
  const unknown = held || switched ? [] : modules_default.filter((m) => !m.core && !modules.includes(m.id)).map((m) => m.id);
  return { config, held, unknown, assumed };
}
function toldOf(project, { config, unknown, assumed }) {
  const file = `${folderOf(project)}config.yaml`, core2 = modules_default.filter((m) => m.core).map((m) => m.id);
  const read5 = config.modules.filter((id) => !assumed.includes(id));
  return [
    `  ${file}, from the ledger`,
    "    read from the ledger:",
    `      modules on: ${read5.join(", ") || "none filed a line"} (${core2.join(", ")}: on unless switched off)`,
    `      spending guard: ${config.budget ?? "none on record"}`,
    "    assumed:",
    `      name: ${config.name}, the folder's name; yours goes in ${file} as name: <yours>`,
    ...assumed.flatMap((id) => [`      ${id}: switched on, so that go works; to switch it off:`, `        ldgr module off ${id}`]),
    "    lost, set each again if yours had it:",
    `      port: a line in ${file}, port: <number>`,
    `      runs: a line in ${file}, answers: { runs: [agents] }`,
    `      rerun_timeout_s: a line in ${file}, rerun_timeout_s: <seconds>`,
    "      the record of the Claude Code hooks:",
    "        ldgr claude on",
    ...unknown.length ? ["      modules no line shows, so left off:", ...unknown.map((id) => `        ldgr module on ${id}`)] : []
  ];
}
function spare(project, path) {
  const parts3 = path.split("/");
  return parts3.reduce((at, part2, i) => {
    let to = join11(at, part2);
    for (let n = 2; exists(to) && (i === parts3.length - 1 || isLink3(to) || !isFolder(to)); n++) to = join11(at, `${part2}.${n}`);
    return to;
  }, project.dir);
}
function putAside(project, path, to, dry) {
  const at = spare(project, to), link = isLink3(path);
  if (!dry) {
    mkdirSync4(dirname9(at), { recursive: true });
    renameSync3(path, at);
  }
  return `  moved aside and kept${link ? ", the link itself and nothing it leads to" : ""}: ${relative5(project.root, path)} -> ${relative5(project.root, at)}`;
}
function restoreSettings(project, dry) {
  const back = settingsBack(project), { config, held } = back;
  const moved2 = exists(project.config) ? [putAside(project, project.config, "config.yaml.aside", dry)] : [];
  if (!dry) writeFileSync4(project.config, `# Ledger project settings. Edit by hand, or switch modules with: ldgr module on|off <id>
${browser_default.stringify(config)}`, { flag: "wx" });
  return [...moved2, ...held ? [`  ${folderOf(project)}config.yaml, from the copy git holds and the ledger`, `    modules on: ${config.modules.join(", ") || "none"} (ldgr module lists them all)`] : toldOf(project, back)];
}
function restoreVersion(project, { version, way: way2 }, dry) {
  const dir = join11(project.dir, "contract", version), { write: write3, aside } = way2();
  const moved2 = aside.map((f) => putAside(project, join11(project.dir, f), f.replace(/^contract\//, "aside/"), dry));
  return [...moved2, ...write3.map(({ file, data, from }) => {
    if (!dry) {
      mkdirSync4(dirname9(join11(dir, file)), { recursive: true });
      writeFileSync4(join11(dir, file), data, { flag: "wx" });
    }
    return `  ${folderOf(project)}contract/${version}/${file}, ${from}`;
  })];
}
function putBack(dir, dry) {
  const found2 = damagedAt(dir ?? whereWeAre());
  if (!found2) return false;
  const { project, all: all2 } = found2;
  const done = withLock(project.lock, () => all2.flatMap((d) => [...d.settings ? restoreSettings(project, dry) : [], ...d.way ? restoreVersion(project, d, dry) : []]));
  console.log([`${dry ? "Would put" : "Put"} back in ${project.root}; no line of the ledger was touched:`, ...done].join("\n"));
  if (!dry) {
    refuseDamaged(project);
    console.log(readConfig(project).modules.includes(goes()) ? "next: ldgr go" : "next: ldgr ready");
  }
  return true;
}
function setModule(project, state, id, { budget, who = "agent" } = {}) {
  const m = moduleById(id);
  if (!m) throw new Refused(`no module "${id}"`, `the modules are: ${modules_default.map((x) => x.id).join(", ")}`);
  const on = state === "on";
  const amount = budget === void 0 ? void 0 : toNumber(budget);
  if (amount !== void 0 && !isAmount(amount)) throw new Refused(`"${budget}" is not an amount of zero or more`, "give --budget a figure such as 50");
  if (amount !== void 0 && !(on && m.opening)) throw new Refused("--budget goes with switching the spend module on", "ldgr budget <usd> changes the guard");
  return reconfigure(project, ({ config, st, commit: commit3 }) => {
    if (config.modules.includes(id) === on && amount === void 0) return [`${id} is already ${state}`];
    const busy = on ? null : m.busy?.(st);
    if (busy) throw new Refused(`${id} stays on: ${busy[0]}`, busy[1]);
    const ids = modules_default.map((x) => x.id).filter((x) => x === id ? on : config.modules.includes(x) && !config.unlisted.includes(x));
    const changes = { modules: ids, ...amount === void 0 ? {} : { budget: amount } };
    const opening = on ? m.opening?.({ ...config, ...changes }) ?? {} : {};
    const r = commit3(changes, {
      kind: "decision",
      who,
      text: `module ${id} ${state}${amount === void 0 ? "" : `, budget ${amount}`}`,
      ...opening,
      evidence: [{ type: "config", ref: `modules=${ids.join(",") || "none"}` }]
    });
    const out = [`${id} is ${state} (recorded as ${r.lines[0].decision})`];
    const name = on ? draftFor(project, m.seeds, st.releases) : null;
    if (name) out.push(`fill in ${folderOf(project)}contract/${name}/, then the owner, in their own terminal: ${RUN} release ${name} --by owner`);
    const skill = join11(project.root, SKILL);
    const current = readText(skill);
    if (config.claude?.skill && current !== null) {
      if (sha(current) === config.claude.skill) {
        const text2 = skillText(ids, programOf(project));
        writeAtomic(skill, text2);
        commit3({ claude: { ...config.claude, skill: sha(text2) } });
        out.push(`updated ${SKILL}`);
      } else out.push(`kept your ${SKILL}: it was edited, so update its verb list by hand`);
    }
    if (on && (m.files || m.agentHooks)) ignoreKept(project);
    if (on && m.agentHooks && config.claude) {
      const record5 = readConfig(project).claude;
      const plan = planClaude(project.root, ids, record5, programOf(project));
      out.push(...writeClaude(project.root, plan));
      commit3({ claude: plan.record });
    }
    return out;
  }, { who });
}

// bin/ldgr.mjs
var BOOLEAN = /* @__PURE__ */ new Set(["--yes", "--dry-run", "--adopt", "--help", "--dev", "--change", ...modules_default.flatMap((m) => Object.values(m.extend ?? {}).flatMap((e) => e.boolean ?? []))]);
var clean = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
for (const stream of ["log", "error"]) {
  const print2 = console[stream].bind(console);
  console[stream] = (...args) => print2(...args.map((a) => typeof a === "string" ? clean(a) : a));
}
var usage = (message, fix) => {
  throw new Unanswered(message, fix);
};
function parse3(argv2) {
  const given = /* @__PURE__ */ new Map();
  const words4 = [];
  let last = null, cut3 = null;
  for (let i = 0; i < argv2.length; i++) {
    const a = argv2[i];
    if (a === "--") {
      words4.push(...argv2.slice(i + 1));
      break;
    }
    if (a === "-h") {
      given.set("--help", [true]);
      continue;
    }
    if (!a.startsWith("--") || a.length < 3) {
      if (last?.name === "--pick" && i === last.end + 1 && !/\s/.test(a)) usage(`"${a}" is outside the sentence, and outside --pick ${last.value}`, `put quotes round a value of several words: --pick "${last.value} ${a}"`);
      cut3 ??= last && { ...last, word: a, at: words4.length };
      words4.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    const name = eq > 0 ? a.slice(0, eq) : a;
    let value = eq > 0 ? a.slice(eq + 1) : true;
    if (value === true && !BOOLEAN.has(name)) {
      value = argv2[++i];
      if (value === void 0 || value.startsWith("--")) usage(`${name} needs a value`);
    }
    given.set(name, [...given.get(name) ?? [], value]);
    if (value !== true) last = { name, value, end: i };
  }
  const flag = (name) => given.get(name) ?? [];
  flag.one = (name) => flag(name).at(-1);
  flag.list = (name) => flag(name).flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean);
  flag.names = () => [...given.keys()];
  return { flag, words: words4, cut: cut3 };
}
var evidenceOf = (flag) => flag("--evidence").map((x) => {
  const at = x.indexOf(":");
  const type = x.slice(0, Math.max(at, 0)).trim();
  const ref = x.slice(at + 1).trim();
  if (at < 0 || !type || !ref) usage(`evidence "${x}" is not type:ref`, "for example --evidence test:login.test.js");
  return { type, ref };
});
var some2 = (list3) => list3.length ? list3 : void 0;
var whoIs = (flag) => flag.one("--who") ?? (process.env.LDGR_WHO || "agent");
var needId = (id, verb) => id && !/\s/.test(id) ? id : usage(`which task? ${verb} names one first`, `ldgr ${verb} ${/^[TB]\d+\b/.exec(id ?? "")?.[0] ?? "<id>"} ${["note", "block", "drop"].includes(verb) ? '"..."' : "..."}`);
var OWN_ID = /^[A-Za-z]{1,2}\d+$/;
function inOpenWave({ why: why2, fix }) {
  const open2 = why2.startsWith("wave-closed:") && / --wave (\S+)$/.exec(fix)?.[1];
  if (!open2) return fix;
  const typed4 = process.argv.slice(2).flatMap((a) => /^(--[^=]+)=(.*)$/s.exec(a)?.slice(1) ?? [a]).map((a, i, all2) => all2[i - 1] === "--wave" ? open2 : a);
  const word = (a, i) => i === 0 || a.startsWith("--") || typed4[i - 1].startsWith("--") && /^[\w@%+=:,./-]+$/.test(a) ? a : /["$`\\!]/.test(a) ? shellQuote(a) : `"${a}"`;
  return `file it in the open wave: ldgr ${typed4.map(word).join(" ")}`;
}
var sendOf = (raw) => {
  if (raw === void 0) return void 0;
  const at = raw.indexOf(":");
  return at < 0 ? { who: raw.trim(), why: "" } : { who: raw.slice(0, at).trim(), why: raw.slice(at + 1).trim() };
};
var LINES = {
  wave: {
    usage: 'wave [W1] --title "..." --goal "..." [--skill name]',
    flags: ["--title", "--goal", "--skill"],
    id: OWN_ID,
    line: ({ id, who, text: text2, flag }) => {
      const title = flag.one("--title") ?? text2;
      return { kind: "wave", who, wave: id, title, goal: flag.one("--goal"), text: title, skills: some2(flag("--skill")) };
    }
  },
  task: {
    usage: 'task [T1] "title" --accept "..." [--step "..."] [--why "..."] [--wave W1] [--needs T1] [--validator "cmd"] [--severity s --blast b --evidence type:ref] [--from I1] [--skill name] [--touches a.mjs,b.mjs] [--card <file>] [--send "<agent>: why"]',
    flags: ["--title", "--why", "--accept", "--acceptance", "--step", "--wave", "--needs", "--validator", "--severity", "--blast", "--from", "--skill", "--touches", "--card", "--send"],
    id: OWN_ID,
    line: ({ id, who, text: text2, ev, flag }) => {
      const title = flag.one("--title") ?? text2;
      return {
        kind: "task",
        who,
        task: id,
        title,
        text: title,
        why: flag.one("--why"),
        acceptance: [...flag("--accept"), ...flag("--acceptance")],
        steps: some2(flag("--step")),
        wave: flag.one("--wave"),
        needs: some2(flag.list("--needs")),
        validator: flag.one("--validator"),
        severity: flag.one("--severity"),
        blast: flag.one("--blast"),
        from: flag.one("--from"),
        skills: some2(flag("--skill")),
        touches: some2(flag.list("--touches")),
        evidence: some2(ev),
        card: flag.one("--card"),
        send: sendOf(flag.one("--send"))
      };
    }
  },
  start: { usage: "start <id>", line: ({ id, who, text: text2 }) => ({ kind: "start", who, task: needId(id, "start"), text: text2 || `${id} started` }) },
  step: { usage: "step <id> <number>", line: ({ id, who, text: text2 }) => {
    needId(id, "step");
    if (!/^\d+$/.test(text2)) usage("which step? give its number", `ldgr step ${id} 1`);
    return { kind: "step", who, task: id, step: Number(text2), text: `${id} step ${text2}` };
  } },
  note: { usage: 'note <id> "what you learned"', line: ({ id, who, text: text2 }) => ({ kind: "note", who, task: needId(id, "note"), text: text2 }) },
  done: {
    usage: "done <id> --evidence type:ref [--tokens n] [--model name]",
    flags: ["--tokens", "--model"],
    line: ({ id, who, ev, text: text2, flag }) => ({
      kind: "done",
      who,
      task: needId(id, "done"),
      text: text2 || `${id} completed`,
      evidence: ev,
      tokens: toNumber(flag.one("--tokens")),
      model: flag.one("--model")
    })
  },
  block: {
    usage: `block <id> "the exact question or missing thing" --type <${BLOCK_TYPES.join("|")}>`,
    flags: ["--type"],
    line: ({ id, who, text: text2, flag }) => ({ kind: "block", who, task: needId(id, "block"), text: text2, type: flag.one("--type") })
  },
  drop: { usage: 'drop <id> "why"', line: ({ id, who, text: text2 }) => ({ kind: "drop", who, task: needId(id, "drop"), text: text2 }) },
  verdict: {
    usage: 'verdict <id> --result pass|fail --evidence type:ref [--failed <criterion number or practice id>] [--tokens n] [--model name] ["why it failed, max 15 words"]',
    flags: ["--result", "--failed", "--tokens", "--model", "--why"],
    line: ({ id, who, ev, flag, st, text: text2 }) => {
      needId(id, "verdict");
      const result = flag.one("--result");
      const t = st.tasks[id];
      const criteria = t ? t.acceptance.length ? t.acceptance : [t.title] : [];
      const named3 = flag.list("--failed"), failed = named3.filter((x) => /^\d+$/.test(x)).map(Number);
      if (failed.some((n) => n < 1 || n > criteria.length)) usage(`--failed names a criterion by number, 1 to ${criteria.length}`);
      if (text2 && flag.one("--why") != null) usage("two reasons, and only one is kept", `say it once, in the quotes: ldgr verdict ${id} "why, max 15 words" --result ${result} --who <you> --evidence test:<file>`);
      return {
        kind: "verdict",
        who,
        task: id,
        result,
        text: text2 || flag.one("--why") || `${id} ${result}`,
        evidence: ev,
        broke: some2(named3.filter((x) => !/^\d+$/.test(x))),
        tokens: toNumber(flag.one("--tokens")),
        model: flag.one("--model"),
        criteria: criteria.map((criterion, i) => ({ criterion, result: failed.length ? failed.includes(i + 1) ? "fail" : "pass" : result }))
      };
    }
  },
  postmortem: {
    usage: 'postmortem <id> --cause <cause> --resolution fixed|retry|pooled|dropped --evidence type:ref "why"',
    flags: ["--cause", "--resolution"],
    line: ({ id, who, ev, text: text2, flag }) => ({ kind: "postmortem", who, task: needId(id, "postmortem"), cause: flag.one("--cause"), resolution: flag.one("--resolution"), text: text2, evidence: ev })
  },
  opportunity: {
    usage: 'opportunity [I1] --cause <cause> --from <line id> "what could be better"',
    flags: ["--cause", "--from", "--area"],
    id: OWN_ID,
    line: ({ id, who, text: text2, flag }) => ({ kind: "opportunity", who, opp: id, cause: flag.one("--cause"), from: flag.list("--from"), area: flag.one("--area"), text: text2 })
  },
  ceremony: {
    usage: 'ceremony [C1] --closes W1 [--retires I1] [--pattern cause=I1,I2] "what was learned"',
    flags: ["--closes", "--retires", "--pattern"],
    id: OWN_ID,
    line: ({ id, who, text: text2, flag }) => ({
      kind: "ceremony",
      who,
      ceremony: id,
      closes: flag.list("--closes"),
      retires: some2(flag.list("--retires")),
      text: text2 || `closed ${flag.list("--closes").join(", ") || "nothing"}`,
      patterns: some2(flag("--pattern").map((p) => {
        const [cause, ids = ""] = p.split("=");
        const opportunities = ids.split(",").filter(Boolean);
        return { cause, opportunities, count: opportunities.length };
      }))
    })
  },
  decision: {
    usage: 'decision [D1] "what was decided" --evidence type:ref [--rule r --mode warn|enforce] [--supersedes D1] [--for L3]',
    flags: ["--rule", "--mode", "--for", "--supersedes"],
    id: OWN_ID,
    line: ({ id, who, ev, text: text2, flag }) => ({ kind: "decision", who, decision: id, text: text2, evidence: ev, rule: flag.one("--rule"), mode: flag.one("--mode"), for: flag.one("--for"), supersedes: some2(flag.list("--supersedes")) })
  },
  focus: {
    usage: 'focus --order <id> [--order <id>] --evidence type:ref "why it comes first now"',
    flags: ["--order"],
    id: null,
    line: ({ who, ev, text: text2, flag }) => ({ kind: "focus", who, order: flag.list("--order"), text: text2, evidence: ev })
  },
  exception: {
    usage: 'exception <id> --rule <rule> --evidence type:ref "why"',
    flags: ["--rule"],
    line: ({ id, who, ev, text: text2, flag }) => ({ kind: "exception", who, task: needId(id, "exception"), rule: flag.one("--rule"), text: text2, evidence: ev })
  }
};
var ALIASES = { add: "task", readme: "rules" };
var own = (o, key) => o && key !== void 0 && Object.hasOwn(o, key) ? o[key] : void 0;
var READERS = [
  "init [--project <dir>] [--yes | --answers <file>] [--dry-run]    set a project up",
  "module [on|off <id>]",
  "claude on    add the Claude Code skill and guard",
  "install [--project <dir>]    put this version of the tool in your home, for every project",
  "upgrade [--project <dir>]    move an old .ledger/ project to .ldgr/",
  "ready    next tasks, in order",
  "brief <id>    everything to start one task; or the words of any goal, decision, lesson, practice or wave",
  "check    the ledger replays and the released contract is intact",
  "pin-head [--adopt]    repair the head pin",
  "serve [--port 18766]    the console on 127.0.0.1",
  "view    the console's data as JSON",
  "rules    the released rules as text",
  "draft    open an unreleased contract version to change",
  "versions | verify | release [v1.1] --by <who>    the contract",
  "add ...    the same as task"
];
function commands2(config, types = BLOCK_TYPES) {
  const on = modules_default.filter((m) => config?.modules.includes(m.id));
  const extra = (verb) => on.map((m) => own(m.extend, verb)?.usage).filter(Boolean).map((u) => ` ${u}`).join("");
  return new Map([
    ...READERS.map((r) => [r.split(" ")[0], r]),
    ...Object.entries(LINES).map(([v, d]) => [v, `${d.usage.replace(BLOCK_TYPES.join("|"), () => types.join("|"))}${extra(v)}`]),
    ...on.flatMap((m) => Object.entries(m.verbs ?? {}).map(([v, d]) => [v, d.usage]))
  ]);
}
var ownWords = (line, from) => [[BLOCK_TYPES, blockTypes], [PRICES, prices]].reduce((s, [byDefault, of]) => s.replace(byDefault.join("|"), () => of(from).join("|")), line);
function help(config, all2, from) {
  const known2 = commands2(config);
  if (all2) {
    const placed2 = new Set(FLOW.flatMap((f) => [...f.verbs, ...f.more]));
    const groups = [...FLOW.map((f) => [`${f.head}: ${f.say}`, [...f.verbs, ...f.more]]), ["Others", [...known2.keys()].filter((v) => !placed2.has(v))]];
    console.log("usage: ldgr <verb> [...] [--project <dir>] [--who <name>]");
    for (const [head, verbs] of groups) {
      const lines = verbs.filter((v) => known2.has(v)).map((v) => `  ${ownWords(known2.get(v), from)}`);
      if (lines.length) console.log(["", head, ...lines].join("\n"));
    }
  } else {
    console.log("LDGR: Learn, Do, Grade, Repeat");
    for (const f of few((v) => known2.has(v))) console.log(["", `${f.head}: ${f.say}`, ...f.verbs.map((v) => {
      const [type, why2] = shortOf(v, blockTypes(from));
      const line = `  ${type}${" ".repeat(Math.max(2, 68 - type.length))}${why2}`;
      return line.length > 110 ? `  ${type}
${" ".repeat(70)}${why2}` : line;
    })].join("\n"));
    console.log("\nEvery other command still works: ldgr help all");
  }
  console.log(`
LDGR ${VERSION}. In a project, ldgr is short for: ${RUN}`);
  if (!config) console.log("Modules add more verbs; run help inside a project to see its own.");
}
function helpOn(verb, config, from) {
  const line = commands2(config).get(verb);
  if (!line) return false;
  console.log(ownWords(line, from).split("   |   ").join("\n"));
  return true;
}
var rightForm = (verb) => {
  const form = own(SHORT, verb)?.[0] ?? commands2({ modules: modules_default.map((m) => m.id) }).get(verb);
  return form ? `ldgr ${form}` : "ldgr help shows the few you need";
};
var BLANK = /^(?:[a-z]+:)?<[^<>]+>$|, (?:max \d+|\d+-\d+) words$/;
var TOLD = ["task", "lesson", "note", "block"];
function filledIn(flag, words4, verb) {
  const given = TOLD.includes(verb) ? [...words4, ...flag.names().flatMap((name) => flag(name))] : flag("--who");
  const left2 = given.find((v) => typeof v === "string" && BLANK.test(v.trim()));
  if (left2) usage(`"${left2}" is a blank to fill in`, "type the line again with your own words there");
}
function onlyFlags(flag, allowed, verb, words4 = []) {
  for (const name of flag.names()) {
    if (allowed.includes(name) || ["--project", "--who"].includes(name)) continue;
    const m = modules_default.find((x) => own(x.extend, verb)?.flags?.includes(name));
    usage(m ? `${name} belongs to the ${m.id} module, which is off` : `${verb} does not take ${name}`, m ? `ldgr module on ${m.id}` : rightForm(verb));
  }
  filledIn(flag, words4, ALIASES[verb] ?? verb);
}
var refusal2 = (why2, fix) => {
  console.log(`refused: ${why2}${fix ? `
  fix: ${fix}` : ""}`);
  return 1;
};
function replayed(project) {
  const l = load(project);
  if (!l.chain.ok) throw new Refused(l.chain.error, l.chain.fix);
  return l;
}
var aboutOf = (l) => l.aim ?? l.practice ?? l.run ?? l.plan ?? l.lesson ?? l.assumption ?? l.decision ?? l.ceremony ?? l.opp ?? l.task ?? l.wave;
function typed3(def, extensions, args, extra) {
  const line = def.line(args);
  for (const e of extensions) Object.assign(line, e.line?.(args));
  return extensions.map((e) => e.lines?.(args, line)).find(Boolean) ?? { ...line, ...extra };
}
function sayReady(st) {
  const list3 = ready(st), told3 = Object.values(st.tasks).filter((t) => answered(st, t));
  for (const t of told3) console.log(`${t.id}  ${ANSWERED}  ${t.title}`);
  for (const t of list3) console.log(`${t.task}  ${t.capability ?? "-"}  ${t.title}${st.on.map((m) => m.listed?.(st, t.task) ?? "").join("")}`);
  if (!list3.length && !told3.length) console.log("nothing is ready");
  const due3 = readyToEnforce(st);
  if (due3.length) console.log(`rules ready to enforce, if the owner approves: ${due3.map((r) => `${r.rule} (${r.runs} runs)`).join(", ")}`);
  return 0;
}
function sayBrief(project, config, flag, id) {
  const extensions = modules_default.filter((m) => config.modules.includes(m.id)).map((m) => own(m.extend, "brief")).filter(Boolean);
  onlyFlags(flag, extensions.flatMap((e) => e.flags), "brief");
  if (!id) usage("which task?", "ldgr brief <id>");
  const { st } = replayed(project), other = st.tasks[id] ? null : lookup(st, id);
  if (other) {
    console.log(other);
    return 0;
  }
  const who = flag.one("--who") ?? process.env.LDGR_WHO;
  console.log(brief(st, id, Object.assign({}, ...extensions.map((e) => e.line({ flag }))), who));
  const next = nextFor(st, id, who);
  if (next) console.log(`
next: ${next}`);
  return 0;
}
function outcome(r, def) {
  const [again] = r.repeated;
  if (again) return { l: again.line, told: [again.line].filter((x) => x.kind === "start"), head: `already recorded as ${again.id}` };
  const l = r.lines[0];
  const about = r.lines.map(aboutOf).filter(Boolean).join(", ");
  return { l, told: r.lines, head: `${about ? `${about} ` : ""}${def.says ?? (l.kind === "aim" ? "goal" : l.kind)} recorded (${r.ids.join(", ")})` };
}
async function writeLine(project, config, verb, def, extensions, { flag, words: words4, cut: cut3 }, moduleVerb) {
  const flags2 = [...def.flags ?? [], "--who", ...moduleVerb ? [] : ["--evidence", ...extensions.flatMap((e) => e.flags)]];
  onlyFlags(flag, flags2, verb, words4);
  const who = whoIs(flag);
  const pattern2 = def.id === void 0 ? moduleVerb ? null : /./ : def.id;
  const hasId = pattern2 && words4.length > 0 && pattern2.test(words4[0]);
  const id = hasId ? words4[0] : void 0;
  if (cut3 && cut3.at > (hasId ? 1 : 0)) usage(`"${cut3.word}" is outside the sentence, and outside ${cut3.name} ${cut3.value}`, `put quotes round a value of several words: ${cut3.name} "${cut3.value} ${cut3.word}"`);
  const text2 = words4.slice(hasId ? 1 : 0).join(" ");
  const ev = moduleVerb ? [] : evidenceOf(flag);
  const then = extensions.map((e) => e.then?.(flag)).find(Boolean);
  if (then) {
    const { st } = replayed(project);
    if (extensions.some((e) => e.already?.(st, { id, who, text: text2 }))) return then(tools(project), { id, who });
  }
  let extra = {};
  if (extensions.some((e) => e.prepare)) {
    const { st } = replayed(project);
    for (const e of extensions) if (e.prepare) Object.assign(extra, await e.prepare({ project, st, config, id, who, flag, ev }));
  }
  let before = null;
  const r = append(project, (st) => {
    before = st;
    return typed3(def, extensions, { id, who, text: text2, ev, flag, st, config }, extra);
  }, { who, once: true });
  if (!r.ok) return refusal2(r.why, [inOpenWave(r), ...extensions.map((e) => e.refused?.({ id, flag, st: before }))].filter(Boolean).join("\n  "));
  const { l, told: told3, head } = outcome(r, def);
  console.log(head);
  for (const w of r.warnings) console.log(`warned: ${w.rule} (${w.text}; fix: ${w.fix})`);
  for (const m of modules_default.filter((x) => config.modules.includes(x.id))) try {
    m.written?.(tools(project), r.st, told3);
  } catch (e) {
    if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
  }
  if (then) return then(tools(project), { id, who });
  const next = nextAfter(r.st, l);
  if (next) console.log(`next: ${next}`);
  return 0;
}
function rulesText(c) {
  const r = c?.rules.ledger;
  if (!r) return "no released contract holds the rules (ldgr release --by <who>)";
  const title = (k) => k.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
  const flat = (x) => Array.isArray(x) ? x.join(", ") : x && typeof x === "object" ? Object.entries(x).map(([a, b]) => `${a}: ${flat(b)}`).join("; ") : String(x);
  const body = (v) => Array.isArray(v) ? v.map((x) => `- ${flat(x)}`) : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `- ${title(k)}: ${flat(x)}`) : [String(v)];
  return [`The ledger's rules (contract ${c.version})`, "", r.purpose ?? "", "", ...Object.entries(r).filter(([k]) => k !== "purpose").flatMap(([k, v]) => [title(k), ...body(v), ""])].join("\n");
}
var ownersOwn = (words4) => `the owner runs in their own terminal: ${RUN} ${words4.map(shellQuote).join(" ")}`;
async function setKey(project, flag) {
  const { st } = replayed(project);
  if (st.owner) {
    const { key, since: since2, who } = st.owner, at = String(since2), folder2 = folderOf(project);
    return refusal2(
      `this project has its owner key already, set ${at.slice(0, 10)} ${at.slice(11, 16)} UTC by ${who} (line ${key.id}, key ${fingerprintOf(key)})`,
      `yours? nothing to do. To change your passphrase: ${RUN} key --change
  If that was not you, put ${folder2} back from before that line, then set yours (from version control or a backup: there is no reset).
  Find the line: grep -n '"kind":"key"' ${folder2}ledger.jsonl    When it came in: git log -p ${folder2}ledger.jsonl`
    );
  }
  const ask4 = secretAsker();
  if (!ask4) return refusal2("this needs the owner: set the owner key", ownersOwn(["key"]));
  console.error("The owner key signs your approvals, so nobody can make one by typing your name.\nYour passphrase is kept nowhere and there is no reset. Never type it in a chat with an agent.");
  if (st.approvals.length) console.error(`Made before this key, kept and marked not signed:
${st.approvals.map((a) => `  ${a.id} by ${a.who}: ${a.said}`).join("\n")}`);
  const made = await newKey(ask4);
  return made.refused ?? writeKey(project, flag, made, { key: "K1", project: randomBytes2(16).toString("hex"), sign: made.sign, text: "owner key set" });
}
async function newKey(ask4) {
  const method = METHODS[0], first2 = await ask4(`New passphrase, at least ${method.min} characters: `);
  if ([...first2.normalize("NFKC")].length < method.min) return { refused: refusal2(`a passphrase has at least ${method.min} characters`, "run it again with a longer one") };
  if (await ask4("Type it again: ") !== first2) return { refused: refusal2("the two differ, so nothing was written", "run it again") };
  return { method: method.id, ...method.create(first2) };
}
function writeKey(project, flag, made, { key, project: of, sign: sign4, text: text2 }) {
  signWith({ said: null, sign: sign4 });
  const who = flag.one("--who") ?? "owner", r = append(project, { kind: "key", who, key, project: of, method: made.method, ...made.fields, text: text2 }, { who });
  if (!r.ok) return refusal2(r.why, r.fix);
  console.log(`owner key ${fingerprintOf(r.lines[0])} set (${r.ids.join(", ")}); approvals are ${key === "K1" ? "now signed" : "signed with it from now on, and those before it hold"}`);
  return 0;
}
async function changeKey(project, flag) {
  const { st } = replayed(project), had = st.owner;
  if (!had) return refusal2("this project has no owner key to change", `set one: ${RUN} key`);
  const ask4 = secretAsker();
  if (!ask4) return refusal2("this needs the owner: change the owner key", ownersOwn(["key", "--change"]));
  const sign4 = methodOf(had.key.method)?.open(had.key, await ask4("Your passphrase now: "));
  if (!sign4) return refusal2("that passphrase does not open the key in this ledger, so nothing was written", "run it again");
  const made = await newKey(ask4);
  return made.refused ?? writeKey(project, flag, made, { key: `K${Number(had.key.key.slice(1)) + 1}`, project: had.project, sign: sign4, text: "owner key changed" });
}
async function asOwner(refused, argv2) {
  if (!refused.key) return refusal2(`this needs the owner, and no owner key is set: ${refused.said}`, `the owner sets one, once, in their own terminal: ${RUN} key`);
  const ask4 = secretAsker();
  if (!ask4) return refusal2(refused.message, ownersOwn(argv2[0] === "ldgr" ? argv2.slice(1) : argv2));
  console.error(`You are signing, as the owner:
  ${refused.said}`);
  const passphrase = await ask4("Passphrase: ");
  const sign4 = methodOf(refused.key.method)?.open(refused.key, passphrase);
  if (!sign4) return refusal2("that passphrase does not open the key in this ledger, so nothing was written", `mistyped, or the key is not yours (${fingerprintOf(refused.key)}): ${RUN} key says who set it and what to do`);
  signWith({ said: refused.said, sign: sign4 });
  return main(argv2);
}
async function runInit(flag, words4) {
  if (words4.length) usage(`init takes no "${words4[0]}"`, "name the folder with --project <dir>");
  onlyFlags(flag, ["--yes", "--dry-run", "--answers", ...QUESTIONS.map((q) => `--${q.id}`)], "init");
  if (putBack(flag.one("--project"), Boolean(flag.one("--dry-run")))) return 0;
  const flags2 = {};
  for (const q of QUESTIONS) if (flag(`--${q.id}`).length) flags2[q.id] = flag(`--${q.id}`).join(",");
  const tty = Boolean(process.stdin.isTTY);
  let rl = null;
  let ask4 = null;
  if (tty && !flag.one("--yes") && !flag.one("--answers")) {
    rl = createInterface({ input: process.stdin, output: process.stdout });
    const lines = rl[Symbol.asyncIterator]();
    ask4 = async (q) => {
      process.stdout.write(clean(q));
      const { value, done } = await lines.next();
      if (done) throw new Unanswered("input ended before the questions were answered", "nothing was written");
      return value;
    };
  }
  try {
    await init({ dir: flag.one("--project"), flags: flags2, answersFile: flag.one("--answers"), yes: Boolean(flag.one("--yes")), dryRun: Boolean(flag.one("--dry-run")), tty, ask: ask4 });
    return 0;
  } finally {
    rl?.close();
  }
}
function runInstall(flag, words4) {
  if (words4.length) usage(`install takes no "${words4[0]}"`, "it goes to ~/.ldgr, or where LDGR_HOME says");
  onlyFlags(flag, ["--project"], "install");
  const tty = Boolean(process.stdin.isTTY && process.stderr.isTTY);
  for (const line of install({ dir: flag.one("--project"), tty })) console.log(line);
  return 0;
}
async function main(argv2) {
  const { flag, words: all2, cut: found2 } = parse3(argv2);
  const typed4 = all2.length;
  if (all2[0] === "ldgr") all2.shift();
  const [first2, ...words4] = all2;
  const cut3 = found2 && { ...found2, at: found2.at - (typed4 - words4.length) };
  const cmd = own(ALIASES, first2) ?? first2;
  const at = flag.one("--project");
  if (!cmd || cmd === "help" || flag.one("--help")) {
    let config2 = null, from = {};
    try {
      const project2 = at ? openProject(at) : findProject();
      config2 = readConfig(project2);
      from = { contract: contract(project2), own: ownRules(project2) };
    } catch {
    }
    const about = cmd === "help" ? words4[0] : cmd;
    if (about && about !== "all" && helpOn(ALIASES[about] ?? about, config2, from)) return 0;
    help(config2, cmd === "help" && words4[0] === "all", from);
    return 0;
  }
  const outside2 = own({ init: runInit, install: runInstall }, cmd);
  if (outside2) return outside2(flag, words4);
  const quiet = modules_default.find((m) => own(m.hooked, cmd));
  if (quiet) {
    try {
      const project2 = at ? openProject(at) : findProject();
      if (readConfig(project2).modules.includes(quiet.id)) await quiet.hooked[cmd]({ tools: tools(project2), args: words4, input: () => readFileSync9(0, "utf8"), env: process.env });
    } catch (e) {
      if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
    }
    return 0;
  }
  const project = at ? openProject(at) : findProject();
  const config = readSound(project, cmd, [...words4, ...flag.names()]);
  const extensions = modules_default.filter((m) => config.modules.includes(m.id)).map((m) => own(m.extend, cmd)).filter(Boolean);
  if (own(LINES, cmd)) {
    return writeLine(project, config, cmd, LINES[cmd], extensions, { flag, words: words4, cut: cut3 });
  }
  const owner3 = modules_default.find((m) => own(m.verbs, cmd));
  if (owner3) {
    if (!config.modules.includes(owner3.id)) usage(`${cmd} belongs to the ${owner3.id} module, which is off`, `ldgr module on ${owner3.id}`);
    const def = owner3.verbs[cmd];
    if (def.line) return writeLine(project, config, cmd, def, extensions, { flag, words: words4, cut: cut3 }, true);
    onlyFlags(flag, [...def.flags ?? [], "--who"], cmd);
    const { st, contract: contract2 } = replayed(project);
    const who = whoIs(flag);
    return def.run({ project, args: words4, flag, st, config, contract: contract2, who, append, evidence: evidenceOf(flag), reconfigure: (fn) => reconfigure(project, fn, { who }) });
  }
  switch (cmd) {
    case "module": {
      onlyFlags(flag, ["--budget", "--who"], cmd);
      const [state, id] = words4;
      if (!state || state === "list") {
        for (const m of modules_default) console.log(`${config.modules.includes(m.id) ? "on " : "off"}  ${m.id}`);
        return 0;
      }
      if (!["on", "off"].includes(state) || !id) usage("say which: ldgr module on|off <id>");
      for (const line of setModule(project, state, id, { budget: flag.one("--budget"), who: whoIs(flag) })) console.log(line);
      return 0;
    }
    case "claude":
      onlyFlags(flag, ["--who"], cmd);
      if (words4[0] !== "on") usage("say: ldgr claude on");
      for (const line of claudeOn(project)) console.log(line);
      return 0;
    case "upgrade":
      onlyFlags(flag, [], cmd);
      for (const line of upgrade(project)) console.log(line);
      return 0;
    case "draft":
      onlyFlags(flag, [], cmd);
      for (const line of draft(project)) console.log(line);
      return 0;
    case "check": {
      onlyFlags(flag, [], cmd);
      const { st, chain } = replayed(project);
      const altered = verify2(project, st.releases);
      for (const p of altered) refusal2(`${p} (a released version is never edited; make the change in a new version)`);
      if (altered.length) return 1;
      console.log(`ledger replays: ${chain.lines} lines, ${Object.keys(st.tasks).length} tasks, ${st.warnings.length} warnings; head pin holds; contract intact`);
      if (st.owner) {
        const unsigned3 = st.approvals.filter((a) => a.row?.signed === false).length;
        console.log(`owner key ${fingerprintOf(st.owner.key)}, set ${String(st.owner.since).slice(0, 10)} by ${st.owner.who}${unsigned3 ? `; ${unsigned3} approval${unsigned3 === 1 ? " from before it is" : "s from before it are"} not signed` : ""}`);
      }
      return 0;
    }
    case "key":
      onlyFlags(flag, ["--who", "--change"], cmd);
      if (words4.length) usage(`key takes no "${words4[0]}"`, `${RUN} key`);
      return flag("--change").length ? changeKey(project, flag) : setKey(project, flag);
    case "pin-head":
      onlyFlags(flag, ["--adopt"], cmd);
      console.log(pinHead(project, { adopt: Boolean(flag.one("--adopt")) }));
      return 0;
    case "ready":
      onlyFlags(flag, [], cmd);
      return sayReady(replayed(project).st);
    case "brief":
      return sayBrief(project, config, flag, words4[0]);
    case "view":
      onlyFlags(flag, [], cmd);
      console.log(JSON.stringify(view(project), null, 1));
      return 0;
    case "rules":
      onlyFlags(flag, [], cmd);
      console.log(rulesText(load(project).contract));
      return 0;
    case "serve": {
      onlyFlags(flag, ["--port", "--dev"], cmd);
      const port = Number(flag.one("--port") ?? config.port ?? 18766);
      if (!Number.isInteger(port) || port < 0 || port > 65535) usage("--port is a number from 0 to 65535");
      await serve(project, { port, dev: Boolean(flag.one("--dev")) });
      return 0;
    }
    case "versions":
      for (const v of versions(project)) console.log(`${v.name}  ${v.release ? `released ${v.release.released_on} by ${v.release.released_by}` : "not released"}`);
      return 0;
    case "verify": {
      const { st, chain } = load(project);
      const problems = verify2(project, chain.ok ? st.releases : null);
      for (const p of problems) refusal2(`${p} (a released version is never edited; make the change in a new version)`);
      if (!problems.length) console.log(`contract intact: ${versions(project).filter((v) => v.release).map((v) => v.name).join(", ") || "nothing released yet"}`);
      return problems.length ? 1 : 0;
    }
    case "release": {
      onlyFlags(flag, ["--by", "--open"], cmd);
      const r = release(project, words4[0], { by: flag.one("--by"), open: flag("--open") });
      console.log(r.adopted ? `recorded the release of ${r.name} in the ledger: ${r.files} files` : `released ${r.name}: ${r.files} files fingerprinted and locked`);
      return 0;
    }
    default:
      return usage(`unknown verb "${cmd}"`, "ldgr help shows the few you need");
  }
}
var argv = process.argv.slice(2);
try {
  process.exitCode = await main(argv).catch((e) => {
    if (e instanceof NeedsOwner) return asOwner(e, argv);
    throw e;
  });
} catch (e) {
  if (e instanceof Refused || e instanceof Violation) {
    refusal2(e.rule && !(e instanceof Refused) ? `${e.rule}: ${e.message}` : e.message, e.fix);
    process.exitCode = e instanceof Unanswered ? 2 : 1;
  } else {
    if (e?.syscall) refusal2(`cannot ${e.syscall} ${e.path ?? ""}: ${e.code}`, "check that the folder and its files can be written and that the disk has room");
    else refusal2(`unexpected error: ${e?.message ?? e}`, "set LDGR_DEBUG=1 to see where it happened");
    if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
    process.exitCode = 1;
  }
}
// ---
// This file includes the "yaml" package, under this licence:
// Copyright Eemeli Aro <eemeli@gmail.com>
//
// Permission to use, copy, modify, and/or distribute this software for any purpose
// with or without fee is hereby granted, provided that the above copyright notice
// and this permission notice appear in all copies.
//
// THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
// REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
// FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
// INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
// OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
// TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
// THIS SOFTWARE.
