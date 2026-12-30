// A child's clock moved on, so a test of what frees in time never waits for it: run with moved(31) the command reads a clock 31 minutes ahead.
const Real = Date, ahead = Number(process.env.LDGR_CLOCK) * 60000 || 0;

if (ahead) globalThis.Date = class extends Real {
  constructor(...a) { super(...(a.length ? a : [Real.now() + ahead])); }
  static now() { return Real.now() + ahead; }
};

/** The options that type a command this many minutes from now; `env` keeps what else the command is run with. */
export const moved = (minutes, env = {}) => ({ env: { ...env, NODE_OPTIONS: `${env.NODE_OPTIONS ?? ''} --import=${import.meta.url}`.trim(), LDGR_CLOCK: String(minutes) } });
