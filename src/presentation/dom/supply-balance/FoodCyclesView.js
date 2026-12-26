/**
 * The « Cycles » tab of the supply panel: what nature and the fields gave over the last seasons, what went wrong and why, and when each thing grows, is harvested and sells. One pill per season
 * and one per kind of field; the pill pressed opens its detail under them. The figures come from `supply.describeFoodCycles()`, every name from the catalogs.
 */
import { buildingName, firstHarvestLabel, goodAmount, goodIcon, goodLabel, namesOfBuildings, scheduleLabel, seasonName, wildFoodCalendar } from '../shell/CatalogVocabulary.js';
import { monthsToNextSale, monthsWithoutStock } from '../../../shared/resource-catalog/CropCalendarPolicy.js';
import { PORTIONS_PER_MEAL } from '../../../shared/population/MealCatalog.js';
import { WILD_FOODS } from '../../../shared/resource-catalog/WildFoodCatalog.js';
import { MONTHS, MONTHS_PER_YEAR, SEASON_EMOJI, SEASON_IDS, getTimeInfo } from '../../../shared/time/TimeCalendar.js';
import { bindStaticHelps } from '../shell/HelpButton.js';
import { html } from '../shell/safeHtml.js';

const plural = (count, one, many) => (count > 1 ? many : one);
const mealsOf = (portions) => `${(portions / PORTIONS_PER_MEAL).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} repas`;
const totalOf = (brought) => Object.values(brought).reduce((sum, portions) => sum + portions, 0);
const daysOf = (count) => `${count} jour${plural(count, '', 's')}`;

/** What went wrong with the gathering, in the player's words (`GATHERING_TROUBLES`, FoodSeasonPolicy.js): what happened and its cause. */
const TROUBLE_WORDS = Object.freeze({
  nobody: { emoji: '🚫', words: (days) => `Personne n’a chassé ni cueilli pendant ${daysOf(days)}.` },
  nothing: { emoji: '🍂', words: (days) => `Plus rien à prendre près des maisons pendant ${daysOf(days)} : la nature n’avait pas repoussé.` },
  short: { emoji: '👥', words: (days) => `Trop peu de chasseurs-cueilleurs pendant ${daysOf(days)} : tout le monde n’a pas mangé.` },
  sick: { emoji: '🤢', words: (days) => `Des malades au lit pendant ${daysOf(days)} : autant de bras en moins.` },
});

/** The kinds of month a strip shows, in the order of its legend. */
const MONTH_KINDS = Object.freeze({
  grow: { label: 'Pousse' },
  take: { label: 'Récolte' },
  sell: { label: 'Vente' },
  rest: { label: 'Repos' },
});

const seasonOfMonth = Array.from({ length: MONTHS_PER_YEAR }, (_, month) => SEASON_IDS[getTimeInfo(month, 1).seasonIndex]);
const emojiOfSeason = (season) => SEASON_EMOJI[seasonName(season)];

/** A year in twelve cells. @param {ReadonlyArray<keyof typeof MONTH_KINDS>} kinds from January @param {number} now the month now @param {string} label what a screen reader says of it */
function stripHtml(kinds, now, label) {
  return html`<div class="cycle-strip" role="img" aria-label="${label}">${kinds.map((kind, month) => html`<span class="cycle-month cycle-month--${kind}${month === now ? ' cycle-month--now' : ''}" title="${MONTHS[month]} : ${MONTH_KINDS[kind].label.toLowerCase()}">${MONTHS[month][0]}</span>`)}</div>`;
}

const legendHtml = (kinds) => html`<p class="cycle-legend">${kinds.map((kind) => html`<span><i class="cycle-month--${kind}" aria-hidden="true"></i>${MONTH_KINDS[kind].label}</span>`)}<span><i class="cycle-month--now" aria-hidden="true"></i>Maintenant</span></p>`;

/** One pill. `mark`: something went wrong; `none`: the player has none of it. */
function pillHtml({ group, id, emoji, name, detail, pressed, mark = false, none = false }) {
  return html`<button type="button" class="cycle-pill${none ? ' cycle-pill--none' : ''}" data-${group}="${id}" aria-pressed="${pressed}">
    <span class="cycle-pill__emoji" aria-hidden="true">${emoji}</span>
    <span class="cycle-pill__words"><strong>${name}</strong><small>${detail}</small></span>
    ${mark ? html`<span class="cycle-pill__mark" role="img" aria-label="Des problèmes">❗</span>` : ''}
  </button>`;
}

