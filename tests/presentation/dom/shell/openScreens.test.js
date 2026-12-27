/**
 * @jest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { FIRST_SCREENS, openScreensOf, screensNamedIn } from '../../../../src/presentation/dom/shell/openScreens.js';
import { PATH_BUTTONS } from '../../../../src/presentation/dom/shell/interfacePath.js';
import { setNewsGroupShown } from '../../../../src/config/newsGroups.js';

const dispatch = (id, body = '') => ({ id: `milestone:${id}:h`, categoryId: 'guidance', body });

describe('the screens open with the dépêches that speak of them', () => {
  test('a guided game begins with a few, and each dépêche opens those it names', () => {
    const start = [dispatch('starting-fortune', '> work : Décider')];
    expect([...openScreensOf(start)]).toEqual(FIRST_SCREENS);
    expect([...openScreensOf([...start, dispatch('stable-city', 'Le trésor.\n> finances : Voir\n> administrator > taxes')])]).toEqual([...FIRST_SCREENS, 'finances', 'taxes']);
  });

  test('everything is open in a city that did not begin with the guide, and for a player who turned the guidance off', () => {
    expect([...openScreensOf([])]).toEqual(Object.keys(PATH_BUTTONS));
    setNewsGroupShown('guidance', false);
    expect([...openScreensOf([dispatch('starting-fortune')])]).toEqual(Object.keys(PATH_BUTTONS));
    setNewsGroupShown('guidance', true);
  });

  test('no screen is out of reach: each section of the panel has its key, and each key is open at first or named by a dépêche', () => {
    const page = readFileSync('game.html', 'utf8');
    const sections = [...page.matchAll(/id="admin-nav-(\w+)"/g)].map(([, section]) => section);
    expect(sections.filter((section) => !Object.hasOwn(PATH_BUTTONS, section))).toEqual([]);
    const written = readFileSync('src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js', 'utf8').split(/\\n|['`]/).flatMap(screensNamedIn);
    expect(Object.keys(PATH_BUTTONS).filter((key) => !FIRST_SCREENS.includes(key) && !written.includes(key))).toEqual([]);
  });
});
