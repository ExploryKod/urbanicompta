import { formatEuro } from '../../../../contexts/accounting/presentation/formatMoney.js';
import { getSkillDisplay } from '../../../../shared/population/skillCatalog.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { buildingInstanceName, buildingName, scheduleLabel } from '../../shell/CatalogVocabulary.js';
import { confirmModal } from '../../shell/ConfirmModal.js';
import { helpButton } from '../../shell/HelpButton.js';

/** What the paper is called, by the status of the citizen (accounting wording, hand-written on purpose). Who lives on a fortune is paid by nobody. */
export const PAPER_LABELS = Object.freeze({ away: 'Avis de versement', worker: 'Bulletin de paie', unemployed: 'Avis de versement', invalid: 'Avis de versement', administrator: 'Bulletin de traitement' });

/** The words of what the city pays (accounting wording): a sick worker and an invalid resident are paid on the same line of the journal. */
const PUBLIC_PAY_LABELS = Object.freeze({
  household_benefit: () => 'Allocation chômage',
  household_gathering_aid: () => 'Cueillette payée par la ville',
  household_sickness_benefit: ({ absent }) => (absent ? 'Indemnité maladie' : 'Pension d’invalidité'),
  public_wage: () => 'Traitement de fondateur',
});

const CITY = 'La ville';
/** An employer that no longer stands has no row left to be named by. */
const GONE = 'Entreprise fermée';

const shortMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Nothing taken off is "0,00€", not "-0,00€". */
const euros = (centimes) => formatEuro((centimes || 0) / 100);
const percent = (rate) => `${(rate * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const monthLabel = (monthIndex) => scheduleLabel({ unit: 'monthIndex', values: [monthIndex] });

/** @param {import('../../../../contexts/accounting/domain/policies/PayslipReadingPolicy.js').PayslipView} view */
function paperOf(view) {
  if (view.jobs.length > 0 || view.late.length > 0) return PAPER_LABELS.worker;
  return view.publicPays.some(({ type }) => type === 'public_wage') ? PAPER_LABELS.administrator : PAPER_LABELS.unemployed;
}

/**
 * The lines of a payslip, part by part. A line is a label, what it is counted on (`base`, `rate`) and its figure, in the employee's column or in the employer's.
 * @returns {Array<{ title: string, lines: Array<{ label: string, base?: number, rate?: number, amount?: number, employer?: number, total?: boolean }> }>}
 */
function partsOf(view, { regularisation, estimated }, nameOf) {
  // The employer is named on the line only when there are several of them.
  const several = new Set([...view.jobs, ...view.late].map(({ employerId }) => employerId)).size > 1;
  const at = (employerId) => (several ? ` · ${nameOf(employerId)}` : '');
  const pay = view.jobs.flatMap(({ employerId, skill, wage, absent, paid, owed }) => {
    const label = `Salaire · ${getSkillDisplay(skill).label}${at(employerId)}`;
    // Who is off sick is not paid by the employer: the wage is shown, then taken off.
    if (absent) return [{ label, amount: wage }, { label: 'Absence pour maladie', amount: -wage }];
    return [{ label, amount: paid + owed }, ...(owed > 0 ? [{ label: 'Non versé par l’entreprise', amount: -owed }] : [])];
  });
  pay.push(...view.late.map(({ employerId, paid }) => ({ label: `Salaire en retard, versé maintenant${at(employerId)}`, amount: paid })));
  pay.push(...view.publicPays.map((line) => ({ label: `${PUBLIC_PAY_LABELS[line.type](line)}${view.jobs.length > 0 ? ' (versée par la ville)' : ''}`, amount: line.paid })));

  const { base, rate, amount, employerBase, employerRate, employerAmount } = view.contributions;
  const contributions = [
    ...(base > 0 ? [{ label: 'Cotisations sociales', base, rate, amount: -amount }] : []),
    ...(employerBase > 0 ? [{ label: 'Cotisations de l’employeur', base: employerBase, rate: employerRate, employer: employerAmount }] : []),
  ];
  return [
    { title: 'Rémunération', lines: [...pay, { label: 'Brut', amount: view.gross, total: true }] },
    { title: 'Cotisations', lines: [...contributions, { label: 'Net avant impôt', amount: view.netBeforeTax, total: true }] },
    {
      title: 'Impôt sur le revenu',
      lines: [
        { label: 'Impôt retenu', base: view.netBeforeTax, rate: view.netBeforeTax > 0 ? view.tax / view.netBeforeTax : 0, amount: -view.tax },
        { label: estimated ? 'Net estimé' : 'Net payé', amount: view.net, total: true },
        ...(regularisation === 0 ? [] : [{ label: 'Régularisation de l’année, pour tout le foyer', amount: -regularisation }]),
      ],
    },
  ];
}

/** One line of the table; what it is counted on is said under its label where there is no room for its columns. */
function rowOf({ label, base, rate, amount, employer, total = false }) {
  const row = element('tr', total ? 'payslip__total' : null);
  const name = element('th', null, label);
  name.scope = 'row';
  const counted = base !== undefined;
  if (counted) name.append(element('small', 'payslip__counted', `${percent(rate)} de ${euros(base)}`));
  row.append(
    name,
    element('td', 'payslip__basis', counted ? euros(base) : ''),
    element('td', 'payslip__basis', counted ? percent(rate) : ''),
    element('td', null, amount === undefined ? '' : euros(amount)),
    element('td', null, employer === undefined ? '' : euros(employer)),
  );
  return row;
}

function tableOf(parts) {
  const table = element('table', 'payslip__table');
  const head = element('tr');
  for (const [label, className] of [['Libellé'], ['Base', 'payslip__basis'], ['Taux', 'payslip__basis'], ['Montant'], ['Employeur']]) {
    const cell = element('th', className ?? null, label);
    cell.scope = 'col';
    head.append(cell);
  }
  const header = element('thead');
  header.append(head);
  table.append(header);
  for (const { title, lines } of parts) {
    const body = element('tbody');
    const titleRow = element('tr', 'payslip__part');
    const cell = element('th', null, title);
    cell.colSpan = 5;
    cell.scope = 'rowgroup';
    titleRow.append(cell);
    body.append(titleRow, ...lines.map(rowOf));
    table.append(body);
  }
  return table;
}

/** A list of labels and values. @param {string} className @param {Array<[string, string]>} facts */
function factsOf(className, facts) {
  const list = element('dl', className);
  for (const [label, value] of facts) {
    const row = element('div');
    row.append(element('dt', null, label), element('dd', null, value));
    list.append(row);
  }
  return list;
}

/** Who pays, who is paid, and the net in large. */
function summaryOf({ view, estimated }, { firstName, houseType, year, monthIndex }, nameOf) {
  const employers = [...new Set([...view.jobs, ...view.late].map(({ employerId }) => employerId))].map(nameOf);
  const trades = [...new Set(view.jobs.map(({ skill }) => getSkillDisplay(skill).label))];
  const summary = element('section', 'payslip__summary');
  const net = element('div', 'payslip__net');
  const label = element('span', 'payslip__net-label', estimated ? 'Net estimé ' : 'Net payé ');
  label.append(helpButton('house.payslip'));
  net.append(label, element('strong', 'payslip__net-amount', euros(view.net)));
  if (estimated) net.append(element('span', 'payslip__estimate', `Versé début ${monthLabel((monthIndex + 1) % MONTHS_PER_YEAR).toLowerCase()}`));
  summary.append(
    element('h3', 'payslip__paper', `${paperOf(view)} · ${monthLabel(monthIndex)} ${year}`),
    factsOf('payslip__who', [
      [employers.length > 0 ? 'Employeur' : 'Versé par', employers.length > 0 ? employers.join(', ') : CITY],
      ['Habitant', firstName],
      ['Logement', buildingName(houseType)],
      ...(trades.length > 0 ? [['Métier', trades.join(', ')]] : []),
    ]),
    net,
  );
  return summary;
}

/** What the company still owes of the month's wage, said apart: it is paid later, on another payslip. */
function owedNote(view) {
  const owed = view.jobs.reduce((sum, job) => sum + job.owed, 0);
  if (owed === 0) return [];
  const note = element('p', 'payslip__owed', 'Reste dû par l’entreprise : ');
  note.append(element('strong', null, euros(owed)));
  return [note];
}

/** The totals since January. */
function yearToDate({ gross, contribution, tax, net }) {
  const section = element('section');
  section.append(
    element('h3', 'payslip__heading', 'Payé depuis janvier'),
    factsOf('payslip__year-to-date', [['Brut', euros(gross)], ['Cotisations', euros(contribution)], ['Impôt', euros(tax)], ['Net', euros(net)]]),
  );
  return section;
}

const lastMonthOf = ({ months }) => months.findLastIndex((month) => month !== null);

/**
 * The payslips of a citizen: the year and its months to choose from, then the payslip of the month. The running month, estimated, is the one shown first.
 * @param {{ firstName: string, houseType: string, buildings: Record<string, { type: string, companyId?: string | null }>, years: Array<{ year: number, regularisation: number, months: Array<object | null> }> }} payslips
 *   see `getCitizenPayslips` (createAccountingContext.js)
 * @returns {HTMLElement}
 */
export function payslipElement({ firstName, houseType, buildings, years }) {
  const root = element('div', 'payslip');
  const nameOf = (id) => (buildings[id] ? buildingInstanceName(buildings[id].type, buildings[id]) : GONE);

  const show = (yearAt, monthIndex, focused = null) => {
    const { year, months, regularisation } = years[yearAt];
    const strip = element('div', 'payslip__months');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', `Mois de l’année ${year}`);
    months.forEach((month, index) => {
      const button = element('button', 'payslip__month', shortMonth.format(Date.UTC(2000, index, 1)));
      button.type = 'button';
      button.disabled = month === null;
      button.setAttribute('aria-label', `${monthLabel(index)}${month?.estimated ? ', estimation' : ''}`);
      button.setAttribute('aria-pressed', String(index === monthIndex));
      if (month?.estimated) button.append(element('small', null, 'estimé'));
      button.addEventListener('click', () => show(yearAt, index, 'month'));
      strip.append(button);
    });

    const shown = months[monthIndex];
    const paper = shown
      ? [
        summaryOf(shown, { firstName, houseType, year, monthIndex }, nameOf),
        tableOf(partsOf(shown.view, { regularisation: monthIndex === MONTHS_PER_YEAR - 1 && !shown.estimated ? regularisation : 0, estimated: shown.estimated }, nameOf)),
        ...owedNote(shown.view),
        yearToDate(shown.yearToDate),
      ]
      : [element('p', 'payslip__none', `${firstName} n’a encore reçu aucune paie.`)];
    const choices = years.length > 1 ? [yearChoice(yearAt), strip] : [strip];
    root.replaceChildren(...choices, ...paper);
    if (focused === 'month') strip.children[monthIndex].focus();
    else if (focused) root.querySelector(`[data-year-step="${focused}"]`).focus();
  };

  // The years are given the latest first.
  function yearChoice(yearAt) {
    const choice = element('div', 'payslip__years');
    const step = (move, sign, label) => {
      const button = element('button', 'payslip__year-step', sign);
      button.type = 'button';
      button.dataset.yearStep = String(move);
      button.setAttribute('aria-label', label);
      const target = years[yearAt - move];
      // Kept in reach of the keyboard at the end of the years, so that the focus has a place to stay.
      button.setAttribute('aria-disabled', String(!target));
      button.addEventListener('click', () => { if (target) show(yearAt - move, lastMonthOf(target), String(move)); });
      return button;
    };
    choice.append(step(-1, '‹', 'Année précédente'), element('strong', null, `Année ${years[yearAt].year}`), step(1, '›', 'Année suivante'));
    return choice;
  }

  const first = years.findIndex((year) => lastMonthOf(year) !== -1);
  if (first === -1) show(0, -1);
  else show(first, lastMonthOf(years[first]));
  return root;
}

/**
 * Opens the payslips of a citizen in the game's modal.
 * @param {{ accounting: { getCitizenPayslips: (params: { houseId: string, citizenId: string }) => Promise<object> }, houseId: string, resident: { id: string, firstName: string, status: string } }} params
 */
export async function openPayslips({ accounting, houseId, resident }) {
  const payslips = await accounting.getCitizenPayslips({ houseId, citizenId: resident.id });
  await confirmModal({
    title: `${resident.firstName} · ${PAPER_LABELS[resident.status].toLowerCase()}`,
    message: '',
    content: payslipElement(payslips),
    confirmLabel: 'Fermer',
    cancelLabel: null,
  });
}
