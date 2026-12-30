// Preloaded into a child (node --import), like the harness's tty.mjs: moves the clock on by SIM_CLOCK_MS, so a pause of a month can be
// played in a second. The tool is not changed; it reads the time as it always does.
const off = Number(process.env.SIM_CLOCK_MS || 0);
if (off) {
  const Real = Date;
  class Moved extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }
  globalThis.Date = Moved;
}
