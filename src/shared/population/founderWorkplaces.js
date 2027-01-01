import { buildingCatalog, getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { amateursCanBuild } from '../construction-catalog/constructionSiteQueries.js';
import { FOUNDER_TRADES } from './FounderTradeCatalog.js';

/**
 * The workplaces a founder can hold a free post in, unpaid: those the founders know how to build and whose trade one of them has (FounderTradeCatalog.js). The others (the granary, the sawmill) wait for
 * the people of their trade. He is no part of the labour market, and keeps the post until a resident of the trade can take it.
 * The trade most needed first: in a same box, whoever is missing for a journey is missed at the last one.
 */
export const FOUNDER_WORKPLACES = Object.freeze(
  FOUNDER_TRADES.flatMap((trade) => Object.keys(buildingCatalog).filter((type) => getBuildingDefinition(type).employment?.requiredSkill === trade && amateursCanBuild(type))),
);