/** One line with its bar: what was brought, against the largest of the list. */
function barHtml({ emoji, name, amount, share, none = false }) {
  return html`<li class="cycle-bar${none ? ' cycle-bar--none' : ''}">
    <span class="cycle-bar__name"><span aria-hidden="true">${emoji}</span> ${name}</span>
    <span class="cycle-bar__track" aria-hidden="true"><span style="width:${Math.round(100 * share)}%"></span></span>
    <span class="cycle-bar__amount">${amount}</span>
  </li>`;
}

const notesHtml = (notes) => html`<ul class="cycle-notes">${notes.map(({ emoji, words }) => html`<li><span aria-hidden="true">${emoji}</span><span>${words}</span></li>`)}</ul>`;

/** What a season gave: every wild food that can be taken in it, and any other that was brought back. */
function seasonHtml({ season, days, brought, troubles, missing }) {
  const kinds = Object.keys(WILD_FOODS).filter((kind) => WILD_FOODS[kind].gatheredIn.includes(season) || brought[kind] > 0);
  const most = Math.max(1, ...Object.values(brought));
  const notes = Object.entries(TROUBLE_WORDS).filter(([trouble]) => troubles[trouble] > 0).map(([trouble, { emoji, words }]) => ({ emoji, words: words(troubles[trouble]) }));
  if (missing > 0) notes.push({ emoji: '🍽️', words: `En tout, ${mealsOf(missing * PORTIONS_PER_MEAL)} ont manqué.` });
  return html`<div class="cycle-detail">
    <p class="cycle-total"><strong>${mealsOf(totalOf(brought))}</strong> rapportés en ${daysOf(days)}</p>
    <ul class="cycle-bars">${kinds
      .sort((a, b) => (brought[b] ?? 0) - (brought[a] ?? 0))
      .map((kind) => barHtml({ emoji: goodIcon(kind), name: goodLabel(kind), amount: mealsOf(brought[kind] ?? 0), share: (brought[kind] ?? 0) / most, none: !(brought[kind] > 0) }))}</ul>
    ${notesHtml(notes.length > 0 ? notes : [{ emoji: '✅', words: 'Aucun problème.' }])}
  </div>`;
}

/** @param {Awaited<ReturnType<typeof import('../../../contexts/supply/application/queries/DescribeFoodCycles.js').DescribeFoodCycles.prototype.execute>>} cycles @param {number | null} chosen */
function gatheringHtml({ seasons, monthIndex }, chosen) {
  const open = seasons.find(({ seasonNumber }) => seasonNumber === chosen) ?? seasons[0];
  const wildKinds = Object.keys(WILD_FOODS);
  const nature = html`<h5>Le calendrier de la nature</h5>
    <div class="cycle-years">${wildKinds.map((kind) => {
    const { gatheredIn, growsIn } = WILD_FOODS[kind];
    const months = seasonOfMonth.map((season) => (gatheredIn.includes(season) ? 'take' : growsIn.includes(season) ? 'grow' : 'rest'));
    return html`<div class="cycle-year"><span class="cycle-year__name"><span aria-hidden="true">${goodIcon(kind)}</span> ${goodLabel(kind)}</span>${stripHtml(months, monthIndex, wildFoodCalendar(kind).join(' '))}</div>`;
  })}</div>${legendHtml(['grow', 'take', 'rest'])}`;
  const past = open
    ? html`<div class="cycle-pills" role="group" aria-label="Saisons">${[...seasons].reverse().map((season) => pillHtml({
      group: 'season',
      id: season.seasonNumber,
      emoji: emojiOfSeason(season.season),
      name: seasonName(season.season),
      detail: season.current ? `en cours · ${mealsOf(totalOf(season.brought))}` : mealsOf(totalOf(season.brought)),
      pressed: season === open,
      mark: Object.keys(season.troubles).length > 0,
    }))}</div>${seasonHtml(open)}`
    : html`<p class="cycle-empty">Rien encore : le premier jour n’est pas joué.</p>`;
  return html`<section class="cycle-part"><h4 data-help="supply.cycles">Chasse et cueillette </h4>${past}${nature}</section>`;
}

/** When a year is, from now. */
const yearWords = (year, now) => (year === now ? 'Cette année' : year === now - 1 ? 'L’an dernier' : `Il y a ${now - year} ans`);

