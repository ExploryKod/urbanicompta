/**
 * `pnpm desktop:build`: makes the desktop application from the sources as they are, and its package `desktop/out/anoria_<version>_amd64.deb`.
 * Each .deb raises the game's version (package.json) by one patch, or by one minor with `--minor`, as each publication online does (deploy/front.sh): a
 * number names one build. The Windows version keeps the number of the last .deb: it is made right after it, from the same sources.
 * With `--no-package`, stops at what the window needs to run from here (`pnpm desktop:start`).
 * With `--windows` (`pnpm desktop:build:windows`), makes `desktop/out/anoria_<version>_windows.zip` instead: a folder to unzip, with Anoria.exe in it.
 *
 * desktop/out/resources/ (resources-windows/) is laid out as the installed application's: the window's program (app/), the game (site/), the Rust program and its catalogs.
 */
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { TYPES, extensionOf } from './siteFiles.mjs';

const ROOT = dirname(import.meta.dirname);
const OUT = join(ROOT, 'desktop/out');
const WINDOWS = process.argv.includes('--windows');
/** What differs from one system to the other: the folder made, Electron's engine and how to get it, and the Rust program. */
const SYSTEM = WINDOWS
  ? {
    resources: 'resources-windows', engine: join(OUT, 'engine-win32'), engineProgram: 'electron.exe', getEngine: 'pnpm desktop:windows-engine',
    cargo: ['--target', 'x86_64-pc-windows-gnu'], rust: 'x86_64-pc-windows-gnu/release/anoria-local.exe', program: 'anoria-local.exe',
  }
  : {
    resources: 'resources', engine: join(ROOT, 'node_modules/electron/dist'), engineProgram: 'electron', getEngine: 'pnpm exec install-electron',
    cargo: [], rust: 'release/anoria-local', program: 'anoria-local',
  };
const RESOURCES = join(OUT, SYSTEM.resources);
const ENGINE = SYSTEM.engine;
const PACKAGE = join(ROOT, 'package.json');
const ICON = join(ROOT, 'public/icons/abc-block_10278207.png');
const WINDOW_FILES = ['main.mjs', 'appFiles.mjs', 'localGame.mjs', 'siteFiles.mjs', 'siteRoutes.mjs'];
/** The kits' source archives: the game never loads them (deploy/front.sh leaves them out too). */
const LEFT_OUT = 'zip';

