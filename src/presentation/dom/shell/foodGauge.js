import { CITY_MEAL_WORDS } from '../../../shared/population/MealCatalog.js';
import { namesOfBuildings } from './CatalogVocabulary.js';
import { helpButton } from './HelpButton.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const count = (value) => Math.floor(value).toLocaleString('fr-FR');
const many = (value, one, more) => `${count(value)} ${value >= 2 ? more : one}`;

/** What the bar means, in one sentence. */
function sentenceOf({ status, missing, toFeed, held, gathered, days }) {
  if (missing > 0) return `${many(Math.ceil(missing), 'habitant n’a pas mangé', 'habitants n’ont pas mangé')} hier.`;
  if (status === 'short') return `Il manque ${many(Math.ceil(toFeed - held - gathered), 'repas', 'repas')} pour demain.`;
  if (days === null) return 'La cueillette nourrit tout le monde, sans toucher aux réserves.';
  return `De quoi tenir ${many(days, 'jour', 'jours')}.`;
}

/** Why the bar of the gathering will not fill again, or not as fast; null when all goes well, or when there are no gatherers and the city does without. */
function gatheringTroubleOf({ gathering: { foragers, idle }, wild, status }) {
  if (foragers === 0) return status === 'short' || wild.meals > 0 ? 'Personne ne cueille ni ne chasse.' : null;
  if (idle === foragers) return 'À l’arrêt : plus rien à portée en cette saison.';
  return idle > 0 ? `${many(idle, 'chasseur-cueilleur ne trouve', 'chasseurs-cueilleurs ne trouvent')} plus rien.` : null;
}

/** A bar and what it says to who cannot see it. @param {string} label @param {ReadonlyArray<{ className: string, width: number }>} parts `width` in percent */
function barOf(label, parts) {
  const bar = el('div', 'food-gauge__bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', label);
  bar.append(...parts.map(({ className, width }) => {
    const part = el('span', className);
    part.style.width = `${width}%`;
    return part;
  }));
  return bar;
}

/**
 * How long what was gathered and hunted lasts, on the model of the bar above it: it empties as it is eaten and fills again when more is brought back.
 * @returns {HTMLElement | null} null when nobody gathers and nothing is left of it
 */
function wildGauge(food) {
  const { wild: { days, fullDays, meals }, gathering } = food;
  const trouble = gatheringTroubleOf(food);
  if (gathering.foragers === 0 && meals === 0) return trouble && el('p', 'food-gauge__gatherers', `${CITY_MEAL_WORDS.wild.emoji} ${trouble}`);
  const left = `${days.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${days >= 2 ? 'jours' : 'jour'}`;
  // A day or less is the day under way: nothing is set aside for tomorrow.
  const box = el('div', `food-gauge__wild${days > 1 ? '' : ' food-gauge__wild--tight'}`);
  const head = el('p', 'food-gauge__head');
  head.append(el('span', '', `${CITY_MEAL_WORDS.wild.emoji} Cueillette et chasse`), el('strong', 'food-gauge__ratio', left));
  box.append(head, barOf(`La cueillette et la chasse tiennent encore ${left}`, [{ className: 'food-gauge__held', width: Math.min(100, (100 * days) / fullDays) }]));
  if (trouble) box.append(el('p', 'food-gauge__gatherers', trouble));
  return box;
}

/**
 * The food there is now against the inhabitants to feed, as one wide bar: full when everyone eats tomorrow; the dark part is what is held, the light one what a day of gathering adds. Under it, how long the gathering lasts. Where the food is stands behind its "?".
 * @param {Awaited<ReturnType<import('../../../contexts/supply/application/queries/DescribeFoodAtHand.js').DescribeFoodAtHand['execute']>>} food
 * @returns {HTMLElement | null} null when there is nobody to feed
 */
export function foodGauge(food) {
  if (food.status === 'idle') return null;
  const { toFeed, held, gathered, inHouses, inMarkets, inHubs, atProducers, categories } = food;
  const box = el('section', `food-gauge food-gauge--${food.status}`);
  const head = el('p', 'food-gauge__head');
  const name = el('span', '', `${CITY_MEAL_WORDS.needed.emoji} Nourriture`);
  name.append(helpButton('city.food', { figures: {
    ...Object.fromEntries(Object.entries({ inHouses, inMarkets, inHubs, atProducers, gathered }).map(([place, meals]) => [place, Math.floor(meals)])),
    markets: namesOfBuildings('distributor', categories).join(' / '), hubs: namesOfBuildings('hub', categories).join(' / '),
  } }));
  head.append(name, el('strong', 'food-gauge__ratio', `${count(held + gathered)} repas / ${many(toFeed, 'habitant', 'habitants')}`));
  const share = (meals) => Math.min(100, (100 * meals) / toFeed);
  const bar = barOf(`${Math.floor(share(held + gathered))} % des repas de demain`, [
    { className: 'food-gauge__held', width: share(held) }, { className: 'food-gauge__gathered', width: share(held + gathered) - share(held) },
  ]);
  box.append(head, bar, el('p', 'food-gauge__sentence', sentenceOf(food)));
  const gatherers = wildGauge(food);
  if (gatherers) box.append(gatherers);
  return box;
}
