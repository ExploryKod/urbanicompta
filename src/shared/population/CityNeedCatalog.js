/**
 * The needs of the city the player reads first, in the order of their bars (needGauges.js). A key is the good or the family of goods that names it (ResourceCategoryCatalog.js);
 * `outcomeField`: the need of the houses it stands for, by the field where they keep what they got of it (buildingEconomy.js).
 * Lodging is not one of them: nobody lives without a roof in the game, so its bar would always be full.
 */
export const CITY_NEEDS = Object.freeze({
  food: Object.freeze({ outcomeField: 'lastConsumption' }),
  water: Object.freeze({ outcomeField: 'lastWaterConsumption' }),
  heat: Object.freeze({ outcomeField: 'lastHeatConsumption' }),
});

/** Under this many days ahead a reserve is short, unless what comes in every day is enough. */
export const RESERVE_SAFE_DAYS = 3;
