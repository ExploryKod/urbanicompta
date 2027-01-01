import { isSiteFinished, billedOf, sitePercent, subsidyOf } from '../contexts/construction/domain/policies/SiteWorkPolicy.js';
import { houseFoundingCapitalOf } from '../contexts/accounting/domain/policies/FoundingCapitalPolicy.js';
import { isTent } from '../shared/building-identity/houseLevel.js';
import { LEGAL_FORMS } from '../shared/accounting-catalog/LegalFormCatalog.js';
import { rentalValueOf } from '../shared/population/rentalValue.js';
import { residentsCountOf } from '../shared/population/residentsCount.js';
import { MONTHS_PER_YEAR } from '../shared/time/TimeCalendar.js';

/** What the property company asks for a house each month, in centimes: a share of its rental value, its costs apart. @param {string} type @param {number} level */
export function leastRentOf(type, level) {
  const { rentYield } = LEGAL_FORMS.sci.regime;
  if (!(rentYield > 0)) throw new Error('[housing] the property company\'s legal form gives no rentYield');
  return Math.round((rentalValueOf(type, level) * rentYield * 100) / MONTHS_PER_YEAR);
}

/** The account of a household. */
const householdAccount = (houseId) => ({ buildingId: houseId, accountKind: 'particulier' });
const isHousehold = ({ accountKind }) => accountKind === 'particulier';

/**
 * Composition: how a household gets a real house, and who pays for it (docs/gameplay/TENTS_AND_HOUSES.md). It rents from the founders' property company, which pays out of its own funds; or it buys, with
 * a loan of the city or of the bank, or at once: the city then has the house built with the price. A household that is gone leaves its works to the city: the payer is read each time, never changed on the site.
 * @param {object} deps
 * @param {import('../contexts/construction/application/services/OrderHouseWorks.js').OrderHouseWorks} deps.orderHouseWorks
 * @param {(houseId: string) => Promise<object | null | undefined>} deps.findBuilding
 * @param {() => object} deps.accounting the accounting context, asked when it is needed
 */
