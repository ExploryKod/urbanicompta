/**
 * The citizens of one household, one record each: who works where, who is paid by the hamlet, who is out of work. Each record is a real
 * citizen of the registry (its uuid, first name and workplace are stored); the status is read from it: a citizen with a `workplaceId` is a worker
 * there, one without is unemployed, except in a household whose category looks for no job, where every resident is an administrator (the hamlet
 * pays them a stipend, they are never unemployed), in a household that came rich, whose residents without a job live on their fortune, and an invalid, who can hold no job and draws a pension. Civil servants were removed from this split (2026-10-10, "suppress it for now"). The
 * citizens come in their stable order, so a card keeps its place from one month to the next.
 *
 * @param {{ houseId: string, citizens: ReadonlyArray<{ id: string, firstName: string, health: number, mentalHealth: number, workplaceId: string | null }>, seeksWork: boolean, wealthy: boolean, isInvalid: (citizen: object) => boolean }} params
 *   seeksWork: whether the residents of this household's category look for a job (the administrators' do not)
 * @returns {Array<{ id: string, houseId: string, firstName: string, status: 'away' | 'worker' | 'administrator' | 'wealthy' | 'invalid' | 'unemployed', workplaceId: string | null, trade: string | null }>} `trade`: the one a founder came with
 */
export function residentsOfHouse({ houseId, citizens, seeksWork, wealthy, isInvalid, travellerId }) {
  if (!houseId) throw new Error('[residents] a household needs its id');
  if (typeof seeksWork !== 'boolean') throw new Error(`[residents] household ${houseId} needs to know whether its residents look for a job, got ${seeksWork}`);
  if (typeof wealthy !== 'boolean') throw new Error(`[residents] household ${houseId} needs to know whether it came rich, got ${wealthy}`);
  if (travellerId === undefined) throw new Error(`[residents] household ${houseId} needs to know who is on a journey (null: nobody)`);
  return citizens.map((citizen) => {
    if (!seeksWork && citizen.workplaceId !== null) {
      throw new Error(`[residents] citizen ${citizen.id} of household ${houseId} works at ${citizen.workplaceId}, but the residents of this household look for no job`);
    }
    return {
      id: citizen.id,
      houseId,
      firstName: citizen.firstName,
      health: citizen.health,
      mentalHealth: citizen.mentalHealth,
      // An explorer on his journey still lives there: he keeps his place, and is neither at his post nor out of work.
      status: citizen.id === travellerId ? 'away' : !seeksWork ? 'administrator' : citizen.workplaceId !== null ? 'worker' : wealthy ? 'wealthy' : isInvalid(citizen) ? 'invalid' : 'unemployed',
      workplaceId: citizen.workplaceId,
      trade: citizen.trade,
    };
  });
}
