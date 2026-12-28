/**
 * Makes the desktop application from the sources as they are, for the systems asked for:
 *   `--linux`            (`pnpm desktop:build:linux`, or `pnpm desktop:build`)  desktop/out/urbanicompta_<version>_amd64.deb
 *   `--windows`          (`pnpm desktop:build:windows`)                        desktop/out/urbanicompta_<version>_windows.zip, a folder to unzip, with Urbanicompta.exe in it
 *   `--windows --linux`  (`pnpm desktop:build:windows:linux`)                  both at once, with the same number and the same game: what deploy/desktop.sh puts online
 * Each .deb raises the game's version (package.json) by one patch, or by one minor with `--minor`, as each publication online does (deploy/front.sh): a
 * number names one build. Windows alone keeps the number as it is.
 * With `--no-package`, stops at what the window needs to run from here (`pnpm desktop:start`).
 *
 * The packages of an older version leave desktop/out once the new ones are made, never before. All of it is the user's own files: never run this with sudo, which
 * would leave files there that the next build could not replace.
 *
 * desktop/out/resources/ (resources-windows/) is laid out as the installed application's: the window's program (app/), the game (site/), the Rust program and its catalogs.
 */
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TYPES, extensionOf } from './siteFiles.mjs';

const ROOT = dirname(import.meta.dirname);
const OUT = join(ROOT, 'desktop/out');
/** What differs from one system to the other: the folder made, Electron's engine and how to get it, the Rust program, and the package. */
const LINUX = {
  resources: join(OUT, 'resources'), engine: join(ROOT, 'node_modules/electron/dist'), engineProgram: 'electron', getEngine: 'pnpm exec install-electron',
  target: 'x86_64-unknown-linux-gnu', program: 'urbanicompta-local', suffix: '_amd64.deb', make: makePackage,
};
const WINDOWS = {
  resources: join(OUT, 'resources-windows'), engine: join(OUT, 'engine-win32'), engineProgram: 'electron.exe', getEngine: 'pnpm desktop:windows-engine',
  target: 'x86_64-pc-windows-gnu', program: 'urbanicompta-local.exe', suffix: '_windows.zip', make: makeZip,
};
const PACKAGE = join(ROOT, 'package.json');
const ICON = join(ROOT, 'public/icons/abc-block_10278207.png');
const WINDOW_FILES = ['main.mjs', 'appFiles.mjs', 'localGame.mjs', 'playLog.mjs', 'siteFiles.mjs', 'siteRoutes.mjs', 'updateSignal.mjs'];
/** The source maps of the last builds, one folder per version: they turn the addresses of a log back into those of the sources (scripts/dev/readPlayLog.mjs). */
const MAPS = join(OUT, 'maps');
const MAPS_KEPT = 5;
/** The kits' source archives: the game never loads them (deploy/front.sh leaves them out too). */
const LEFT_OUT = 'zip';

function run(command, args, { cwd = ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', (error) => reject(new Error(`${command} did not start: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed (${code})`))));
  });
}

/** Waits for all of them, even when one fails: nothing is still writing in desktop/out once this script has stopped. */
async function together(tasks) {
  const results = await Promise.allSettled(tasks);
  const failed = results.find(({ status }) => status === 'rejected');
  if (failed) throw failed.reason;
  return results.map(({ value }) => value);
}

/** Takes the archives out of the site, and refuses a kind of file the window would not know how to serve. */
function checkSite(site) {
  for (const entry of readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const extension = extensionOf(entry.name);
    if (extension === LEFT_OUT) rmSync(file);
    else if (!TYPES[extension]) throw new Error(`${file}: no type is declared for ".${extension}" files (desktop/siteFiles.mjs)`);
  }
}

/** Takes the source maps out of the site: they stay on this computer, no package holds them. A version built twice keeps both: a file's name says its content. */
function keepMaps(site, version) {
  const folder = join(MAPS, version);
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(join(site, 'assets'))) {
    if (name.endsWith('.map')) renameSync(join(site, 'assets', name), join(folder, name));
  }
  const versions = readdirSync(MAPS).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const older of versions.slice(0, -MAPS_KEPT)) rmSync(join(MAPS, older), { recursive: true });
}

