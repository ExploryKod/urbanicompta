/**
 * @jest-environment jsdom
 */
import { askRoadObstacles, obstacleConsequences } from '../../../src/presentation/dom/construction/roadObstaclesModal.js';

const nothing = { residents: 0, workers: 0, dependents: [], abandoned: [], accounts: [], savingsReturned: 0, dealsLost: 0 };
const house = { kind: 'building', key: 'building:h1', x: 3, y: 4, type: 'House-Red', row: {}, consequences: { ...nothing, residents: 6 } };
const tree = { kind: 'nature', key: 'nature:5,4', x: 5, y: 4, type: 'Tree-Chene', stocks: { wood: 100, game: 0 } };

const pressed = (selector) => [...document.querySelectorAll(selector)];

describe('what a road destroys is chosen by the player', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="bulldoze-btn"><svg></svg></button>';
  });

  test('all is sacrificed at first, what is spared is left out of the answer', async () => {
    const answer = askRoadObstacles([house, tree]);
    const [, spareTree] = pressed('.road-obstacle__destroy');
    spareTree.click();
    expect(spareTree.getAttribute('aria-pressed')).toBe('false');
    document.querySelector('.confirm-modal .modal-btn-primary').click();
    expect([...(await answer)]).toEqual(['building:h1']);
  });

  test('giving the road up answers null, which is not "spare everything"', async () => {
    const answer = askRoadObstacles([house]);
    document.querySelector('.confirm-modal .modal-btn.secondary').click();
    expect(await answer).toBeNull();
  });

  test('the consequences are behind the "?" of each line, and say what is really lost', async () => {
    const answer = askRoadObstacles([house]);
    const details = document.querySelector('.road-obstacle__details');
    expect(details.hidden).toBe(true);
    document.querySelector('.road-obstacle .help-btn').click();
    expect(details.hidden).toBe(false);
    expect(details.textContent).toContain('6 habitants partent');
    document.querySelector('.confirm-modal .modal-btn.secondary').click();
    await answer;

    expect(obstacleConsequences(tree)).toContain('100');
    expect(obstacleConsequences(tree).match(/^- /gm)).toHaveLength(1);
  });
});
