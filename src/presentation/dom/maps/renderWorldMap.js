import { HAMLET_ACCESS } from '../../../core/persistence/hamlet/hamletAccess.js';
import { html } from '../shell/safeHtml.js';
import { goodIcon, goodLabel } from '../shell/CatalogVocabulary.js';
import { formatSatisfaction } from '../../../shared/trade-catalog/satisfaction.js';

/** Goods by their picture and their name, under a word that says what they are; nothing when there is none. @param {string} title @param {readonly string[]} goods */
function renderGoods(title, goods) {
  if (goods.length === 0) return '';
  return html`
      <h4 class="world-map-panel-heading">${title}</h4>
      <ul class="world-map-goods">${goods.map((good) => html`<li><span aria-hidden="true">${goodIcon(good)}</span> ${goodLabel(good)}</li>`)}</ul>`;
}

const RELATION_STATUS_LABEL = { active: 'Commerce actif', suspended: 'Suspendu', expired: 'Expiré' };
const RELATION_STATUS_CLASS = { active: 'open', suspended: 'closed', expired: 'closed' };

/**
 * @param {Awaited<ReturnType<import('../../../contexts/geography/application/queries/buildWorldMapView.js').buildWorldMapView>>} view
 * @param {string | null} cityId
 * @param {object|null} tradeInfo
 */
function renderCityPanel(view, cityId, tradeInfo) {
  const city = view.cities.find((item) => item.id === cityId);
  if (!city) {
    return html`
      <div class="trade-map-panel-empty">
        <p>Sélectionnez une ville sur la carte</p>
      </div>`;
  }

  const character = city.visited && tradeInfo ? tradeInfo.character : [];
  const tradeBlock = city.visited && tradeInfo ? renderTradeBlock(tradeInfo) : '';

  return html`
    <div class="trade-map-panel-inner" data-city-id="${city.id}">
      <div class="trade-map-panel-header">
        <div class="trade-map-panel-title-group">
          <h3 class="trade-map-panel-city">${city.name}</h3>
        </div>
        <span class="trade-map-panel-category">${city.country}</span>
      </div>
      <p class="trade-map-panel-desc">${city.description}</p>
      ${character.length > 0 ? html`<p class="trade-map-panel-desc">Caractère : <strong>${character.join(', ')}</strong></p>` : ''}
      ${renderGoods('Vend', city.sells)}
      ${renderGoods('Recherche', city.wants)}
      ${tradeBlock}
    </div>`;
}

/**
 * @param {{ relation: object|null, entry: object|null, sales: object[], satisfaction: number|null, satisfactionTier: string|null }} tradeInfo
 */
function renderTradeBlock({ relation, entry, sales, satisfaction, satisfactionTier }) {
  if (!entry) return '';

  const status = relation?.status ?? null;
  const statusLabel = status ? (RELATION_STATUS_LABEL[status] ?? status) : 'Pas de relation';
  const statusClass = status ? (RELATION_STATUS_CLASS[status] ?? 'closed') : 'closed';

  // Last-month sales summary — quick glance only; the full log lives in the exchange modal.
  const lastMonthSales = sales.slice(0, entry.wants.length * 2);
  const salesLines = lastMonthSales.length > 0
    ? lastMonthSales.map((s) => {
        const qty = s.quantity ?? 0;
        const customs = s.customsCollected ?? 0;
        return html`<li>${s.good ?? s.foodType} — ${qty} unités · douane <strong>${customs} €</strong></li>`;
      })
    : html`<li>Aucune vente récente</li>`;

  return html`
    <div class="trade-map-trade-block">
      <div class="trade-map-trade-header">
        <span class="trade-map-panel-route ${statusClass}">${statusLabel}</span>
        <button type="button" class="trade-map-exchanges-btn" data-action="open-city-exchange" title="Échanges et décisions" aria-label="Échanges et décisions">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h13v14H6a2 2 0 0 1-2-2V5z"/><path d="M17 9h3v8a2 2 0 0 1-2 2h-1"/><path d="M7 9h7M7 12h7M7 15h4"/></svg>
        </button>
      </div>
      ${status === 'active' ? html`
        <p class="trade-map-trade-satisfaction">Climat des affaires : <strong>${formatSatisfaction(satisfaction)} (${satisfactionTier})</strong></p>
        <div class="trade-map-trade-recent">
          <p class="trade-map-trade-recent-label">Dernières ventes :</p>
          <ul class="trade-map-trade-sales-list">${salesLines}</ul>
        </div>` : ''}
    </div>`
;
}

export function renderWorldMapShell() {
  return html`
    <div class="world-map-body">
      <div class="world-map-host" id="world-map-host">
        <div id="world-map-view" class="world-map-view" aria-label="Carte hexagonale du monde"></div>
        <p id="world-map-waiting" class="world-map-waiting" role="status" hidden></p>
      </div>
      <div class="trade-map-panel" id="world-map-panel" tabindex="-1"></div>
    </div>`;
}

/** Shown where a hamlet could be entered: the map is read-only, the carousel in the game switches hamlet. */
const CHANGE_HAMLET_IN_GAME_NOTE = html`<p class="trade-map-panel-active-note">Pour changer de hameau, utilisez le carrousel dans le jeu.</p>`;

