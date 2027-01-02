import { DEFAULT_HAMLET_SLUG } from '../../../../shared/hamlet-catalog/hamletCatalog.js';

/**
 * World map — the cities and their connections. Where each stands is in `WorldCityHexCatalog.js`, and the country it stands in is read from the grid: one not visited hides its cities' names.
 */

/** @type {ReadonlyArray<{ id: string, name: string, description: string }>} */
export const WORLD_CITIES = Object.freeze([
  {
    id: 'olivea',
    name: 'Olivea',
    description: 'Cité méditerranéenne proche.',
  },
  {
    id: 'silvania',
    name: 'Silvania',
    description: 'Région forestière lointaine.',
  },
  {
    id: 'maris',
    name: 'Maris',
    description: 'Port marchand, sur son île au milieu de la mer.',
  },
  {
    id: 'briga',
    name: 'Briga',
    description: 'Village isolé.',
  },
  {
    id: 'piceta',
    name: 'Piceta',
    description: "Cité minière lointaine, qui vend de l'uranium.",
  },
  {
    id: 'sablia',
    name: 'Sablia',
    description: 'Oasis marchande du sud, qui manque de grain.',
  },
  {
    id: 'carbonne',
    name: 'Carbonne',
    description: 'Cité de mineurs, riche en charbon.',
  },
  {
    id: 'frumenta',
    name: 'Frumenta',
    description: 'Plaine à blé lointaine, qui vend du grain.',
  },
  {
    id: 'ateli',
    name: 'Ateli',
    description: 'Cité-atelier lointaine, qui produit en grande série et à bas prix.',
  },
  {
    id: 'vexlor',
    name: 'Vexlor',
    description: 'Cité des collines de l’ouest.',
  },
]);

/**
 * Links between cities, and from the castle (a hamlet, by its slug) to them (diplomacy — visual layer).
 * @type {ReadonlyArray<{ from: string, to: string, kind: 'inter-city' | 'hostile' }>}
 */
export const WORLD_CITY_CONNECTIONS = Object.freeze([
  { from: DEFAULT_HAMLET_SLUG, to: 'olivea', kind: 'inter-city' },
  { from: DEFAULT_HAMLET_SLUG, to: 'silvania', kind: 'inter-city' },
  { from: DEFAULT_HAMLET_SLUG, to: 'maris', kind: 'inter-city' },
  { from: DEFAULT_HAMLET_SLUG, to: 'piceta', kind: 'inter-city' },
  { from: 'olivea', to: 'silvania', kind: 'inter-city' },
]);

/**
 * @param {string} cityId
 */
export function getWorldCityById(cityId) {
  return WORLD_CITIES.find((city) => city.id === cityId) ?? null;
}
