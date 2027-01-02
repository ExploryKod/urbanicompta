import { createMapSessionApi } from '../../../composition/mapSessionApi.js';
import { getActiveHamletId } from '../../../core/persistence/hamlet/hamletSession.js';
import { tellPlayer } from '../alerts/playerMessages.js';
import { createModalFocusSession } from '../shell/modalFocus.js';
import { WorldMapController } from './WorldMapController.js';

/**
 * The map of the world, over the city: the city stays in memory behind it, as it was, so that coming back loads nothing. Its days stop as under any panel (PopupManager.js), and it is no longer drawn
 * once the map covers it. What the map holds is kept from one opening to the next: only what it says is read again.
 * @param {{ getScene: () => { start: () => void, stop: () => void } | null | undefined }} deps
 */
export function initWorldMapScreen({ getScene }) {
  const find = (id) => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`[world-map] #${id} is missing from game.html`);
    return el;
  };
  const screen = find('world-map-screen');
  const root = find('world-map-root');

  /** @type {WorldMapController | null} */
  let controller = null;
  /** @type {ReturnType<typeof createModalFocusSession> | null} set while the map is open */
  let focus = null;

  /** Resolves when the coming or the going of the screen has been played (at once when nothing moves). */
  const settled = () => Promise.allSettled(screen.getAnimations().map((animation) => animation.finished));

  function sceneOfCity() {
    const scene = getScene();
    if (!scene) throw new Error('[world-map] no city is running behind the map');
    return scene;
  }

  async function open() {
    if (focus) return;
    const scene = sceneOfCity();
    screen.hidden = false;
    // (the browser notes where the screen starts from, or it would not move)
    void screen.offsetWidth;
    screen.classList.add('active');
    const opened = createModalFocusSession({ panel: screen, onEscape: close, initialFocus: '#world-map-close-btn' });
    focus = opened;
    void settled().then(() => { if (focus === opened) scene.stop(); });

    try {
      controller ??= new WorldMapController(root, { mapApi: createMapSessionApi(), hamletId: getActiveHamletId() });
      await controller.show();
    } catch (error) {
      console.error('[world-map] the map could not be opened:', error);
      if (focus === opened) close();
      tellPlayer('error', `La carte du monde n’a pas pu s’ouvrir : ${error.message}`);
    }
  }

  function close() {
    if (!focus) return;
    sceneOfCity().start();
    focus.release();
    focus = null;
    screen.classList.remove('active');
    void settled().then(() => { if (!focus) screen.hidden = true; });
  }

  find('world-map-link-btn').addEventListener('click', () => void open());
  find('world-map-close-btn').addEventListener('click', close);
}
