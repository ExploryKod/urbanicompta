/**
 * The Rust program that computes the days and keeps the saved games (urbanicompta-rs/urbanicompta-server/src/local.rs): started beside the window, spoken to on its
 * input and heard on its output, one request after another. It ends when its input closes, so it never outlives the window.
 */
import { spawn } from 'node:child_process';

/**
 * @param {{ program: string, catalogs: string, database: string, log: (text: string) => void }} params
 */
export function createLocalGame({ program, catalogs, database, log }) {
  let child = null;
  /** The requests sent and not answered yet, in the order the answers come. */
  let waiting = [];

  function start() {
    const started = spawn(program, [catalogs, '--db', database], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    child = started;
    let held = [];
    let size = 0;
    /** The answer being received: its status and its length in bytes. */
    let header = null;

    /** The whole of what is held, joined only when it is needed: a day of a large city comes in many pieces. */
    const joined = () => {
      const all = held.length === 1 ? held[0] : Buffer.concat(held);
      held = [all];
      return all;
    };
    const keep = (rest) => {
      held = rest.length > 0 ? [rest] : [];
      size = rest.length;
    };

    started.stdout.on('data', (chunk) => {
      held.push(chunk);
      size += chunk.length;
      for (;;) {
        if (!header) {
          if (size === 0) return;
          const end = joined().indexOf(10);
          if (end < 0) return;
          header = JSON.parse(held[0].subarray(0, end).toString('utf8'));
          keep(held[0].subarray(end + 1));
        }
        if (size < header.length) return;
        const all = size === 0 ? Buffer.alloc(0) : joined();
        const { status, length } = header;
        header = null;
        const body = all.subarray(0, length);
        keep(all.subarray(length));
        waiting.shift().resolve({ status, body });
      }
    });

    started.stderr.setEncoding('utf8').on('data', (text) => log(`[rust] ${text.trimEnd()}`));
    // A program that died while it was written to: its end is told by `close`.
    started.stdin.on('error', (error) => log(`[rust] ${error.message}`));
    const ended = (why) => {
      if (child !== started) return;
      child = null;
      log(`[rust] ${why}`);
      const lost = waiting;
      waiting = [];
      for (const { reject } of lost) reject(new Error(why));
    };
    started.on('error', (error) => ended(`the program did not start: ${error.message}`));
    started.on('close', (code, signal) => ended(`the program ended (${signal ?? code})`));
  }

  return {
    /**
     * A program that ended is started again: it holds nothing the page cannot send again.
     * @param {string} method @param {string[]} path @param {Uint8Array} body
     * @returns {Promise<{ status: number, body: Buffer }>}
     */
    ask(method, path, body) {
      if (!child) start();
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        child.stdin.write(`${JSON.stringify({ method, path, length: body.length })}\n`);
        if (body.length > 0) child.stdin.write(body);
      });
    },

    stop() {
      const stopped = child;
      child = null;
      stopped?.stdin.end();
    },
  };
}
