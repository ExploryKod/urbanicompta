import { buildingCatalog, getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { getQuantityConsumerEntries, getResourceRoles } from '../building-catalog/resourceRoleQueries.js';
import { TENT_LEVEL, houseLevelOf } from '../building-identity/houseLevel.js';
import { BUILDING_KIND_HOUSE, resolveBuildingKind } from '../building-identity/BuildingKind.js';
import { residentsCountOf } from '../population/residentsCount.js';

/**
 * When a neighbouring city starts to trade with ours (`openingRequirements`, TradeCatalog.js): merchants live here, a trade warehouse stands, and there is something to exchange with it,
 * a surplus it buys or a need it can meet. Played on both sides (`trade_opening.rs`).
 */

/** The dwelling of a social category. @param {string} group */
export const houseTypeOfGroup = (group) => Object.keys(buildingCatalog).find((type) => buildingCatalog[type].residentialGroup === group);

const isHouse = ({ type }) => resolveBuildingKind(type) === BUILDING_KIND_HOUSE;
const sumOf = (goods, units) => goods.reduce((sum, good) => sum + (units[good] ?? 0), 0);

/**
 * What the city holds, collected and needs: the ground every partner's opening is judged on.
 * @param {{ rows: ReadonlyArray<object>, collected: Record<string, number> }} city `rows`: the buildings that stand; `collected`: what the city's stores received of each good
 *   over the last closed months (`exchange.collectedMonths`)
 */
export function tradeGroundsOf({ rows, collected }) {
  const stored = {};
  const needs = new Map();
  /** What the workplaces that stand draw from a store: the good and the least one of them asks at once. */
  const inputs = {};
  for (const row of rows) {
    for (const { role, categories, inputs: drawn = [] } of getResourceRoles(row.type)) {
      if (role === 'hub') for (const good of new Set(categories)) stored[good] = (stored[good] ?? 0) + (row.stocks?.[good] ?? 0);
      if (!isHouse(row)) for (const { category, amount, from } of drawn) if (from.role === 'hub') inputs[category] = Math.min(inputs[category] ?? Infinity, amount);
    }
    if (!isHouse(row) || residentsCountOf(row) === 0) continue;
    // Under a tent people only eat; the comfort of a house (goods, heat, light) is a need of those who have one.
    for (const { categories, amount, mealByMeal } of getQuantityConsumerEntries(row.type)) {
      if (!mealByMeal && houseLevelOf(row) === TENT_LEVEL) continue;
      const need = needs.get(categories[0]) ?? { goods: [...categories], amount, people: 0 };
      need.people += residentsCountOf(row);
      needs.set(categories[0], need);
    }
  }
  return { rows, collected, stored, inputs, needs: [...needs.values()] };
}

/** The units of a good left once the inhabitants have had theirs for some months. */
const leftOf = ({ good, units, needs, months }) =>
  Math.min(units[good] ?? 0, ...needs.filter(({ goods }) => goods.includes(good)).map(({ goods, amount, people }) => sumOf(goods, units) - people * amount * months));

/** Whether the city has, or has had over the last year, more of a good than its people need. */
const hasSurplus = (good, { stored, collected, needs }, { lot, reserveMonths, collectedMonths }) =>
  leftOf({ good, units: stored, needs, months: reserveMonths }) >= lot || leftOf({ good, units: collected, needs, months: collectedMonths }) >= lot;

/** Whether the city lacks a good now: its people have less than they use up in `missingMonths`, or a workplace that stands does not find what it draws. */
const isMissing = (good, { stored, needs, inputs }, { missingMonths }) =>
  needs.some(({ goods, amount, people }) => goods.includes(good) && sumOf(goods, stored) < people * amount * missingMonths) || (stored[good] ?? 0) < (inputs[good] ?? 0);

/**
 * Where the opening of a partner stands: each condition, and the goods that could be exchanged now.
 * @param {{ cityId: string, wants: ReadonlyArray<object>, offers: ReadonlyArray<object>, openingRequirements: object }} entry
 * @param {ReturnType<typeof tradeGroundsOf>} grounds
 */
export function tradeOpeningOf(entry, grounds) {
  const { homes, building, exchange } = entry.openingRequirements;
  if (!homes || !building || !exchange) throw new Error(`[trade] ${entry.cityId} does not say what opens its trade (homes, building, exchange)`);
  const lived = grounds.rows.filter((row) => getBuildingDefinition(row.type)?.residentialGroup === homes.group && residentsCountOf(row) > 0).length;
  // A good no merchant deals in (no `merchantGood`) is never traded.
  const dealt = (lines) => lines.filter(({ merchantGood }) => merchantGood).map(({ good }) => good);
  const sells = dealt(entry.wants).filter((good) => hasSurplus(good, grounds, exchange));
  const buys = dealt(entry.offers).filter((good) => isMissing(good, grounds, exchange));
  const standing = grounds.rows.some(({ type }) => type === building);
  return {
    homes: { ...homes, houseType: houseTypeOfGroup(homes.group), lived, met: lived >= homes.count },
    building: { type: building, met: standing },
    exchange: { sells, buys, met: sells.length + buys.length > 0 },
    open: lived >= homes.count && standing && sells.length + buys.length > 0,
  };
}
