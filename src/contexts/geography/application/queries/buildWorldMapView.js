import {
  WORLD_CITIES,
  WORLD_CITY_CONNECTIONS,
} from '../../domain/catalogs/WorldCityCatalog.js';
import { DEFAULT_HAMLET_SLUG, HAMLET_ACCESS } from '../../../../shared/hamlet-catalog/hamletCatalog.js';
import { WORLD_KINGDOM } from '../../domain/catalogs/WorldMapCatalog.js';
import { getWorldCityHexSite } from '../../domain/catalogs/WorldCityHexCatalog.js';
import { WORLD_COUNTRIES, getWorldCountry } from '../../domain/catalogs/WorldCountryCatalog.js';
import { natureAgainstCastle } from '../../domain/policies/HamletLandPolicy.js';
import { holderOf } from '../../domain/policies/TerritoryPolicy.js';
import { WORLD_COUNTRY_LABEL_HEXES, WORLD_MAP_TILES, countryOfCity } from '../../domain/world/worldMapDefinition.js';
import { getTradeCatalogEntry } from '../../../../shared/trade-catalog/TradeCatalog.js';
import { buildHamletsMapView } from './buildHamletsMapView.js';

/** What is read of a country nobody has visited, and of its cities. */
const UNVISITED = Object.freeze({ country: 'Pays inconnu', city: 'Ville inconnue', description: 'Personne de chez vous n’y est encore allé.' });

const NO_TRADE = Object.freeze({ sells: Object.freeze([]), wants: Object.freeze([]), bySea: false });

/** What a city sells and looks for, and whether its goods travel by sea; nothing for a city that does not trade. @param {string} cityId */
function tradeOf(cityId) {
  const entry = getTradeCatalogEntry(cityId);
  if (!entry) return NO_TRADE;
  return { sells: entry.offers.map(({ good }) => good), wants: entry.wants.map(({ good }) => good), bySea: entry.transport.mode === 'sea' };
}

/** @param {Parameters<typeof buildHamletsMapView>[0]} deps */
export async function buildWorldMapView(deps) {
  const hamletsView = await buildHamletsMapView(deps);

  /** The castle at the centre (the starting hamlet), and the hamlets around it. */
  const hamlets = hamletsView.hamlets
    .map((hamlet) => ({
      id: hamlet.id,
      name: hamlet.name,
      isCastle: hamlet.slug === DEFAULT_HAMLET_SLUG,
      access: hamlet.access,
      natureSeeded: hamlet.natureSeeded,
      canTravel: hamlet.canTravel,
      /** What its land gives, against the castle's. */
      nature: natureAgainstCastle(hamlet.slug),
      map: {
        hex: hamlet.map.hex,
        sprite: hamlet.map.sprite,
      },
    }));

  const cities = WORLD_CITIES.map((city) => {
    const site = getWorldCityHexSite(city.id);
    const country = getWorldCountry(countryOfCity(city.id));
    return {
      id: city.id,
      visited: country.visited,
      name: country.visited ? city.name : UNVISITED.city,
      description: country.visited ? city.description : UNVISITED.description,
      country: country.visited ? country.name : UNVISITED.country,
      countryId: country.id,
      ...(country.visited ? tradeOf(city.id) : NO_TRADE),
      map: { hex: { q: site.q, r: site.r }, sprite: site.sprite },
    };
  });

  const sites = hamlets.map(({ map, access }) => ({ ...map.hex, open: access !== HAMLET_ACCESS.locked }));

  return {
    kingdom: {
      id: WORLD_KINGDOM.id,
      activeHamletId: hamletsView.activeHamletId,
      unlockedHamlets: hamletsView.unlockedCount,
      totalHamlets: hamletsView.totalHamlets,
    },
    hamlets,
    cities,
    countries: WORLD_COUNTRIES.map((country) => ({
      id: country.id,
      name: country.visited ? country.name : UNVISITED.country,
      visited: country.visited,
      labelHex: WORLD_COUNTRY_LABEL_HEXES.get(country.id),
    })),
    /** Every hexagon of the world, and who holds it now (null: water). */
    tiles: WORLD_MAP_TILES.map((tile) => ({ q: tile.q, r: tile.r, terrain: tile.terrain, holder: holderOf(tile, sites) })),
    connections: WORLD_CITY_CONNECTIONS,
  };
}
