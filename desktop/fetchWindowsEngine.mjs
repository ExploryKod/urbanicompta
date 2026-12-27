/**
 * `pnpm desktop:windows-engine`: downloads the Windows engine of the Electron version installed here, checked against the fingerprint that came with
 * the npm package, into desktop/out/engine-win32. Started by hand, never by the build: it brings a binary onto the computer.
 */
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const root = dirname(import.meta.dirname);
const target = join(root, 'desktop/out/engine-win32');
// The tools Electron downloads itself with: its own dependencies, found from where it is.
const electron = createRequire(createRequire(import.meta.url).resolve('electron/package.json'));
const { downloadArtifact } = await import(electron.resolve('@electron/get'));
const { extract } = electron('@electron-internal/extract-zip');
const { version } = electron('./package.json');

const archive = await downloadArtifact({ version, artifactName: 'electron', platform: 'win32', arch: 'x64', checksums: electron('./checksums.json') });
rmSync(target, { recursive: true, force: true });
await extract(archive, { dir: target });
console.log(`Electron ${readFileSync(join(target, 'version'), 'utf8')} for Windows is in ${target}`);
