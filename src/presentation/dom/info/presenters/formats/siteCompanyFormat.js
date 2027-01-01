/**
 * A construction company's staff and yard — pure format (no DOM, no I/O). Its workers are told trade by trade: they are not paid the same.
 */
import { crewFactsOf, crewsOfRow, foundersIn, hiredIn, paidIn } from '../../../../../shared/building-catalog/siteCrewQueries.js';
import { HEALTH_LABELS } from '../../../../../shared/population/HealthFactorCatalog.js';
import { MEAL_LABELS } from '../../../../../shared/population/MealCatalog.js';
import { getSkillDisplay } from '../../../../../shared/population/skillCatalog.js';
import { formatEuro } from '../../../../../contexts/accounting/presentation/formatMoney.js';
import { goodLabel } from '../../../shell/CatalogVocabulary.js';
import { staffingStatusLine } from './staffingReasonFormat.js';

const ROLES = Object.freeze({ organiser: 'Organisateurs', builder: 'Bâtisseurs' });

function wageOf(vm, skill) {
  const wage = vm.wagesByTrade?.[skill];
  if (!Number.isFinite(wage)) throw new Error(`[staff tab] the view-model carries no wage for the trade "${skill}" of ${vm.uniqueId}`);
  return wage;
}

/**
 * @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm
 * @returns {import('../../buildingInfoTypes.js').InfoKvPanelModel}
 */
export function formatSiteCompanyStaffModel(vm) {
  const crews = crewsOfRow(vm.buildingRow);
  const { sector } = vm.buildingRow.employees;
  const rule = vm.employment.getStaffingRule(vm.buildingType);
  const absent = crews.reduce((sum, crew) => sum + hiredIn(crew) - paidIn(crew), 0);
  const weakened = crews.reduce((sum, crew) => sum + crew.weakened, 0);
  const founders = crews.reduce((sum, crew) => sum + foundersIn(crew), 0);
  const wages = crews.reduce((sum, crew) => sum + paidIn(crew) * wageOf(vm, crew.skill), 0);
  const statusLine = staffingStatusLine(vm);
  return {
    sections: [{
      title: 'Employés',
      rows: [
        { label: 'Secteur', value: `${sector} : ${vm.employment.getSectorName(sector)}` },
        ...(rule ? [{ label: 'Priorité', value: `${rule.priority}` }] : []),
        ...crews.map((crew) => ({
          label: `${ROLES[crew.role]} · ${getSkillDisplay(crew.skill).label}`,
          value: `${hiredIn(crew)}/${crew.posts}, ${wageOf(vm, crew.skill) > 0 ? `à ${formatEuro(wageOf(vm, crew.skill))} chacun par mois` : 'par don'}`,
        })),
        ...(founders > 0 ? [{ label: 'Fondateurs, sans salaire', value: `${founders}` }] : []),
        ...(absent > 0 ? [{ label: HEALTH_LABELS.absentWorkers, value: `${absent}` }] : []),
        ...(weakened > 0 ? [{ label: MEAL_LABELS.weakenedWorkers, value: `${weakened} aujourd’hui` }] : []),
        ...(wages > 0
          ? [{ label: 'Coût des salariés', value: `${formatEuro(wages)} de salaires + ${formatEuro(wages * vm.employerContributionRate)} de cotisations patronales par mois, dus même sans chantier` }]
          : []),
        ...(statusLine ? [{ label: 'Pourvoi', value: statusLine }] : []),
      ],
    }, {
      title: 'Embauche',
      rows: [{ label: 'Bâtisseurs', value: 'Leur nombre suit les chantiers ouverts. Un poste ouvert dure jusqu’à la fin du mois.' }],
    }],
  };
}

/** The rows of the state tab: its level, and what its yard holds. @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm @returns {Array<{ label: string, value: string }>} */
export function siteCompanyStateRows({ buildingType, buildingRow }) {
  const { yardGoods, levels } = crewFactsOf(buildingType);
  return [
    { label: 'Niveau', value: `${buildingRow.employees.crewLevel} sur ${levels.length}` },
    ...Object.entries(yardGoods).map(([good, most]) => ({ label: `${goodLabel(good)} dans la cour`, value: `${buildingRow.stocks[good]} sur ${most}` })),
  ];
}
