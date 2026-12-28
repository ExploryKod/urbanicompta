/**
 * Tells the player of the desktop application that a new version waits for the game to close (desktop/update.mjs). In the look of the game's menu and not a
 * dépêche: a dépêche is written into the game and kept in its saves, and this is no event of the city.
 */
import { getSessionGame } from '../../../composition/sessionRuntime.js';
import { UPDATE_READY, closeDesktopWindow } from '../../../config/desktopApp.js';

let open = false;

async function tellUpdate(version) {
  if (open) return;
  open = true;
  const game = getSessionGame();
  const resume = Boolean(game) && !game.paused;
  let closes = false;
  try {
    // Loaded only when there is something to say: the pages do without it.
    const [{ button, element, openDialog, shieldDialog }, { richTextNodes }] = await Promise.all([import('../saves/dialog.js'), import('./richText.js')]);
    game?.pause();
    const view = openDialog('Mise à jour prête');
    shieldDialog(view);
    const close = button('Fermer le jeu', () => {
      closes = true;
      view.close();
    }, 'saves-dialog__primary');
    const what = `La version **${version}** s’installera dès que le jeu sera fermé.`;
    view.body.append(
      element('div', {}, richTextNodes(game ? `${what}\n\n**Sauvegardez d’abord** : une partie quittée sans sauvegarde est perdue.` : what)),
      element('div', { className: 'saves-dialog__actions' }, close, button('Plus tard', view.close)),
    );
    await view.closed;
  } finally {
    open = false;
    if (resume) void game.play();
  }
  // The game's own menu opens then, with its ways to save.
  if (closes) await closeDesktopWindow();
}

export function initUpdateNotice() {
  window.addEventListener(UPDATE_READY, ({ detail }) => void tellUpdate(detail));
}