function run(command, args, { cwd = ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('error', (error) => reject(new Error(`${command} did not start: ${error.message}`)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed (${code})`))));
  });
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

async function makeResources(version, builtAt) {
  rmSync(RESOURCES, { recursive: true, force: true });
  mkdirSync(join(RESOURCES, 'app'), { recursive: true });
  // The Rust program computes with the catalogs of the same sources as the game.
  await run('node', ['scripts/catalog/exportCatalogs.mjs']);
  await Promise.all([
    run('node', ['node_modules/vite/bin/vite.js', 'build', '--outDir', join(RESOURCES, 'site'), '--emptyOutDir', '--logLevel', 'warn']),
    run('cargo', ['build', '--release', '--locked', '--manifest-path', 'anoria-rs/Cargo.toml', '-p', 'anoria-server', '--bin', 'anoria-local', ...SYSTEM.cargo]),
  ]);
  checkSite(join(RESOURCES, 'site'));
  for (const file of WINDOW_FILES) cpSync(join(ROOT, 'desktop', file), join(RESOURCES, 'app', file));
  // `desktopName` ties the window to its menu entry, so that it takes its icon; `builtAt` is shown to the player (main.mjs).
  const about = { name: 'anoria', version, builtAt, type: 'module', main: 'main.mjs', desktopName: 'anoria.desktop' };
  writeFileSync(join(RESOURCES, 'app/package.json'), `${JSON.stringify(about, null, 2)}\n`);
  cpSync(join(ROOT, 'anoria-rs/target', SYSTEM.rust), join(RESOURCES, SYSTEM.program));
  chmodSync(join(RESOURCES, SYSTEM.program), 0o755);
  cpSync(join(ROOT, 'catalogs/anoria-catalogs.json'), join(RESOURCES, 'anoria-catalogs.json'));
  cpSync(ICON, join(RESOURCES, 'anoria.png'));
}

/** Copies the engine to `folder` under the game's name, with the game in place of its demonstration page. */
function assemble(folder, programName) {
  mkdirSync(folder, { recursive: true });
  cpSync(ENGINE, folder, { recursive: true });
  renameSync(join(folder, SYSTEM.engineProgram), join(folder, programName));
  rmSync(join(folder, 'resources'), { recursive: true });
  cpSync(RESOURCES, join(folder, 'resources'), { recursive: true });
}

/** The libraries every Windows has: a program that asks for another one would not start on the player's computer. */
const WINDOWS_LIBRARIES = /^(kernel32|kernelbase|ntdll|advapi32|bcrypt|bcryptprimitives|user32|userenv|ws2_32|shell32|ole32|msvcrt|api-ms-win-.*)\.dll$/i;

async function makeZip(version) {
  const imports = execFileSync('x86_64-w64-mingw32-objdump', ['-p', join(RESOURCES, SYSTEM.program)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const foreign = [...imports.matchAll(/DLL Name: (\S+)/g)].map(([, name]) => name).filter((name) => !WINDOWS_LIBRARIES.test(name));
  if (foreign.length > 0) throw new Error(`${SYSTEM.program} needs libraries Windows does not have: ${foreign.join(', ')}`);

  const parent = join(OUT, 'package-windows');
  rmSync(parent, { recursive: true, force: true });
  assemble(join(parent, 'Anoria'), 'Anoria.exe');
  for (const old of readdirSync(OUT)) if (old.endsWith('_windows.zip')) rmSync(join(OUT, old));
  const target = join(OUT, `anoria_${version}_windows.zip`);
  await run('zip', ['-r', '-q', target, 'Anoria'], { cwd: parent });
  rmSync(parent, { recursive: true });
  return target;
}

const MENU_ENTRY = `[Desktop Entry]
Type=Application
Name=Anoria
Comment=Construire une ville et son économie
Exec=/usr/bin/anoria
Icon=anoria
Terminal=false
Categories=Game;Simulation;
StartupWMClass=anoria
`;

/** What Chromium needs of the system. The names ending in t64 are those of Ubuntu since 24.04. */
const DEPENDS = ['libgtk-3-0t64 | libgtk-3-0', 'libnss3', 'libasound2t64 | libasound2', 'libgbm1', 'libxss1', 'libxtst6', 'libatspi2.0-0t64 | libatspi2.0-0', 'libsecret-1-0', 'xdg-utils'];

async function makePackage(version) {
  const root = join(OUT, 'package');
  rmSync(root, { recursive: true, force: true });
  assemble(join(root, 'opt/anoria'), 'anoria');

  const write = (path, text, mode = 0o644) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    chmodSync(join(root, path), mode);
  };
  write('usr/share/applications/anoria.desktop', MENU_ENTRY);
  mkdirSync(join(root, 'usr/share/icons/hicolor/512x512/apps'), { recursive: true });
  cpSync(ICON, join(root, 'usr/share/icons/hicolor/512x512/apps/anoria.png'));
  mkdirSync(join(root, 'usr/bin'), { recursive: true });
  symlinkSync('/opt/anoria/anoria', join(root, 'usr/bin/anoria'));

  write('DEBIAN/control', `Package: anoria
Version: ${version}
Architecture: amd64
Section: games
Priority: optional
Maintainer: Anoria
Depends: ${DEPENDS.join(', ')}
Description: Anoria, un jeu de construction de ville et d'économie
 Le jeu entier sur l'ordinateur : sans navigateur, sans compte et sans connexion.
`);
  // Chromium's sandbox takes its rights from this file, where the system does not let a program make one by itself.
  write('DEBIAN/postinst', `#!/bin/sh
set -e
chown root:root /opt/anoria/chrome-sandbox
chmod 4755 /opt/anoria/chrome-sandbox
`, 0o755);

  for (const old of readdirSync(OUT)) if (old.endsWith('.deb')) rmSync(join(OUT, old));
  const target = join(OUT, `anoria_${version}_amd64.deb`);
  await run('dpkg-deb', ['--root-owner-group', '-Zzstd', '-z9', '--build', root, target]);
  rmSync(root, { recursive: true });
  return target;
}

/** The version after `version`. */
function nextVersion(version, minor) {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);
  if (!parts) throw new Error(`package.json: "${version}" is no version of three numbers`);
  return minor ? `${parts[0]}.${parts[1] + 1}.0` : `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

process.umask(0o022);
if (!existsSync(join(ENGINE, SYSTEM.engineProgram))) throw new Error(`The engine of Electron is not on this computer yet. Run: ${SYSTEM.getEngine}`);
const electronVersion = JSON.parse(readFileSync(join(ROOT, 'node_modules/electron/package.json'), 'utf8')).version;
const engineVersion = readFileSync(join(ENGINE, 'version'), 'utf8').trim().replace(/^v/, '');
if (engineVersion !== electronVersion) throw new Error(`The engine is Electron ${engineVersion}, the project asks for ${electronVersion}. Run: ${SYSTEM.getEngine}`);
const builtAt = new Date().toISOString();
const sources = readFileSync(PACKAGE, 'utf8');
const { version } = JSON.parse(sources);
if (process.argv.includes('--no-package')) {
  await makeResources(version, builtAt);
  console.log(`Ready in ${RESOURCES}`);
} else if (WINDOWS) {
  await makeResources(version, builtAt);
  const target = await makeZip(version);
  console.log(`\nLa version Windows est prête :\n\n  ${target}\n\nSur Windows : tout extraire, puis lancer Anoria.exe dans le dossier Anoria.\n`);
} else {
  const next = nextVersion(version, process.argv.includes('--minor'));
  // Before the build, whose pages show it; put back if there is no package in the end, so that no number is skipped.
  writeFileSync(PACKAGE, sources.replace(`"version": "${version}"`, `"version": "${next}"`));
  let target;
  try {
    await makeResources(next, builtAt);
    target = await makePackage(next);
  } catch (error) {
    writeFileSync(PACKAGE, sources);
    throw error;
  }
  console.log(`\nAnoria ${next} est prêt. Pour l'installer ou mettre à jour (Anoria fermé) :\n\n  sudo apt install ${target}\n`);
}
