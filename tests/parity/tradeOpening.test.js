import { describe, test, expect } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildingCatalog } from '../../src/shared/building-catalog/buildingCatalog.js';
import { getResourceRoles } from '../../src/shared/building-catalog/resourceRoleQueries.js';
import { TRADE_CATALOG } from '../../src/shared/trade-catalog/TradeCatalog.js';
import { tradeGroundsOf, tradeOpeningOf } from '../../src/shared/trade-catalog/TradeOpeningPolicy.js';

/**
 * Drawn cities and the partners that would start to trade with each, for the Rust core to judge again (`urbanicompta-rs/urbanicompta-core/tests/trade_opening.rs`).
 * TRADE_OPENING_OUT=<file> writes them.
 */
const file = process.env.TRADE_OPENING_OUT;

function seeded(seed) {
  let state = seed;
  return (count) => {
    state = (state * 48271) % 2147483647;
    return state % count;
  };
}

(file ? describe : describe.skip)('the opening of a trade', () => {
  test('writes what drawn cities open', () => {
    const below = seeded(17);
    const types = Object.keys(buildingCatalog).filter((type) => getResourceRoles(type).length > 0);
    const houses = types.filter((type) => buildingCatalog[type].residentialGroup);
    const works = types.filter((type) => !buildingCatalog[type].residentialGroup);
    const hubs = works.filter((type) => getResourceRoles(type).some(({ role }) => role === 'hub'));
    const goods = [...new Set(TRADE_CATALOG.flatMap(({ wants, offers }) => [...wants, ...offers].map(({ good }) => good)))];
    const seen = { open: 0, closed: 0, sells: 0, buys: 0 };
    const cities = [];
    for (let city = 0; city < 300; city += 1) {
      const rows = [];
      const place = (type, fields) => rows.push({ id: `${city}-${rows.length}`, type, x: rows.length, y: 0, roadCount: 1, stocks: {}, pop: 0, ...fields });
      for (let each = below(8); each >= 0; each -= 1) place(houses[below(houses.length)], { level: below(3), pop: [0, 3, 6][below(3)] });
      for (let each = below(4); each > 0; each -= 1) place(works[below(works.length)], {});
      for (const type of hubs) {
        if (below(4) === 0) continue;
        const held = new Set(getResourceRoles(type).filter(({ role }) => role === 'hub').flatMap(({ categories }) => categories));
        place(type, { stocks: Object.fromEntries([...held].filter(() => below(3) === 0).map((good) => [good, below(60)])) });
      }
      const collected = Object.fromEntries(goods.filter(() => below(4) === 0).map((good) => [good, below(500)]));
      const grounds = tradeGroundsOf({ rows, collected });
      const openings = TRADE_CATALOG.map((entry) => {
        const { exchange: { sells, buys }, open } = tradeOpeningOf(entry, grounds);
        seen[open ? 'open' : 'closed'] += 1;
        seen.sells += sells.length;
        seen.buys += buys.length;
        return { cityId: entry.cityId, sells, buys, open };
      });
      cities.push({ rows, collected, openings });
    }
    for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ cities }));
  });
});
