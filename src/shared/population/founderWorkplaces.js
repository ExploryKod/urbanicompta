import { buildingCatalog, getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { amateursCanBuild } from '../construction-catalog/constructionSiteQueries.js';

/**
 * The workplaces a founder can hold a free post in, unpaid: those the founders know how to build, which are those the people of a tent work in. Their trades stay those of the houses' social categories
 * (a skill belongs to one category): a founder is no part of the labour market, he keeps the post until a resident of the trade can take it.
 */
export const FOUNDER_WORKPLACES = Object.freeze(Object.keys(buildingCatalog).filter((type) => amateursCanBuild(type) && getBuildingDefinition(type).employment?.requiredSkill));
