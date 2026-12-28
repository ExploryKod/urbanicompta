import { billedOf, sitePercent } from '../../../contexts/construction/application/queries/ReadConstructionSite.js';
import { depositKindsOf } from '../../../shared/building-catalog/depositQueries.js';
import { NO_DEMOLITION_CONSEQUENCE, demolitionConsequenceLines } from '../shell/BuildingNotifications.js';
import { buildingIconHtml, buildingInstanceName, buildingName, goodAmount, goodIcon, goodLabel } from '../shell/CatalogVocabulary.js';
import { confirmModal } from '../shell/ConfirmModal.js';
import { renderRichText } from '../shell/richText.js';
import { raw } from '../shell/safeHtml.js';
import { siteLossText, siteName } from './constructionSiteModal.js';

/**
 * What stands in the way of a road: one line each (its icon, its name, its consequences behind a "?", and the button that sacrifices or spares it).
 *
 * @typedef {{ key: string, x: number, y: number } & (
 *   { kind: 'building', type: string, row: object | null, consequences: import('../shell/BuildingNotifications.js').DemolitionConsequences | null }
 *   | { kind: 'site', site: import('../../../contexts/construction/domain/policies/SiteWorkPolicy.js').ConstructionSite }
 *   | { kind: 'nature', type: string, stocks: Record<string, number> }
 * )} RoadObstacleFacts `consequences`: null for a building with no books, whose loss brings nothing down
 */

/** @param {RoadObstacleFacts} obstacle */
function nameOf(obstacle) {
  switch (obstacle.kind) {
    case 'building': return buildingInstanceName(obstacle.type, obstacle.row);
    case 'site': return `${siteName(obstacle.site)}, en chantier`;
    case 'nature': return buildingName(obstacle.type);
    default: throw new Error(`[roads] an obstacle of a road has no kind "${obstacle.kind}"`);
  }
}

/**
 * What losing the obstacle does, as the text of a modal (richText.js).
 * @param {RoadObstacleFacts} obstacle
 * @returns {string}
 */
export function obstacleConsequences(obstacle) {
  if (obstacle.kind === 'site') return `Travaux faits à **${sitePercent(obstacle.site)} %**.\n\n${siteLossText(billedOf(obstacle.site) / 100)}`;
  if (obstacle.kind === 'building') {
    const lines = obstacle.consequences ? demolitionConsequenceLines(obstacle.consequences) : [];
    return lines.join('\n\n') || NO_DEMOLITION_CONSEQUENCE;
  }
  const lost = depositKindsOf(obstacle.type)
    .map((kind) => ({ kind, units: Math.floor(obstacle.stocks[kind] ?? 0) }))
    .filter(({ units }) => units > 0);
  if (lost.length === 0) return NO_DEMOLITION_CONSEQUENCE;
  return `Ce que la ville ne pourra plus y prendre :\n\n${lost.map(({ kind, units }) => `- ${goodIcon(kind)} **${goodLabel(kind)}** : ${goodAmount(kind, units)}`).join('\n')}`;
}

/** A copy of an icon the page already draws, so that it is decided in one place. @param {string} selector */
function iconOfPage(selector) {
  const icon = document.querySelector(`${selector} svg`);
  if (!icon) throw new Error(`[roads] the page has no icon at "${selector}"`);
  const copy = icon.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  return copy;
}

/** @param {RoadObstacleFacts} obstacle */
function iconElement(obstacle) {
  const icon = document.createElement('span');
  icon.className = 'road-obstacle__icon';
  icon.setAttribute('aria-hidden', 'true');
  if (obstacle.kind === 'nature') {
    // The catalog draws no icon for a piece of nature: it shows what is mostly taken from it, or the sign of nature when it holds nothing
    const [kind] = depositKindsOf(obstacle.type);
    if (kind) icon.textContent = goodIcon(kind);
    else icon.append(iconOfPage('#hud-pop-tab-ressources-nature'));
    return icon;
  }
  icon.innerHTML = raw(buildingIconHtml(obstacle.kind === 'site' ? obstacle.site.type : obstacle.type));
  return icon;
}

