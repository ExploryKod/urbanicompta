import { describe, test, expect } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { RecordLedgerEntry } from '../../src/contexts/accounting/application/commands/journal/RecordLedgerEntry.js';
import { SettleOperatingAid } from '../../src/contexts/accounting/application/services/SettleOperatingAid.js';
import { entryLegsOf, cashChangeOfLegs } from '../../src/contexts/accounting/domain/policies/EntryLegsPolicy.js';

/**
 * Drawn months of three companies the city helps, for the Rust core to pay the same aids (`urbanicompta-rs/urbanicompta-core/tests/operating_aid.rs`). OPERATING_AID_OUT=<file> writes them.
 */
const file = process.env.OPERATING_AID_OUT;
const DAYS = 5;

(file ? describe : describe.skip)('the monthly aid to the companies', () => {
  test('writes what drawn months pay', async () => {
    let state = 11;
    const below = (count) => {
      state = (state * 48271) % 2147483647;
      return state % count;
    };
    const lines = [];
    const getTimeInfo = (turn) => ({ year: Math.floor(turn / (12 * DAYS)), monthIndex: Math.floor(turn / DAYS) % 12, month: `mois ${Math.floor(turn / DAYS) % 12}` });
    const port = {
      hasBusinessKey: async (key) => lines.some(({ businessKey }) => businessKey === key),
      appendEntry: async (row) => {
        lines.push({ ...row, legs: entryLegsOf(row).legs });
        return { skipped: false };
      },
    };
    const treasury = () => lines.filter(({ accountBuildingId }) => !accountBuildingId).reduce((sum, { legs }) => sum + cashChangeOfLegs(legs), 0);
    const record = new RecordLedgerEntry(port, { getTimeInfo }, async () => treasury(), () => 'h1');
    const companies = ['a', 'b', 'c', 'd'].map((id) => ({ buildingId: id, name: `Entreprise ${id}` }));
    // The last one has no aid set.
    const aids = { a: { percent: 80, monthlyCap: 500 }, b: { percent: 35, monthlyCap: 20 }, c: { percent: 100, monthlyCap: 5000 } };
    const service = new SettleOperatingAid({
      requireActiveHamletId: () => 'h1', getTimeInfo, getDaysPerMonth: () => DAYS, listCompanies: async () => companies,
      getJournalEntries: async () => lines, getOperatingAids: async () => aids, recordLedgerEntry: (params) => record.execute(params),
    });

    const months = [];
    for (let month = 1; month <= 60; month += 1) {
      const time = month * DAYS;
      const from = lines.length;
      const unpaid = (await service.execute({ time })).stateUnpaid.operating_aid ?? 0;
      const paidTo = lines.length;
      const book = (type, amount, accountBuildingId, turn) => record.execute({ turn, type, amount, description: type, accountBuildingId });
      // Now and then money for the city: it is short in between.
      if (month % 6 === 1) await book('capital_funds', 150 + below(300), null, time);
      for (const { buildingId } of companies) {
        await book(below(3) === 0 ? 'od_payable_wage' : 'producer_wage', 20 + below(9000) / 100, buildingId, time);
        await book('employer_contribution', 5 + below(900) / 100, buildingId, time);
        if (below(3) === 0) await book('subsidy_companies_received', 1 + below(400) / 100, buildingId, time);
        const turn = time + below(DAYS);
        await book('producer_revenue', 1 + below(12000) / 100, buildingId, turn);
        await book('producer_purchase', 1 + below(3000) / 100, buildingId, turn);
        await book(below(2) === 0 ? 'od_stock_up_merchandise' : 'od_stock_down_merchandise', 1 + below(2500) / 100, buildingId, turn);
      }
      months.push({ time, ...getTimeInfo(time), from, paidTo, to: lines.length, unpaid });
    }
    const paid = lines.filter(({ type }) => type === 'operating_aid');
    expect(paid.length).toBeGreaterThan(40);
    expect(paid.some(({ amount }) => amount === 20)).toBe(true);
    expect(months.some(({ unpaid }) => unpaid > 0)).toBe(true);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ days: DAYS, companies, aids, months, lines }));
  });
});
