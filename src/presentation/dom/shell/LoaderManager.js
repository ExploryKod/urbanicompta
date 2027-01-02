import { loadingStep } from '../loading/loadingSteps.js';

/**
 * The loading screen (waitingRoomMarkup.js), from the press in the menu to the city: the code that loads says each step when it begins it. The photos and the stories turn by themselves, whatever
 * the loading does; the game opens as soon as it is ready.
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

  /**
   * @param {string} step the id of the step that begins (loadingSteps.js), or a sentence for what is no loading (leaving the game)
   * @param {{ plain?: boolean }} [options] `plain`: a moment only, with nothing to read
   */
  show(step, { plain = false } = {}) {
    if (!this.el) throw new Error('[loader] #game-loader is missing from the page');
    this.el.classList.toggle('game-loader--plain', plain);
    if (!this.isVisible) {
      this.share = 0;
      if (!plain) this.el.dispatchEvent(new Event('waiting-room:open'));
    }
    this.el.classList.remove('hidden');
    this.el.setAttribute('aria-busy', 'true');
    this.isVisible = true;
    if (plain) this.#write({ label: step, count: '', share: 0 });
    else void this.step(step);
  }

  /** The page goes to the game's: the screen is there from the press, and the game's page takes it over. @param {string} [step] */
  leaveForGame(step = 'page') {
    this.el.classList.add('game-loader--leaving');
    this.show(step);
    // The player comes back with the browser's button: the menu is given back as it was, without the screen
    window.addEventListener('pageshow', (event) => { if (event.persisted) this.hide(); }, { once: true });
  }

  /**
   * A step of the loading begins, or goes on. Wait for it before work that holds the page, so that its sentence is on the screen meanwhile.
   * @param {string} id loadingSteps.js
   * @param {{ done: number, total: number }} [count] what is done, for a step that counts its work
   */
  async step(id, count) {
    this.#write(loadingStep(id, count));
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

  /** The wait is over: the screen fades away at once. The next one will begin with another photo. */
  hide() {
    if (!this.el) return;
    this.el.classList.add('hidden');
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
