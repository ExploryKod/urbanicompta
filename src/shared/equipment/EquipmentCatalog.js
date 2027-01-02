/**
 * What a household equips its house with (docs/gameplay/HOUSE_EQUIPMENT.md): bought one by one from the workshop that makes them (`soldToOrder`, buildingEconomy.js), when the player says so. It stays
 * in the house when the household leaves. A tent takes none. Data only: the goods themselves (name, icon, price) are in ResourceCategoryCatalog.js, the rule is the server's (equipment.rs).
 *
 * - `needs`: what it runs on, besides the walls: `water`, a tank's filtered water; `energy`, a plant's. Without it, it does nothing that day;
 * - `hearth`: the fire it makes of the house's own (HEARTHS);
 * - `illnessPercent`: what is left of the chance to catch each illness; `sickDaysPercent` and `deathPercent`: of its days, and of the chance to die of it;
 * - `contagionPercent`: what is left of what the sick around take from the health;
 * - `mindPoints`: points of mental health; `gatheredLifeFactor`: how many times longer what was gathered keeps; `varietyMonths`: the months over which the kinds of food eaten are counted;
 * - `alarm`: a fire is seen sooner, and kills less (FireCatalog.js);
 * - `gives`: what the player reads of it.
 * First values, to tune by playing.
 */
export const EQUIPMENT = Object.freeze({
  stove: Object.freeze({ needs: [], hearth: 'stove', gives: 'Chauffe bien mieux qu’une cheminée, avec moitié moins de bois' }),
  washstand: Object.freeze({ needs: [], illnessPercent: Object.freeze({ dysentery: 70, cold: 85 }), gives: 'Moins de dysenterie et de rhumes' }),
  medicineCabinet: Object.freeze({ needs: [], sickDaysPercent: 67, deathPercent: 50, gives: 'Maladies plus courtes, et deux fois moins mortelles' }),
  larder: Object.freeze({ needs: [], gatheredLifeFactor: 2, gives: 'La cueillette se garde deux fois plus longtemps' }),
  bed: Object.freeze({ needs: [], sickDaysPercent: 80, mindPoints: 3, gives: 'Meilleur moral, et guérison plus rapide' }),
  smokeDetector: Object.freeze({ needs: [], alarm: true, gives: 'Le feu est vu plus tôt, et tue deux fois moins' }),
  shower: Object.freeze({ needs: ['water'], contagionPercent: 50, gives: 'Deux fois moins de contagion entre voisins' }),
  washingMachine: Object.freeze({ needs: ['water', 'energy'], contagionPercent: 75, mindPoints: 3, gives: 'Moins de contagion, et du temps libre' }),
  fridge: Object.freeze({ needs: ['energy'], gatheredLifeFactor: 3, varietyMonths: 2, gives: 'La nourriture se garde, les repas sont plus variés' }),
  television: Object.freeze({ needs: ['energy'], mindPoints: 4, gives: 'Meilleur moral' }),
  heater: Object.freeze({ needs: ['energy'], hearth: 'heater', gives: 'Chauffe la maison sans une bûche' }),
});

/** What an equipment runs on, as the player reads it. */
export const EQUIPMENT_NEEDS = Object.freeze({
  water: Object.freeze({ good: 'water', label: 'l’eau de la citerne', missing: 'sans eau de la citerne' }),
  energy: Object.freeze({ good: 'energy', label: 'l’énergie', missing: 'sans énergie' }),
});

/**
 * The fires a dwelling is heated by, the least good first: the tent's own is outside, a real house's is its fireplace, the others are bought.
 * - `woodPercent`: what it burns of the logs an open fire asks for (`CITIZEN_HEAT_BY_SEASON`, buildingEconomy.js); none for the electric one;
 * - `illnesses`: what may be caught in the cold season though the fire burns, in percent a month, the gravest first. Without enough fire, the days in the cold count instead (COLD_RISKS, OutbreakCatalog.js);
 * - `fireRisk`: the chance it sets the house on fire in a month, out of 10 000.
 */
const risk = (illness, monthlyChancePercent) => Object.freeze({ illness, monthlyChancePercent });
export const HEARTHS = Object.freeze({
  open: Object.freeze({ emoji: '🏕️', label: 'Feu devant la tente', woodPercent: 100, illnesses: [risk('pneumonia', 5), risk('cold', 25)], fireRisk: 40 }),
  fireplace: Object.freeze({ emoji: '🧱', label: 'Cheminée', woodPercent: 75, illnesses: [risk('pneumonia', 1), risk('cold', 8)], fireRisk: 25 }),
  stove: Object.freeze({ emoji: '🔥', label: 'Poêle', woodPercent: 40, illnesses: [risk('cold', 3)], fireRisk: 12 }),
  heater: Object.freeze({ emoji: '♨️', label: 'Radiateur électrique', woodPercent: 0, illnesses: [risk('cold', 2)], fireRisk: 5 }),
});

/** The fire a dwelling has by itself, under canvas or between walls (houseHearth.js says which it is). */
export const TENT_HEARTH = 'open';
export const HOUSE_HEARTH = 'fireplace';

/**
 * The euros a household keeps for each of its people when it buys an equipment, or wood for the winter: about a month of needs (START_WAGE_BASE, LabourMarketCatalog.js, says how it was worked out).
 */
export const KEPT_PER_PERSON = 6;

/** @param {string} id */
export function equipmentOf(id) {
  if (!Object.hasOwn(EQUIPMENT, id)) throw new Error(`[equipment] "${id}" is no equipment of EquipmentCatalog.js`);
  return EQUIPMENT[id];
}

/** @param {string} id */
export function hearthOf(id) {
  if (!Object.hasOwn(HEARTHS, id)) throw new Error(`[equipment] "${id}" is no fire of EquipmentCatalog.js`);
  return HEARTHS[id];
}

/** What an order waits for: `sent` until the server has read it, then the reasons of equipment.rs, as the player reads them. */
export const EQUIPMENT_ORDER_STATES = Object.freeze({
  sent: 'livré dès demain si l’atelier en a',
  no_road: 'la maison n’a pas de route',
  no_workshop: 'aucun atelier ne travaille',
  no_stock: 'l’atelier doit encore le fabriquer',
  no_money: 'la maison n’a plus assez d’argent',
});

/** @param {string} state */
export function orderStateOf(state) {
  if (!Object.hasOwn(EQUIPMENT_ORDER_STATES, state)) throw new Error(`[equipment] an order cannot be "${state}" (EQUIPMENT_ORDER_STATES)`);
  return EQUIPMENT_ORDER_STATES[state];
}
