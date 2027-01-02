import { html, raw } from '../shell/safeHtml.js';
import { CROSSING_STEP, loadingStep } from './loadingSteps.js';
import { FADE_SECONDS, TURN_SECONDS, WAITING_ROOMS } from './waitingRoomCatalog.js';

/** Where the tab keeps which waiting room opened and when: the page of the game goes on with the same one, from the same photo, at the same moment. */
export const WAITING_ROOM_CLOCK = 'urbanicompta.waitingRoom';

/** How long a whole round lasts. A series of one has no turn to wait for: its photo only moves, slowly. */
const cycleOf = (stories) => TURN_SECONDS * (stories.length === 1 ? 4 : stories.length);

/**
 * The turns, in CSS alone: building the 3D scene holds the page's script for seconds, and an animation led by a script would freeze with it. One photo fades into the next; a card comes up once
 * its photo is half there, and is gone before the next one comes, so two texts are never read one over the other.
 */
function turns([room, stories]) {
  if (stories.length === 1) {
    return `
@keyframes waiting-room-photo-${room} {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 1; transform: scale(1.07); }
}
@keyframes waiting-room-story-${room} {
  0%, 100% { opacity: 1; }
}`;
  }
  const percent = (seconds) => `${Number(((100 * seconds) / cycleOf(stories)).toFixed(3))}%`;
  return `
@keyframes waiting-room-photo-${room} {
  0% { opacity: 0; transform: scale(1); }
  ${percent(FADE_SECONDS)}, ${percent(TURN_SECONDS)} { opacity: 1; }
  ${percent(TURN_SECONDS + FADE_SECONDS)}, 100% { opacity: 0; transform: scale(1.07); }
}
@keyframes waiting-room-story-${room} {
  0%, ${percent(FADE_SECONDS / 2)} { opacity: 0; transform: translateY(24px); }
  ${percent(FADE_SECONDS * 1.5)}, ${percent(TURN_SECONDS)} { opacity: 1; transform: none; }
  ${percent(TURN_SECONDS + FADE_SECONDS / 2)}, 100% { opacity: 0; transform: none; }
}`;
}

/** Over its preview (`previews`, below), a light photo, which even a slow connection has in a moment; then the large one, where it is worth it (waiting-room.js). */
const photo = ({ photo: name, width, height, focus }, at) => html`<div class="waiting-room__photo" style="--turn: ${at}; --focus: ${focus}; background-image: var(--preview-${name})"><img class="waiting-room__image" alt=""
  width="${width}" height="${height}" decoding="async" data-light="/images/waiting-room/${name}-800.webp" data-large="/images/waiting-room/${name}-1920.webp"></div>`;

/** The previews: each photo 160 pixels wide, written in the page (2 KB, once each): what it shows is there from the first paint, and the photo comes over it without anything moving. */
const previews = (rooms, preview) => [...new Set(rooms.flatMap(([, stories]) => stories.map((entry) => entry.photo)))].map((name) => `--preview-${name}: url(${preview(name)})`).join('; ');

const story = ({ place, title, text, author, source, card }, at) => html`<article class="waiting-room__story" style="--turn: ${at}; --card-x: ${card.x}; --card-y: ${card.y}">
  <p class="waiting-room__place">${place}</p>
  <h2 class="waiting-room__title">${title}</h2>
  <p class="waiting-room__text">${text}</p>
  <p class="waiting-room__credit">Photo : ${author} / ${source}</p>
</article>`;

/** `data-opening`: what the bar says on the page of the game until its code is there; only the waits that go on to that page have one. */
const waitingRoom = ([room, stories]) => html`<div class="waiting-room" data-room="${room}" data-opening="${CROSSING_STEP[room] ? loadingStep(room, CROSSING_STEP[room]).label : ''}" data-cycle="${cycleOf(stories)}" hidden
  style="--cycle-seconds: ${cycleOf(stories)}s; --photo-turns: waiting-room-photo-${room}; --story-turns: waiting-room-story-${room}">
  <div class="waiting-room__photos">${stories.map(photo)}</div>
  <section class="waiting-room__stories" aria-label="À lire en attendant">${stories.map(story)}</section>
</div>`;

/**
 * The loading screen, the same on the page the player leaves and on the page of the game (vite.config.js writes it in each, in place of `<!-- loading-screen -->`): two parts that are never mixed,
 * the waiting room (a photo, a story) and, under it, the bar that says what is being done.
 * @param {{ shown: boolean, preview: (photo: string) => string }} options `preview`: the address of the 160 pixels wide photo, as data. `shown`: the page of the game, where the screen is there from the first paint, before any script of the game, and where every wait may open; the other pages only
 * have the one of a game that opens
 * @returns {string}
 */
export function loadingScreenHtml({ shown, preview }) {
  const rooms = Object.entries(WAITING_ROOMS).filter(([room]) => shown || room === 'enter');
  return String(html`<style>${raw(rooms.map(turns).join(''))}</style>
<div id="game-loader" class="game-loader${shown ? '' : ' hidden'}" aria-busy="${shown}" data-clock="${WAITING_ROOM_CLOCK}" data-turn="${TURN_SECONDS}" data-fade="${FADE_SECONDS}" style="--turn-seconds: ${TURN_SECONDS}s; ${previews(rooms, preview)}">
  ${rooms.map(waitingRoom)}
  <div class="loading-bar">
    <div class="loading-bar__track" aria-hidden="true"><span class="loading-bar__fill" id="game-loader-fill"></span><span class="loading-bar__sheen"></span></div>
    <span class="loading-bar__spinner" aria-hidden="true"></span>
    <p class="loading-bar__step" id="game-loader-step" role="status" aria-live="polite"></p>
    <p class="loading-bar__count" id="game-loader-count"></p>
  </div>
</div>
${shown ? raw(SHEETS_PLACE) : raw(`<script src="${WAITING_ROOM_SCRIPT}"></script>`)}`);
}

/** The clock of the rooms. On the page of the game it is asked for first, in the head: the screen is then drawn once, whole, and not a piece at a time. */
export const WAITING_ROOM_SCRIPT = '/loading/waiting-room.js';

const SHEETS_PLACE = '<!-- loading-screen: the sheets of the game -->';

/**
 * On the page of the game, the sheets of the game (some 400 KB) come after the loading screen: a browser draws nothing while a sheet of the head is missing, and the screen needs only its own.
 * @param {string} page the page, its sheets written
 * @param {(href: string) => boolean} isScreenSheet whether a sheet is the loading screen's
 * @returns {string}
 */
export function sheetsAfterLoadingScreen(page, isScreenSheet) {
  if (!page.includes(SHEETS_PLACE)) return page;
  const end = page.indexOf('</head>');
  const moved = [];
  let kept = 0;
  const head = page.slice(0, end).replace(/<noscript>[\s\S]*?<\/noscript>|<link rel="stylesheet"[^>]*>/g, (tag) => {
    // (a sheet that does not block: for who has no script, or asked for in the background)
    if (tag.startsWith('<noscript') || tag.includes('media="print"')) return tag;
    if (isScreenSheet(/href="([^"]*)"/.exec(tag)[1])) {
      kept += 1;
      return tag;
    }
    moved.push(tag);
    return '';
  });
  if (kept !== 1) throw new Error(`[loader] the page of the game has ${kept} sheet(s) of the loading screen in its head: it needs one, to be drawn first`);
  return head + page.slice(end).replace(SHEETS_PLACE, moved.join('\n'));
}
