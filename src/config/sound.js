/** Whether the game's sounds are heard, and how loud (Paramètres, on the site and in game). A preference of the device: it stays from one game to the next. */
const STORAGE_KEY = 'urbanicompta.sound';
const DEFAULTS = Object.freeze({ enabled: true, volume: 60 });

/** @returns {{ enabled: boolean, volume: number }} `volume`: 0 to 100 */
export function soundSettings() {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === null ? DEFAULTS : JSON.parse(stored);
}

/** @param {{ enabled: boolean, volume: number }} settings */
export function setSoundSettings({ enabled, volume }) {
  if (!(volume >= 0 && volume <= 100)) throw new Error(`[sound] the volume goes from 0 to 100, got ${volume}`);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled, volume }));
}
