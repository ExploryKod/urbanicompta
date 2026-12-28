/**
 * Shows a log of the desktop application with the addresses of the sources in place of those of the built files (`game-BNpYH5UJ.js:239:1204` → `src/….js:56`):
 *   pnpm desktop:log              the last launch
 *   pnpm desktop:log <file.log>   another one
 * The source maps are those the build kept (desktop/out/maps): the address of a build that is gone is left as it is.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { dirname, join } from 'node:path';
import { stateFolder } from '../../desktop/appFiles.mjs';

const MAPS = join(dirname(dirname(import.meta.dirname)), 'desktop/out/maps');
const ADDRESS = /app:\/\/urbanicompta\/assets\/([\w.-]+\.js):(\d+):(\d+)/g;

function lastLog() {
  const folder = stateFolder('urbanicompta');
  const last = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.log')).sort().at(-1) : undefined;
  if (!last) throw new Error(`no log in ${folder}: the application has not been played yet`);
  return join(folder, last);
}

const maps = new Map();
function mapOf(file) {
  if (!maps.has(file)) {
    const versions = existsSync(MAPS) ? readdirSync(MAPS) : [];
    const path = versions.map((version) => join(MAPS, version, `${file}.map`)).find((candidate) => existsSync(candidate));
    maps.set(file, path ? new SourceMap(JSON.parse(readFileSync(path, 'utf8'))) : null);
  }
  return maps.get(file);
}

const file = process.argv[2] ?? lastLog();
console.log(`${file}\n`);
console.log(readFileSync(file, 'utf8').replace(ADDRESS, (address, name, line, column) => {
  const { originalSource, originalLine } = mapOf(name)?.findEntry(Number(line) - 1, Number(column) - 1) ?? {};
  return originalSource ? `${originalSource.replace(/^(\.\.\/)+/, '')}:${originalLine + 1}` : address;
}));
