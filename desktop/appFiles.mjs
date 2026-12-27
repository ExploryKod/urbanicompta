/** What the application keeps of its own on the computer: its settings and its log. The saved games are the Rust program's. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** The folders of a Linux session (XDG): the variable when the session sets it, or the place the standard gives. */
const xdg = (variable, standard) => (name) => join(process.env[variable] || join(homedir(), standard), name);
/** On Windows everything is in one folder of the user's own, which Windows names. */
const local = (part) => (name) => {
  if (!process.env.LOCALAPPDATA) throw new Error('Windows does not say where the user’s files go (LOCALAPPDATA)');
  return join(process.env.LOCALAPPDATA, name, part);
};
const FOLDERS = {
  linux: { data: xdg('XDG_DATA_HOME', '.local/share'), config: xdg('XDG_CONFIG_HOME', '.config'), state: xdg('XDG_STATE_HOME', '.local/state') },
  win32: { data: local('parties'), config: local('reglages'), state: local('journal') },
}[process.platform];
if (!FOLDERS) throw new Error(`Urbanicompta does not know where to keep its files on "${process.platform}"`);
export const { data: dataFolder, config: configFolder, state: stateFolder } = FOLDERS;

/** The settings of a first launch. `graphics`: the card the system chooses, or the Nvidia one; `trying`: a launch with it has not shown the game yet. */
const FIRST_SETTINGS = Object.freeze({ graphics: 'system', trying: false, fullscreen: true, width: 1280, height: 800 });

export function createSettings(file) {
  const settings = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { ...FIRST_SETTINGS };
  for (const key of Object.keys(FIRST_SETTINGS)) {
    if (typeof settings[key] !== typeof FIRST_SETTINGS[key]) throw new Error(`"${key}" is missing or wrong in ${file}: delete this file to start from the first settings`);
  }
  return {
    get: () => settings,
    set(changes) {
      Object.assign(settings, changes);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
    },
  };
}

/** One file per launch, and the one before: enough to tell what went wrong. */
export function createLog(file) {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) renameSync(file, file.replace(/\.log$/, '.previous.log'));
  return (text) => {
    appendFileSync(file, `${new Date().toISOString()} ${text}\n`);
    console.log(text);
  };
}