/** The game is built once, and copied for the other system. Cargo compiles for all of them in one go: two cargos would wait for each other. */
async function makeResources(systems, version, builtAt) {
  for (const { resources } of systems) {
    rmSync(resources, { recursive: true, force: true });
    mkdirSync(join(resources, 'app'), { recursive: true });
  }
  const [site, ...otherSites] = systems.map(({ resources }) => join(resources, 'site'));
  // The Rust program computes with the catalogs of the same sources as the game.
  await run('node', ['scripts/catalog/exportCatalogs.mjs']);
  await together([
    run('node', ['node_modules/vite/bin/vite.js', 'build', '--outDir', site, '--emptyOutDir', '--logLevel', 'warn', '--sourcemap', 'hidden']),
    run('cargo', [
      'build', '--release', '--locked', '--manifest-path', 'urbanicompta-rs/Cargo.toml', '-p', 'urbanicompta-server', '--bin', 'urbanicompta-local',
      ...systems.flatMap(({ target }) => ['--target', target]),
    ]),
  ]);
  keepMaps(site, version);
  checkSite(site);
  for (const other of otherSites) cpSync(site, other, { recursive: true });
  // `desktopName` ties the window to its menu entry, so that it takes its icon; `builtAt` is shown to the player (main.mjs).
  const about = { name: 'urbanicompta', version, builtAt, type: 'module', main: 'main.mjs', desktopName: 'urbanicompta.desktop' };
  for (const { resources, target, program } of systems) {
    for (const file of WINDOW_FILES) cpSync(join(ROOT, 'desktop', file), join(resources, 'app', file));
    writeFileSync(join(resources, 'app/package.json'), `${JSON.stringify(about, null, 2)}\n`);
    cpSync(join(ROOT, 'urbanicompta-rs/target', target, 'release', program), join(resources, program));
    chmodSync(join(resources, program), 0o755);
    cpSync(join(ROOT, 'catalogs/urbanicompta-catalogs.json'), join(resources, 'urbanicompta-catalogs.json'));
    cpSync(ICON, join(resources, 'urbanicompta.png'));
  }
}

/** Copies the engine to `folder` under the game's name, with the game in place of its demonstration page. */
function assemble({ engine, engineProgram, resources }, folder, programName) {
  mkdirSync(folder, { recursive: true });
  cpSync(engine, folder, { recursive: true });
  renameSync(join(folder, engineProgram), join(folder, programName));
  rmSync(join(folder, 'resources'), { recursive: true });
  cpSync(resources, join(folder, 'resources'), { recursive: true });
}

/** The libraries every Windows has: a program that asks for another one would not start on the player's computer. */
const WINDOWS_LIBRARIES = /^(kernel32|kernelbase|ntdll|advapi32|bcrypt|bcryptprimitives|user32|userenv|ws2_32|shell32|ole32|msvcrt|api-ms-win-.*)\.dll$/i;

