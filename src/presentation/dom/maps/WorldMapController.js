import { playSound } from '../../audio/SoundPlayer.js';
import { renderWorldMapPanel, renderWorldMapShell, renderWorldMapStats } from './renderWorldMap.js';
import { mountWorldMap } from '../../world-map/canvas/CanvasWorldMap.js';
import { CityExchangeModal } from './CityExchangeModal.js';
import { html } from '../shell/safeHtml.js';

/** What the map shows, what is picked on it and the panel beside it. */
export class WorldMapController {
  /**
   * @param {HTMLElement} root
   * @param {{ mapApi: object, hamletId: string }} deps `hamletId`: the hamlet the player comes from, picked when the map first opens
   */
  constructor(root, { mapApi, hamletId }) {
    this.root = root;
    this.mapApi = mapApi;
    this.view = null;
    this.selectedCityId = null;
    this.selectedHamletId = hamletId;
    /** @type {{ q: number, r: number } | null} a hexagon where no place stands */
    this.selectedHex = null;
    /** @type {ReturnType<typeof mountWorldMap> | null} */
    this.mapHandle = null;
    /** @type {HTMLElement | null} */
    this.mapHost = null;
    /** The last tradeInfo fetched for the selected city — the "Échanges" button reuses it rather
     * than re-fetching (updatePanel already has it fresh every time the selection changes). */
    this.currentTradeInfo = null;
    this.exchangeModal = new CityExchangeModal();
  }

  /** Shows the map as the world is now: its first time, or again. */
  async show() {
    this.view = await this.mapApi.getWorldMapView();
    if (!this.mapHost) this.mountLayout();
    this.updateStats();
    await this.updatePanel();
    if (this.mapHandle) this.mapHandle.refresh(this.view, this.getSelection());
    else this.mountMap();
  }

  /** What is picked: a city, a hamlet or a hexagon, and the two others null. */
  getSelection() {
    return { cityId: this.selectedCityId, hamletId: this.selectedHamletId, hex: this.selectedHex };
  }

  /** The player picks a place on the map, which is no button. @param {{ cityId?: string, hamletId?: string, hex?: { q: number, r: number } }} picked */
  #press(picked) {
    playSound('click');
    void this.#pick(picked);
  }

  /** @param {{ cityId?: string, hamletId?: string, hex?: { q: number, r: number } }} picked one of the three */
  async #pick({ cityId = null, hamletId = null, hex = null }) {
    this.selectedCityId = cityId;
    this.selectedHamletId = hamletId;
    this.selectedHex = hex;
    this.mapHandle?.refresh(this.view, this.getSelection());
    await this.updatePanel();
  }

  mountLayout() {
    if (!this.view) return;
    this.root.innerHTML = html`${renderWorldMapShell()}`;
    this.mapHost = this.root.querySelector('#world-map-view');
    this.waitingEl = this.root.querySelector('#world-map-waiting');
  }

  mountMap() {
    if (!this.mapHost || !this.view) return;

    this.waitingEl.textContent = 'Chargement de la carte…';
    this.waitingEl.hidden = false;
    this.mapHandle = mountWorldMap(this.mapHost, {
      view: this.view,
      selectedCityId: this.selectedCityId,
      selectedHamletId: this.selectedHamletId,
      selectedHex: this.selectedHex,
      onCitySelected: (cityId) => this.#press({ cityId }),
      onHamletSelected: (hamletId) => this.#press({ hamletId }),
      onHexSelected: (hex) => this.#press({ hex }),
      onReady: () => { this.waitingEl.hidden = true; },
      // Its pictures did not come: the next opening asks for them again.
      onFailed: () => {
        this.mapHandle.destroy();
        this.mapHandle = null;
        this.waitingEl.textContent = 'Les images de la carte n’ont pas pu être chargées. Rouvrez la carte pour réessayer.';
      },
    });
  }

  updateStats() {
    if (!this.view) return;
    const statsEl = document.getElementById('world-map-stats');
    if (statsEl) {
      statsEl.textContent = renderWorldMapStats(this.view);
    }
  }

  async updatePanel() {
    if (!this.view) return;
    const panel = this.root.querySelector('#world-map-panel');
    if (!panel) return;

    const selection = this.getSelection();
    let tradeInfo = null;
    if (selection.cityId) {
      tradeInfo = await this.mapApi.getCityTradeInfo(selection.cityId);
      // Something else was picked while this was read: its own reading draws the panel.
      if (this.selectedCityId !== selection.cityId) return;
    }
    this.currentTradeInfo = tradeInfo;
    const hexInfo = selection.hex ? this.mapApi.describeWorldHex(this.view, selection.hex) : null;
    panel.innerHTML = html`${renderWorldMapPanel(this.view, selection, { tradeInfo, hexInfo })}`;
    panel.scrollTop = 0;
    this.#bindPanelEvents(panel);
  }

  /** Bind the buttons of the panel after each render: the cities a hexagon names, and the "Échanges" of a city. */
  #bindPanelEvents(panel) {
    for (const button of panel.querySelectorAll('[data-action="pick-city"]')) {
      button.addEventListener('click', async () => {
        await this.#pick({ cityId: button.dataset.cityId });
        // The button is gone with what the panel said.
        panel.focus();
      });
    }
    const exchangesBtn = panel.querySelector('[data-action="open-city-exchange"]');
    if (!exchangesBtn) return;
    exchangesBtn.addEventListener('click', () => {
      const cityName = panel.querySelector('.trade-map-panel-city')?.textContent ?? '';
      this.exchangeModal.open({
        cityName,
        sales: this.currentTradeInfo?.sales ?? [],
        entry: this.currentTradeInfo?.entry ?? null,
      });
    });
  }
}
