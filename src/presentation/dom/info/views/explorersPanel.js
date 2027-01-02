import '../../styles/modals/explorers.css';
import { getSharedEventBus } from '../../../../composition/sharedEventBus.js';
import { explorerStage, mealsForGroups } from '../../../../shared/population/ExpeditionPolicy.js';
import { EXPEDITION_MAX_GROUPS, EXPEDITION_PAY, EXPLORER_WORDS } from '../../../../shared/population/ImmigrationCatalog.js';
import { EXPLORER_POST, FORAGER_POST, FOUNDER_POSTS } from '../../../../shared/population/FounderPostCatalog.js';
import { skillNameInSentence } from '../../../../shared/population/skillCatalog.js';
import { buildingName } from '../../shell/CatalogVocabulary.js';
import { gatheringSentence, wildFoodKeeps } from '../../shell/gatheringWords.js';
import { renderRichText } from '../../shell/richText.js';
import { tellPlayer } from '../../alerts/playerMessages.js';
import { explorerWords } from '../presenters/formats/houseMovesFormat.js';

/**
 * The first tab of the founders' house: how their gathering goes, then every explorer of the hamlet, whose bag the player prepares and who leaves when he says so
 * (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md). It follows the game: read again each turn, until the sheet is closed.
 */

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const plural = (count, one) => `${count} ${one}${count > 1 ? 's' : ''}`;

function button(className, text, key, run) {
  const node = el('button', className, text);
  node.type = 'button';
  // What is focused is found again after the panel is drawn anew.
  node.dataset.key = key;
  node.addEventListener('click', run);
  return node;
}

/** The meals in the bag, over those it waits for. */
function bagBar({ meals, groups }) {
  const goal = mealsForGroups(groups);
  const box = el('div', 'explorer-card__bag');
  const bar = el('div', 'explorer-card__bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', 'Repas dans son sac');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(goal));
  bar.setAttribute('aria-valuenow', String(Math.min(meals, goal)));
  const fill = el('span', '');
  fill.style.width = `${Math.min(100, (100 * meals) / goal)}%`;
  bar.append(fill);
  box.append(el('span', '', '🎒 Son sac'), el('strong', '', `${meals} / ${goal} repas`), bar);
  return box;
}

/** How far he will go: a city for each group, and as many days as meals. */
function goalChoice({ id, bag }, act, desk) {
  const choice = el('div', 'explorer-card__goals');
  choice.setAttribute('role', 'group');
  choice.setAttribute('aria-label', 'Villes à visiter');
  choice.append(...Array.from({ length: EXPEDITION_MAX_GROUPS }, (_, index) => {
    const groups = index + 1;
    const chosen = groups === bag.groups;
    const node = button(`explorer-card__goal${chosen ? ' is-chosen' : ''}`, undefined, `${id}:${groups}`, () => { if (!chosen) void act(() => desk.prepareExplorer({ houseId: id, groups })); });
    node.setAttribute('aria-pressed', String(chosen));
    node.append(el('strong', '', plural(groups, 'ville')), el('span', '', `${mealsForGroups(groups)} repas · ${mealsForGroups(groups)} jours`));
    return node;
  }));
  return choice;
}

function explorerCard(explorer, { turn, homeId, gathering }, act, desk) {
  const { id, type, atHome, traveller } = explorer;
  const stage = explorerStage(explorer);
  const card = el('article', 'explorer-card');
  card.append(el('h4', 'explorer-card__name', `${EXPLORER_WORDS.emoji} ${[buildingName(type), ...(traveller ? [traveller.trade ? `${traveller.firstName}, ${skillNameInSentence(traveller.trade)}` : traveller.firstName] : [])].join(' · ')}`),
    el('p', `explorer-card__state is-${stage}`, `${explorerWords(explorer, turn)}.`));
  const others = stage === 'away' ? atHome : atHome - 1;
  if (others > 0) card.append(el('p', 'explorer-card__note', `${plural(others, 'autre')} dans cette maison : un seul voyage à la fois.`));
  if (stage === 'away') return card;

  card.append(bagBar(explorer.bag), goalChoice(explorer, act, desk));
  if (stage === 'packing' && id === homeId && gathering.perDay <= gathering.toFeed) {
    card.append(el('p', 'explorer-card__note', 'Son sac se remplit de ce qui reste une fois tout le monde nourri. La cueillette ne laisse aucun surplus en ce moment.'));
  }
  const order = (leaves) => act(async () => {
    if (!(await desk.orderExplorer({ houseId: id, leaves }))) throw new Error('son sac n’est pas encore plein');
  });
  if (stage === 'ready') card.append(button('explorer-card__order', `Faire partir · ${EXPEDITION_PAY} €`, `${id}:order`, () => { void order(true); }));
  if (stage === 'ordered') card.append(button('explorer-card__order is-quiet', 'Annuler le départ', `${id}:order`, () => { void order(false); }));
  return card;
}

/**
 * @param {HTMLElement} container
 * @param {{
 *   load: () => Promise<{ explorers: ReadonlyArray<object>, gathering: object, turn: number }>,
 *   desk: { prepareExplorer: Function, orderExplorer: Function }, homeId: string,
 * }} model `homeId`: the founders' house
 */
export async function mountExplorersPanel(container, { load, desk, homeId }) {
  const panel = el('section', 'explorers');
  container.append(panel);

  const draw = async () => {
    const read = await load();
    const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const forager = FOUNDER_POSTS[FORAGER_POST];
    const gathering = el('div', 'explorers__gathering');
    gathering.append(el('h3', 'explorers__title', `${forager.emoji} ${forager.plural}`), el('p', '', gatheringSentence(read.gathering)),
      el('p', 'explorer-card__note', `Cette nourriture se garde ${wildFoodKeeps()}, puis s’abîme.`));

    const list = el('div', 'explorers__list');
    if (read.explorers.length > 0) list.append(...read.explorers.map((explorer) => explorerCard(explorer, { ...read, homeId }, act, desk)));
    else renderRichText(list, `Aucun ${EXPLORER_WORDS.label.toLowerCase()} n’est nommé.\n> administrator > work`);
    panel.replaceChildren(gathering, el('h3', 'explorers__title', `${EXPLORER_WORDS.emoji} ${FOUNDER_POSTS[EXPLORER_POST].plural}`), list);
    if (focused) panel.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  };
  const act = async (run) => {
    try {
      await run();
      await draw();
    } catch (error) {
      console.error('[explorer] the order could not be given:', error);
      tellPlayer('error', `L’ordre n’a pas pu être donné : ${error.message}`);
    }
  };
  await draw();

  const unsubscribe = getSharedEventBus().subscribe('game.turnAdvanced', () => {
    if (!panel.isConnected) {
      unsubscribe();
      return;
    }
    draw().catch((error) => console.error('[explorer] the panel could not be read again:', error));
  });
}
