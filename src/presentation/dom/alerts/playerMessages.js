import { playSound } from '../../audio/SoundPlayer.js';
import { createAlertCircles } from './AlertCircles.js';

/**
 * What the game answers the player, or tells them went wrong: a circle too, one per kind, in a row of its own under the city's circles and above every panel and window, because the answer may be to
 * something pressed in one of them. A circle says it in its card, never by itself on the screen.
 *
 * Only what the player **cannot see**: why a gesture was refused, what failed, what a building will need. Never what the map or the panel already shows (a house that stands, a loan that is signed).
 *
 * `seconds`: how long it stays, even while the game is paused; null: until it has been read. `sound`: what is heard then (SoundCatalog.js).
 * @type {Readonly<Record<string, Readonly<{ title: string, icon: string, tone: import('../../../contexts/intelligence/domain/catalogs/CityEventCatalog.js').AlertTone, pressing: boolean, sound: string, seconds: number | null }>>>}
 */
export const MESSAGE_KINDS = Object.freeze({
  refusal: Object.freeze({ title: 'Impossible', icon: '/icons/octagon-x.svg', tone: 'warning', pressing: true, seconds: 20, sound: 'refusal' }),
  error: Object.freeze({ title: 'Un problème est survenu', icon: '/icons/triangle-exclamation-point.svg', tone: 'urgent', pressing: true, seconds: null, sound: 'refusal' }),
  advice: Object.freeze({ title: 'Bon à savoir', icon: '/icons/badge-exclamation-point.svg', tone: 'info', pressing: false, seconds: 20, sound: 'notice' }),
});

/** Between the city's circles and these, in pixels. */
const GAP = 8;

/** @type {ReturnType<typeof createAlertCircles> | null} */
let circles = null;

function createLayer() {
  const layer = document.createElement('div');
  layer.id = 'message-circles';
  layer.className = 'alert-circles alert-circles--messages';
  document.body.append(layer);
  const city = document.getElementById('alert-circles');
  if (!city) throw new Error('[messages] #alert-circles is missing from the page: the messages have no place to go under');
  const place = () => { layer.style.top = `${Math.max(0, city.getBoundingClientRect().bottom) + GAP}px`; };
  // What stands above the circles (the city's needs and levels) moves them as much as they grow themselves.
  const watch = new ResizeObserver(place);
  for (const node of [city, ...city.parentElement.children]) watch.observe(node);
  window.addEventListener('resize', place);
  place();
  return createAlertCircles(layer, {
    isPaused: () => false,
    stands: () => false,
    goToBuilding: (id) => { throw new Error(`[messages] a message leads to no building, asked for ${id}`); },
  });
}

/**
 * @param {keyof typeof MESSAGE_KINDS} kind
 * @param {string} text what happened, in a sentence; always text, whatever it holds (a player's name)
 * @param {string} [more] the explanation under it, in the layout of richText.js
 */
export function tellPlayer(kind, text, more) {
  const words = MESSAGE_KINDS[kind];
  if (!words) throw new Error(`[messages] "${kind}" is not a kind of message (${Object.keys(MESSAGE_KINDS).join(', ')})`);
  if (!text) throw new Error(`[messages] a message of the kind "${kind}" says nothing`);
  circles ??= createLayer();
  const { sound, ...look } = words;
  playSound(sound);
  circles.addEvent({ id: `message-${kind}`, ...look, line: { text, more } });
}
