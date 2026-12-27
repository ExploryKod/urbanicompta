import { EXPLORER_WORDS } from '../../../shared/population/ImmigrationCatalog.js';
import { explorerWords, inDays, originOf } from '../info/presenters/formats/houseMovesFormat.js';
import { buildingName } from './CatalogVocabulary.js';
import { getResidentialGroupTitle } from './ResidentialGroupLabels.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const many = (count, one, more) => `${count} ${count > 1 ? more : one}`;

/** Who is about to come. */
function movesOf({ bookings, applicants }, turn) {
  return [
    ...bookings.map((booking) => [originOf(booking).emoji, `${buildingName(booking.type)} : ${booking.count} habitants ${inDays(booking.due - turn)}, ${originOf(booking).words}`]),
    ...Object.entries(applicants).map(([group, groups]) => ['⏳', `${getResidentialGroupTitle(group)} : ${many(groups, 'groupe attend', 'groupes attendent')} une maison`]),
  ];
}

/** The explorers, house by house: where each stands, and those who wait for the other's return. */
function explorersOf({ explorersByHouse }, turn) {
  return explorersByHouse.flatMap((explorer) => {
    const { type, expedition, atHome } = explorer;
    const lines = [explorerWords(explorer, turn)];
    const others = expedition ? atHome : atHome - 1;
    if (others > 0) lines.push(`${many(others, 'autre attend', 'autres attendent')} son retour : un seul voyage à la fois par maison`);
    return lines.map((text) => [EXPLORER_WORDS.emoji, `${buildingName(type)}. ${text}`]);
  });
}

function listOf(moves) {
  const list = el('ul', 'house-moves city-levels__moves');
  list.append(...moves.map(([icon, text]) => {
    const line = el('li', '');
    const sign = el('span', '', icon);
    sign.setAttribute('aria-hidden', 'true');
    line.append(sign, el('span', '', text));
    return line;
  }));
  return list;
}

/** The explorers, at the bottom of the prestige's panel (cityLevelsHud.js). @param {Parameters<typeof arrivalsList>[0]} prestige @param {number} turn @returns {HTMLElement[]} */
export function explorersList(prestige, turn) {
  const lines = explorersOf(prestige, turn);
  return [
    el('p', 'city-levels__title city-levels__title--part', EXPLORER_WORDS.plural),
    lines.length > 0 ? listOf(lines) : el('p', 'level-gauges__goal', 'Aucun pour le moment.'),
  ];
}

/**
 * Who is about to come to the city, in the prestige's panel (cityLevelsHud.js).
 * @param {Awaited<ReturnType<import('../../../contexts/housing/application/queries/DescribePrestige.js').DescribePrestige['execute']>>} prestige
 * @param {number} turn
 * @returns {HTMLElement | null} null when nobody is
 */
export function arrivalsList(prestige, turn) {
  const moves = movesOf(prestige, turn);
  return moves.length === 0 ? null : listOf(moves);
}
