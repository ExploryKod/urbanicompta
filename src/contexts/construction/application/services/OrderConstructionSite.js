import { DEFAULT_SITE_PRIORITY, SITE_KINDS } from '../../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { amateursCanBuild, kindOfSite, siteQuoteOf } from '../../../../shared/construction-catalog/constructionSiteQueries.js';
import { cityCostLeft, stampSite } from '../../domain/policies/SiteWorkPolicy.js';

/**
 * A building that takes time to build is ordered: its ground is kept, and the builders come from the next day on. Nothing is paid that day: the construction company bills its work as
 * it goes. The city must hold what is still to be billed on its sites, this one included; a building somebody puts up for nothing asks for no money.
 */
export class OrderConstructionSite {
  /**
   * @param {object} deps
   * @param {import('../ports/ConstructionSiteRepository.js').ConstructionSiteRepository} deps.sites
   * @param {() => Promise<number>} deps.cityCash centimes
   * @param {() => Promise<(site: object) => boolean>} deps.readBilling tells the sites a company works on and bills, as things stand
   * @param {() => number} deps.daysPerMonth
   * @param {() => string} deps.activeHamletId
   */
  constructor(deps) {
    this.deps = deps;
  }

  /** @returns {Promise<{ ordered: boolean, quote: number }>} not ordered when the city does not have the money; `quote`: what the building costs, in euros */
  async execute({ city, instanceId, buildingType, x, y, width, height, rotationStep, price, turn }) {
    const { sites, cityCash, readBilling, daysPerMonth, activeHamletId } = this.deps;
    const kind = kindOfSite({ type: buildingType, replaces: null });
    const open = await sites.list();
    const amateurs = amateursCanBuild(buildingType);
    /** @type {import('../../domain/policies/SiteWorkPolicy.js').ConstructionSite} */
    const site = {
      id: instanceId, hamletId: activeHamletId(), type: buildingType, x, y, rotationStep, width, height, price,
      // What the founders can build is free as long as somebody builds for nothing (companyMayWork)
      amateurs, withCompany: !amateurs,
      replaces: null, payer: null, subsidyPercent: 0,
      quote: siteQuoteOf(kind, { tiles: width * height, price, daysPerMonth: daysPerMonth() }),
      orderedTurn: turn, workedTurn: turn, priority: DEFAULT_SITE_PRIORITY, goods: {}, workDone: 0, effort: 0, companyWork: 0, builders: 0, crews: {}, trips: [], waiting: null,
      // What the stage in progress has gained (sites.rs)
      ...(SITE_KINDS[kind].bringsDown ? { stageGain: 0 } : {}),
    };
    const isBilled = await readBilling();
    if (isBilled(site)) {
      const toBill = [...open.filter(isBilled), site].reduce((sum, one) => sum + cityCostLeft(one), 0);
      if ((await cityCash()) < toBill) return { ordered: false, quote: site.quote };
    }
    await sites.save(site);
    stampSite(city, site);
    return { ordered: true, quote: site.quote };
  }
}
