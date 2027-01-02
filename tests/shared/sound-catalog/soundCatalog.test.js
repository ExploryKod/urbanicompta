import { existsSync } from 'node:fs';
import { expect, test } from '@jest/globals';
import { CITY_EVENTS } from '../../../src/contexts/intelligence/domain/catalogs/CityEventCatalog.js';
import { NEWS_GROUPS } from '../../../src/contexts/intelligence/domain/catalogs/NewsCategoryCatalog.js';
import { SOUNDS } from '../../../src/shared/sound-catalog/SoundCatalog.js';

// A file the catalog names and nobody made (scripts/audio/makeSounds.mjs) is silence in the game, and nothing else says so.
test('every sound of the catalog is a file of the site, and every event and dépêche names one', () => {
  const missing = Object.values(SOUNDS).flatMap(({ files }) => files).filter((file) => !existsSync(`public${file}`));
  expect(missing).toEqual([]);
  for (const { sound } of [...Object.values(CITY_EVENTS), ...Object.values(NEWS_GROUPS)]) expect(SOUNDS).toHaveProperty(sound);
});
