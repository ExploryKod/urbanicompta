import { getGameScene } from '../../../composition/appServices.js';
import { PATH_TAKEN_EVENT } from '../shell/interfacePath.js';
import { createModalFocusSession } from '../shell/modalFocus.js';
import { EventsArchivePresenter } from './EventsArchivePresenter.js';
import { NewsArchivePresenter } from './NewsArchivePresenter.js';

/**
 * The archives: the panel the button under the administrator's opens. Two tabs: the dépêches already read, and what happened in the city. They are read each time the panel or a tab opens.
 */

const PANEL_ID = 'archives-panel';

/** @param {{ intelligence: object, popupManager: { forceOpenPopup: (id: string) => void, forceClosePopup: (id: string) => void } }} deps */
export function initArchivesPanel({ intelligence, popupManager }) {
  const part = (id) => {
    const node = document.getElementById(id);
    if (!node) throw new Error(`[archives] #${id} is missing from game.html`);
    return node;
  };
  const button = part('archives-btn');
  const panel = part(PANEL_ID);
  /** @type {ReturnType<typeof createModalFocusSession> | null} */
  let focusSession = null;

  function close() {
    focusSession?.release();
    focusSession = null;
    panel.classList.remove('active');
    panel.setAttribute('aria-hidden', 'true');
    popupManager.forceClosePopup(PANEL_ID);
  }

  const news = new NewsArchivePresenter({ intelligence, list: part('archives-news-list'), pager: part('archives-pager') });
  const events = new EventsArchivePresenter({
    intelligence,
    list: part('archives-event-list'),
    pager: part('archives-events-pager'),
    stands: (instanceId) => getGameScene().hasBuilding(instanceId),
    goToBuilding: (instanceId) => {
      close();
      getGameScene().lookAtBuilding(instanceId);
    },
  });

  const tabs = [
    { tab: part('archives-tab-news'), content: part('archives-news'), presenter: news },
    { tab: part('archives-tab-events'), content: part('archives-events'), presenter: events },
  ];
  let current = tabs[0];
  const read = () => void current.presenter.show().catch((error) => console.error('[archives] the archives could not be read:', error));
  for (const entry of tabs) {
    entry.tab.addEventListener('click', () => {
      current = entry;
      for (const { tab, content } of tabs) {
        tab.setAttribute('aria-selected', String(tab === entry.tab));
        content.hidden = tab !== entry.tab;
      }
      read();
    });
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (panel.classList.contains('active')) {
      close();
      return;
    }
    panel.classList.add('active');
    panel.setAttribute('aria-hidden', 'false');
    popupManager.forceOpenPopup(PANEL_ID);
    focusSession = createModalFocusSession({ panel, onEscape: close, initialFocus: '#archives-panel-close-btn' });
    read();
  });
  part('archives-panel-close-btn').addEventListener('click', close);
  // A dépêche read again shows the way to a screen: the archives make room for it.
  panel.addEventListener(PATH_TAKEN_EVENT, (event) => {
    event.preventDefault();
    close();
    event.detail.go();
  });
}
