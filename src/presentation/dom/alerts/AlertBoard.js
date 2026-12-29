/**
 * Which circles are on the screen, without the screen (AlertCircles.js draws them). Two kinds live here:
 * - a **problem** is read from the city again and again: it stays as long as the reading gives it, and goes when its cause is solved;
 * - an **event** has happened: it stays `EVENT_SECONDS`, starts again when another of its kind comes, and goes.
 *
 * One circle per kind, with how many it holds. A circle asks to be seen once, when it comes or when it holds more than it lately did: never again while it stays.
 *
 * @typedef {{ text: string, buildings?: ReadonlyArray<{ instanceId: string, type: string }>, open?: () => void }} AlertLine `open`: what a press on the line opens (a dépêche)
 * @typedef {{ id: string, title: string, icon: string, tone: import('../../../contexts/intelligence/domain/catalogs/CityEventCatalog.js').AlertTone, count: number, lines: ReadonlyArray<AlertLine> }} Alert
 *   `icon`: a picture's address (it starts with "/") or an emoji
 */

/** How long an event stays on the screen, in seconds. */
export const EVENT_SECONDS = 60;

/** The most serious first. */
const TONES = Object.freeze(['urgent', 'warning', 'info', 'good']);

/** The lines an event's circle keeps, the latest first: the Archives have the others. */
const MAX_EVENT_LINES = 20;

export class AlertBoard {
  #problems = new Map();
  /** @type {Map<string, Alert & { left: number }>} */
  #events = new Map();
  #unseen = new Set();
  /** The most a problem has held lately, and for how long that is still remembered: one that comes and goes from a day to the next is not told each time. @type {Map<string, { count: number, left: number }>} */
  #told = new Map();

  /** The problems the city has now: the ones that are not in the list any more are solved. @param {ReadonlyArray<Alert>} problems */
  setProblems(problems) {
    for (const { id, count } of problems) {
      const told = this.#told.get(id);
      if (told && told.count > count) continue;
      if (!told || told.count < count) this.#unseen.add(id);
      this.#told.set(id, { count, left: EVENT_SECONDS });
    }
    this.#problems = new Map(problems.map((problem) => [problem.id, problem]));
  }

  /** @param {Omit<Alert, 'count' | 'lines'> & { line: AlertLine }} event */
  addEvent({ line, ...event }) {
    const known = this.#events.get(event.id);
    this.#events.set(event.id, {
      ...event,
      count: (known?.count ?? 0) + 1,
      lines: [line, ...(known?.lines ?? [])].slice(0, MAX_EVENT_LINES),
      left: EVENT_SECONDS,
    });
    this.#unseen.add(event.id);
  }

  /** Time goes by for the events, but for the one the player is looking at. @param {number} seconds @param {string | null} [heldId] */
  elapse(seconds, heldId = null) {
    for (const event of [...this.#events.values()]) {
      if (event.id === heldId) continue;
      event.left -= seconds;
      if (event.left <= 0) this.#events.delete(event.id);
    }
    for (const [id, told] of this.#told) {
      told.left -= seconds;
      if (told.left > 0) continue;
      const count = this.#problems.get(id)?.count;
      if (count === undefined) this.#told.delete(id);
      else this.#told.set(id, { count, left: EVENT_SECONDS });
    }
  }

  /** The player has read an event: it goes. A problem does not go by being read. @param {string} id */
  dismiss(id) {
    this.#events.delete(id);
  }

  /** One line of an event has been opened: the others stay. @param {string} id @param {AlertLine} line */
  dropLine(id, line) {
    const event = this.#events.get(id);
    if (!event) return;
    event.lines = event.lines.filter((other) => other !== line);
    event.count -= 1;
    if (event.lines.length === 0) this.#events.delete(id);
  }

  /** The circles to show, the most serious first, a problem before an event. @returns {Array<Alert & { remaining: number | null }>} `remaining`: the share of its time an event has left; null for a problem */
  list() {
    const all = [
      ...[...this.#problems.values()].map((problem) => ({ ...problem, remaining: null })),
      ...[...this.#events.values()].map(({ left, ...event }) => ({ ...event, remaining: left / EVENT_SECONDS })),
    ];
    const rank = ({ id, tone }) => {
      const at = TONES.indexOf(tone);
      if (at === -1) throw new Error(`[alerts] "${id}" has the tone "${tone}", which is none of ${TONES.join(', ')}`);
      return at;
    };
    return all.sort((a, b) => rank(a) - rank(b));
  }

  /** The circles that ask to be seen since the last time this was asked. @returns {Set<string>} */
  takeUnseen() {
    const unseen = this.#unseen;
    this.#unseen = new Set();
    return unseen;
  }
}
