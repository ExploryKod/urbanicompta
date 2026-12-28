/**
 * A note taken while playing (F8, desktop application): a sentence, kept with the picture of the screen, the game's date and the screens that were open. The game
 * waits while it is written.
 */
import { getSessionGame } from '../../../composition/sessionRuntime.js';
import { takeNotePicture, writeNote } from '../../../config/desktopApp.js';
import { button, element, openDialog, shieldDialog } from '../saves/dialog.js';
import { gameDateForLog } from './playLog.js';

let open = false;

const isShown = (node) => !node.closest('[aria-hidden="true"]') && node.checkVisibility({ opacityProperty: true, visibilityProperty: true });

function titleOf(panel) {
  const labelled = panel.getAttribute('aria-labelledby');
  const title = panel.getAttribute('aria-label') ?? (labelled ? document.getElementById(labelled) : panel.querySelector('h1, h2, h3'))?.textContent;
  return title?.trim() || `#${panel.id}`;
}

/** The page, then every panel open on it with the tabs selected in it. */
function describeScreen() {
  const panels = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter(isShown);
  const named = panels.map((panel) => {
    const tabs = [...panel.querySelectorAll('[role="tab"][aria-selected="true"]')].filter(isShown);
    return [titleOf(panel), ...tabs.map((tab) => (tab.getAttribute('aria-label') ?? tab.textContent).trim())].join(' > ');
  });
  return [window.location.pathname, ...named].join(' | ').replace(/\s+/g, ' ');
}

export async function openPlayNote() {
  if (open) return;
  open = true;
  const game = getSessionGame();
  const resume = Boolean(game) && !game.paused;
  try {
    game?.pause();
    // Both before the note's own window is there.
    const about = { date: gameDateForLog(), screen: describeScreen() };
    const failed = await takeNotePicture().then(() => null, (error) => error);

    const view = openDialog('Noter un point');
    shieldDialog(view);

    if (failed) {
      console.error('[note] the screen could not be pictured:', failed);
      view.status(`La capture de l’écran a échoué : ${failed.message}`);
      view.body.append(element('div', { className: 'saves-dialog__actions' }, button('Fermer', view.close)));
      await view.closed;
      return;
    }

    const words = element('textarea', { rows: 6, required: true, placeholder: 'Ce que vous avez fait, ce que vous attendiez, ce qui s’est passé' });
    const send = element('button', { type: 'submit', textContent: 'Noter', className: 'saves-dialog__primary' });
    const form = element('form', {}, element('label', {}, 'Votre remarque', words), element('div', { className: 'saves-dialog__actions' }, send, button('Annuler', view.close)));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      send.disabled = true;
      try {
        await writeNote({ text: words.value, ...about });
        view.close();
      } catch (error) {
        console.error('[note] not written:', error);
        view.status(`Non enregistré : ${error.message}`);
        send.disabled = false;
      }
    });
    view.body.append(form);
    view.status('La capture de l’écran et la date de la partie sont jointes.');
    words.focus();
    await view.closed;
  } finally {
    open = false;
    if (resume) void game.play();
  }
}
