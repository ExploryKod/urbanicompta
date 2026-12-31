import { describe, test, expect } from '@jest/globals';
import { stockZoneOf } from '../../../../src/shared/stock-squares/StockPlacesPolicy.js';
import { contentsOf, OPEN, placesOfSquares, squaresOf, statesOf } from '../../../../src/presentation/dom/info/presenters/formats/stockPlacesFormat.js';

const pantry = (places, held) => ({ ...stockZoneOf('House-Red', 'food'), capacity: 24, places, held });

describe('the squares of a stock the player keeps for a source', () => {
  test('what is stored gives back the same squares, and a house offers gathering, the market, open and closed', () => {
    const zone = pantry({ gathering: 3, closed: 2 }, []);
    expect(statesOf(zone)).toEqual([OPEN, 'gathering', 'market', 'closed']);
    expect(squaresOf(zone)).toHaveLength(12);
    expect(placesOfSquares(squaresOf(zone))).toEqual({ gathering: 3, closed: 2 });
  });

  test('what comes from a source fills its own squares, then the open ones, never those of another', () => {
    const zone = pantry({ gathering: 2, market: 2 }, [{ good: 'wheat', source: 'market', amount: 6 }]);
    const squares = squaresOf(zone);
    const filled = contentsOf(zone, squares).flatMap((content, at) => (content ? [squares[at]] : []));
    expect(filled).toEqual(['market', 'market', OPEN]);
  });
});
