import { getAppService, getGameScene } from '../../../../composition/appServices.js';
import { ArchivesSectionPresenter } from './ArchivesSectionPresenter.js';
import { EventsArchivePresenter } from './EventsArchivePresenter.js';

/**
 * @param {{
 *   intelligence: object,
 *   registerAppService?: (name: string, instance: *) => void,
 * }} deps
 */
export function initArchivesSection(deps) {
  if (typeof document === 'undefined') return;
  if (!deps?.intelligence) return;

  const section = document.getElementById('admin-section-archives');
  if (!section) return;
  const part = (id) => {
    const node = section.querySelector(`#${id}`);
    if (!node) throw new Error(`[archives] #${id} is missing from game.html`);
    return node;
  };

  const presenter = new ArchivesSectionPresenter(deps);
  presenter.init();
  const events = new EventsArchivePresenter({
    intelligence: deps.intelligence,
    list: part('archives-event-list'),
    pager: part('archives-events-pager'),
    stands: (instanceId) => getGameScene().hasBuilding(instanceId),
    goToBuilding: (instanceId) => {
      getAppService('closeAdministratorPanel')();
      getGameScene().lookAtBuilding(instanceId);
    },
  });

  const tabs = [
    { tab: part('archives-tab-news'), panel: part('archives-panel-news'), show: () => presenter.loadArchives() },
    { tab: part('archives-tab-events'), panel: part('archives-panel-events'), show: () => events.show() },
  ];
  let open = tabs[0];
  const select = (chosen) => {
    open = chosen;
    for (const { tab, panel } of tabs) {
      tab.setAttribute('aria-selected', String(tab === chosen.tab));
      panel.hidden = tab !== chosen.tab;
    }
    return chosen.show();
  };
  for (const entry of tabs) entry.tab.addEventListener('click', () => void select(entry));

  const observer = new MutationObserver(() => {
    if (section.classList.contains('active')) void open.show();
  });

  observer.observe(section, { attributes: true, attributeFilter: ['class'] });

  deps.registerAppService?.('archivesSectionPresenter', presenter);
}
