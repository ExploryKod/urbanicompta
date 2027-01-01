import { SEARCH_REFUSALS } from '../../../composition/housingCatalog.js';
import { buildingName } from '../shell/CatalogVocabulary.js';
import { renderRichText } from '../shell/richText.js';
import { showInfoToast, showSuccessToast, showWarningToast } from '../shell/ToastNotifier.js';
import { resolveToolPreviewUrl } from '../tools/BuildToolHoverPreview.js';
import { trimmedPicture } from '../tools/trimmedPicture.js';
import { actionButton, el, factList } from './dom.js';
import { euros, houseFileModel } from './houseFileModel.js';
import { giveMoney } from './moneyModal.js';

const rich = (className, text) => {
  const node = el('div', className);
  renderRichText(node, text);
  return node;
};

/** The picture the build menu shows of a house, cut to what it draws. */
function pictureOf(type) {
  const url = resolveToolPreviewUrl(type);
  if (!url) throw new Error(`[housing] the catalog gives no picture of "${type}"`);
  const image = el('img', 'home-picture');
  image.alt = '';
  trimmedPicture(url).then(({ src }) => { image.src = src; }, (error) => console.error(`[housing] the picture of "${type}" could not be drawn`, error));
  return image;
}

function pathView(path) {
  const list = el('ol', 'home-path');
  for (const { label, detail, state } of path) {
    const step = el('li', `home-path__step home-path__step--${state}`);
    if (state === 'current') step.setAttribute('aria-current', 'step');
    step.append(el('strong', null, label));
    if (detail) step.append(el('span', null, detail));
    list.append(step);
  }
  return list;
}

function foldView(title, ...content) {
  const box = el('details', 'house-deed-schedule');
  box.append(el('summary', null, title), ...content);
  return box;
}

function storyView({ story, incidents }) {
  const list = el('ul', 'home-story');
  for (const { sign, text, date, bad } of story) {
    const line = el('li', bad ? 'home-story__line home-story__line--bad' : 'home-story__line');
    const mark = el('span', null, sign);
    mark.setAttribute('aria-hidden', 'true');
    line.append(mark, el('span', null, text), el('span', 'home-story__date', date));
    list.append(line);
  }
  return foldView(`Ce qui s’est passé${incidents > 0 ? ` (incidents : ${incidents})` : ''}`, list);
}

/** Every instalment to come. */
function scheduleView(schedule) {
  const table = el('table');
  const row = (tag, cells) => {
    const line = el('tr');
    line.append(...cells.map((text) => el(tag, null, text)));
    return line;
  };
  const [head, body] = [el('thead'), el('tbody')];
  head.append(row('th', ['Mois', 'Intérêts', 'Capital', 'Reste']));
  body.append(...schedule.map(({ interest, principal, left }, at) => row('td', [String(at + 1), euros(interest), euros(principal), euros(left)])));
  table.append(head, body);
  return foldView('Échéancier', table);
}

function promiseView({ title, price }, type) {
  const box = el('div', 'home-promise');
  const words = el('div', 'home-promise__price');
  words.append(el('h5', 'home-subtitle', title), factList(price.lines));
  const total = el('p', 'home-promise__total');
  total.append(el('span', null, 'Prix'), el('strong', null, price.total));
  words.append(total);
  if (price.rentalValue) words.append(el('p', 'home-note', `Valeur locative : ${price.rentalValue}. Elle fixe le loyer et la taxe d’habitation.`));
  if (price.materials) words.append(el('p', 'home-note', `Matériaux compris dans les travaux : ${price.materials}.`));
  box.append(pictureOf(type), words);
  return box;
}

function wayView(way, act) {
  const card = el('article', `home-way${way.action.enabled ? '' : ' home-way--closed'}`);
  const sign = el('span', null, `${way.sign} `);
  sign.setAttribute('aria-hidden', 'true');
  const title = el('h6', 'home-way__title');
  title.append(sign, way.title);
  card.append(title);
  if (way.terms.length > 0) card.append(factList(way.terms));
  const conditions = el('ul', 'home-conditions');
  for (const { ok, text, have } of way.conditions) {
    const line = el('li');
    const mark = el('span', null, ok ? '✅' : '⬜');
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', ok ? 'Remplie' : 'Pas encore remplie');
    const words = el('span', null, text);
    if (have) words.append(el('span', 'home-conditions__have', have));
    line.append(mark, words);
    conditions.append(line);
  }
  card.append(conditions);
  if (way.consequence) card.append(rich('home-note', way.consequence));
  const bar = el('div', 'home-way__actions');
  if (way.helper) bar.append(actionButton(way.helper.label, () => act(way.helper.id, way.helper.centimes)));
  bar.append(actionButton(way.action.label, () => act(way.action.id), { primary: true, enabled: way.action.enabled }));
  card.append(bar);
  return card;
}

