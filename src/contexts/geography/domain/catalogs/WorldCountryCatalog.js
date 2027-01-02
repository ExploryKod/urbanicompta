/**
 * The countries of the world map. Which hexagons a country holds is drawn in `world/worldMapGrid.js`, by its `letter`; its colour is the presentation's (`worldMapTheme.js`).
 *
 * - `visited`: whether the player knows it. A country nobody has visited is shown without its name, and so are its cities.
 * - `wild` is the land nobody holds: the hamlets not yet open stand in it, and it becomes the player's as they open (`TerritoryPolicy.js`).
 *
 * A country is neither a friend nor an enemy here: that is its relation with the player, which begins with the first exchange.
 */

/** Who holds the hexagons of the player's open hamlets: not a country of this list, since its land is taken from the wild. */
export const PLAYER_TERRITORY = 'player';
export const WILD_COUNTRY = 'wild';

/** @type {ReadonlyArray<{ id: string, letter: string, name: string, visited: boolean }>} */
export const WORLD_COUNTRIES = Object.freeze([
  { id: WILD_COUNTRY, letter: 'W', name: 'Terres sauvages', visited: true },
  { id: 'olivea', letter: 'O', name: 'Terres d’Olivea', visited: true },
  { id: 'silvania', letter: 'S', name: 'Forêts de Silvania', visited: true },
  { id: 'piceta', letter: 'P', name: 'Monts de Piceta', visited: true },
  { id: 'carbonne', letter: 'C', name: 'Bassin de Carbonne', visited: true },
  { id: 'briga', letter: 'B', name: 'Val de Briga', visited: true },
  { id: 'frumenta', letter: 'F', name: 'Plaine de Frumenta', visited: true },
  { id: 'maris', letter: 'M', name: 'Île de Maris', visited: true },
  { id: 'sablia', letter: 'D', name: 'Désert de Sablia', visited: true },
  { id: 'ateli', letter: 'A', name: 'Île d’Ateli', visited: true },
  { id: 'vexlor', letter: 'V', name: 'Collines de Vexlor', visited: false },
  // No city yet: room for the ones to come
  { id: 'south-east', letter: 'U', name: 'Sables de l’Est', visited: false },
]);

/** @param {string} countryId */
export function getWorldCountry(countryId) {
  const country = WORLD_COUNTRIES.find(({ id }) => id === countryId);
  if (!country) throw new Error(`[world-map] no country "${countryId}" in WorldCountryCatalog`);
  return country;
}
