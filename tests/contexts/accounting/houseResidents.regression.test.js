import { describe, test, expect } from '@jest/globals';
import { residentsOfHouse } from '../../../src/contexts/accounting/domain/policies/HouseResidentsPolicy.js';
import { citizenId, fakeCitizens } from '../../helpers/citizens.js';

// Every resident of a household is one citizen: where he works (his own workplaceId), whether the hamlet pays him (an administrator), or whether he is unemployed.
// Civil servants were removed (2026-10-10, "suppress it for now").
describe('household residents — one record per citizen, with his workplace or his status', () => {
  test('24 residents, 10 at work (6 at the mill, 4 at the farm): 14 unemployed, each one a stored citizen', () => {
    const citizens = fakeCitizens(24, [{ workplaceId: 'mill', workers: 6 }, { workplaceId: 'farm', workers: 4 }]);
    const residents = residentsOfHouse({ houseId: 'house-1', citizens, seeksWork: true, wealthy: false, isInvalid: () => false, travellerId: null });

    expect(residents).toHaveLength(24);
    expect(residents.filter((r) => r.status === 'worker').map((r) => r.workplaceId)).toEqual([
      'mill', 'mill', 'mill', 'mill', 'mill', 'mill', 'farm', 'farm', 'farm', 'farm',
    ]);
    expect(residents.filter((r) => r.status === 'unemployed')).toHaveLength(14);
    expect(residents.map((r) => r.id)).toEqual(fakeCitizens(24).map((citizen) => citizen.id));
    expect(residents[0]).toMatchObject({ id: citizenId(0), firstName: 'Habitant 0' });
  });

  // Regression: the house of the administrators showed "3 sans emploi" — its residents look for no job, the hamlet pays them a stipend.
  test('the residents the hamlet pays are administrators, never unemployed', () => {
    const residents = residentsOfHouse({ houseId: 'mayor', citizens: fakeCitizens(3), seeksWork: false, wealthy: false, isInvalid: () => false, travellerId: null });

    expect(residents.map((r) => r.status)).toEqual(['administrator', 'administrator', 'administrator']);
    expect(residents.some((r) => r.status === 'unemployed')).toBe(false);
  });

  // Regression: an explorer on his journey was shown out of work in his own house.
  test('whoever is on a journey is still one of the house, neither out of work nor at a post', () => {
    for (const seeksWork of [true, false]) {
      const residents = residentsOfHouse({ houseId: 'house-1', citizens: fakeCitizens(3), seeksWork, wealthy: false, isInvalid: () => false, travellerId: citizenId(1) });
      expect(residents.map(({ status }) => status === 'away')).toEqual([false, true, false]);
    }
  });

  test('a resident employed in a household that looks for no job is refused, never silently shown as an administrator', () => {
    expect(() => residentsOfHouse({ houseId: 'mayor', citizens: fakeCitizens(2, [{ workplaceId: 'mill', workers: 1 }]), seeksWork: false, wealthy: false, isInvalid: () => false, travellerId: null })).toThrow(/look for no job/);
  });
});
