import { cityEventOf } from '../../../composition/intelligenceCatalog.js';
import { MONTH_ABBREVS } from '../../../shared/time/TimeCalendar.js';
import { alertIcon } from '../alerts/AlertCircles.js';
import { buildingName } from '../shell/CatalogVocabulary.js';
import { bindPager, pageSlice, pagerHtml } from '../shell/pagination.js';
import { html } from '../shell/safeHtml.js';

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** The date from the stamps written with the event, never from its turn. */
const dateOf = ({ year, monthIndex, dayInMonth }) => `${dayInMonth} ${MONTH_ABBREVS[monthIndex]} | ${year === 0 ? '0 JC' : `${year} ap JC`}`;

/** The « Événements » tab of the Archives: what happened in the city (CityEventCatalog.js), told by a circle or not, the latest first. */
export class EventsArchivePresenter {
  /**
   * @param {{ intelligence: object, list: HTMLElement, pager: HTMLElement, stands: (instanceId: string) => boolean, goToBuilding: (instanceId: string) => void }} deps
   */
  constructor({ intelligence, list, pager, stands, goToBuilding }) {
    Object.assign(this, { intelligence, list, pager, stands, goToBuilding });
    this.page = 1;
    bindPager(pager, (page) => {
      this.page = page;
      void this.show().then(() => list.scrollIntoView({ block: 'start' }));
    });
  }

  async show() {
    const { items, page, pageCount } = pageSlice(await this.intelligence.listCityEvents(), this.page);
    this.page = page;
    this.pager.innerHTML = html`${pagerHtml({ page, pageCount })}`;
    this.list.replaceChildren(...(items.length > 0 ? items.map((event) => this.#row(event)) : [element('p', 'archives-empty', 'Rien ne s’est encore passé en ville.')]));
  }

  #row(event) {
    const { icon, label } = cityEventOf(event.kind);
    const row = element('article', 'archives-event');
    const words = element('div', 'archives-event__words');
    words.append(element('span', 'archives-news-item-meta', `${label} · ${dateOf(event)}`), element('p', 'archives-event__text', event.text));
    const standing = event.buildings.filter(({ instanceId }) => this.stands(instanceId));
    if (standing.length > 0) {
      const places = element('div', 'archives-event__places');
      places.append(...standing.map(({ instanceId, type }) => {
        const place = element('button', 'archives-event__place', buildingName(type));
        place.type = 'button';
        place.addEventListener('click', () => this.goToBuilding(instanceId));
        return place;
      }));
      words.append(places);
    }
    row.append(alertIcon(icon), words);
    return row;
  }
}
