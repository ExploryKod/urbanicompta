import '../../tools/TrimmedPictureElement.js';
import { resolveToolPreviewUrl } from '../../tools/BuildToolHoverPreview.js';
import { formatEuro } from '../../../../contexts/accounting/presentation/formatMoney.js';
import { renderBuildingFinanceTab } from '../../info/views/buildingFinanceInfoView.js';
import { loadingNote } from '../../shell/loadingState.js';
import { helpButton } from '../../shell/HelpButton.js';
import { companyStakeView } from './companyStakeView.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className, text, press) => {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', press);
  return node;
};

const FILTERS = Object.freeze([
  { id: 'all', label: 'Tous', holds: () => true },
  { id: 'house', label: 'Maisons', holds: ({ kind }) => kind === 'house' },
  { id: 'company', label: 'Entreprises', holds: ({ kind }) => kind === 'company' },
  { id: 'service', label: 'Services', holds: ({ kind }) => kind === 'service' },
  { id: 'public', label: 'Bâtiments publics', holds: ({ kind }) => kind === 'public' },
]);

/** What a building brings the city, in words and in a tone. @param {number} monthly euros */
function monthlyWords(monthly) {
  if (monthly === 0) return { text: 'Rien ce mois-ci', tone: 'none' };
  return monthly > 0 ? { text: `Rapporte ${formatEuro(monthly)} / mois`, tone: 'gain' } : { text: `Coûte ${formatEuro(-monthly)} / mois`, tone: 'cost' };
}

const monthlyFigure = (monthly) => {
  const { text, tone } = monthlyWords(monthly);
  return el('span', `city-building__figure city-building__figure--${tone}`, text);
};

/** The picture of its construction button, without the empty space around it. */
function pictureOf(type) {
  const url = resolveToolPreviewUrl(type);
  const frame = el('span', 'city-building__picture');
  if (!url) return frame;
  const trimmed = document.createElement('trimmed-picture');
  const image = el('img');
  image.alt = '';
  image.dataset.picture = url;
  trimmed.append(image);
  frame.append(trimmed);
  return frame;
}

const coordinates = ({ x, y }) => `(${x}, ${y})`;

/**
 * "Bâtiments et ville" (docs/gameplay/CITY_BUILDINGS.md): a card per building, and behind each what it pays the city, what the city pays it, what they owe each other, and for a company
 * its monthly aid, its capital and its accounts.
 */
export class CityBuildingsPresenter {
  /** @param {{ accounting: object, root: HTMLElement }} deps */
  constructor({ accounting, root }) {
    this.accounting = accounting;
    this.root = root;
    this.filter = 'all';
    /** Counts the screens opened: a reading that ends after another was opened is dropped. */
    this.opened = 0;
  }

