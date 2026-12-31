/**
 * What a table or a figure says while the game has not lived long enough to give it: the city's statisticians are gathering the figures, and the month they will be there.
 * Three sizes, the same picture: a card where a table will be (`surveyHtml`, `surveyNode`), one line beside figures already there (`surveyLine`), a mark in the place of a single figure (`surveyMark`).
 *
 * Only for what TIME brings. A figure that waits for something the player does (a market, a rented house) says what it waits for instead: nobody is working on it.
 */
import '../styles/survey-note.css';
import { TimeManager } from '../../../shared/time/TimeManager.js';
import { html } from './safeHtml.js';

const TITLE = 'Nos statisticiens rassemblent les chiffres.';

/** @typedef {{ settledMonths: number, neededMonths: number }} Wait the months of accounts since the game began, and how many the figure needs */

const iconHtml = () => html`<img class="survey__icon" src="/icons/user-round-clock.svg" alt="" width="24" height="24">`;

/** The month a figure comes, and in how long. @param {Wait} wait */
function arrivalOf({ settledMonths, neededMonths }) {
  if (!Number.isInteger(settledMonths) || !Number.isInteger(neededMonths) || settledMonths >= neededMonths) {
    throw new Error(`[survey] a figure is waited for between 0 and the months it needs, got ${settledMonths} of ${neededMonths}`);
  }
  const { MONTHS } = TimeManager;
  const left = neededMonths - settledMonths;
  return { month: `en ${MONTHS[neededMonths % MONTHS.length].toLowerCase()}`, delay: left === 1 ? 'le mois prochain' : `dans ${left} mois` };
}

/**
 * @param {Wait & { note?: string }} params `note`: what the figures will say, or what to do meanwhile, in a sentence
 * @returns {import('./safeHtml.js').SafeHtml}
 */
export function surveyHtml({ settledMonths, neededMonths, note = '' }) {
  const { month, delay } = arrivalOf({ settledMonths, neededMonths });
  const steps = Array.from({ length: neededMonths }, (_, at) => html`<span class="survey__step${at < settledMonths ? ' survey__step--done' : ''}"></span>`);
  return html`<div class="survey">
    ${iconHtml()}
    <div class="survey__words">
      <p class="survey__title">${TITLE}</p>
      <p>Premiers résultats <strong>${month}</strong>, ${delay}.</p>
      ${neededMonths > 1 ? html`<div class="survey__steps" aria-hidden="true">${steps}</div>` : ''}
      ${note ? html`<p class="survey__note">${note}</p>` : ''}
    </div>
  </div>`;
}

/** @param {import('./safeHtml.js').SafeHtml} markup @returns {HTMLElement} */
function nodeOf(markup) {
  const box = document.createElement('div');
  box.innerHTML = html`${markup}`;
  return /** @type {HTMLElement} */ (box.firstElementChild);
}

/** The card, for a view built with the DOM. @param {Parameters<typeof surveyHtml>[0]} params @returns {HTMLElement} */
export const surveyNode = (params) => nodeOf(surveyHtml(params));

/** One line with the picture, for what completes figures already shown. @param {string} text @returns {HTMLElement} */
export const surveyLine = (text) => nodeOf(html`<p class="survey survey--line">${iconHtml()}<span>${text}</span></p>`);

/** In the place of a single figure: the picture and the month. @param {Wait} wait @returns {HTMLElement} */
export function surveyMark(wait) {
  const { month } = arrivalOf(wait);
  const mark = nodeOf(html`<span class="survey-mark">${iconHtml()}<span>${month}</span></span>`);
  mark.title = `${TITLE} Premiers résultats ${month}.`;
  return mark;
}
