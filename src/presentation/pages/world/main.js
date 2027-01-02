import { bootSiteChrome } from '../site/bootSiteChrome.js';
import { followsLinkHere } from '../site/followsLinkHere.js';
import loaderManager from '../../dom/shell/LoaderManager.js';
import { redirectToLandingUnlessWorldEntryAllowed } from '../site/bootSession.js';
import { bootMapContexts } from '../../../composition/bootMapContexts.js';
import { WorldMapController } from '../../dom/maps/WorldMapController.js';
import { initCheatCodePrompt } from '../../dom/shell/CheatCodePrompt.js';

bootSiteChrome({ legalFooter: false });

async function main() {
  if (redirectToLandingUnlessWorldEntryAllowed()) {
    return;
  }

  const root = document.getElementById('map-root');
  if (!root) {
    throw new Error('world map root not found');
  }

  const fromHamlet = new URLSearchParams(window.location.search).get('hamlet');
  const { mapApi } = await bootMapContexts({ hamletId: fromHamlet });
  const exitLink = document.querySelector('.map-page-exit-btn');
  if (exitLink && fromHamlet) exitLink.href = `/game/${fromHamlet}`;
  exitLink?.addEventListener('click', (event) => { if (followsLinkHere(event)) loaderManager.leaveForGame(); });
  initCheatCodePrompt();
  const controller = new WorldMapController(root, { mapApi });
  await controller.init();
}

main().catch((error) => {
  console.error('[world] bootstrap failed:', error);
});
