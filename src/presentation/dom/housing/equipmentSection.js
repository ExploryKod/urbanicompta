import '../styles/modals/house-equipment.css';
import { formatEuro } from '../../../contexts/accounting/presentation/formatMoney.js';
import { EQUIPMENT_NEEDS, equipmentOf } from '../../../shared/equipment/EquipmentCatalog.js';
import { confirmModal } from '../shell/ConfirmModal.js';
import { buildingName, goodIcon, goodLabel, goodUnit, typesHoldingRole } from '../shell/CatalogVocabulary.js';
import { renderRichText } from '../shell/richText.js';

/** What an icon says of its state, besides its colours. */
const STATE_WORDS = Object.freeze({ owned: 'dans la maison', idle: 'à l’arrêt', ordered: 'commandé', affordable: 'à acheter', dear: 'trop cher pour cette maison', unmade: 'pas encore fabriqué' });
const STATE_MARKS = Object.freeze({ idle: '⚠️', ordered: '⏳' });

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const priceWords = (price) => (price === 0 ? 'Gratuit' : formatEuro(price / 100));

/** What the player reads before he answers. @param {import('../../../composition/equipmentDesk.js').EquipmentItem} item @param {number} spend */
function storyOf({ id, state, why, price }, spend) {
  const { gives, needs } = equipmentOf(id);
  const standing = {
    owned: '✅ **Dans la maison.** Il y reste, même si ses habitants partent.',
    idle: `⚠️ **À l’arrêt** : ${why}.`,
    ordered: `⏳ **Commandé** : ${why}.`,
    dear: `La maison peut dépenser **${formatEuro(Math.max(0, spend) / 100)}** : elle garde de quoi vivre un mois.`,
    unmade: `Il faut un bâtiment « **${typesHoldingRole('producer', [id]).map(buildingName).join(' », « ')}** ».`,
    affordable: null,
  }[state];
  return [
    `**${gives}.**`,
    needs.length > 0 ? `Il lui faut ${needs.map((need) => `${goodIcon(EQUIPMENT_NEEDS[need].good)} ${EQUIPMENT_NEEDS[need].label}`).join(' et ')}.` : null,
    price !== null && ['affordable', 'dear', 'unmade'].includes(state) ? `Prix : **${priceWords(price)}**` : null,
    standing,
  ].filter((line) => line !== null).join('\n\n');
}

/** The equipment, and the answers the player can give: for this house, or for all those that can pay. @returns {Promise<boolean>} whether something was ordered or given up */
async function openEquipment(desk, houseId, item, spend) {
  let close = null;
  let changed = false;
  const content = element('div', 'equipment-file');
  const words = element('div');
  renderRichText(words, storyOf(item, spend));
  const answers = element('div', 'equal-answers');
  const offer = (label, act) => {
    const button = element('button', 'modal-btn secondary', label);
    button.type = 'button';
    button.addEventListener('click', async () => {
      for (const one of answers.children) one.disabled = true;
      await act();
      changed = true;
      close();
    });
    answers.append(button);
  };
  const { id, state, price, buyers } = item;
  if (state === 'affordable') offer('Pour cette maison', () => desk.order({ id, houseId }));
  if (buyers > (state === 'affordable' ? 1 : 0)) {
    const total = price === 0 ? '' : ` (${formatEuro((price * buyers) / 100)} en tout)`;
    offer(buyers > 1 ? `Pour les ${buyers} maisons qui le peuvent${total}` : 'Pour la maison qui le peut', () => desk.order({ id, houseId: null }));
  }
  if (state === 'ordered') offer('Annuler la commande', () => desk.cancel({ id, houseId }));
  content.append(words);
  if (answers.children.length > 0) content.append(answers);
  await confirmModal({
    title: `${goodIcon(id)} ${goodLabel(id)}`, message: null, content, confirmLabel: 'Fermer', cancelLabel: null, onOpen: ({ confirm }) => { close = () => confirm.click(); },
  });
  return changed;
}

function itemButton(item, open) {
  const button = element('button', 'equipment__item');
  button.type = 'button';
  button.dataset.state = item.state;
  button.setAttribute('aria-label', `${goodLabel(item.id)} : ${STATE_WORDS[item.state]}`);
  const icon = element('span', 'equipment__icon', goodIcon(item.id));
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon, element('span', 'equipment__name', goodLabel(item.id)));
  if (STATE_MARKS[item.state]) {
    const mark = element('span', 'equipment__mark', STATE_MARKS[item.state]);
    mark.setAttribute('aria-hidden', 'true');
    button.append(mark);
  }
  button.addEventListener('click', open);
  return button;
}

/**
 * The equipment of a house on its sheet: its fire and its logs, then an icon for each thing it can have, in colour once it is there. A tent has its fire only.
 * @param {{ desk: ReturnType<typeof import('../../../composition/equipmentDesk.js').createEquipmentDesk>, houseId: string }} house
 * @returns {Promise<HTMLElement>}
 */
export async function equipmentSection({ desk, houseId }) {
  const section = element('section', 'equipment');
  const draw = async () => {
    const { hearth, wood, items, spend } = await desk.describe(houseId);
    const title = element('h3', 'building-summary__heading', items.length > 0 ? 'Équipements' : 'Feu');
    const fire = element('p', 'equipment__fire');
    fire.append(element('span', null, `${hearth.emoji} ${hearth.label}`));
    if (wood) {
      const logs = element('span', null, `${goodIcon(wood.good)} ${wood.held}/${wood.room} ${goodUnit(wood.good, wood.room)}`);
      logs.dataset.short = String(wood.held === 0);
      fire.append(logs);
    }
    section.replaceChildren(title, fire);
    if (items.length === 0) return;
    const list = element('ul', 'equipment__list');
    list.append(...items.map((item) => {
      const line = element('li');
      line.append(itemButton(item, async () => {
        if (await openEquipment(desk, houseId, item, spend)) await draw();
      }));
      return line;
    }));
    section.append(list);
  };
  await draw();
  return section;
}
