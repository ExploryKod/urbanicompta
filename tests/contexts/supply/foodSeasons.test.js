import { describe, expect, test } from '@jest/globals';
import { seasonNumberOf, seasonOfNumber, withDay } from '../../../src/contexts/supply/domain/policies/FoodSeasonPolicy.js';

const day = (turn, more = {}) => ({ hamletId: 'h', turn, year: 0, monthIndex: 0, brought: { game: 150 }, foragers: 1, idle: 0, missing: 0, sick: 0, harvests: {}, ...more });

describe('what each season gave', () => {
  test('a winter that straddles two years is one season', () => {
    const december = seasonNumberOf({ year: 0, monthIndex: 11 });
    expect(seasonNumberOf({ year: 1, monthIndex: 1 })).toBe(december);
    expect(seasonOfNumber(december)).toEqual({ season: 'winter', year: 0 });
    expect(seasonOfNumber(seasonNumberOf({ year: 0, monthIndex: 0 }))).toEqual({ season: 'winter', year: 0 });
    expect(seasonOfNumber(seasonNumberOf({ year: 2, monthIndex: 7 }))).toEqual({ season: 'summer', year: 2 });
  });

  test('a day is counted once, with the cause of what went wrong', () => {
    let season = withDay(null, day(0));
    expect(withDay(season, day(0))).toBeNull();
    season = withDay(season, day(1, { brought: {}, foragers: 0, missing: 6, sick: 2 }));
    season = withDay(season, day(2, { brought: {}, idle: 1, missing: 6 }));
    season = withDay(season, day(3, { missing: 2 }));
    expect(season).toMatchObject({ days: 4, brought: { game: 300 }, missing: 14, troubles: { nobody: 1, nothing: 1, short: 1, sick: 1 } });
  });
});
