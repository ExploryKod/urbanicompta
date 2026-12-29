import { describe, expect, test } from '@jest/globals';
import { LegsFold } from '../../../src/contexts/accounting/domain/policies/LegsFold.js';
import { externalBalanceOf } from '../../../src/contexts/accounting/domain/policies/ExternalBalancePolicy.js';
import { booked } from '../../helpers/booked.js';
import journalFile from '../../../src/shared/prefabs/urbanicompta-tour-107/journal-2026-10-25-132501.json';
import privateFile from '../../../src/shared/prefabs/urbanicompta-tour-107/flux-prives-2026-10-25-132501.json';

const line = (type, amount, accountBuildingId = null) => booked({ type, amount, turn: 1, year: 0, month: 1, hamletId: 'h1', accountBuildingId, accountKind: null });
const linesOf = (file) => (Array.isArray(file) ? file : Object.values(file).find(Array.isArray));
const foldOf = (lines) => {
  const fold = new LegsFold();
  for (const entry of lines) fold.add(entry);
  return fold;
};

// What tells whether the city can live is what comes into it and leaves it for good: what only goes from one account of the city to another must not count.
describe('what comes into the city and leaves it', () => {
  test('a wage, a tax and a sale in the city are no gain and no loss; the upkeep leaves the city but for what its yards did', () => {
    const lines = [
      line('salary', 30), line('public_wage', 30, 'house'), line('producer_purchase', 12, 'mill'), line('producer_revenue', 12, 'farm'),
      line('maintenance', 40, 'farm'), line('upkeep_revenue', 15, 'yard'),
      line('abroad_sale_wood', 50, 'merchants'), line('import_coal', 20, 'merchants'), line('loan_capital', 100),
    ];
    const balance = externalBalanceOf(foldOf(lines).cashByType({ hamletId: 'h1', year: 0 }));
    expect(balance.groups).toMatchObject({ exports: 5000, imports: -2000, upkeep: -2500, construction: 0 });
    expect(balance).toMatchObject({ received: 5000, spent: 4500, net: 500, borrowed: 10000 });
  });

  test('on the starter city, it explains all its money but the founding endowment', () => {
    const lines = [...linesOf(journalFile), ...linesOf(privateFile)];
    const fold = foldOf(lines);
    const years = [...new Set(lines.map((entry) => entry.year))];
    const moved = years.map((year) => fold.cashByType({ year }));
    const held = moved.flatMap((types) => [...types.values()]).reduce((sum, centimes) => sum + centimes, 0);
    const founding = moved.reduce((sum, types) => sum + (types.get('capital_funds') ?? 0), 0);
    const outside = moved.map(externalBalanceOf).reduce((sum, { net, borrowed }) => sum + net + borrowed, 0);
    expect(held).toBe(founding + outside);
  });
});
