import { FIRE_DAILY_GROWTH, FIRE_MAX, FIRE_NEIGHBOURS, FIRE_RISK_BAR, fireCauseOf } from '../../../../../shared/fire/FireCatalog.js';
import { hearthOf } from '../../../../../shared/equipment/EquipmentCatalog.js';
import { hearthIdOf } from '../../../../../shared/equipment/houseHearth.js';

/** From this share of the bar, a risk is to be watched, then is high. */
const WATCHED_FROM = 34;
const HIGH_FROM = 67;

const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;
/** A chance counted out of 10 000, in percent: 0,4 %. @param {number} points */
const percentOf = (points) => `${(points / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

/**
 * Who fights a fire today and whether they get the better of it, in a sentence.
 * @param {{ firefighters: number, neighbours: number, water: number, power: number }} blaze as the day wrote it (fires.rs)
 */
export function whoFightsIt({ firefighters, neighbours, water, power }) {
  if (power === 0) return `Personne ne peut l’éteindre : il faut des pompiers, ou de l’eau à moins de ${FIRE_NEIGHBOURS.water.at(-1).within} cases.`;
  const people = [
    ...(firefighters > 0 ? [plural(firefighters, 'pompier', 'pompiers')] : []),
    ...(neighbours > 0 ? [`${plural(neighbours, 'habitant qui a', 'habitants qui ont')} laissé ${neighbours > 1 ? 'leur' : 'son'} travail`] : []),
  ].join(' et ');
  const gains = power > FIRE_DAILY_GROWTH ? 'le feu recule' : power === FIRE_DAILY_GROWTH ? 'le feu ne gagne plus' : 'le feu gagne encore';
  return `${people} : ${gains}${neighbours > 0 && water < 100 ? ', car l’eau est loin' : ''}.`;
}

/** What a building on fire says on the map and in its circle of alert; null when it does not burn. @param {{ blaze?: object | null }} row @returns {string | null} */
export const fireMeaning = ({ blaze }) => (blaze ? `En feu (${blaze.strength} %). ${whoFightsIt(blaze)}` : null);

/**
 * The fire bar of a building, for the État tab: how strong it burns, or the risk that it catches fire, with what makes it.
 * @param {{ buildingRow: object | null }} vm
 * @returns {{ title: string, burning: boolean, percent: number, status: 'sound' | 'warning' | 'at-risk', text: string, causes: Array<{ emoji: string, label: string, value: string }> } | null} null for what cannot burn,
 *   and before the building's first day
 */
export function formatFireModel({ buildingRow: row }) {
  if (row?.blaze) {
    return { title: 'Incendie', burning: true, percent: Math.round((row.blaze.strength / FIRE_MAX) * 100), status: 'at-risk', text: whoFightsIt(row.blaze), causes: [] };
  }
  if (!row?.fireRisk) return null;
  const { monthly, causes } = row.fireRisk;
  const percent = Math.min(100, Math.round((monthly / FIRE_RISK_BAR) * 100));
  return {
    title: 'Risque d’incendie',
    burning: false,
    percent,
    status: percent < WATCHED_FROM ? 'sound' : percent < HIGH_FROM ? 'warning' : 'at-risk',
    text: `${percentOf(monthly)} de chances chaque mois`,
    causes: Object.entries(causes)
      .sort(([, a], [, b]) => b - a)
      .map(([id, points]) => {
        // A house's fire is named: changing it is what the household can do.
        const { emoji, label } = id === 'hearth' ? hearthOf(hearthIdOf(row)) : fireCauseOf(id);
        return { emoji, label, value: `${points > 0 ? '+' : '−'}${percentOf(Math.abs(points))}` };
      }),
  };
}
