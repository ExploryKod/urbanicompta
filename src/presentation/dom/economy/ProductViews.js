/**
 * The three views of the Production tab of the economy panel: the figures of today, the product per inhabitant date after date, and beside that of the other cities.
 * The player's other hamlets are among them, at this one's date.
 * The two graphs are one (productChart.js) over the same table: nominal and in purchasing power parity. What is drawn is read from the journal (ProductHistoryPolicy.js) and, for the
 * other cities, from the catalog (`cityProductOf`).
 */
import '../styles/product-views.css';
import { getWorldCityById } from '../../../composition/worldCityCatalog.js';
import { formatYearlyRate } from '../../../contexts/accounting/presentation/formatMoney.js';
import { TimeManager } from '../../../shared/time/TimeManager.js';
import { TRADE_CATALOG, cityProductOf, developmentOf } from '../../../shared/trade-catalog/TradeCatalog.js';
import { unresolvedTerm } from '../shell/CatalogVocabulary.js';
import { bindStaticHelps, helpSlotHtml } from '../shell/HelpButton.js';
import { drawOnceRead } from '../shell/panelState.js';
import { html } from '../shell/safeHtml.js';
import { surveyHtml } from '../shell/surveyNote.js';
import { tableHtml } from './ecoTable.js';

const VIEWS = Object.freeze([
  Object.freeze({ id: 'figures', label: 'Chiffres' }),
  Object.freeze({ id: 'history', label: 'Évolution' }),
  Object.freeze({ id: 'cities', label: 'Entre villes' }),
]);

/** The months between two dates of the graph. */
const STEPS = Object.freeze([
  Object.freeze({ months: 3, label: '3 mois' }),
  Object.freeze({ months: 6, label: '6 mois' }),
  Object.freeze({ months: 12, label: '1 an' }),
]);

/** What a pair of bars needs to be read with its figures, in px, and the most dates shown. */
const PAIR_WIDTH = 84;
const MOST_DATES = 8;

/** What the player last looked at, kept while the page is open. */
const shown = { view: 'figures', step: STEPS[0].months };

// `|| 0` turns a rounded -0 into 0.
const euros = (value) => `${(Math.round(value) || 0).toLocaleString('fr-FR')} €`.replace('-', '−');
const cell = (value) => (value === null ? '—' : euros(value));

/**
 * The dates of the graph: the last month settled, then back by `step` months, as many as there is room for.
 * @param {Array<{ key: number }>} points the oldest first @param {{ step: number, most: number }} room
 */
export function datesEvery(points, { step, most }) {
  const last = points.at(-1);
  return points.filter(({ key }) => (last.key - key) % step === 0).slice(-most);
}

/**
 * The cities side by side, the richest first in purchasing power parity; the player's is one of them, and so are his other hamlets, real cities at the same date.
 * @param {{ gdp: number | null, gdpPpp: number | null }} own what the player's city makes per inhabitant
 * @param {{ policyRate: number | null, hamlets: Array<{ name: string, turn: number, point: { nominal: number | null, ppp: number | null, policyRate: number } | null }> }} others `getOtherHamletsProduct`
 * @returns {Array<{ label: string, hint: string, nominal: number | null, ppp: number | null, own: boolean }>}
 */
export function citiesRanked(own, others) {
  const hintOf = ({ turn, point }) => {
    if (!point) return `Votre hameau, au ${TimeManager.formatTime(turn, { abbreviated: false })} : pas de chiffre à votre date`;
    const otherRate = point.policyRate !== others.policyRate ? ` ; taux directeur vécu : ${formatYearlyRate(point.policyRate)}` : '';
    return `Votre hameau, à la même date${otherRate}`;
  };
  return [
    { label: 'Votre ville', hint: '', nominal: own.gdp, ppp: own.gdpPpp, own: true },
    ...others.hamlets.map((hamlet) => ({ label: hamlet.name, hint: hintOf(hamlet), nominal: hamlet.point?.nominal ?? null, ppp: hamlet.point?.ppp ?? null, own: false })),
    ...TRADE_CATALOG.map((entry) => ({ label: getWorldCityById(entry.cityId)?.name ?? unresolvedTerm('city name', entry.cityId), hint: developmentOf(entry).label, ...cityProductOf(entry), own: false })),
  ].sort((a, b) => (b.ppp ?? -Infinity) - (a.ppp ?? -Infinity));
}

/** @param {{ name: string, items: ReadonlyArray<{ value: string | number, label: string }>, chosen: string | number, label: string }} choice */
const choicesHtml = ({ name, items, chosen, label }) => html`<div class="product-choices" role="group" aria-label="${label}">
  ${items.map((item) => html`<button type="button" class="product-choice" data-${name}="${item.value}" aria-pressed="${String(item.value === chosen)}">${item.label}</button>`)}
</div>`;

/** The graph's title, its legend and its box; the table under it says the same figures. @param {{ title: string, help: string, alt: string }} words */
const graphHtml = ({ title, help, alt }) => html`<section class="eco-card">
  <h5>${title}${helpSlotHtml(help)}</h5>
  <p class="product-legend"><span class="product-legend__nominal">PIB/hab. nominal</span><span class="product-legend__ppp">PIB/hab. en PPA</span></p>
  <div class="product-chart"><canvas role="img" aria-label="${alt}"></canvas></div>
</section>`;

/** @param {HTMLElement} box @param {object[]} rows @param {boolean} upright */
async function drawGraph(box, rows, upright) {
  const canvas = box.querySelector('.product-chart canvas');
  const { drawProductChart } = await import('./productChart.js');
  // Another view was drawn meanwhile.
  if (!canvas.isConnected) return;
  drawProductChart(canvas, { rows, upright, format: euros });
}

