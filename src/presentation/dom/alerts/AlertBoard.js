/**
 * Which circles are on the screen, without the screen (AlertCircles.js draws them). Two kinds live here:
 * - a **problem** is read from the city again and again: it stays as long as the reading gives it, and goes when its cause is solved;
 * - an **event** has happened: it stays its `seconds`, starts again when another of its kind comes, and goes.
 *
 * One circle per kind, with how many it holds. A circle asks to be seen once, when it comes or when it holds more than it lately did: never again while it stays.
 *
 * They stand in a queue, the next to read first (`list`): what is `pressing`, then the latest. One that has been read leaves its place to the next: an event goes, a problem that is not solved
 * goes to the end, behind all that has not been read. The screen shows as many as it has room for, and the time of those that wait does not go by: none is lost before it has been on show.
 *
 * @typedef {{ text: string, more?: string, buildings?: ReadonlyArray<{ instanceId: string, type: string }>, open?: () => void }} AlertLine `more`: the explanation under it (richText.js); `open`: what a press on the line opens (a dépêche)
 * @typedef {{ id: string, title: string, icon: string, tone: import('../../../contexts/intelligence/domain/catalogs/CityEventCatalog.js').AlertTone, pressing: boolean, count: number, lines: ReadonlyArray<AlertLine> }} Alert
 *   `icon`: a picture's address (it starts with "/") or an emoji; `pressing`: it is to be read soon
 */

/** How long an event of the city stays on the screen, in seconds; also how long a problem that comes and goes is remembered. */
export const EVENT_SECONDS = 60;

/** The most serious first. */
const TONES = Object.freeze(['urgent', 'warning', 'info', 'good']);

/** The lines an event's circle keeps, the latest first: the Archives have the others. */
const MAX_EVENT_LINES = 20;

/** Said twice, it is one line: the same words about the same buildings. @param {AlertLine} a @param {AlertLine} b */
const sameLine = (a, b) => a.text === b.text && JSON.stringify(a.buildings ?? []) === JSON.stringify(b.buildings ?? []);

/** @param {{ id: string, pressing: boolean }} alert */
function requirePressing({ id, pressing }) {
  if (typeof pressing !== 'boolean') throw new Error(`[alerts] "${id}" does not say whether it is \`pressing\` (true or false)`);
}

export class AlertBoard {
  #problems = new Map();
  /** @type {Map<string, Alert & { seconds: number | null, left: number | null }>} */
  #events = new Map();
  #unseen = new Set();
  /** What the player has not read yet, and when it last asked to be: the higher, the later. @type {Map<string, number>} */
  #toRead = new Map();
  /** One more each time the city is read or an event comes: what comes together has the same. */
  #moment = 0;
  /** The most a problem has held lately, and for how long that is still remembered: one that comes and goes from a day to the next is not told each time. @type {Map<string, { count: number, left: number }>} */
  #told = new Map();

  /** The problems the city has now: the ones that are not in the list any more are solved. @param {ReadonlyArray<Alert>} problems */
  setProblems(problems) {
    this.#moment += 1;
    for (const problem of problems) {
      requirePressing(problem);
      const { id, count } = problem;
      const told = this.#told.get(id);
      if (told && told.count > count) continue;
      if (!told || told.count < count) this.#ask(problem);
      this.#told.set(id, { count, left: EVENT_SECONDS });
    }
    this.#problems = new Map(problems.map((problem) => [problem.id, problem]));
  }

  /** @param {{ id: string }} alert */
  #ask({ id }) {
    this.#unseen.add(id);
    this.#toRead.set(id, this.#moment);
  }

  /** @param {Omit<Alert, 'count' | 'lines'> & { line: AlertLine, seconds: number | null }} event `seconds`: how long it stays; null: until the player has read it */
  addEvent({ line, seconds, ...event }) {
    requirePressing(event);
    if (seconds !== null && !(seconds > 0)) throw new Error(`[alerts] "${event.id}" stays a number of seconds, or null until it is read, got ${seconds}`);
    this.#moment += 1;
    const known = this.#events.get(event.id);
    const others = (known?.lines ?? []).filter((other) => !sameLine(other, line));
    const again = known !== undefined && others.length < known.lines.length;
    this.#events.set(event.id, {
      ...event,
      seconds,
      count: (known?.count ?? 0) + (again ? 0 : 1),
      lines: [line, ...others].slice(0, MAX_EVENT_LINES),
      left: seconds,
    });
    this.#ask(event);
  }

  /** Time goes by for the events. @param {number} seconds @param {ReadonlyArray<string>} [held] those it stands still for: the one the player is looking at, and those that wait for a place */
  elapse(seconds, held = []) {
    for (const event of [...this.#events.values()]) {
      if (held.includes(event.id) || event.left === null) continue;
      event.left -= seconds;
      if (event.left <= 0) this.read(event.id);
    }
    for (const [id, told] of this.#told) {
      told.left -= seconds;
      if (told.left > 0) continue;
      const count = this.#problems.get(id)?.count;
      if (count === undefined) {
        this.#told.delete(id);
        if (!this.#events.has(id)) this.#toRead.delete(id);
      } else this.#told.set(id, { count, left: EVENT_SECONDS });
    }
  }

  /** It has been read, or its time is over: an event goes, a problem goes to the end of the queue until it is solved. @param {string} id */
  read(id) {
    this.#events.delete(id);
    this.#toRead.delete(id);
  }

  /** One line of an event has been opened: the others stay. @param {string} id @param {AlertLine} line */
  dropLine(id, line) {
    const event = this.#events.get(id);
    if (!event) return;
    event.lines = event.lines.filter((other) => other !== line);
    event.count -= 1;
    if (event.lines.length === 0) this.read(id);
  }

  /** The queue, the next to read first: the pressing ones, then the latest, then the problems already read; of those that came together, the most serious. @returns {Array<Alert & { remaining: number | null, unread: boolean }>} `remaining`: the share of its time an event has left; null for what stays until it is solved or read */
  list() {
    const all = [
      ...[...this.#problems.values()].map((problem) => ({ ...problem, remaining: null })),
      ...[...this.#events.values()].map(({ left, seconds, ...event }) => ({ ...event, remaining: seconds === null ? null : left / seconds })),
    ].map((alert) => ({ ...alert, unread: this.#toRead.has(alert.id) }));
    const rank = ({ id, tone }) => {
      const at = TONES.indexOf(tone);
      if (at === -1) throw new Error(`[alerts] "${id}" has the tone "${tone}", which is none of ${TONES.join(', ')}`);
      return at;
    };
    const comesFirst = (a, b) => Number(b.unread) - Number(a.unread)
      || (a.unread ? Number(b.pressing) - Number(a.pressing) || this.#toRead.get(b.id) - this.#toRead.get(a.id) : 0)
      || rank(a) - rank(b);
    return all.sort(comesFirst);
  }

  /** The circles that ask to be seen since the last time this was asked. @returns {Set<string>} */
  takeUnseen() {
    const unseen = this.#unseen;
    this.#unseen = new Set();
    return unseen;
  }
}
