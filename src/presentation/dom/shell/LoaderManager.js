import { loadingStep } from '../loading/loadingSteps.js';

/**
 * The loading screen (waitingRoomMarkup.js), for every wait of the game: a game that opens (`enter`), the way to another hamlet (`travel`), a game that is left (`leave`). The code that does the work
 * says each step when it begins it. The photos and the stories turn by themselves, whatever the work does; the wait ends as soon as the work is done.
 */

/** A step that counts lets the page be drawn this often, in milliseconds: more often would slow the loading it tells. */
const DRAW_EVERY = 250;

/** The screen has been drawn. A tab in the background draws nothing: it is not waited for. */
const drawn = () => new Promise((resolve) => {
  if (document.hidden) {
    resolve();
    return;
  }
  const late = setTimeout(resolve, 200);
  requestAnimationFrame(() => setTimeout(() => {
    clearTimeout(late);
    resolve();
  }, 0));
});

class LoaderManager {
  constructor() {
    this.el = document.getElementById('game-loader');
    this.isVisible = this.el !== null && !this.el.classList.contains('hidden');
    this.share = 0;
    this.drawnAt = 0;
  }

  /** The player is about to go there, perhaps: the first photo of that wait is downloaded meanwhile. @param {string} room */
  prepare(room) {
    this.#tell('prepare', room);
  }

  /**
   * A wait begins, at the press. The page that follows ends it (the city shows, or the menu replaces the game); `hide` only if the work fails.
   * @param {string} room the wait (WAITING_ROOMS, waitingRoomCatalog.js)
   * @param {string} step the first of its steps (loadingSteps.js)
   * @returns {Promise<void>} once the screen is drawn: wait for it before work that holds the page
   */
  open(room, step) {
    this.share = 0;
    this.#tell('open', room);
    this.el.classList.add('game-loader--leaving');
    this.el.classList.remove('hidden');
    this.el.setAttribute('aria-busy', 'true');
    this.isVisible = true;
    // The player comes back with the browser's button. The menu is given back as it was, without the screen; a game that was left is read again, it no longer is what the page shows.
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      if (room === 'enter') this.hide();
      else window.location.reload();
    }, { once: true });
    return this.step(step);
  }

  #tell(event, room) {
    if (!this.el) throw new Error('[loader] #game-loader is missing from the page');
    this.el.dispatchEvent(new CustomEvent(`waiting-room:${event}`, { detail: room }));
  }

  /**
   * A step of the wait begins, or goes on. Wait for it before work that holds the page, so that its sentence is on the screen meanwhile.
   * @param {string} id loadingSteps.js
   * @param {{ done: number, total: number }} [count] what is done, for a step that counts its work
   */
  async step(id, count) {
    this.#write(loadingStep(this.el.dataset.room, id, count));
    const now = performance.now();
    if (count && count.done > 0 && now - this.drawnAt < DRAW_EVERY) return;
    await drawn();
    this.drawnAt = performance.now();
  }

  #write({ label, count, share }) {
    const part = (id) => {
      const node = document.getElementById(id);
      if (!node) throw new Error(`[loader] #${id} is missing from the page`);
      return node;
    };
    const sentence = part('game-loader-step');
    // (it is read aloud when it changes: written again, it would be read again)
    if (sentence.textContent !== label) sentence.textContent = label;
    part('game-loader-count').textContent = count;
    // Two works may overlap: the bar never goes back
    this.share = Math.max(this.share, share);
    part('game-loader-fill').style.transform = `scaleX(${this.share})`;
  }

  /** The wait is over: the screen fades away at once. */
  hide() {
    if (!this.el) return;
    this.el.classList.add('hidden');
    this.el.classList.remove('game-loader--leaving');
    this.el.setAttribute('aria-busy', 'false');
    this.isVisible = false;
    sessionStorage.removeItem(this.el.dataset.clock);
  }

  isShowing() {
    return this.isVisible;
  }
}

const loaderManager = new LoaderManager();

export default loaderManager;
