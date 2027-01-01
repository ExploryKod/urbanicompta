import { DRINK_WORDS } from '../../../shared/population/MealCatalog.js';
import { turnsPerYear } from '../../../shared/time/TimeCalendar.js';
import { getDaysPerMonth } from '../../../config/events.js';
import { goodIcon, goodLabel, goodUnit } from './CatalogVocabulary.js';
import { CITY_NEEDS } from '../../../shared/population/CityNeedCatalog.js';
import { listQuantityConsumerNeeds } from '../../../shared/building-catalog/resourceRoleQueries.js';
import '../styles/city-levels.css';

/** @typedef {import('../../../contexts/supply/application/queries/DescribeGoodsFlows.js').NeedFlow} NeedFlow */

const COLUMNS = Object.freeze({ stock: 'Stock', made: 'Produit', asked: 'Besoin', used: 'Consommé' });
/** What each need is counted in: the food in meals, the others in the unit of their good. */
function unitOf(need) {
  const { mealByMeal, categories } = listQuantityConsumerNeeds().find(({ outcomeField }) => outcomeField === CITY_NEEDS[need].outcomeField);
  return mealByMeal ? 'repas' : goodUnit(categories[0], 2);
}

const figure = (amount) => (amount === null ? '–' : amount.toLocaleString('fr-FR', { maximumFractionDigits: amount < 10 ? 1 : 0 }));

/** @param {{ sign: string, label: string, flow: object, total: boolean }} line */
function rowOf({ sign, label, flow, total }) {
  const row = document.createElement('tr');
  if (total) row.className = 'goods-table__total';
  const name = document.createElement('th');
  name.scope = 'row';
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = sign;
  name.append(icon, ` ${label}`);
  row.append(name, ...Object.keys(COLUMNS).map((column) => {
    const cell = document.createElement('td');
    cell.textContent = figure(flow[column]);
    return cell;
  }));
  return row;
}

/** What a need has, got, asked for and used up: the need first, then each of its goods there is some of. @param {NeedFlow} flow @param {string} period what the figures cover */
export function goodsTable({ need, total, goods }, period) {
  const table = document.createElement('table');
  table.className = 'goods-table';
  const caption = table.createCaption();
  caption.textContent = `${period}, en ${unitOf(need)}`;
  const heads = table.createTHead().insertRow();
  heads.append(...['', ...Object.values(COLUMNS)].map((label) => {
    const head = document.createElement(label ? 'th' : 'td');
    if (label) head.scope = 'col';
    head.textContent = label;
    return head;
  }));
  // The water is told by how it is drunk, the rest by its good.
  const wordsOf = (kind) => (Object.hasOwn(DRINK_WORDS, kind) ? { sign: DRINK_WORDS[kind].emoji, label: DRINK_WORDS[kind].label } : { sign: goodIcon(kind), label: goodLabel(kind) });
  const body = table.createTBody();
  body.append(rowOf({ sign: goodIcon(need), label: goodLabel(need), flow: total, total: true }), ...goods.map(({ kind, ...flow }) => rowOf({ ...wordsOf(kind), flow, total: false })));
  return table;
}

/** "Depuis un an", or the days of a younger city. @param {number} days */
export function periodWords(days) {
  const year = turnsPerYear(getDaysPerMonth());
  return days > year - getDaysPerMonth() ? 'Depuis un an' : `Depuis ${days} jour${days >= 2 ? 's' : ''}`;
}
