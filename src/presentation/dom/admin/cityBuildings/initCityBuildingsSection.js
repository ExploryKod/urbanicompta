import { AidRulesPresenter } from './AidRulesPresenter.js';
import { CityBuildingsPresenter } from './CityBuildingsPresenter.js';
import { showActiveHamletNameIn } from '../hamletLabel.js';

/** @param {{ accounting: object }} deps */
export function initCityBuildingsSection({ accounting }) {
  const section = document.getElementById('admin-section-cityBuildings');
  if (!section) return;
  const part = (id) => {
    const node = section.querySelector(`#${id}`);
    if (!node) throw new Error(`[city-buildings] #${id} is missing from the page`);
    return node;
  };
  const buildings = new CityBuildingsPresenter({ accounting, root: part('city-buildings-list') });
  const rules = new AidRulesPresenter({ accounting });
  const tabs = [
    { tab: part('city-buildings-tab-list'), panel: part('city-buildings-list'), show: () => buildings.showList() },
    { tab: part('city-buildings-tab-rules'), panel: part('city-buildings-rules'), show: () => rules.refresh() },
  ];
  const select = (chosen) => {
    for (const { tab, panel } of tabs) {
      tab.setAttribute('aria-selected', String(tab === chosen.tab));
      panel.hidden = tab !== chosen.tab;
    }
    return chosen.show();
  };
  for (const entry of tabs) entry.tab.addEventListener('click', () => void select(entry));
  rules.bind();

  const open = async () => {
    await showActiveHamletNameIn(section);
    await select(tabs[0]);
  };
  new MutationObserver(() => {
    if (section.classList.contains('active')) void open();
  }).observe(section, { attributes: true, attributeFilter: ['class'] });
  if (section.classList.contains('active')) void open();
}
