import { getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { houseLevelOf } from '../building-identity/houseLevel.js';
import { HOUSE_HEARTH, TENT_HEARTH, hearthOf } from './EquipmentCatalog.js';

/** Whether a dwelling is of canvas at its level (`canvasLevel`, buildingEconomy.js): a tent, or the founders' camp until it becomes a house. @param {{ type: string, level: number }} house */
export function isUnderCanvas(house) {
  const { canvasLevel } = getBuildingDefinition(house.type);
  if (!Number.isInteger(canvasLevel)) throw new Error(`[equipment] the catalog does not say up to which level "${house.type}" is of canvas (canvasLevel)`);
  return houseLevelOf(house) <= canvasLevel;
}

/** The fire a dwelling has, as the last day wrote it (`equipped.hearth`: the one an equipment that works gives), else its own. @param {{ type: string, level: number, equipped?: { hearth: string | null } | null }} house */
export const hearthIdOf = (house) => house.equipped?.hearth ?? (isUnderCanvas(house) ? TENT_HEARTH : HOUSE_HEARTH);

/** What its fire burns of the logs an open one asks for, in percent. */
export const woodPercentOf = (house) => hearthOf(hearthIdOf(house)).woodPercent;
