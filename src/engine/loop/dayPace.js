/** How long the days are gathered before one line tells them all, in ms. */
const REPORT_EVERY = 60_000;

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

/**
 * Tells, at most once a minute, that days took longer than the speed asked leaves them. Silent as long as the game keeps up.
 * @param {{ report: (text: string) => void, now?: () => number }} deps
 * @returns {(day: { turn: number, total: number, computed: number, allowed: number }) => void} to call once per day played, in ms: `computed` is the part of
 *   `total` spent waiting for the simulation, `allowed` what the speed leaves a day
 */
export function createDayPace({ report, now = () => performance.now() }) {
  let days = [];
  let since = null;
  return (day) => {
    since ??= now();
    days.push(day);
    if (now() - since < REPORT_EVERY) return;
    const late = days.filter(({ total, allowed }) => total > allowed).length;
    if (late > 0) {
      const slowest = [...days].sort((a, b) => a.total - b.total);
      const median = slowest[Math.floor(slowest.length / 2)];
      const worst = slowest.at(-1);
      report(`${late} of the last ${days.length} days took longer than the speed leaves them: median ${seconds(median.total)}, slowest ${seconds(worst.total)} (day ${worst.turn}, ${seconds(worst.computed)} of it in the simulation)`);
    }
    days = [];
    since = null;
  };
}