export function createHousingWorks({ orderHouseWorks, findBuilding, accounting }) {
  const housing = () => accounting().housing;
  const siteCosts = () => accounting().siteCosts;

  /** Who pays the works now: null for the city. */
  async function payerOf(site) {
    if (site.payer === null || !isHousehold(site.payer)) return site.payer;
    return (await housing().openLoans()).has(site.payer.buildingId) ? site.payer : null;
  }

  /** Who a house under way is for: what it will be once it stands. */
  async function becomingOf(site) {
    const payer = await payerOf(site);
    if (payer !== null) return isHousehold(payer) ? 'loan' : 'rented';
    return (await housing().ownersOf())(site.replaces) === 'household' ? 'owned' : 'city';
  }

  /** The rent a household still owes: it settles it before it buys, or the debt would follow it into its own house. */
  const rentOwedFor = async (houseId) => (await housing().journalOf(houseId)).rentOwed;

  return {
    /** What the house under way in the place of a tent will be, null when none is. @param {string} houseId @returns {Promise<'rented' | 'loan' | 'owned' | 'city' | null>} */
    async becomingOf(houseId) {
      const site = await orderHouseWorks.worksOf(houseId);
      return site && becomingOf(site);
    },

    /** Who pays a day of works and with what, in centimes. @param {object} site */
    async purseOf(site) {
      const [payer, city] = [await payerOf(site), await accounting().stateCash()];
      if (payer === null) return { payer, city, own: 0 };
      if (!isHousehold(payer)) return { payer, city, own: await housing().cashOf(payer) };
      const loan = (await housing().openLoans()).get(payer.buildingId);
      return { payer, city, own: loan.principal - loan.drawn };
    },

    /** The books of a site whose building stands. @param {{ turn: number, site: object }} params */
    async recordDelivery({ turn, site }) {
      const payer = await payerOf(site);
      if (!site.replaces) return siteCosts().deliver({ turn, site });
      const owner = (await housing().ownersOf())(site.replaces);
      if (payer === null) {
        if (owner === 'household') return siteCosts().deliverSold({ turn, site });
        await siteCosts().deliver({ turn, site });
        // The city built it: those it was for are gone, or their loan is.
        return owner === 'city' ? undefined : housing().book.giveTitle({ turn, houseId: site.replaces, owner: null });
      }
      await siteCosts().deliverHouse({ turn, site, payer, centimes: billedOf(site) - subsidyOf(site) });
      if (!isHousehold(payer)) return owner === 'company' ? undefined : housing().book.giveTitle({ turn, houseId: site.replaces, owner: payer });
      await housing().book.giveTitle({ turn, houseId: site.replaces, owner: payer });
      return housing().book.start({ turn, houseId: site.replaces });
    },

    /** The books of a site that is given up: a household owes nothing for a house it will not have, and gets back what it paid. @param {{ turn: number, site: object }} params */
    async recordAbandon({ turn, site }) {
      const payer = await payerOf(site);
      if (payer === null) {
        // The refund first: the city that cannot pay it gives nothing up.
        if (site.replaces && (await housing().ownersOf())(site.replaces) === 'household') await housing().sales.refundPlan({ turn, houseId: site.replaces });
        return siteCosts().abandon({ turn, site });
      }
      if (isHousehold(payer)) return housing().book.foreclose({ turn, houseId: payer.buildingId, funds: 0 });
      await housing().deposits.giveBack({ turn, houseId: site.replaces });
      return siteCosts().abandonHouse({ turn, site, payer, centimes: billedOf(site) - subsidyOf(site) });
    },

    /**
     * What a dwelling is and what its household could do: its works, its owner, its loan, the price of a house of its own, and each way to live in it (offersOf).
     * @param {string} houseId
     * @returns {Promise<{ house: object, tent: boolean, works: { becoming: string, percent: number, waiting: object | null } | null, owner: 'company' | 'city' | 'household' | null, loan: object | null,
     *   quote: { land: number, works: number, subsidy: number, own: number } | null, price: number | null, rent: number, company: { cash: number, missing: number } | null, offers: object | null }>} centimes;
     *   `quote`: of a tent only; `price`: what the household would pay, null when it owns the house; `rent`: the least asked; `company`: null without a property company, `missing` is what it lacks to have this
     *   house built; `offers`: null while the works go and once the household owns the house
     */
    async describe(houseId) {
      const house = await findBuilding(houseId);
      if (!house) throw new Error(`[housing] there is no house ${houseId}`);
      const tent = isTent(house);
      const site = await orderHouseWorks.worksOf(houseId);
      const works = site && { becoming: await becomingOf(site), percent: sitePercent(site), waiting: site.waiting };
      const loan = (await housing().openLoans()).get(houseId) ?? null;
      const account = await housing().companyAccount();
      const rent = leastRentOf(house.type, tent ? 1 : house.level);
      const inhabitants = residentsCountOf(house);
      if (!tent) {
        const owner = (await housing().ownersOf())(houseId);
        const price = owner === 'household' ? null : housing().priceOf(house);
        const offers = price === null ? null : await housing().offersOf({ houseId, price, toCity: owner === 'city' || !account ? price : 0, inhabitants, rent: null });
        return { house, tent, works, owner, loan, quote: null, price, rent, company: account && { cash: await housing().cashOf(account), missing: 0 }, offers };
      }
      const { constructionSubsidyPercent: subsidyPercent } = await housing().getSettings();
      const quote = await orderHouseWorks.quote({ houseId, subsidyPercent });
      const cash = account && (await housing().cashOf(account));
      const company = account && { cash, missing: Math.max(0, quote.own + (await orderHouseWorks.stillToPay(account)) - cash) };
      const offers = works ? null : await housing().offersOf({ houseId, price: quote.own, toCity: quote.land, inhabitants, rent: { rent, company } });
      return { house, tent, works, owner: null, loan, quote, price: quote.own, rent, company, offers };
    },

    /**
     * What the Treasury would still have to find for a real house in the place of each of these tents, in centimes, whether it goes through the property company or a loan: the price of each less the
     * ground, which is paid back to the city, the city's share of the works, and the starting capital of the business the house opens. What the property company already has is taken off. Those
     * already ordered are left out.
     * @param {ReadonlyArray<{ instanceId: string, type: string }>} tents
     * @returns {Promise<{ count: number, cost: number }>}
     */
    async costOfHomes(tents) {
      const [{ constructionSubsidyPercent: subsidyPercent }, owner] = [await housing().getSettings(), await housing().companyAccount()];
      let [count, asked, others] = [0, 0, 0];
      for (const { instanceId: houseId, type } of tents) {
        if (await orderHouseWorks.worksOf(houseId)) continue;
        const { own, land, subsidy } = await orderHouseWorks.quote({ houseId, subsidyPercent });
        count += 1;
        asked += own;
        others += subsidy - land + Math.round(houseFoundingCapitalOf(type) * 100);
      }
      if (count === 0) return { count, cost: 0 };
      // Below nothing for a company that is overdrawn: the city's capital fills that first, as `missing` says (describe).
      const held = owner ? (await housing().cashOf(owner)) - (await orderHouseWorks.stillToPay(owner)) : 0;
      return { count, cost: Math.max(0, Math.max(0, asked - held) + others) };
    },

    /** The household signs a lease, and the property company has the house built. @param {{ houseId: string, turn: number }} params @returns {Promise<{ ordered: boolean, refusal?: string }>} */
    async rent({ houseId, turn }) {
      const { quote, offers } = await this.describe(houseId);
      if (!offers?.rent) throw new Error(`[housing] there is no lease to sign for ${houseId}`);
      if (offers.rent.refusal) return { ordered: false, refusal: offers.rent.refusal };
      const payer = await housing().companyAccount();
      if (offers.rent.deposit > 0) {
        await housing().drawSavingsFor({ turn, houseId, centimes: offers.rent.deposit });
        await housing().deposits.take({ turn, houseId, centimes: offers.rent.deposit });
      }
      const { constructionSubsidyPercent: subsidyPercent } = await housing().getSettings();
      await housing().sellGround({ turn, houseId, payer, centimes: quote.land });
      await orderHouseWorks.execute({ houseId, payer, subsidyPercent, turn });
      return { ordered: true };
    },

    /**
     * A household buys with a loan: the house built in the place of its tent, or the one it lives in.
     * @param {{ houseId: string, lender: 'city' | 'bank', turn: number }} params @returns {Promise<{ ordered: boolean, refusal?: string }>}
     */
    async borrow({ houseId, lender: kind, turn }) {
      const { tent, quote, price, offers, owner } = await this.describe(houseId);
      const offer = offers?.[kind];
      if (!offer) throw new Error(`[housing] no loan of "${kind}" can be signed for ${houseId}`);
      if (offer.refusal) return { ordered: false, refusal: offer.refusal };
      const debt = await rentOwedFor(houseId);
      if (debt > 0) return { ordered: false, refusal: 'rent' };
      const payer = householdAccount(houseId);
      const toCity = tent ? quote.land : owner === 'city' || !(await housing().companyAccount()) ? price : 0;
      const lender = kind === 'bank' ? (await housing().bankTerms({ principal: price, toCity })).id : null;
      if (lender && !(await housing().commitBank({ turn, principal: price, toCity }))) return { ordered: false, refusal: 'reserves' };
      await housing().book.sign({ turn, houseId, lender, principal: price, rate: offer.rate, months: offer.months });
      if (!tent) {
        await siteCosts().lend({ turn, houseId, lender, centimes: price, key: `house:${houseId}:${turn}`, description: 'Maison achetée par ses habitants' });
        await housing().sales.sell({ turn, houseId, centimes: price, buyer: payer });
        await housing().deposits.giveBack({ turn, houseId });
        await housing().book.start({ turn, houseId });
        return { ordered: true };
      }
      const { constructionSubsidyPercent: subsidyPercent } = await housing().getSettings();
      await siteCosts().lend({ turn, houseId, lender, centimes: quote.land, key: `ground:${houseId}:${turn}`, description: 'Terrain de la maison' });
      await housing().sellGround({ turn, houseId, payer, centimes: quote.land });
      await orderHouseWorks.execute({ houseId, payer, subsidyPercent, turn });
      return { ordered: true };
    },

    /** A household pays its house at once: the city then has it built in the place of its tent, or it buys the one it lives in. @param {{ houseId: string, turn: number }} params @returns {Promise<{ ordered: boolean, refusal?: string }>} */
    async buy({ houseId, turn }) {
      const { tent, quote, price, offers } = await this.describe(houseId);
      if (!offers) throw new Error(`[housing] the house ${houseId} is not for sale`);
      if (offers.cash.refusal) return { ordered: false, refusal: offers.cash.refusal };
      if ((await rentOwedFor(houseId)) > 0) return { ordered: false, refusal: 'rent' };
      const buyer = householdAccount(houseId);
      await housing().drawSavingsFor({ turn, houseId, centimes: price });
      if (!tent) {
        await housing().sales.sell({ turn, houseId, centimes: price, buyer });
        await housing().deposits.giveBack({ turn, houseId });
        return { ordered: true };
      }
      const { constructionSubsidyPercent: subsidyPercent } = await housing().getSettings();
      await housing().sellGround({ turn, houseId, payer: buyer, centimes: quote.land });
      await housing().sales.sellOnPlan({ turn, houseId, centimes: quote.own - quote.land, buyer });
      await orderHouseWorks.execute({ houseId, payer: null, subsidyPercent, turn });
      return { ordered: true };
    },

    /** The works in the place of a tent that is about to be demolished. @param {string} houseId @returns {Promise<object | null>} null when there are none, or when they are finished */
    async openWorksOf(houseId) {
      const site = await orderHouseWorks.worksOf(houseId);
      return site && !isSiteFinished(site) ? site : null;
    },
  };
}
