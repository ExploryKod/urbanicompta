import { describe, test, expect } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { WorkConstructionSites } from '../../src/contexts/construction/application/services/WorkConstructionSites.js';
import { RecordSiteCosts } from '../../src/contexts/accounting/application/services/RecordSiteCosts.js';
import { depotsAtWork } from '../../src/contexts/employment/domain/policies/SiteWorkforcePolicy.js';
import { HubServing } from '../../src/contexts/supply/application/services/HubServing.js';
import { SiteMaterials } from '../../src/contexts/supply/application/services/SiteMaterials.js';
import { hasResourceRole } from '../../src/contexts/supply/domain/policies/ResourceRolePolicy.js';
import { kindOfSite, siteQuoteOf } from '../../src/shared/construction-catalog/constructionSiteQueries.js';
import { workPercentOf } from '../../src/shared/population/HouseMealPolicy.js';

/**
 * Drawn days on construction sites played by the JS, for the Rust core to play them again (`urbanicompta-rs/urbanicompta-core/tests/sites.rs`). SITES_OUT=<file> writes them.
 */
const file = process.env.SITES_OUT;

function seeded(seed) {
  let state = seed;
  return (count) => {
    state = (state * 48271) % 2147483647;
    return state % count;
  };
}

(file ? describe : describe.skip)('the days of the construction sites', () => {
  test('writes what drawn days leave of the sites, the goods and the money', async () => {
    const below = seeded(11);
    // Apart, so that the hunger of the crews changes nothing of the rest of the draw.
    const hungry = seeded(29);
    const helping = seeded(43);
    const games = [];
    for (let game = 0; game < 80; game += 1) {
      const at = () => ({ x: below(20), y: below(20) });
      const camp = {
        instanceId: 'camp', type: 'House-Mayor', kind: 'house', level: 1, roads: 0, pop: 4, stocks: {}, ...at(),
        mealTable: { thirst: 0, tap: 0, drank: { clean: 0, boiled: 0, raw: 0, juice: 0 }, fire: { hearth: 0, onTheWay: 0, brought: 0, asked: 0, burnt: 0, cold: 0 }, fresh: {}, lastEaten: {}, reserve: {}, onTheWay: {}, brought: {}, eaten: {},
          missed: Object.fromEntries([0, 1, 2, 3].map((one) => [`founder-${one}`, 2 ** (below(3) * below(6)) - 1])), hunger: Object.fromEntries([0, 1, 2, 3].map((one) => [`founder-${one}`, 0])) },
      };
      const crew = (role, skill, count) => {
        const absent = below(4) === 0 ? 1 : 0;
        const sick = absent > 0 && count > 0 ? 1 : 0;
        // The founders hold the posts of the simple trade only.
        const founders = skill === 'construction-simple' && helping(3) === 0 ? 1 + helping(3) : 0;
        return { role, skill, founders, posts: count + founders, sources: { 'house-0': count }, absent: sick ? { 'house-0': 1 } : {}, weakened: hungry(3) === 0 ? hungry(count - sick + 1) : 0 };
      };
      const depots = Array.from({ length: below(3) }, (_, one) => ({
        instanceId: `yard-${one}`, type: 'BuildersYard', kind: 'building', roads: 1, stocks: { wood: below(8), rock: below(8) }, ...at(),
        employees: { crewLevel: 2, crewFloor: {}, crews: [crew('organiser', 'btp', below(3)), crew('builder', 'construction-simple', below(6)), crew('builder', 'btp', below(6))] },
      }));
      const nature = Array.from({ length: below(5) }, (_, one) => {
        const [type, stocks] = below(2) === 0 ? ['Tree-Chene', { wood: 1 + below(4), game: below(2) }] : ['Boulder-001', { rock: 1 + below(4), iron: below(2) }];
        return { instanceId: `piece-${one}`, type, category: 'nature', roads: 0, stocks, planted: below(6) === 0, ...at() };
      });
      const hubs = Array.from({ length: below(3) }, (_, one) => {
        const [wood, rock, plank] = [below(12), below(12), below(12)];
        return { instanceId: `hub-${one}`, type: 'Warehouse', kind: 'building', roads: below(4) === 0 ? 0 : 1, workerNeed: 2, worker: below(5) === 0 ? 0 : 2, stocks: { wood, rock, plank, freightTotal: wood + rock + plank }, ...at() };
      });
      // Who makes the goods sells them to a site too, the nearest first.
      const makers = Array.from({ length: below(3) }, (_, one) => {
        const [type, good] = below(3) === 0 ? ['Lumberjack-Industry', 'wood'] : ['Sawmill', 'plank'];
        return { instanceId: `maker-${one}`, type, kind: 'building', roads: below(4) === 0 ? 0 : 1, workerNeed: 2, worker: below(5) === 0 ? 0 : 2, stocks: { [good]: below(16) }, ...at() };
      });
      const rows = new Map([camp, ...depots, ...nature, ...hubs, ...makers].map((row) => [row.instanceId, { ...row, id: row.instanceId, roadCount: row.roads }]));
      const start = structuredClone([...rows.values()]).map((row) => ({ ...row, ...row.employees }));
      const daysPerMonth = [5, 10, 30][below(3)];
      const sites = new Map(Array.from({ length: below(4) }, (_, one) => {
        const side = 1 + below(3);
        const type = ['House-Red', 'WaterTank', 'Hospital'][below(3)];
        const replaces = type === 'House-Red' && below(3) > 0 ? `tent-${one}` : null;
        const payer = replaces === null ? null : [null, { buildingId: 'camp', accountKind: 'entreprise:rental' }, { buildingId: replaces, accountKind: 'particulier' }][below(3)];
        // A tent is the amateurs' only, the first tank anybody's, and the next ones the companies'.
        const rights = type === 'WaterTank' ? [{ amateurs: true, withCompany: true }, { amateurs: true, withCompany: false }, { amateurs: false, withCompany: true }][below(3)]
          : { amateurs: type === 'House-Red' && replaces === null, withCompany: type === 'Hospital' || replaces !== null };
        return [`site-${one}`, {
          id: `site-${one}`, hamletId: 'urbanicompta', type, ...at(), rotationStep: 0, width: side, height: side, price: 10,
          replaces, payer, subsidyPercent: payer === null ? 0 : [0, 33, 100][below(3)],
          quote: siteQuoteOf(kindOfSite({ type, replaces }), { tiles: side * side, price: 10, daysPerMonth }), companyWork: 0, crews: {},
          ...rights,
          orderedTurn: below(2), workedTurn: 1, priority: 1 + below(5), goods: {}, workDone: 0, effort: 0, builders: 0, trips: [], waiting: null,
        }];
      }));
      const ordered = structuredClone([...sites.values()]);
      const prices = { wood: 1 + below(5), rock: 1 + below(5), plank: 1 + below(5) };
      let cash = below(5) === 0 ? 0 : below(40000);
      const cashAtStart = cash;
      const owners = { cash: below(3) === 0 ? 0 : below(30000) };
      // What each household has still to draw; one that is gone has no loan any more.
      const loans = Object.fromEntries([...sites.values()].filter(({ payer }) => payer?.accountKind === 'particulier' && below(4) > 0).map(({ replaces }) => [replaces, below(3) === 0 ? below(2000) : 40000]));
      const [ownersAtStart, loansAtStart] = [owners.cash, { ...loans }];
      const companies = Object.fromEntries(depots.map(({ instanceId }) => [instanceId, below(2) === 0 ? 0 : below(5000)]));
      const companiesAtStart = { ...companies };
      let lines = [];
      let turn = 1;
      const costs = new RecordSiteCosts({
        recordLedgerEntry: async (line) => {
          const cents = Math.round(line.amount * 100);
          if (line.type === 'construction') {
            if (cash < cents) return { recorded: false, reason: 'treasury_insufficient' };
            cash -= cents;
          }
          if (line.type === 'construction_subsidy') cash -= cents;
          if (line.type === 'mortgage_drawn') loans[line.counterpartyBuildingId] -= cents;
          if (line.type === 'house_works' && line.accountBuildingId === 'camp') owners.cash -= cents;
          if (line.type === 'producer_purchase') companies[line.accountBuildingId] -= cents;
          if (line.type === 'works_revenue') companies[line.accountBuildingId] += cents;
          lines.push({ type: line.type, centimes: cents, key: line.businessKey, account: line.accountBuildingId ?? null, building: line.buildingInstanceId ?? null });
          return { recorded: true };
        },
        getJournalEntries: async () => [], ownerStands: async () => true,
      });
      const copy = (row) => structuredClone(row);
      const buildings = {
        listAllBuildingRows: async () => [...rows.values()].map(copy),
        listNatureItems: async () => [...rows.values()].filter((row) => row.category === 'nature').map(copy),
        findByResourceRole: async (role, good) => [...rows.values()].filter((row) => hasResourceRole(row.type, role, good)).map(copy),
        findById: async (id) => copy(rows.get(id)),
        updateBuildingFields: async (id, fields) => { rows.set(id, { ...rows.get(id), ...fields }); },
        saveStocks: async (id, stocks) => { rows.set(id, { ...rows.get(id), stocks: { ...rows.get(id).stocks, ...stocks } }); },
      };
      const founders = below(5);
      const work = new WorkConstructionSites({
        sites: { list: async () => [...sites.values()].map(copy), save: async (site) => { sites.set(site.id, copy(site)); } },
        listWorkforce: async () => ({ amateurs: { builders: founders, workPercent: workPercentOf(camp) }, depots: depotsAtWork([...rows.values()].map(copy)) }),
        materials: new SiteMaterials({
          buildings, hubServing: new HubServing(buildings), removeBuilding: async ({ instanceId }) => { rows.delete(instanceId); },
          priceOf: async (_hub, good) => prices[good], cashOf: async (buyerId) => (buyerId === null ? cash : companies[buyerId]), currentTurn: () => turn,
          onGathered: (params) => costs.valueGathered({ turn, ...params }), onBought: (params) => costs.buyGoods({ turn, ...params }),
        }),
        purseOf: async ({ payer, replaces }) => {
          if (payer?.accountKind === 'particulier') return replaces in loans ? { payer, city: cash, own: loans[replaces] } : { payer: null, city: cash, own: 0 };
          return { payer, city: cash, own: owners.cash };
        },
        billWork: (params) => costs.billWork({ turn, ...params }),
      });
      const days = [];
      for (turn = 2; turn < 32; turn += 1) {
        lines = [];
        await work.execute({ turn });
        days.push({
          turn, lines, cash, companies: { ...companies },
          sites: Object.fromEntries([...sites.values()].map(({ id, goods, workDone, effort, companyWork, builders, crews, trips, waiting, workedTurn }) => [id, { goods, workDone, effort, companyWork, builders, crews, trips, waiting, workedTurn }])),
          stocks: Object.fromEntries([...rows.values()].filter((row) => row.instanceId !== 'camp').map((row) => [row.instanceId, row.stocks])),
        });
      }
      games.push({ start, sites: ordered, prices, cash: cashAtStart, companies: companiesAtStart, owners: ownersAtStart, loans: loansAtStart, founders, days });
    }
    const states = games.flatMap((game) => game.days.flatMap((day) => Object.values(day.sites)));
    for (const reason of ['goods', 'builders', 'money']) expect(states.some((site) => site.waiting === reason)).toBe(true);
    // Planks bought straight from a sawmill, for a real house only.
    const planked = games.flatMap((game) => game.days.flatMap((day) => Object.entries(day.sites).filter(([, { goods }]) => goods.plank > 0).map(([id]) => game.sites.find((one) => one.id === id))));
    expect(planked.length).toBeGreaterThan(0);
    expect(planked.every(({ replaces }) => replaces !== null)).toBe(true);
    expect(games.some((game) => game.days.some((day) => day.lines.some(({ type, building }) => type === 'producer_revenue' && building.startsWith('maker'))))).toBe(true);
    const types = new Set(games.flatMap((game) => game.days.flatMap((day) => day.lines.map((line) => line.type))));
    expect([...types].sort()).toEqual(['construction', 'construction_subsidy', 'house_works', 'mortgage_drawn', 'mortgage_received', 'od_site_materials', 'producer_purchase', 'producer_revenue', 'works_revenue']);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ games }));
  });
});
