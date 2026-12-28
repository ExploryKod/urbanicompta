/**
 * How `pnpm desktop:update` (update.mjs) tells the open application that a new version waits for it to close: a small file in the application's own folder, there as
 * long as the installation waits. Only a file written while the application is open is heard: one left there by an interrupted update says nothing.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, watchFile, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = 'update.json';

/** @param {string} folder the application's log folder @param {string} version the one that waits */
export function announceUpdate(folder, version) {
  mkdirSync(folder, { recursive: true });
  const file = join(folder, FILE);
  // Written beside, then put in place: the application never reads half of it.
  writeFileSync(`${file}.new`, JSON.stringify({ version }));
  renameSync(`${file}.new`, file);
}

export const withdrawUpdate = (folder) => rmSync(join(folder, FILE), { force: true });

/** @param {string} folder @param {(version: string) => void} tell @param {number} [interval] in ms */
export function watchUpdates(folder, tell, interval = 2000) {
  const file = join(folder, FILE);
  return watchFile(file, { interval, persistent: false }, ({ mtimeMs }) => {
    // Withdrawn, or never there.
    if (mtimeMs === 0) return;
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      // Withdrawn since it was seen.
      if (error.code === 'ENOENT') return;
      throw error;
    }
    tell(JSON.parse(text).version);
  });
}
