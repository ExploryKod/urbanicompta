import { html, raw } from '../shell/safeHtml.js';
import { loadingStep } from './loadingSteps.js';
import { FADE_SECONDS, TURN_SECONDS, WAITING_ROOM } from './waitingRoomCatalog.js';

/** Where the tab keeps when the waiting room opened: the page of the game goes on from the same photo, at the same moment. */
export const WAITING_ROOM_CLOCK = 'urbanicompta.waitingRoom';

const percent = (seconds) => `${Number(((100 * seconds) / (WAITING_ROOM.length * TURN_SECONDS)).toFixed(3))}%`;

/**
 * The turns, in CSS alone: building the 3D scene holds the page's script for seconds, and an animation led by a script would freeze with it. One photo fades into the next; the words of a story are
 * gone before the next ones come, so two texts are never read one over the other.
 */
const turns = () => `
@keyframes waiting-room-photo {
  0% { opacity: 0; transform: scale(1); }
  ${percent(FADE_SECONDS)}, ${percent(TURN_SECONDS)} { opacity: 1; }
  ${percent(TURN_SECONDS + FADE_SECONDS)}, 100% { opacity: 0; transform: scale(1.07); }
}
@keyframes waiting-room-story {
  0%, ${percent(FADE_SECONDS / 2)} { opacity: 0; transform: translateY(8px); }
  ${percent(FADE_SECONDS * 1.25)}, ${percent(TURN_SECONDS)} { opacity: 1; transform: none; }
  ${percent(TURN_SECONDS + FADE_SECONDS / 2)}, 100% { opacity: 0; transform: none; }
}`;

const photo = ({ photo: name, width, height, focus }, at) => html`<img class="waiting-room__photo" alt="" width="${width}" height="${height}" decoding="async" fetchpriority="low"
  data-small="/images/waiting-room/${name}-960.webp" data-large="/images/waiting-room/${name}-1920.webp" style="--turn: ${at}; object-position: ${focus} 50%">`;

const story = ({ place, title, text, author, source }, at) => html`<article class="waiting-room__story" style="--turn: ${at}">
  <p class="waiting-room__place">${place}</p>
  <h2 class="waiting-room__title">${title}</h2>
  <p class="waiting-room__text">${text}</p>
  <p class="waiting-room__credit">Photo : ${author} / ${source}</p>
</article>`;

/**
 * The loading screen, the same on the page the player leaves and on the page of the game (vite.config.js writes it in each, in place of `<!-- loading-screen -->`): two parts that are never mixed,
 * the waiting room (a photo, a story) and, under it, the bar that says what is loading.
 * @param {{ shown: boolean }} options `shown`: on screen from the first paint, before any script of the game is there
 * @returns {string}
 */
export function loadingScreenHtml({ shown }) {
  return String(html`<style>${raw(turns())}</style>
<div id="game-loader" class="game-loader${shown ? '' : ' hidden'}" aria-busy="${shown}" data-clock="${WAITING_ROOM_CLOCK}" data-turn="${TURN_SECONDS}" data-fade="${FADE_SECONDS}"
  style="--turn-seconds: ${TURN_SECONDS}s; --cycle-seconds: ${TURN_SECONDS * WAITING_ROOM.length}s">
  <div class="waiting-room">
    <div class="waiting-room__photos">${WAITING_ROOM.map(photo)}</div>
    <section class="waiting-room__card" aria-label="À lire en attendant">${WAITING_ROOM.map(story)}</section>
  </div>
  <div class="loading-bar">
    <div class="loading-bar__track" aria-hidden="true"><span class="loading-bar__fill" id="game-loader-fill"></span><span class="loading-bar__sheen"></span></div>
    <span class="loading-bar__spinner" aria-hidden="true"></span>
    <p class="loading-bar__step" id="game-loader-step" role="status" aria-live="polite">${shown ? loadingStep('page').label : ''}</p>
    <p class="loading-bar__count" id="game-loader-count"></p>
  </div>
</div>
<script src="/loading/waiting-room.js"></script>`);
}