/** @param {HTMLElement} box @param {() => Promise<object>} readHistory */
async function drawHistory(box, readHistory) {
  const { points, settledMonths, neededMonths } = await readHistory();
  if (points.length === 0) {
    const wait = settledMonths < neededMonths
      ? surveyHtml({ settledMonths, neededMonths })
      : html`<p class="eco-note">Nos statisticiens relèvent les habitants et les prix à la fin de chaque mois : la première date arrive le mois prochain.</p>`;
    box.innerHTML = html`${wait}`;
    return;
  }
  const draw = () => {
    const dates = datesEvery(points, { step: shown.step, most: Math.min(MOST_DATES, Math.max(3, Math.floor(box.clientWidth / PAIR_WIDTH))) });
    const month = ({ monthIndex }) => TimeManager.MONTHS[monthIndex].toLowerCase();
    const early = dates.some(({ months }) => months < TimeManager.MONTHS.length);
    const step = STEPS.find(({ months }) => months === shown.step);
    box.innerHTML = html`${choicesHtml({ name: 'step', items: STEPS.map(({ months, label }) => ({ value: months, label })), chosen: shown.step, label: 'Temps entre deux dates' })}
      ${graphHtml({ title: 'PIB par habitant, au fil du temps', help: 'economy.productHistory', alt: `PIB par habitant à ${step.label} d’écart, nominal et en parité de pouvoir d’achat ; les chiffres sont dans le tableau` })}
      ${tableHtml({
        caption: 'Les mêmes chiffres',
        heads: ['Fin du mois', 'Nominal', 'En PPA'],
        rows: [...dates].reverse().map((date) => ({ cells: [`${month(date)}, an ${date.year + 1}`, cell(date.nominal), cell(date.ppp)] })),
        note: [
          dates.length === 1 ? `La date suivante, à ${step.label} de celle-ci, viendra s’y ajouter.` : '',
          early ? 'La première année, les mois écoulés sont ramenés à une année.' : '',
          dates.some(({ ppp }) => ppp === null) ? '« — » : aucun marché ne vendait, ou personne n’habitait la ville.' : '',
        ].filter(Boolean).join(' '),
      })}`;
    box.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => {
      shown.step = Number(button.dataset.step);
      draw();
      box.querySelector(`[data-step="${shown.step}"]`).focus();
    }));
    bindStaticHelps(box);
    drawGraph(box, dates.map((date) => ({ label: [month(date), `an ${date.year + 1}`], nominal: date.nominal, ppp: date.ppp })), true).catch(reportGraph);
  };
  draw();
}

/** @param {HTMLElement} box @param {{ perInhabitant: { gdp: number | null, gdpPpp: number | null } }} economy @param {() => Promise<object>} readHamlets */
async function drawCities(box, { perInhabitant }, readHamlets) {
  const cities = citiesRanked(perInhabitant, await readHamlets());
  const upright = box.clientWidth >= cities.length * PAIR_WIDTH;
  const rank = cities.findIndex(({ own }) => own) + 1;
  const missing = perInhabitant.gdp === null ? 'Votre ville attend ses premiers habitants.' : 'Votre ville n’a pas de PIB en PPA : il attend un marché, pour comparer les prix.';
  box.innerHTML = html`${graphHtml({ title: 'PIB par habitant, ville par ville', help: 'economy.productCities', alt: 'PIB par habitant de chaque ville, nominal et en parité de pouvoir d’achat ; les chiffres sont dans le tableau' })}
    ${tableHtml({
      caption: 'Les mêmes chiffres',
      heads: ['Ville', 'Nominal', 'En PPA'],
      rows: cities.map(({ label, hint, nominal, ppp, own }) => ({ cells: [label, cell(nominal), cell(ppp)], hint, strong: own })),
      note: perInhabitant.gdpPpp === null ? missing : `Votre ville est ${rank === 1 ? 'la 1re' : `${rank}e`} sur ${cities.length}, en PPA.`,
    })}`;
  box.querySelector('.product-chart').classList.toggle('product-chart--lines', !upright);
  bindStaticHelps(box);
  drawGraph(box, cities, upright).catch(reportGraph);
}

const reportGraph = (error) => console.error('[economy] the graph of the product could not be drawn:', error);

/**
 * Draws the tab in its container, on the view the player last chose. The tab must be on show: the graphs take their width from it.
 * @param {HTMLElement} container
 * @param {{ economy: object, figures: import('../shell/safeHtml.js').SafeHtml, readHistory: () => Promise<object>, readHamlets: () => Promise<object> }} params `economy`: a ready `describeEconomy`; `figures`: the tables of today
 */
export function renderProductViews(container, { economy, figures, readHistory, readHamlets }) {
  container.innerHTML = html`${choicesHtml({ name: 'view', items: VIEWS.map(({ id, label }) => ({ value: id, label })), chosen: shown.view, label: 'Présentation du PIB' })}<div class="product-view"></div>`;
  const box = container.querySelector('.product-view');
  container.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => {
    shown.view = button.dataset.view;
    renderProductViews(container, { economy, figures, readHistory, readHamlets });
    container.querySelector(`[data-view="${shown.view}"]`).focus();
  }));
  if (shown.view === 'history') {
    drawOnceRead(box, () => drawHistory(box, readHistory)).catch((error) => console.error('[economy] the product\'s history could not be shown:', error));
    return;
  }
  if (shown.view === 'cities') {
    drawOnceRead(box, () => drawCities(box, economy, readHamlets)).catch((error) => console.error('[economy] the cities could not be compared:', error));
    return;
  }
  box.innerHTML = html`${figures}`;
  bindStaticHelps(box);
}
