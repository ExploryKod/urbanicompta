import { ARRIVAL_DELAY_DAYS, HOUSE_GROUP } from '../../../../../shared/population/HouseMovesCatalog.js';
import { afterCity, bagOf, comeHome, firstCityOf, groupsToFind, lackingIn, mealsForGroups, startExpedition } from '../../../../../shared/population/ExpeditionPolicy.js';
import { compareIds } from '../../../../../shared/ordering/compareIds.js';
import { isOnOffer, roomOf } from '../../../domain/policies/HouseCallPolicy.js';
import { travellerFrom } from '../../../domain/policies/TravellerPolicy.js';

/**
 * Command: once a day, after the groups of the day have moved in, the explorers (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md). The bag of
 * one who is ready is filled from the common reserve of the granary (WildReservePolicy.js), else takes the meal a day his house leaves on the table for it (HouseMealPolicy.js). He leaves when it is full and the player told him to (OrderExplorer.js), with his pay, if there is a place to offer that
 * no other is already looking to fill; he goes to a city of the region for each group he has provisions for, where a group books a place, and comes home. One journey at a time per house.
 *
 * An explorer the founders' property company sent looks for tenants for one house (`expedition.placeId`, SearchTenants.js).
 *
 * Among the founders, the one who leaves is the one the city misses least (founderTrades.js). `house.explorerBack` says who came home, and when: nobody prepares a journey that day, the player decides of the next.
 *
 * `house.expedition` is the journey (ExpeditionPolicy.js); `house.explorerBag` what the next one takes along; `house.expeditionWait` why he does not leave
 * (`EXPEDITION_WAITS`), or null.
 */
export class SendExplorers {
  /**
   * @param {object} deps
   * @param {import('../../ports/HousingBuildingRepository.js').HousingBuildingRepository} deps.repository
   * @param {() => Promise<Map<string, ReadonlyArray<{ id: string, workplaceId: string | null }>>>} deps.citizensByHouse in each house's own order
   * @param {(citizen: object, houseType: string) => boolean} deps.isFit neither sick nor invalid
   * @param {() => Promise<Map<string, number>>} deps.explorersByHouse who is ready to leave, by house
   * @param {() => Promise<{ has: (trade: string) => boolean }>} deps.tradesAtWork the trades of the founders who hold a post in a workplace
   * @param {(params: { houseId: string, turn: number, meals: number }) => Promise<{ meals: number, fields: object, reserve: object | null } | null>} deps.packProvisions the meals the common reserve and the house can spare, up to `meals`, the fields of the house once they are taken and what is left of the reserve (null when it gives none); null when there is no meal anywhere
   * @param {(reserve: object) => Promise<void>} deps.takeFromReserve writes what is left of the common reserve
   * @param {(params: { turn: number, houseId: string, cityId: string }) => Promise<boolean>} deps.pay false when the Treasury cannot
   */
  constructor(deps) {
    this.deps = deps;
  }

  /** @param {{ turn: number }} params */
  async execute({ turn }) {
    const { repository } = this.deps;
    const residents = await this.deps.citizensByHouse();
    const houses = (await repository.findResidentialHouses()).map((house) => ({ ...house })).sort((a, b) => compareIds(a.id, b.id));
    const save = async (house, fields) => {
      Object.assign(house, fields);
      await repository.saveArrivals(house.id, fields);
    };
    const onOffer = () => houses.filter((house) => isOnOffer(house, turn));

    for (const home of houses) {
      const trip = home.expedition ?? null;
      if (trip === null) continue;
      if (!(residents.get(home.id) ?? []).some(({ id }) => id === trip.citizenId)) {
        await save(home, { expedition: null });
      } else if (turn >= trip.back) {
        await save(home, { expedition: null, explorerBack: comeHome(trip, turn) });
      } else if (groupsToFind(trip) > 0 && turn >= trip.reaches) {
        const place = onOffer().find(({ id }) => !trip.placeId || id === trip.placeId);
        if (place) await save(place, { booking: { due: turn + ARRIVAL_DELAY_DAYS, count: Math.min(HOUSE_GROUP, roomOf(place)), by: 'explorer', cityId: trip.cityId, since: turn } });
        await save(home, { expedition: afterCity(trip, place !== undefined) });
      }
    }

    let toFill = onOffer().length - houses.reduce((sum, { expedition }) => sum + (expedition ? groupsToFind(expedition) : 0), 0);
    const ready = await this.deps.explorersByHouse();
    const atWork = await this.deps.tradesAtWork();
    for (const home of houses) {
      let wait = null;
      const before = bagOf(home);
      let bag = { ...before, ordered: false };
      let fields = {};
      const people = residents.get(home.id) ?? [];
      const traveller = !home.expedition && home.explorerBack?.turn !== turn && ready.get(home.id) > 0
        ? travellerFrom(home, people, { isFit: this.deps.isFit, atWork })
        : undefined;
      if (traveller) {
        const packed = lackingIn(before) > 0 ? await this.deps.packProvisions({ houseId: home.id, turn, meals: lackingIn(before) }) : null;
        bag = packed ? { ...before, meals: before.meals + packed.meals } : before;
        if (packed) ({ fields } = packed);
        if (packed?.reserve) await this.deps.takeFromReserve(packed.reserve);
        if (lackingIn(bag) > 0) wait = 'food';
        else if (toFill <= 0) wait = 'home';
        else if (!bag.ordered) wait = 'order';
        else if (!(await this.deps.pay({ turn, houseId: home.id, cityId: firstCityOf(turn) }))) wait = 'money';
        else {
          const groups = Math.min(bag.groups, toFill);
          toFill -= groups;
          bag = { ...bag, meals: bag.meals - mealsForGroups(groups), ordered: false };
          fields = { ...fields, expedition: startExpedition({ citizenId: traveller.id, turn, groups }) };
        }
      }
      bag = { ...bag, readyOn: wait === 'order' ? before.readyOn ?? turn : null };
      if (Object.keys(bag).some((key) => bag[key] !== before[key])) fields = { ...fields, explorerBag: bag };
      if (wait !== (home.expeditionWait ?? null)) fields = { ...fields, expeditionWait: wait };
      if (Object.keys(fields).length > 0) await save(home, fields);
    }
  }
}
