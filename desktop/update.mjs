/**
 * Makes the .deb and installs it: `pnpm desktop:update` (`--minor` for a big step, as for the build). The password is asked by sudo itself, in the terminal, before
 * the build so that the player can go away; only the installation runs with it, never the build (see build.mjs).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stateFolder } from './appFiles.mjs';
import { announceUpdate, withdrawUpdate } from './updateSignal.mjs';

const ROOT = dirname(import.meta.dirname);

function run(command, args) {
  const { error, status, signal } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (error) throw new Error(`${command} did not start: ${error.message}`);
  // What went wrong was said by the command itself, just above.
  if (status !== 0) {
    console.error(`\nMise à jour arrêtée : ${command} ${args.join(' ')} (${signal ?? status})`);
    process.exit(1);
  }
}

/** The installed game's window: `-x` leaves out the one started from the sources and the Rust program. */
function isPlaying() {
  const { error, status } = spawnSync('pgrep', ['-x', 'urbanicompta']);
  if (error) throw new Error(`pgrep did not start: ${error.message}`);
  if (status > 1) throw new Error(`pgrep failed (${status})`);
  return status === 0;
}

if (process.platform !== 'linux') throw new Error('desktop:update installs a .deb: it is for Linux only');

run('sudo', ['-v']);
run('node', ['desktop/build.mjs', '--linux', ...process.argv.slice(2)]);

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

// The game reads its files as it goes: replaced under it, they would no longer be those it was started with.
if (isPlaying()) {
  const folder = stateFolder('urbanicompta');
  process.on('exit', () => withdrawUpdate(folder));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1));
  // The game says it to the player too (src/presentation/dom/shell/updateNotice.js).
  announceUpdate(folder, version);
  console.log('Urbanicompta est ouvert : sauvegardez et fermez-le, l’installation suivra d’elle-même (Ctrl+C pour ne pas installer).');
  while (isPlaying()) await new Promise((resolve) => setTimeout(resolve, 1000));
}

run('sudo', ['apt', 'install', join(ROOT, 'desktop/out', `urbanicompta_${version}_amd64.deb`)]);
console.log(`\nUrbanicompta ${version} est installé.`);
