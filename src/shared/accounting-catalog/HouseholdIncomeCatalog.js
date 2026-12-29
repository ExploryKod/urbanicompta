/** The écritures that bring money into a household (its personal account): a wage, a benefit, its share of a business. What the city gives back of an advance of tax is no income. */
export const HOUSEHOLD_INCOME_TYPES = Object.freeze([
  'household_wage', 'public_wage', 'household_benefit', 'household_sickness_benefit', 'household_insurance_benefit',
  'household_participation', 'household_dividend', 'private_dividend_received', 'household_exploration_pay', 'household_gathering_aid',
]);

/** The account of a household, apart from the one of its business. */
const PERSONAL_ACCOUNT = 'particulier';

/**
 * The houses money came into on a day.
 * @param {ReadonlyArray<{ type: string, turn: number, accountKind?: string | null, accountBuildingId?: string | null }>} entries @param {number} turn
 * @returns {Set<string>} their ids
 */
export function housesPaidOn(entries, turn) {
  return new Set(entries.filter((entry) => entry.turn === turn && entry.accountKind === PERSONAL_ACCOUNT && HOUSEHOLD_INCOME_TYPES.includes(entry.type)).map((entry) => {
    if (!entry.accountBuildingId) throw new Error(`[household income] the ${entry.type} of day ${turn} names no house`);
    return entry.accountBuildingId;
  }));
}
