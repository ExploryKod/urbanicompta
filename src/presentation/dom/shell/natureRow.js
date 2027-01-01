import { wildFoodOf } from '../../../shared/resource-catalog/WildFoodCatalog.js';
import { MONTHS_PER_YEAR } from '../../../shared/time/TimeCalendar.js';
import { goodLabel, wildFoodCalendar } from './CatalogVocabulary.js';

const count = (value) => Math.round(value).toLocaleString('fr-FR');

/** From two years on, the months say nothing more. @param {number} months */
export const lastingWords =(months) => (months >= 2 * MONTHS_PER_YEAR ? `${count(Math.floor(months / MONTHS_PER_YEAR))} ans` : `${count(months)} mois`);

/**
 * What a row of the nature tab says besides its count: what the city takes of it in a year, how long the rest lasts, and what there was as the game began.
 * @param {{ kind: string, left: number, most: number, atStart: number | undefined, use: { industry: number, houses: number, monthsLeft: number | null } | undefined, season: string }} row
 *   `most`: what the pieces that stand can hold; `atStart`: undefined for what the ground holds, which is not counted
 * @returns {string[]} one sentence a line
 */
export function natureRowLines({ kind, left, most, atStart, use, season }) {
  const food = wildFoodOf(kind);
  const lines = [food ? `Sur la carte : ${count(left)}, et ${count(most)} en pleine saison.` : `Sur la carte : ${count(left)}.`];
  if (use) {
    const parts = [['industrie', use.industry], ['maisons', use.houses]].filter(([, units]) => units > 0).map(([who, units]) => `${who} ${count(units)}`);
    lines.push(`Besoin par an : ${count(use.industry + use.houses)} (${parts.join(', ')}).`);
    if (use.monthsLeft !== null) lines.push(`De quoi tenir ${lastingWords(use.monthsLeft)}.`);
  }
  if (atStart !== undefined) lines.push(`Au début de la partie : ${count(atStart)}.`);
  if (food) lines.push(food.gatheredIn.includes(season) ? 'De saison en ce moment.' : 'Hors saison en ce moment.', ...wildFoodCalendar(kind));
  return lines;
}

/** Under the mouse the row says more, and a press opens the same (explainOnClick.js). A wild food fades out of its season. @param {HTMLElement} row @param {Parameters<typeof natureRowLines>[0]} reading */
export function drawNatureRow(row, reading) {
  const { kind, season } = reading;
  const food = wildFoodOf(kind);
  row.classList.toggle('is-out-of-season', food !== null && !food.gatheredIn.includes(season));
  row.title = [goodLabel(kind), ...natureRowLines(reading)].join('\n');
  // The icon's own title would hide the row's
  row.querySelector('.pop-detail-emoji')?.removeAttribute('title');
}
