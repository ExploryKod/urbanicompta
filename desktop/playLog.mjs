/**
 * What the application writes down while it is played, on the player's computer only: one log per launch, and the player's notes (F8) with the picture of the screen.
 * The page's side is src/presentation/dom/shell/playLog.js. Neither is a game's data: they tell what happened to the application, and stay when a game is left.
 */
import { appendFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** How many launches are kept, this one included. */
const LAUNCHES_KEPT = 10;
const LOG_NAME = /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.log$/;

/** The computer's own time, as `2026-12-28 14:05:33`. */
const timeOf = (date) => date.toLocaleString('sv-SE');
/** The same, for the name of a file: it sorts by date. */
const fileNameOf = (date) => timeOf(date).replace(' ', '_').replaceAll(':', '-');
const firstLineOf = (text) => text.split('\n', 1)[0];

/**
 * One file per launch. A line already written is not written again: its repeats are counted, told at the 10th, the 100th..., and in all when the launch ends.
 * @param {string} folder
 * @param {string} firstLine what is running: version, system, graphics
 * @param {() => Date} [now]
 */
export function createLog(folder, firstLine, now = () => new Date()) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${fileNameOf(now())}.log`);
  /** @type {Map<string, { count: number, last: string }>} */
  const seen = new Map();

  const write = (when, text) => {
    appendFileSync(file, `${when} ${text}\n`);
    console.log(text);
  };
  write(timeOf(now()), firstLine);
  const logs = readdirSync(folder).filter((name) => LOG_NAME.test(name)).sort();
  for (const name of logs.slice(0, -LAUNCHES_KEPT)) rmSync(join(folder, name));

  return {
    file,
    /**
     * @param {string} text
     * @param {{ date?: string | null, everyTime?: boolean }} [about] `date`: the game's own; `everyTime`: an event, written each time it happens
     */
    log(text, { date = null, everyTime = false } = {}) {
      const when = date === null ? timeOf(now()) : `${timeOf(now())} {${date}}`;
      const known = seen.get(text);
      if (everyTime || !known) {
        if (!everyTime) seen.set(text, { count: 1, last: when });
        write(when, text);
        return;
      }
      known.count += 1;
      known.last = when;
      if (/^10+$/.test(String(known.count))) write(when, `(×${known.count}) ${firstLineOf(text)}`);
    },
    /** The launch ends: what was repeated is told, with the last time it was. */
    end() {
      for (const [text, { count, last }] of seen) {
        if (count > 1) write(timeOf(now()), `(×${count} in all, the last at ${last}) ${firstLineOf(text)}`);
      }
      seen.clear();
    },
  };
}

/**
 * A line of the page's console as the log takes it, or null when it is not for the log. What the page wrote itself starts with the game's date between braces
 * (playLog.js) and says where it comes from; what Chromium says of the page does not.
 * @param {{ level: string, message: string, sourceId: string, lineNumber: number }} line
 */
export function pageLine({ level, message, sourceId, lineNumber }) {
  const dated = /^\{([^}]*)\} ([\s\S]*)$/.exec(message);
  if (dated?.[2].startsWith('[play] ')) return { text: dated[2], date: dated[1], everyTime: true };
  if (level !== 'warning' && level !== 'error') return null;
  if (dated) return { text: `[page] ${level}: ${dated[2]}`, date: dated[1], everyTime: false };
  return { text: `[page] ${level}: ${message} (${sourceId}:${lineNumber})`, date: null, everyTime: false };
}

/**
 * The player's notes: `notes.md`, one after the other, each with its picture beside it. Never erased by the application.
 * @param {string} folder @param {string} version @param {() => Date} [now]
 */
export function createNotes(folder, version, now = () => new Date()) {
  /** The screen as it was when the player asked for a note, before the note's own window covered it. */
  let picture = null;
  return {
    /** @param {Uint8Array} png */
    hold(png) {
      picture = png;
    },
    /** @param {{ text: string, date: string, screen: string }} note */
    write({ text, date, screen }) {
      for (const [key, value] of Object.entries({ text, date, screen })) {
        if (typeof value !== 'string' || value.trim() === '') throw new Error(`the note has no "${key}"`);
      }
      if (!picture) throw new Error('the note has no picture of the screen');
      mkdirSync(folder, { recursive: true });
      const at = now();
      const image = `${fileNameOf(at)}.png`;
      writeFileSync(join(folder, image), picture);
      appendFileSync(join(folder, 'notes.md'), `## ${timeOf(at)}\n\n- Version: ${version}\n- Game: ${date}\n- Screen: ${screen}\n- Picture: ![${image}](${image})\n\n${text.trim()}\n\n`);
      picture = null;
    },
  };
}
