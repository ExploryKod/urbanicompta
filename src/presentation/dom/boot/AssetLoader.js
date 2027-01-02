import { updateSpeedDisplay } from './SpeedControls.js';
import { getKenneyCityKitMeshAdapter } from '../../three/adapters/kenney-city-kit/KenneyCityKitMeshAdapter.js';
import { getKenneyNatureTerrainAdapter } from '../../three/adapters/kenney-nature-terrain/KenneyNatureTerrainAdapter.js';
import { getKenneyNaturePropAdapter } from '../../three/adapters/kenney-nature-props/KenneyNaturePropAdapter.js';
import loaderManager from '../shell/LoaderManager.js';
import { applyTerrainDisplayCssVariables } from '../../../shared/terrain-catalog/applyTerrainDisplayCssVariables.js';

export async function loadGameAssets(assetManager) {
  applyTerrainDisplayCssVariables();
  await assetManager.initializeTerrains();

  // Asked for together: each waits for the network, not for the other
  const ground = getKenneyNatureTerrainAdapter().initialize((done, total) => void loaderManager.step('ground', { done, total }));
  const catalog = Promise.all([getKenneyNaturePropAdapter().initialize(), getKenneyCityKitMeshAdapter().initialize()]);
  await Promise.all([ground.then(() => loaderManager.step('catalog')), catalog]);
  await loaderManager.step('controls');

  const initUI = () => updateSpeedDisplay();
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(initUI, { timeout: 1000 });
  } else {
    setTimeout(initUI, 100);
  }
}

/**
 * @param {{ registerButton?: (id: string, button: HTMLElement) => void } | null} [buttonStateManager]
 */
export function initButtonStateRegistry(buttonStateManager = null) {
  if (!buttonStateManager) {
    console.warn('⚠️ ButtonStateManager not available');
    return;
  }
}
