/**
 * Writes `desktop/out/latest.json`, which tells the download page (/download) what there is to download: the version, its date, and each package's name,
 * size and SHA-256. Prints the names of the two packages, one a line, for deploy/desktop.sh. The site has its own version number, raised at each publication
 * (deploy/front.sh): the page cannot take the packages' from there.
 */
import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const OUT = join(import.meta.dirname, 'out');
const MAKE_BOTH = 'Make both: pnpm desktop:build:windows:linux';

/** @param {RegExp} pattern the package's name, its version as the first group */
function findPackage(system, pattern) {
  const found = readdirSync(OUT).map((name) => pattern.exec(name)).filter(Boolean);
  if (found.length !== 1) throw new Error(`desktop/out holds ${found.length} package(s) for ${system}, one is expected. ${MAKE_BOTH}`);
  const [file, version] = found[0];
  return { file, version };
}

async function describe(file) {
  const path = join(OUT, file);
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return { file, bytes: statSync(path).size, sha256: hash.digest('hex') };
}

const linux = findPackage('Linux', /^urbanicompta_(.+)_amd64\.deb$/);
const windows = findPackage('Windows', /^urbanicompta_(.+)_windows\.zip$/);
if (linux.version !== windows.version) throw new Error(`The Linux package is ${linux.version}, the Windows one ${windows.version}. ${MAKE_BOTH}`);

const latest = {
  published: true,
  version: linux.version,
  builtAt: statSync(join(OUT, linux.file)).mtime.toISOString(),
  linux: await describe(linux.file),
  windows: await describe(windows.file),
};
writeFileSync(join(OUT, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
console.log(`${linux.file}\n${windows.file}`);