/** Why a harvest gave what it gave: the hands it lacked, the weather of the year. */
function causesOfHarvest({ gave, days, full, climate }) {
  if (gave === 0) return [{ emoji: '🚫', words: 'Personne pour récolter : tout a été perdu.' }];
  const hands = Math.round((100 * days) / full);
  const weather = Math.round(100 * climate);
  return [
    ...(hands < 100 ? [{ emoji: '👥', words: `${hands} % des bras nécessaires : le reste a pourri sur pied.` }] : []),
    ...(weather !== 100 ? [{ emoji: weather > 100 ? '☀️' : '🌧️', words: `${weather > 100 ? 'Une année généreuse' : 'Une mauvaise année'} : ${weather} % d’une récolte ordinaire.` }] : []),
  ];
}

/** A crop that goes bad before the next purchase is gone from its store for some months: part of the game, and the player is told. */
function conservationOf({ good, calendar }) {
  const { harvest, sale, keepsMonths, keepsInStoreMonths } = calendar;
  if (!keepsMonths) return [];
  const store = namesOfBuildings('hub', [good]).join(' / ');
  const gap = monthsWithoutStock({ keepsInStoreMonths, monthsToNextSale: monthsToNextSale({ harvest, sale }) });
  return [
    { emoji: '📦', words: `Se garde ${keepsMonths} mois au champ, ${keepsInStoreMonths} mois en « ${store} ».` },
    ...(gap > 0 ? [{ emoji: '⏳', words: `Il n’en reste plus pendant ${gap} mois avant la vente suivante.` }] : []),
  ];
}

function fieldHtml(field, { monthIndex, year }) {
  const { type, good, count, harvestMonth, saleMonth, perField, harvests, firstHarvestYear, calendar } = field;
  const months = MONTHS.map((_, month) => (month === harvestMonth ? 'take' : month === saleMonth ? 'sell' : 'grow'));
  const first = firstHarvestYear === null || firstHarvestYear <= year ? 'cette année' : 'l’an prochain';
  const given = harvests.length > 0
    ? html`${harvests.map((harvest) => html`<ul class="cycle-bars">${barHtml({ emoji: goodIcon(good), name: yearWords(harvest.year, year), amount: goodAmount(good, harvest.gave), share: Math.min(1, harvest.gave / (harvest.count * perField)) })}</ul>${notesHtml(causesOfHarvest(harvest))}`)}`
    : html`<p class="cycle-empty">${count === 0 ? firstHarvestLabel(type, monthIndex) : `Pas encore de récolte. La première viendra en ${MONTHS[harvestMonth].toLowerCase()}, ${first}.`}</p>`;
  return html`<div class="cycle-detail">
    <p class="cycle-total"><strong>${buildingName(type)}</strong> ${count === 0 ? 'vous n’en avez pas encore' : `${count} champ${plural(count, '', 's')}`}</p>
    ${stripHtml(months, monthIndex, `Récolte : ${scheduleLabel(calendar.harvest)}. Vente : ${scheduleLabel(calendar.sale)}.`)}
    ${legendHtml(['grow', 'take', 'sell'])}
    ${given}
    ${notesHtml(conservationOf(field))}
  </div>`;
}

function fieldsHtml(cycles, chosen) {
  const { fields } = cycles;
  const open = fields.find(({ type }) => type === chosen) ?? fields.find(({ count }) => count > 0) ?? fields[0];
  return html`<section class="cycle-part"><h4>Champs</h4>
    <div class="cycle-pills" role="group" aria-label="Champs">${fields.map((field) => pillHtml({
    group: 'field',
    id: field.type,
    emoji: goodIcon(field.good),
    name: goodLabel(field.good),
    detail: field.count === 0 ? 'aucun champ' : `${field.count} champ${plural(field.count, '', 's')}`,
    pressed: field === open,
    mark: field.harvests.length > 0 && field.harvests[0].days < field.harvests[0].full,
    none: field.count === 0,
  }))}</div>
    ${fieldHtml(open, cycles)}
  </section>`;
}

/**
 * Draws the tab, and draws it again on each pill pressed.
 * @param {HTMLElement} container
 * @param {object} cycles `supply.describeFoodCycles()`
 */
export function drawFoodCycles(container, cycles) {
  const chosen = { season: null, field: null };
  const draw = () => { container.innerHTML = html`${gatheringHtml(cycles, chosen.season)}${fieldsHtml(cycles, chosen.field)}`; bindStaticHelps(container); };
  container.onclick = ({ target }) => {
    const pill = target.closest('.cycle-pill');
    if (!pill) return;
    const { season, field } = pill.dataset;
    if (season) chosen.season = Number(season);
    if (field) chosen.field = field;
    draw();
    // The pill pressed is a new element: the keyboard stays on it
    container.querySelector(season ? `[data-season="${season}"]` : `[data-field="${field}"]`).focus();
  };
  draw();
}
