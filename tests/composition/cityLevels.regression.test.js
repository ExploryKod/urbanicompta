import { expect, test } from '@jest/globals';
import { readAdvisorFacts } from '../../src/composition/advisorFacts.js';
import { readCityLevels } from '../../src/composition/cityLevels.js';
import { getOrCreateAccountingContext } from '../../src/composition/createAccountingContext.js';
import { getOrCreateCityAssetsContext } from '../../src/composition/createCityAssetsContext.js';
import { getOrCreateConstructionContext } from '../../src/composition/createConstructionContext.js';
import { getOrCreateEmploymentContext } from '../../src/composition/createEmploymentContext.js';
import { getOrCreateGameplayContext } from '../../src/composition/createGameplayContext.js';
import { getOrCreateHousingContext } from '../../src/composition/createHousingContext.js';
import { getOrCreateIntelligenceContext } from '../../src/composition/createIntelligenceContext.js';
import { getOrCreateParcelsContext } from '../../src/composition/createParcelsContext.js';
import { getOrCreateSupplyContext } from '../../src/composition/createSupplyContext.js';
import { getOrCreateTradeContext } from '../../src/composition/createTradeContext.js';
import { assembleSessionApi } from '../../src/composition/sessionApi.js';
import { writeHamletPrestige } from '../../src/core/persistence/hamlet/hamletPrestige.js';
import { startPrefabBench } from '../helpers/prefabBench.js';

// Regression: these readings are wired in the composition only, which no test went through. One asked for the length of a year without the days of a month and stopped the day;
// another was missing from the session's API and stopped the chief advisor's report.
test('the city\'s levels and the chief advisor\'s report are read on the starter city', async () => {
  const bench = await startPrefabBench('urbanicompta-tour-107');
  try {
    // The contexts the bench has wired, behind the same API as the game's screens.
    const trade = getOrCreateTradeContext();
    const sessionApi = assembleSessionApi({
      construction: getOrCreateConstructionContext(), accounting: getOrCreateAccountingContext(), cityAssets: getOrCreateCityAssetsContext(), supply: getOrCreateSupplyContext(),
      employment: getOrCreateEmploymentContext(), housing: getOrCreateHousingContext(), parcels: getOrCreateParcelsContext(), intelligence: getOrCreateIntelligenceContext(),
      gameplay: getOrCreateGameplayContext(),
    });

    expect(await trade.countPartners()).toBeGreaterThan(0);
    expect((await readCityLevels(sessionApi)).prestige.level).toBeNull();
    await writeHamletPrestige({ level: 2, measures: { inhabitants: 60 }, feats: [] });
    const { needs, prestige, economy, health } = await readCityLevels(sessionApi);
    expect(prestige.measures.inhabitants).toBeGreaterThan(0);
    for (const { level } of [prestige, economy, health]) expect(Number.isInteger(level)).toBe(true);

    // The starter city holds food for the people it has to feed.
    for (const { people } of [needs.food, needs.water, needs.heat]) expect(people).toBeGreaterThan(0);
    expect(needs.food.days).toBeGreaterThan(0);

    const facts = await readAdvisorFacts({ ...sessionApi, trade });
    expect(facts.arrivals.cityKnown).toBe(prestige.level > 0);
  } finally {
    bench.stop();
  }
}, 60000);
