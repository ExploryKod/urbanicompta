/**
 * The circuits a good comes by to the shelf, as they are said to the player, the shortest first. Which one a unit came by is read from its lot (`circuitOf`, HubLotsPolicy.js), and is kept from the
 * market's purchase to the meal: the deliveries logged and what a house opened (`takenByCircuit`) both say it.
 *
 * `label` is null for the goods that went through a hub: the hub's own name in the catalog says it (`circuitLabel`, CatalogVocabulary.js).
 */
export const CIRCUITS = Object.freeze({
  direct: Object.freeze({ label: 'Circuit court' }),
  hub: Object.freeze({ label: null }),
  import: Object.freeze({ label: 'Importation' }),
  unknown: Object.freeze({ label: 'Origine inconnue' }),
});

/** @param {string} id @returns {{ label: string | null }} */
export function requireCircuit(id) {
  if (!Object.hasOwn(CIRCUITS, id)) throw new Error(`[circuits] "${id}" is no circuit a good comes by (${Object.keys(CIRCUITS).join(', ')})`);
  return CIRCUITS[id];
}
