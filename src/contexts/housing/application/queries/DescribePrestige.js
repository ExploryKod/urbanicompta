import { SOCIAL_CATEGORY } from '../../../../shared/population/socialCategoryCatalog.js';
import { settlersReadingOf } from '../../../../shared/population/PrestigePolicy.js';
import { foundersHouseOf, houseInvalidityRule, houseIsOutsideHealth } from '../../../../shared/population/workforceQueries.js';
import { bagOf, travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { travellerFrom } from '../../domain/policies/TravellerPolicy.js';
import { isInvalid } from '../../domain/policies/InvalidityPolicy.js';
import { isOnOffer } from '../../domain/policies/HouseCallPolicy.js';
import { residentialGroupOfType } from '../../domain/policies/HouseCapacityPolicy.js';

/**
 * How the hamlet's settlers live, read on its houses.
 * @param {ReadonlyArray<object>} houses
 * @param {Map<string, ReadonlyArray<object>>} citizens by house
 */
export function settlersOfHouses(houses, citizens) {
  return settlersReadingOf(houses.filter(({ type }) => !houseIsOutsideHealth(type)).map(({ id, type, level, pop, lastConsumption, wealthy }) => ({
    pop,
    wealthy: wealthy === true,
    level,
    topLevel: Math.max(...Object.keys(SOCIAL_CATEGORY[residentialGroupOfType(type)].tiers).map(Number)),
    // Nobody has eaten yet in a house that was never lived in.
    fed: lastConsumption && pop > 0 ? { taken: lastConsumption.taken ?? 0, demand: lastConsumption.demand ?? 0 } : null,
    invalid: (citizens.get(id) ?? []).filter((citizen) => citizen.workplaceId === null && isInvalid(citizen, houseInvalidityRule(type))).length,
    citizens: citizens.get(id) ?? [],
  })));
}

/** Query: the hamlet's prestige with the figure of each factor, as the server judged them at the end of the last day, how its settlers live, who is about to come and who waits for a house (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md). */
export class DescribePrestige {
  /**
   * @param {{ findResidentialHouses: () => Promise<ReadonlyArray<object>> }} repository
   * @param {() => Promise<Map<string, ReadonlyArray<object>>>} citizensByHouse
   * @param {() => Promise<{ level: number | null, measures: Record<string, number> | null, feats: string[] | null }>} readPrestige all null before the hamlet's first day
   */
  constructor(repository, citizensByHouse, readPrestige) {
    this.readPrestige = readPrestige;
    this.repository = repository;
    this.citizensByHouse = citizensByHouse;
  }

  /**
   * @param {{ turn: number, ready: Map<string, number>, isFit: (citizen: object, houseType: string) => boolean, atWork: { has: (trade: string) => boolean } }} params
   *   `ready`: the explorers at home, by house; `isFit`, `atWork`: see travellerFrom
   */
  async execute({ turn, ready, isFit, atWork }) {
    const houses = await this.repository.findResidentialHouses();
    const citizens = await this.citizensByHouse();
    /** Who is on his journey, or would leave; null when nobody can. */
    const travellerOfHouse = (house) => {
      const people = citizens.get(house.id) ?? [];
      const away = travellerOf(house);
      const traveller = away === null ? travellerFrom(house, people, { isFit, atWork }) : people.find(({ id }) => id === away);
      return traveller ? { firstName: traveller.firstName, trade: traveller.trade } : null;
    };
    return {
      ...(await this.readPrestige()),
      settlers: settlersOfHouses(houses, citizens),
      onOffer: houses.filter((house) => isOnOffer(house, turn)).length,
      bookings: houses.filter(({ booking }) => booking).map(({ id, type, booking }) => ({ id, type, ...booking })),
      explorers: houses.filter(({ expedition }) => expedition).map(({ expedition }) => expedition),
      // House by house: the one on his journey, who leaves, those at home, the bag of the next one and what keeps him from leaving.
      explorersByHouse: houses.filter(({ id, expedition }) => expedition || ready.get(id) > 0).map((house) => ({
        id: house.id, type: house.type, expedition: house.expedition ?? null, traveller: travellerOfHouse(house), atHome: Math.max(0, ready.get(house.id) ?? 0), wait: house.expeditionWait ?? null, bag: bagOf(house),
      })),
      applicants: foundersHouseOf(houses)?.applicants ?? {},
    };
  }
}
