import { soundSettings } from '../../config/sound.js';
import { SOUNDS, soundOf } from '../../shared/sound-catalog/SoundCatalog.js';

/**
 * Plays the sounds of SoundCatalog.js. A browser lets nothing be heard before the player's first gesture: what happens before it stays silent, and so does what would come too late to go with what is seen.
 */

/** A sound that is not ready this long after its moment is not played, in milliseconds. */
const TOO_LATE = 400;
/** What can be pressed, and is no piece of the map. */
const PRESSED = 'button, a[href], summary, select, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"]';

/** @type {AudioContext | null} none before the first gesture */
let context = null;
/** @type {Map<string, Promise<ArrayBuffer>>} */
const files = new Map();
/** @type {Map<string, Promise<AudioBuffer>>} */
const buffers = new Map();
/** @type {Map<string, { at: number, turn: number }>} when each moment was last heard, and how many times */
const heard = new Map();

async function fetchSound(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`[sound] ${file} could not be read (${response.status})`);
  return response.arrayBuffer();
}

function bufferOf(file) {
  if (!buffers.has(file)) {
    const bytes = files.get(file);
    if (!bytes) throw new Error(`[sound] ${file} was never asked for: startSounds did not run`);
    buffers.set(file, bytes.then((data) => context.decodeAudioData(data)));
  }
  return buffers.get(file);
}

async function play(file, volume) {
  const asked = performance.now();
  const [buffer] = await Promise.all([bufferOf(file), context.state === 'running' ? null : context.resume()]);
  if (performance.now() - asked > TOO_LATE) return;
  const source = new AudioBufferSourceNode(context, { buffer });
  source.connect(new GainNode(context, { gain: volume })).connect(context.destination);
  source.start();
}

/** @param {keyof typeof SOUNDS} moment */
export function playSound(moment) {
  const { files: choice, volume, gap } = soundOf(moment);
  if (context === null || document.hidden) return;
  const settings = soundSettings();
  if (!settings.enabled || settings.volume === 0) return;
  const now = performance.now();
  const last = heard.get(moment);
  if (last && now - last.at < gap * 1000) return;
  const turn = last ? last.turn + 1 : 0;
  heard.set(moment, { at: now, turn });
  // The ear hears the square of the setting as half of it.
  play(choice[turn % choice.length], volume * (settings.volume / 100) ** 2).catch((error) => console.error(`[sound] "${moment}" could not be played:`, error));
}

function onPress(event) {
  if (!event.isTrusted || !(event.target instanceof Element)) return;
  const pressed = event.target.closest(PRESSED);
  if (!pressed || pressed.matches(':disabled, [aria-disabled="true"]')) return;
  if (pressed.matches('input')) playSound('toggle');
  else playSound(pressed.matches('.modal-btn-primary') ? 'confirm' : 'click');
}

/** Asks for the files, then waits for the first gesture. Once, when the game is on the screen: the sounds must not slow its loading. */
export function startSounds() {
  for (const file of new Set(Object.values(SOUNDS).flatMap((sound) => sound.files))) {
    const bytes = fetchSound(file);
    // Said when it is played too, but one never heard must be known as well.
    bytes.catch((error) => console.error('[sound]', error));
    files.set(file, bytes);
  }
  const wake = () => {
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume();
  };
  for (const gesture of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(gesture, wake, { capture: true, passive: true });
  window.addEventListener('click', onPress, true);
}