/**
 * @param {Awaited<ReturnType<import('../../../contexts/geography/application/queries/buildWorldMapView.js').buildWorldMapView>>} view
 * @param {string | null} hamletId
 */
export function renderWorldHamletPanel(view, hamletId) {
  const hamlet = view.hamlets.find((item) => item.id === hamletId);
  if (!hamlet) {
    return html`
      <div class="trade-map-panel-empty">
        <p>Sélectionnez un hameau sur la carte</p>
      </div>`;
  }

  const description = hamlet.isCastle
    ? 'Votre premier hameau, au pied du château abandonné où dormait votre trésor.'
    : 'Ses terres décident de la nature que vous y trouverez en arrivant.';
  let statusText = 'Verrouillé';
  let statusClass = 'closed';
  let actionHtml = html`<p class="trade-map-panel-active-note">Ce hameau est encore dans les terres sauvages. Une fois ouvert, les terres qui l’entourent seront les vôtres.</p>`;

  // The map only shows; changing hamlet happens in the game, with the hamlet carousel (no page load).
  if (hamlet.access === HAMLET_ACCESS.active) {
    statusText = 'Hameau actif';
    statusClass = 'open';
    actionHtml = CHANGE_HAMLET_IN_GAME_NOTE;
  } else if (hamlet.access === HAMLET_ACCESS.unlocked) {
    statusText = 'Accessible';
    statusClass = 'open';
    actionHtml = CHANGE_HAMLET_IN_GAME_NOTE;
  }

  return html`
    <div class="trade-map-panel-inner" data-hamlet-id="${hamlet.id}">
      <div class="trade-map-panel-header">
        <div class="trade-map-panel-title-group">
          <h3 class="trade-map-panel-city">${hamlet.name}</h3>
        </div>
        <span class="trade-map-panel-route ${statusClass}">${statusText}</span>
      </div>
      <p class="trade-map-panel-desc">
        ${description}
      </p>
      ${renderGoods('Plus qu’autour du château', hamlet.nature.more)}
      ${renderGoods('Moins qu’autour du château', hamlet.nature.less)}
      ${actionHtml}
    </div>`;
}

/** Whose land it is, in a sentence; nothing for water and for a country, whose name is enough. */
function standingOf({ holder, hamletName }) {
  if (holder === 'player') return html`<p class="trade-map-panel-desc">Cette terre est à vous. Hameau : <strong>${hamletName}</strong>.</p>`;
  if (holder !== 'wild') return '';
  return hamletName === null
    ? html`<p class="trade-map-panel-desc">Personne ne tient cette terre.</p>`
    : html`<p class="trade-map-panel-desc">Personne ne tient cette terre. Elle sera à vous quand le hameau <strong>${hamletName}</strong> sera ouvert.</p>`;
}

/** @param {ReturnType<import('../../../contexts/geography/application/queries/describeWorldHex.js').describeWorldHex>} hex */
function renderHexPanel(hex) {
  const land = hex.visited
    ? { name: hex.name, description: hex.description, country: hex.holder === 'player' ? 'Vos terres' : hex.countryName }
    : { name: 'Terre inconnue', description: 'Personne de chez vous n’y est encore allé.', country: 'Pays inconnu' };
  return html`
    <div class="trade-map-panel-inner">
      <div class="trade-map-panel-header">
        <div class="trade-map-panel-title-group">
          <h3 class="trade-map-panel-city">${land.name}</h3>
        </div>
        ${land.country ? html`<span class="trade-map-panel-category">${land.country}</span>` : ''}
      </div>
      <p class="trade-map-panel-desc">${land.description}</p>
      ${hex.visited ? renderHexFacts(hex) : ''}
    </div>`;
}

function renderHexFacts(hex) {
  return html`
      ${standingOf(hex)}
      ${hex.river ? html`<p class="trade-map-panel-desc">Une <strong>rivière</strong> y passe.</p>` : ''}
      ${renderGoods('Dans la nature', hex.nature)}
      ${renderGoods('Exploité ici', hex.worked)}
      ${hex.cities.length > 0 ? html`
      <h4 class="world-map-panel-heading">${hex.holder === null ? 'Villes reliées par la mer' : 'Ville du pays'}</h4>
      <div class="world-map-panel-cities">${hex.cities.map((city) => html`<button type="button" class="world-map-panel-city" data-action="pick-city" data-city-id="${city.id}">${city.name}</button>`)}</div>` : ''}`;
}

/**
 * @param {Awaited<ReturnType<import('../../../contexts/geography/application/queries/buildWorldMapView.js').buildWorldMapView>>} view
 * @param {{ cityId: string | null, hamletId: string | null, hex: object | null }} selection
 * @param {{ tradeInfo: object | null, hexInfo: object | null }} read what the map read of the city, or of the hexagon, that is picked
 */
export function renderWorldMapPanel(view, selection, { tradeInfo, hexInfo }) {
  if (hexInfo) return renderHexPanel(hexInfo);
  return selection.hamletId ? renderWorldHamletPanel(view, selection.hamletId) : renderCityPanel(view, selection.cityId, tradeInfo);
}

/**
 * @param {Awaited<ReturnType<import('../../../contexts/geography/application/queries/buildWorldMapView.js').buildWorldMapView>>} view
 */
export function renderWorldMapStats(view) {
  return `${view.kingdom.unlockedHamlets}/${view.kingdom.totalHamlets} hameaux`;
}