/**
 * @param {RoadObstacleFacts} obstacle
 * @param {(sacrificed: boolean) => void} onChoice
 */
function obstacleElement(obstacle, onChoice) {
  const name = nameOf(obstacle);
  const place = `(${obstacle.x}, ${obstacle.y})`;

  const item = document.createElement('li');
  item.className = 'road-obstacle';
  const line = document.createElement('div');
  line.className = 'road-obstacle__line';

  const label = document.createElement('span');
  label.className = 'road-obstacle__name';
  label.textContent = name;
  label.title = name;
  const at = document.createElement('span');
  at.className = 'road-obstacle__place';
  at.textContent = place;

  const details = document.createElement('div');
  details.className = 'road-obstacle__details';
  details.id = `road-obstacle-${obstacle.key.replace(/[^\w-]/g, '-')}`;
  details.hidden = true;
  renderRichText(details, obstacleConsequences(obstacle));

  const ask = document.createElement('button');
  ask.type = 'button';
  ask.className = 'help-btn';
  ask.textContent = '?';
  ask.setAttribute('aria-label', `Conséquences : ${name} ${place}`);
  ask.setAttribute('aria-controls', details.id);
  ask.setAttribute('aria-expanded', 'false');
  ask.addEventListener('click', () => {
    details.hidden = !details.hidden;
    ask.setAttribute('aria-expanded', String(!details.hidden));
  });

  const destroy = document.createElement('button');
  destroy.type = 'button';
  destroy.className = 'road-obstacle__destroy';
  destroy.append(iconOfPage('#bulldoze-btn'));
  destroy.setAttribute('aria-label', `Détruire : ${name} ${place}`);
  const show = (sacrificed) => {
    destroy.setAttribute('aria-pressed', String(sacrificed));
    destroy.title = sacrificed ? 'Sera détruit' : 'Épargné';
    item.classList.toggle('road-obstacle--spared', !sacrificed);
  };
  show(true);
  destroy.addEventListener('click', () => {
    const sacrificed = destroy.getAttribute('aria-pressed') !== 'true';
    show(sacrificed);
    onChoice(sacrificed);
  });

  line.append(iconElement(obstacle), label, at, ask, destroy);
  item.append(line, details);
  return item;
}

/**
 * Asked before a road is laid through what stands in its way: the player picks what is sacrificed (all of it at first). Nothing is touched here.
 * @param {ReadonlyArray<RoadObstacleFacts>} obstacles
 * @returns {Promise<Set<string> | null>} the keys of what is sacrificed, or null when the player gives the road up
 */
export async function askRoadObstacles(obstacles) {
  const sacrificed = new Set(obstacles.map(({ key }) => key));
  let confirmButton = null;
  const nameAnswer = () => {
    confirmButton.textContent = sacrificed.size > 0 ? `Détruire (${sacrificed.size}) et construire` : 'Construire sans détruire';
  };
  const list = document.createElement('ul');
  list.className = 'road-obstacles';
  list.append(...obstacles.map((obstacle) => obstacleElement(obstacle, (chosen) => {
    if (chosen) sacrificed.add(obstacle.key);
    else sacrificed.delete(obstacle.key);
    nameAnswer();
  })));

  const confirmed = await confirmModal({
    title: obstacles.length > 1 ? `${obstacles.length} obstacles sur la route` : 'Un obstacle sur la route',
    message: 'La destruction est **définitive**. La route s’interrompt là où vous **épargnez** un obstacle.',
    content: list,
    confirmLabel: '',
    cancelLabel: 'Annuler',
    onOpen: ({ confirm }) => {
      confirmButton = confirm;
      nameAnswer();
    },
  });
  return confirmed ? sacrificed : null;
}