const ORDERED = Object.freeze({
  rent: 'Bail signé : la SCI fait bâtir.',
  city: 'Prêt de la ville signé.',
  bank: 'Prêt de la banque signé.',
  cash: 'Maison payée.',
});

/** Carries out what the player asked. @returns {Promise<boolean>} whether something changed */
async function perform(desk, file, action, centimes) {
  const houseId = file.house.instanceId;
  switch (action) {
    case 'capital':
    case 'fund':
      return giveMoney(desk, { use: action, missing: centimes, available: file.canSpend });
    case 'rent':
    case 'city':
    case 'bank':
    case 'cash': {
      const orders = { rent: () => desk.rent(houseId), cash: () => desk.buy(houseId) };
      const { ordered } = await (orders[action] ?? (() => desk.borrow(houseId, action)))();
      if (ordered) showSuccessToast(ORDERED[action]);
      else showWarningToast('Une condition n’est plus remplie.');
      return true;
    }
    case 'defer':
      await desk.defer(houseId);
      showInfoToast(`${file.deferralMonths} mensualités reportées.`);
      return true;
    case 'sell':
    case 'give': {
      if (await desk.cede({ houseId, centimes: action === 'sell' ? file.price : 0 })) showSuccessToast('La maison est à la SCI.');
      else showWarningToast('La SCI n’a pas de quoi l’acheter.');
      return true;
    }
    case 'search': {
      const { sent, refusal } = await desk.searchTenants(houseId);
      if (sent) showSuccessToast('Quelqu’un part chercher des locataires.');
      else showWarningToast(`Personne ne part : ${SEARCH_REFUSALS[refusal]}.`);
      return true;
    }
    default: throw new Error(`[housing] the screen of a house has no action "${action}"`);
  }
}

/**
 * The screen of a home (docs/gameplay/TENTS_AND_HOUSES.md): where it stands, then what can be decided. It draws itself again after each order.
 * @param {ReturnType<import('../../../composition/housingDesk.js').createHousingDesk>} desk
 * @param {string} houseId
 * @param {{ onChanged?: () => void }} [options]
 * @returns {Promise<HTMLElement>}
 */
export async function houseFileView(desk, houseId, { onChanged = () => {} } = {}) {
  const root = el('div', 'home-file');
  let busy = false;
  const draw = async () => {
    const file = await desk.describeHouse(houseId);
    const model = houseFileModel(file);
    // One order at a time: a second press while the first is being written would order twice.
    const act = async (action, centimes) => {
      if (busy) return;
      busy = true;
      try {
        if (await perform(desk, file, action, centimes)) {
          await draw();
          onChanged();
        }
      } finally {
        busy = false;
      }
    };
    const { house, inhabitants } = file;
    const head = el('header', 'home-head');
    const chip = el('span', `home-chip home--${model.status.id}`, model.status.label);
    head.append(el('h3', 'home-head__name', buildingName(house.type)), chip, el('span', 'home-note', `Case ${house.x} ; ${house.y}, ${inhabitants === 0 ? 'personne' : `${inhabitants} habitant${inhabitants > 1 ? 's' : ''}`}`));

    const about = el('section', 'home-section');
    about.append(el('h4', 'home-title', 'Où ils en sont'), pathView(model.path));
    if (model.alert) about.append(rich('home-alert', model.alert));
    const columns = el('div', 'home-columns');
    const column = (title, facts) => {
      const box = el('div');
      box.append(el('h5', 'home-subtitle', title), factList(facts));
      columns.append(box);
    };
    if (model.situation.length > 0) column('Leur logement', model.situation);
    if (model.wealth.length > 0) column('Leur argent', model.wealth);
    about.append(columns);
    if (model.wealthyNote) about.append(rich('home-note', model.wealthyNote));
    if (model.schedule.length > 0) about.append(scheduleView(model.schedule));
    if (model.story.length > 0) about.append(storyView(model));

    const choices = el('section', 'home-section');
    choices.append(el('h4', 'home-title', 'Décider'));
    if (model.promise) choices.append(promiseView(model.promise, house.type));
    else choices.append(el('p', 'home-note', model.closed));
    for (const group of [...new Set(model.ways.map((way) => way.group))]) {
      const ways = el('div', 'home-ways');
      ways.append(...model.ways.filter((way) => way.group === group).map((way) => wayView(way, act)));
      choices.append(el('h5', 'home-subtitle home-subtitle--way', group), ways);
    }
    for (const { id, label, note } of model.orders) {
      const line = el('div', 'home-order');
      if (note) line.append(el('p', 'home-note', note));
      line.append(actionButton(label, () => act(id)));
      choices.append(line);
    }
    root.replaceChildren(head, about, choices);
  };
  await draw();
  return root;
}
