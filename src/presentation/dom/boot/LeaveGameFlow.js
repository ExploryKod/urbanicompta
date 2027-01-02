import { deleteGameDatabase } from '../../../core/persistence/dexie/db.js';
import { forgetTabGame } from '../../../core/persistence/saves/gameSnapshot.js';
import { CLOSE_REQUESTED, quitDesktopApp } from '../../../config/desktopApp.js';
import { getSessionGame } from '../../../composition/sessionRuntime.js';
import loaderManager from '../shell/LoaderManager.js';
import { logPlay } from '../shell/playLog.js';
import { initGameMenuKey, openGameMenu } from '../saves/gameMenu.js';

/**
 * Leaving the game: from its menu (Escape, or the door at the top left), with a save first or without. The whole database is deleted, the cheat
 * codes with it (they belong to the game they were typed in), and the player goes back to the home page. No database is left behind: the next game,
 * new or loaded, creates its own.
 *
 * In the desktop application, closing the window opens the same menu; leaving from there closes the application instead of going home.
 *
 * The loading screen covers the game while it goes (and takes the clicks): a photo, a story, and what is really being done. The game is paused first and the day under way finishes, so no turn is
 * writing while the database goes. If the deletion fails the game is resumed and the error is raised, so the player is never left on a paused game with half a database.
 *
 * @param {{ pauseGame: () => void, playGame: () => void }} deps
 */
export function initLeaveGame({ pauseGame, playGame }) {
  const door = document.getElementById('game-exit-home-btn');
  if (!door) throw new Error('LeaveGameFlow: #game-exit-home-btn is missing from game.html');
  let leaving = false;

  const goHome = () => window.location.assign(door.href);

  /** @param {() => unknown} next where the player goes @param {string} step how the loading screen says it */
  async function leave(next, step) {
    if (leaving) return;
    leaving = true;
    logPlay('the player leaves the game');
    // The loader covers the game while the data goes: the player sees what is happening and cannot act on a game that is being deleted.
    pauseGame();
    await loaderManager.open('leave', 'day');
    try {
      // Paused is not still: the day begun goes on, and would find its database gone.
      await getSessionGame().settle();
      await loaderManager.step('erase');
      await deleteGameDatabase();
      forgetTabGame(sessionStorage);
    } catch (error) {
      leaving = false;
      loaderManager.hide();
      playGame();
      throw new Error(`[leave] the game was not left: ${error.message}`, { cause: error });
    }
    // The loading screen stays up until the home page replaces the game.
    await loaderManager.step(step);
    await next();
  }

  window.addEventListener(CLOSE_REQUESTED, (event) => {
    // No game yet: nothing to lose, the window closes.
    if (!getSessionGame()) return;
    event.preventDefault();
    if (!leaving) void openGameMenu({ leave: () => leave(quitDesktopApp, 'quit') });
  });
  initGameMenuKey({ leave: () => leave(goHome, 'home') });
  door.addEventListener('click', (event) => {
    // A click that opens the link elsewhere (a new tab, a new window) does not leave this game.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!leaving) void openGameMenu({ leave: () => leave(goHome, 'home') });
  });
}