async function makeZip(target) {
  const imports = execFileSync('x86_64-w64-mingw32-objdump', ['-p', join(WINDOWS.resources, WINDOWS.program)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const foreign = [...imports.matchAll(/DLL Name: (\S+)/g)].map(([, name]) => name).filter((name) => !WINDOWS_LIBRARIES.test(name));
  if (foreign.length > 0) throw new Error(`${WINDOWS.program} needs libraries Windows does not have: ${foreign.join(', ')}`);

  const parent = join(OUT, 'package-windows');
  rmSync(parent, { recursive: true, force: true });
  assemble(WINDOWS, join(parent, 'Urbanicompta'), 'Urbanicompta.exe');
  // `zip` adds to an archive that is already there.
  rmSync(target, { force: true });
  await run('zip', ['-r', '-q', target, 'Urbanicompta'], { cwd: parent });
  rmSync(parent, { recursive: true });
}

const MENU_ENTRY = `[Desktop Entry]
Type=Application
Name=Urbanicompta
Comment=Construire une ville et son économie
Exec=/usr/bin/urbanicompta
Icon=urbanicompta
Terminal=false
Categories=Game;Simulation;
StartupWMClass=urbanicompta
`;

/** What Chromium needs of the system. The names ending in t64 are those of Ubuntu since 24.04. */
const DEPENDS = ['libgtk-3-0t64 | libgtk-3-0', 'libnss3', 'libasound2t64 | libasound2', 'libgbm1', 'libxss1', 'libxtst6', 'libatspi2.0-0t64 | libatspi2.0-0', 'libsecret-1-0', 'xdg-utils'];

async function makePackage(target, version) {
  const root = join(OUT, 'package');
  rmSync(root, { recursive: true, force: true });
  assemble(LINUX, join(root, 'opt/urbanicompta'), 'urbanicompta');

  const write = (path, text, mode = 0o644) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    chmodSync(join(root, path), mode);
  };
  write('usr/share/applications/urbanicompta.desktop', MENU_ENTRY);
  mkdirSync(join(root, 'usr/share/icons/hicolor/512x512/apps'), { recursive: true });
  cpSync(ICON, join(root, 'usr/share/icons/hicolor/512x512/apps/urbanicompta.png'));
  mkdirSync(join(root, 'usr/bin'), { recursive: true });
  symlinkSync('/opt/urbanicompta/urbanicompta', join(root, 'usr/bin/urbanicompta'));

  write('DEBIAN/control', `Package: urbanicompta
Version: ${version}
Architecture: amd64
Section: games
Priority: optional
Maintainer: Urbanicompta
Depends: ${DEPENDS.join(', ')}
Description: Urbanicompta, un jeu de construction de ville et d'économie
 Le jeu entier sur l'ordinateur : sans navigateur, sans compte et sans connexion.
`);
  // Chromium's sandbox takes its rights from this file, where the system does not let a program make one by itself.
  write('DEBIAN/postinst', `#!/bin/sh
set -e
chown root:root /opt/urbanicompta/chrome-sandbox
chmod 4755 /opt/urbanicompta/chrome-sandbox
`, 0o755);

  await run('dpkg-deb', ['--root-owner-group', '-Zzstd', '-z9', '--build', root, target]);
  rmSync(root, { recursive: true });
}

/** Makes the packages of `systems`, then takes those of an older version out of desktop/out. */
async function makePackages(systems, version, builtAt) {
  await makeResources(systems, version, builtAt);
  await together(systems.map(({ suffix, make }) => make(join(OUT, `urbanicompta_${version}${suffix}`), version)));
  for (const { suffix } of systems) {
    for (const name of readdirSync(OUT)) {
      const older = name.endsWith(suffix) && name !== `urbanicompta_${version}${suffix}`;
      // A signature (deploy/desktop.sh) is that of the package it was made from, never of the new one.
      if (name.startsWith('urbanicompta_') && (older || name.endsWith(`${suffix}.asc`))) rmSync(join(OUT, name));
    }
  }
}

/** The version after `version`. */
function nextVersion(version, minor) {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);
  if (!parts) throw new Error(`package.json: "${version}" is no version of three numbers`);
  return minor ? `${parts[0]}.${parts[1] + 1}.0` : `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

process.umask(0o022);
const asked = (option) => process.argv.includes(option);
const systems = [...(asked('--linux') ? [LINUX] : []), ...(asked('--windows') ? [WINDOWS] : [])];
if (systems.length === 0) throw new Error('Say for which system: --linux, --windows, or both');
const electronVersion = JSON.parse(readFileSync(join(ROOT, 'node_modules/electron/package.json'), 'utf8')).version;
for (const { engine, engineProgram, getEngine } of systems) {
  if (!existsSync(join(engine, engineProgram))) throw new Error(`The engine of Electron is not on this computer yet. Run: ${getEngine}`);
  const engineVersion = readFileSync(join(engine, 'version'), 'utf8').trim().replace(/^v/, '');
  if (engineVersion !== electronVersion) throw new Error(`The engine is Electron ${engineVersion}, the project asks for ${electronVersion}. Run: ${getEngine}`);
}
const builtAt = new Date().toISOString();
const sources = readFileSync(PACKAGE, 'utf8');
const { version } = JSON.parse(sources);
if (asked('--no-package')) {
  await makeResources(systems, version, builtAt);
  console.log(`Ready in ${systems.map(({ resources }) => resources).join(', ')}`);
} else if (systems.includes(LINUX)) {
  const next = nextVersion(version, asked('--minor'));
  // Before the build, whose pages show it; put back if there is no package in the end, so that no number is skipped.
  writeFileSync(PACKAGE, sources.replace(`"version": "${version}"`, `"version": "${next}"`));
  try {
    await makePackages(systems, next, builtAt);
  } catch (error) {
    writeFileSync(PACKAGE, sources);
    throw error;
  }
  console.log(`\nUrbanicompta ${next} est prêt. Pour l'installer ou mettre à jour (Urbanicompta fermé) :\n\n  sudo apt install ${join(OUT, `urbanicompta_${next}${LINUX.suffix}`)}\n`);
  if (systems.includes(WINDOWS)) console.log(`La version Windows : ${join(OUT, `urbanicompta_${next}${WINDOWS.suffix}`)}\n\nPour mettre les deux en ligne :\n\n  bash deploy/desktop.sh\n`);
} else {
  await makePackages(systems, version, builtAt);
  console.log(`\nLa version Windows est prête :\n\n  ${join(OUT, `urbanicompta_${version}${WINDOWS.suffix}`)}\n\nSur Windows : tout extraire, puis lancer Urbanicompta.exe dans le dossier Urbanicompta.\n`);
}
