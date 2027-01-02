/**
 * The fires of the city (docs/gameplay/FIRES.md). Any building that has walls or canvas may catch fire (those with a solidity bar): its risk is the sum of what makes it, told on its sheet. A fire is a bar from 0 to
 * `FIRE_MAX`: it grows every day, and whoever fights it takes some off. At nothing it is out, at the top the building is lost. The rule is the server's (fires.rs). Data only, first values to tune by playing.
 */
export const FIRE_MAX = 100;

/** How strong a fire is when somebody sees it, and where a smoke detector works. */
export const FIRE_SEEN_AT = 25;
export const FIRE_SEEN_AT_WITH_ALARM = 10;
/** What it gains in a day. */
export const FIRE_DAILY_GROWTH = 12;
/** What a day takes off the solidity of the building, in percent of the fire's strength. */
export const FIRE_DAMAGE_PERCENT = 10;
/** What is left of the solidity of a building nobody may demolish (the founders' house, the central bank) once it has burnt: it stands, in a poor state but not so poor that it would collapse (RISK_BELOW, SolidityCatalog.js). */
export const SOLIDITY_AFTER_FIRE = 20;
/** The chance that each of those inside dies when the building is lost, in percent, and where a smoke detector works. */
export const FIRE_CASUALTY_PERCENT = 20;
export const FIRE_CASUALTY_PERCENT_WITH_ALARM = 10;

/** The chance of a fire in a month, out of 10 000, whatever the building; a house adds its hearth's (HEARTHS, EquipmentCatalog.js). */
export const FIRE_RISK_BASE = 8;
/** What the trade of some workplaces adds: wood, ovens, coal. */
export const FIRE_RISK_BY_TYPE = Object.freeze({
  Lumberjack: 40, 'Lumberjack-Industry': 30, Sawmill: 50, 'Factory-Furniture': 40, 'Factory-Equipment': 30,
  'Factory-Plate': 40, 'Factory-Pot': 40, 'Factory-Amphora': 40, 'Factory-Oil': 40, 'Factory-Candle': 50,
  CoalPlant: 60, PetrolPlant: 70, NuclearPlant: 20,
});
/** What a building badly kept up adds (under WARNING_BELOW, SolidityCatalog.js). */
export const FIRE_RISK_WORN = 40;
/** What the risk is multiplied by, in percent: in a summer so dry that the ponds are empty, and once the firefighters of a working station go round. */
export const FIRE_DROUGHT_PERCENT = 200;
export const FIRE_INSPECTION_PERCENT = 60;
/** The risk that fills the bar of a sheet, out of 10 000. */
export const FIRE_RISK_BAR = 150;

/** A strong fire reaches the buildings around: from this strength, each of those within `range` tiles, with this chance a day. */
export const FIRE_SPREAD = Object.freeze({ fromStrength: 50, range: 3, dailyPercent: 10 });

/** The firefighters at work in the stations: what each takes off a fire in a day, how many go to one fire, and under how many the neighbours must help. The strongest fires are served first. */
export const FIREFIGHTERS = Object.freeze({ power: 12, perFire: 3, enough: 2 });
/**
 * The people around, when the firefighters are missing or too few: they leave what they were doing for the day, and keep their wage. `power`: what each takes off; `most`: how many a fire calls; `water`: what is left of it by
 * the distance of the nearest water (a pond, a river, a tank that works), in tiles. Beyond the last, nobody can do anything.
 */
export const FIRE_NEIGHBOURS = Object.freeze({
  power: 3,
  most: 8,
  water: Object.freeze([Object.freeze({ within: 6, percent: 100 }), Object.freeze({ within: 12, percent: 75 })]),
});
/** The types of the map's water, and of the buildings that give some. */
export const FIRE_WATER_TYPES = Object.freeze(['Water-Piece', 'WaterTank']);

/** What makes the risk of a building, as the player reads it: the ids of the day's `fireRisk.causes`; a `hearth` is named by the house's own fire. */
export const FIRE_CAUSES = Object.freeze({
  base: Object.freeze({ emoji: '🕯️', label: 'Bougies, cuisine, foudre' }),
  hearth: Object.freeze({ emoji: '🪵', label: 'Feu de la maison' }),
  trade: Object.freeze({ emoji: '⚙️', label: 'Métier dangereux' }),
  worn: Object.freeze({ emoji: '🏚️', label: 'Bâtiment mal entretenu' }),
  drought: Object.freeze({ emoji: '☀️', label: 'Sécheresse' }),
  inspection: Object.freeze({ emoji: '🚒', label: 'Rondes des pompiers' }),
});

/** @param {string} id */
export function fireCauseOf(id) {
  if (!Object.hasOwn(FIRE_CAUSES, id)) throw new Error(`[fire] "${id}" is no cause of FireCatalog.js`);
  return FIRE_CAUSES[id];
}