  /** Opens a screen: `draw` gives its elements. @param {string} awaited what is being read @param {() => Promise<HTMLElement[]>} draw */
  async #open(awaited, draw) {
    const token = ++this.opened;
    this.root.replaceChildren(loadingNote(awaited));
    let shown;
    try {
      shown = await draw();
    } catch (error) {
      console.error('[city-buildings]', error);
      shown = [button('city-building__back', '‹ Tous les bâtiments', () => this.showList()), el('p', 'ownership-none', `Lecture impossible : ${error.message}`)];
    }
    if (token === this.opened) this.root.replaceChildren(...shown);
  }

  showList() {
    return this.#open('des bâtiments', async () => {
      const buildings = await this.accounting.listCityBuildings();
      if (buildings.length === 0) return [el('p', 'ownership-none', 'Aucun bâtiment.')];
      const filters = FILTERS.filter(({ holds }) => buildings.some(holds));
      if (!filters.some(({ id }) => id === this.filter)) this.filter = 'all';
      const bar = el('div', 'city-buildings__filters');
      const grid = el('ul', 'city-buildings__grid');
      const show = () => {
        const { holds } = filters.find(({ id }) => id === this.filter);
        for (const pill of bar.children) pill.setAttribute('aria-pressed', String(pill.dataset.filter === this.filter));
        grid.replaceChildren(...buildings.filter(holds).map((building) => this.#card(building)));
      };
      bar.append(...filters.map(({ id, label, holds }) => {
        const pill = button('city-buildings__filter', `${label} (${buildings.filter(holds).length})`, () => {
          this.filter = id;
          show();
        });
        pill.dataset.filter = id;
        return pill;
      }));
      show();
      return [bar, grid];
    });
  }

  #card(building) {
    const item = el('li');
    const card = button('city-building', undefined, () => this.showBuilding(building.id));
    const words = el('span', 'city-building__words');
    words.append(el('span', 'city-building__name', building.name), el('span', 'city-building__place', coordinates(building)), monthlyFigure(building.monthly));
    card.append(pictureOf(building.type), words);
    item.append(card);
    return item;
  }

  /** @param {string} buildingId */
  showBuilding(buildingId) {
    return this.#open('des comptes', async () => {
      const building = await this.accounting.describeCityBuilding(buildingId);
      const head = el('div', 'city-building__head');
      const words = el('div', 'city-building__words');
      words.append(el('h3', 'city-building__title', building.name), el('span', 'city-building__place', coordinates(building)), monthlyFigure(building.monthly));
      head.append(pictureOf(building.type), words);
      if (building.hasAccount) head.append(button('aid-apply-btn city-building__accounts', 'Comptabilité', () => this.#showAccounts(building)));
      const stake = building.hasAccount ? await companyStakeView({ accounting: this.accounting, buildingId }, () => { void this.showBuilding(buildingId); }) : null;
      return [
        button('city-building__back', '‹ Tous les bâtiments', () => this.showList()),
        head,
        ...this.#dealings(building),
        ...this.#debts(building),
        ...(building.aid ? [this.#aid(building)] : []),
        ...(stake ? [stake] : []),
      ];
    });
  }

  /** The company's accounts, the same screen as the Finances tab of its sheet. */
  #showAccounts(building) {
    return this.#open('de la comptabilité', async () => {
      const accounts = el('div', 'city-building__books');
      await renderBuildingFinanceTab(accounts, { accounting: this.accounting, buildingId: building.id, buildingType: building.type });
      return [button('city-building__back', `‹ ${building.name}`, () => this.showBuilding(building.id)), el('h3', 'city-building__title', `Comptabilité : ${building.name} ${coordinates(building)}`), accounts];
    });
  }

  #dealings({ dealings, sinceYear }) {
    if (dealings.length === 0) return [el('p', 'ownership-none', 'Rien n’est encore passé entre ce bâtiment et la ville.')];
    const table = el('table', 'city-building__table');
    const cells = (kind, label, amounts, className) => {
      const row = el('tr', className);
      const subject = el(kind, undefined, label);
      if (kind === 'th') subject.scope = 'row';
      row.append(subject, ...amounts.map((amount) => el('td', undefined, formatEuro(amount))));
      return row;
    };
    const headings = el('tr');
    headings.append(...['', 'Un mois', 'Cette année', sinceYear === null ? 'Depuis le début' : `Depuis l’an ${sinceYear}`].map((label) => el('th', undefined, label)));
    const thead = el('thead');
    thead.append(headings);
    table.append(thead);
    const sums = (lines, sign) => ['month', 'year', 'total'].map((period) => sign * lines.reduce((sum, line) => sum + Math.round(line[period] * 100), 0) / 100);
    const section = (title, lines, sign, closing) => {
      if (lines.length === 0) return;
      const body = el('tbody');
      body.append(cells('th', title, sums(lines, sign), 'city-building__group'), ...lines.map((line) => cells('td', line.label, sums([line], sign))));
      if (closing) body.append(closing);
      table.append(body);
    };
    const running = dealings.filter(({ investment }) => !investment);
    section('Il verse à la ville', running.filter(({ total }) => total > 0), 1);
    section('La ville lui verse', running.filter(({ total }) => total <= 0), -1);
    if (running.length > 0) {
      const balance = el('tbody');
      balance.append(cells('th', 'Solde pour la ville', sums(running, 1), 'city-building__group city-building__group--total'));
      table.append(balance);
    }
    section('Investi par la ville', dealings.filter(({ investment }) => investment), -1);
    return [table];
  }

  #debts({ owesTheCity, owedByTheCity }) {
    if (owesTheCity.length + owedByTheCity.length === 0) return [];
    const list = el('ul', 'ownership-list');
    for (const [debts, word] of [[owesTheCity, 'Doit à la ville'], [owedByTheCity, 'La ville lui doit']]) {
      for (const { label, amount } of debts) {
        const row = el('li', 'ownership-row');
        row.append(el('span', 'ownership-row__subject', `${word} : ${label}`), el('span', 'ownership-row__fact', formatEuro(amount)));
        list.append(row);
      }
    }
    return [el('h4', 'city-building__subtitle', 'Dettes en cours'), list];
  }

  /** The monthly aid: the share of what is missing the city pays, and its cap. */
  #aid({ id, aid }) {
    const section = el('section', 'city-building__aid');
    const title = el('h4', 'city-building__subtitle', 'Aide mensuelle');
    title.append(helpButton('city.buildings.aid'));

    const field = (label, input) => {
      const line = el('label', 'city-building__field');
      line.append(el('span', undefined, label), input);
      return line;
    };
    const percent = el('input');
    Object.assign(percent, { type: 'range', min: String(aid.bounds.percent.min), max: String(aid.bounds.percent.max), step: '5' });
    percent.value = String(aid.percent);
    const share = el('output', 'city-building__share');
    const cap = el('input');
    Object.assign(cap, { type: 'number', min: String(aid.bounds.monthlyCap.min), max: String(aid.bounds.monthlyCap.max), step: '1', inputMode: 'numeric' });
    // No aid yet: the cap starts at what is missing now, which the player sees and may change.
    cap.value = String(aid.percent === 0 && aid.missing !== null ? Math.min(aid.bounds.monthlyCap.max, Math.ceil(aid.missing)) : aid.monthlyCap);
    const preview = el('p', 'city-building__preview');
    preview.setAttribute('role', 'status');
    const show = () => {
      share.textContent = `${percent.value} %`;
      if (aid.missing === null) preview.textContent = 'Nos statisticiens chiffrent ce qui lui manque : il leur faut deux mois de salaires. L’aide commencera alors.';
      else if (aid.missing === 0) preview.textContent = 'Il ne lui manque rien en ce moment : la ville ne verserait rien.';
      else {
        const amount = this.accounting.quoteOperatingAid({ aidBase: aid.aidBase, percent: Number(percent.value), monthlyCap: Number(cap.value) });
        preview.textContent = `Il lui manque ${formatEuro(aid.missing)} par mois : la ville verserait ${formatEuro(amount)}.`;
      }
    };
    percent.addEventListener('input', show);
    cap.addEventListener('input', show);
    show();

    const outcome = el('p', 'city-building__outcome');
    outcome.setAttribute('role', 'status');
    const apply = button('aid-apply-btn', 'Valider', async () => {
      try {
        if (!cap.checkValidity()) throw new Error(`Le plafond est un nombre entier d’euros, de ${aid.bounds.monthlyCap.min} à ${aid.bounds.monthlyCap.max}.`);
        await this.accounting.setOperatingAid({ buildingId: id, percent: Number(percent.value), monthlyCap: Number(cap.value) });
        outcome.textContent = Number(percent.value) > 0 ? 'Aide enregistrée : elle sera versée chaque début de mois.' : 'Aucune aide mensuelle.';
      } catch (error) {
        outcome.textContent = error.message;
      }
    });
    const slider = el('div', 'city-building__slider');
    slider.append(percent, share);
    section.append(title, field('Part de ce qui manque', slider), field('Plafond par mois (€)', cap), preview, apply, outcome);
    return section;
  }
}
