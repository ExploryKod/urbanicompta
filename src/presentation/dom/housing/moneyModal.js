import { formatEuro } from '../../../contexts/accounting/presentation/formatMoney.js';
import { confirmModal } from '../shell/ConfirmModal.js';
import { showSuccessToast, showWarningToast } from '../shell/ToastNotifier.js';
import { el } from './dom.js';
import { euros } from './houseFileModel.js';

/** What the city's money can be put aside for. */
const USES = Object.freeze({
  capital: {
    title: 'Un capital pour la SCI',
    message: (missing) => `Il lui manque **${euros(missing)}** pour bâtir cette maison.\n\nCe capital **ne revient pas** au Trésor. La SCI paie le terrain à la ville, puis touche les loyers.`,
    label: 'Apporter', done: (amount) => `${formatEuro(amount)} apportés à la SCI.`, give: (desk, amount) => desk.giveCapital(amount),
  },
  fund: {
    title: 'De l’argent pour les prêts',
    message: (missing) => `Il manque **${euros(missing)}** pour ce prêt.\n\nL’argent réservé **ne peut plus servir** à autre chose. Les remboursements y reviennent.`,
    label: 'Réserver', done: (amount) => `${formatEuro(amount)} réservés aux prêts.`, give: (desk, amount) => desk.reserveForLoans(amount),
  },
});

/**
 * The player takes money out of the Treasury so that a house can be paid: what lacks is proposed, he may give more.
 * @param {ReturnType<import('../../../composition/housingDesk.js').createHousingDesk>} desk
 * @param {{ use: 'capital' | 'fund', missing: number, available: number }} params centimes; `available`: what the city can spend
 * @returns {Promise<boolean>} whether money moved
 */
export async function giveMoney(desk, { use, missing, available }) {
  const { title, message, label, done, give } = USES[use];
  const field = el('div', 'housing-amount');
  const input = el('input');
  Object.assign(input, { type: 'number', inputMode: 'numeric', min: '1', step: '1', value: String(Math.ceil(missing / 100)), id: `housing-money-${use}` });
  const name = el('label', null, 'Somme, en euros');
  name.htmlFor = input.id;
  const controls = el('div', 'housing-amount__controls');
  controls.append(input);
  field.append(name, controls, el('p', 'home-note', `La ville peut dépenser ${euros(Math.max(0, available))}.`));
  const accepted = await confirmModal({
    title, message: message(missing), content: field, confirmLabel: label, cancelLabel: 'Annuler',
    onOpen: ({ confirm }) => {
      const check = () => { confirm.disabled = !(Number.isInteger(Number(input.value)) && Number(input.value) > 0 && Number(input.value) * 100 <= available); };
      input.addEventListener('input', check);
      check();
    },
  });
  if (!accepted) return false;
  const amount = Number(input.value);
  const given = await give(desk, amount);
  if (given) showSuccessToast(done(amount));
  else showWarningToast('La ville n’a pas cette somme.');
  return given;
}
