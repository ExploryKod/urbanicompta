import { billedOf, needsOfSite, sitePercent, subsidyOf, tradesOnSite } from '../../../contexts/construction/application/queries/ReadConstructionSite.js';
import { formatEuro } from '../../../contexts/accounting/presentation/formatMoney.js';
import { siteCompanyTypes } from '../../../shared/building-catalog/siteCrewQueries.js';
import { CASTLE_SITE_KIND, CASTLE_STAGES, CASTLE_STAGE_WORK } from '../../../shared/construction-catalog/CastleCatalog.js';
import { DEFAULT_SITE_PRIORITY, TENT_SITE_KIND, SITE_GATHERING_RANGE, SITE_GOOD_VALUES, SITE_WAITS } from '../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { CASTLE_REGRET_WORDS, castlePace } from '../../../shared/construction-catalog/castleStory.js';
import { companyCanBuild, kindOfSite } from '../../../shared/construction-catalog/constructionSiteQueries.js';
import { BUILDER_POST, DIGGER_POST, FOUNDER_POSTS } from '../../../shared/population/FounderPostCatalog.js';
import { getSkillDisplay } from '../../../shared/population/skillCatalog.js';
import { FIRST_HOUSES_SKILL } from '../../../shared/population/socialCategoryCatalog.js';
import { howToHoldSkill } from '../shell/BuildingNotifications.js';
import { buildingName, goodIcon, goodLabel, namesOfSellers } from '../shell/CatalogVocabulary.js';
import { confirmModal } from '../shell/ConfirmModal.js';
import { capitalNote, companyCanJoin } from './siteCost.js';

/** @typedef {import('../../../contexts/construction/domain/policies/SiteWorkPolicy.js').ConstructionSite} ConstructionSite */

/** What the kind of a site adds to the name of the building. */
const NAME_NOTES = Object.freeze({ [TENT_SITE_KIND]: ' (tente)', [CASTLE_SITE_KIND]: ' (à déconstruire)' });

/** What a site builds, or takes down, in the player's words. @param {{ type: string, replaces: string | null }} site */
export const siteName = (site) => `${buildingName(site.type)}${NAME_NOTES[kindOfSite(site)] ?? ''}`;

function howToFind(skill) {
  if (skill === FIRST_HOUSES_SKILL) {
    return `## Sans salaire\nMettez des **fondateurs** au poste « ${FOUNDER_POSTS[BUILDER_POST].plural} », ou des habitants **sans emploi** à cette activité.\n> administrator > work`;
  }
  const { label, emoji } = getSkillDisplay(skill);
  return [
    `## Avec une entreprise\nIl faut un ${siteCompanyTypes(skill).map((type) => `« **${buildingName(type)}** »`).join(' ou ')} et :`,
    '- 🛣️ une **route** qui y mène',
    '- 👷 un **organisateur** au travail',
    `- ${emoji} la compétence « **${label}** » : ${howToHoldSkill(skill)}`,
  ].join('\n');
}

const DIGGERS = FOUNDER_POSTS[DIGGER_POST].plural.toLowerCase();
const HOW_TO_DIG = `Il faut au moins **${CASTLE_STAGES.builders} ${DIGGERS}**, choisis parmi vos **fondateurs**.\n> administrator > work`;

/** How a site finds its builders: a part of a modal's text for each trade that can build it. @param {ConstructionSite} site @param {number} freeBuilders how many build for nothing in the hamlet */
export function howToFindBuilders(site, freeBuilders) {
  if (kindOfSite(site) === CASTLE_SITE_KIND) return HOW_TO_DIG;
  if (freeBuilders > 0 && !site.withCompany && companyCanJoin(kindOfSite(site))) return `${howToFind(FIRST_HOUSES_SKILL)}\n\n## Avec l’entreprise\nElle peut venir si vous l’autorisez sur la **fiche du chantier**. Elle facture son travail.`;
  return tradesOnSite(site, freeBuilders).map(howToFind).join('\n\n');
}

function stateOf(site, { goods }, freeBuilders) {
  if (site.workedTurn === site.orderedTurn) return 'Les travaux commencent **demain**.';
  switch (site.waiting) {
    case null:
      if (kindOfSite(site) === CASTLE_SITE_KIND) return `**${site.builders} ${DIGGERS}** au travail aujourd’hui.`;
      return `**${site.builders} bâtisseur${site.builders > 1 ? 's' : ''}** au travail aujourd’hui.`;
    case SITE_WAITS.builders:
      if (kindOfSite(site) === CASTLE_SITE_KIND) return `**Pas assez de bras.** ${HOW_TO_DIG}`;
      return `**Personne pour bâtir.**\n\n${howToFindBuilders(site, freeBuilders)}`;
    case SITE_WAITS.goods: {
      const missing = Object.keys(goods).filter((good) => (site.goods[good] ?? 0) < goods[good]);
      const sources = missing.map((good) => `- ${goodIcon(good)} **${goodLabel(good)}** : ${[
        ...(good in SITE_GOOD_VALUES ? [`la nature, à moins de ${SITE_GATHERING_RANGE} cases`] : []),
        ...namesOfSellers(good),
      ].join(', ou ')}`);
      return `**Matériaux introuvables** : personne n’en a, ou celui qui bâtit ne peut pas en acheter.\n\n## Où en trouver\n${sources.join('\n')}`;
    }
    case SITE_WAITS.money:
      return site.payer === null
        ? '**Travaux arrêtés** : la ville n’a pas de quoi payer la journée de l’entreprise.'
        : '**Travaux arrêtés** : il manque de quoi payer la journée de l’entreprise, à celui qui fait bâtir ou à la ville pour son aide.';
    default:
      throw new Error(`[sites] a site waits for "${site.waiting}", which the screen cannot say`);
  }
}

/** What the works cost, and the capital the city leaves in the building once it stands. @param {ConstructionSite} site @param {number} freeBuilders */
function costOf(site, freeBuilders) {
  const kind = kindOfSite(site);
  const billed = `- 🧾 Déjà facturé : **${formatEuro(billedOf(site) / 100)}**`;
  const works = [];
  if (site.payer !== null) {
    const payer = site.payer.accountKind === 'particulier' ? 'Le **foyer** paie, avec le prêt de la ville.' : 'La **SCI des fondateurs** paie sur ses fonds.';
    const aid = site.subsidyPercent > 0 ? `\n- 🏛️ Part de la ville (**${site.subsidyPercent} %**) : **${formatEuro(subsidyOf(site) / 100)}** versés` : '';
    works.push(`- 📜 Devis : **${formatEuro(site.quote)}**\n${billed}${aid}`, `${payer} L’entreprise facture **jour après jour**.`);
  } else if (!site.amateurs) {
    works.push(`- 📜 Devis : **${formatEuro(site.quote)}**\n${billed}`, 'L’entreprise facture la ville **jour après jour**, selon le travail fait.');
  } else if (freeBuilders === 0 && companyCanJoin(kind)) {
    works.push(`- 📜 Si l’entreprise fait tout : **${formatEuro(site.quote)}**\n${billed}`, 'Personne ne bâtit sans salaire : l’**entreprise** prend le chantier et facture la ville **jour après jour**.');
  } else if (!site.withCompany) {
    if (site.companyWork > 0) works.push(billed, 'Des bâtisseurs sans salaire ont pris la suite de l’entreprise : le reste est **gratuit**.');
    else works.push('**Gratuit** : ceux qui bâtissent le font sans salaire, avec le bois et la pierre de la nature.');
    if (companyCanJoin(kind)) works.push(`Avec l’entreprise, ce serait **plus rapide**, pour **${formatEuro(site.quote)}** au plus.`);
  } else {
    works.push(`${billed}\n- 📜 Si l’entreprise faisait tout : **${formatEuro(site.quote)}**`, '**Gratuit** pour la part de ceux qui bâtissent sans salaire. L’entreprise facture la sienne **jour après jour**.');
  }
  const capital = capitalNote(site.type, kind);
  return ['## Prix des travaux', ...works, ...(capital ? ['## Capital de départ', `${capital} Il est versé **une seule fois**, quand le bâtiment est debout.`] : [])];
}

/** @param {ConstructionSite} site @param {number} freeBuilders @param {boolean} canKeep */
function textOf(site, freeBuilders, canKeep) {
  const needs = needsOfSite(site);
  const goods = Object.entries(needs.goods).map(([good, wanted]) => `- ${goodIcon(good)} ${goodLabel(good)} : ${site.goods[good] ?? 0} sur ${wanted}`);
  const isCastle = kindOfSite(site) === CASTLE_SITE_KIND;
  const builders = isCastle ? 'Des **fondateurs** seulement, sans salaire. Qui a faim travaille moins.' : tradesOnSite(site, freeBuilders).map((skill) => (skill === FIRST_HOUSES_SKILL
    ? 'Les **fondateurs** et les habitants **sans emploi** bâtissent sans salaire, si vous les y mettez. Qui a faim travaille moins.'
    : `« **${getSkillDisplay(skill).label}** » : les salariés de l’entreprise de chantier.`)).join('\n\n');
  // A site that takes something down brings nothing and costs nothing: it gives.
  const works = isCastle
    ? [
      `## Palier ${Math.floor(site.workDone / CASTLE_STAGE_WORK) + 1} sur ${CASTLE_STAGES.count}`,
      'Chaque palier donne des **vivres** et de l’**eau** à toute la ville. Ses murs laissent de la **pierre** et du **bois** : vos autres chantiers les prennent avant ceux de la nature.',
      `## Ce que donne tout le château\n${castlePace()}`,
    ]
    : [...costOf(site, freeBuilders), '## Matériaux apportés', goods.join('\n')];
  return [
    stateOf(site, needs, freeBuilders), ...works, `## ${isCastle ? FOUNDER_POSTS[DIGGER_POST].plural : 'Bâtisseurs'} (${needs.maxBuilders} au plus)`, builders, ...(canKeep ? [CASTLE_REGRET_WORDS] : []),
  ].join('\n\n');
}

function progressBar(percent) {
  const row = document.createElement('div');
  row.className = 'construction-site-progress';
  const bar = document.createElement('progress');
  bar.max = 100;
  bar.value = percent;
  bar.setAttribute('aria-label', 'Avancement du chantier');
  const figure = document.createElement('strong');
  figure.textContent = `${percent} %`;
  row.append(bar, figure);
  return row;
}

/**
 * The sheet of a construction site: how far it is, what it lacks, and what the player can ask.
 * @param {ConstructionSite} site
 * @param {number} freeBuilders how many build for nothing in the hamlet
 * @param {{ canKeep: boolean }} options `canKeep`: what it takes down (the castle) still stands whole, and the player may keep it after all
 * @returns {Promise<'first' | 'company' | 'all' | 'diggers' | 'keep' | 'cancel' | null>} what was asked: to put it in the first box (or back in the usual one), to call the company in (or keep it out), to see them all, to choose who digs, to keep what it takes down, to give it up
 */
export async function showConstructionSite(site, freeBuilders, { canKeep }) {
  let asked = null;
  const content = document.createElement('div');
  content.className = 'construction-site';
  const actions = document.createElement('div');
  actions.className = 'construction-site-actions';
  const buttons = [
    // The castle has its own people: no other site waits for it, nor it for another
    ...(kindOfSite(site) === CASTLE_SITE_KIND ? [{ action: 'diggers', label: `Choisir les ${DIGGERS}` }] : [{ action: 'first', label: site.priority === 1 ? `Remettre en priorité ${DEFAULT_SITE_PRIORITY}` : 'Mettre en priorité 1' }]),
    // With nobody building for nothing there is nothing to choose: the company comes by itself
    ...(freeBuilders > 0 && site.amateurs && companyCanBuild(kindOfSite(site)) && (site.withCompany || companyCanJoin(kindOfSite(site)))
      ? [{ action: 'company', label: site.withCompany ? 'Fondateurs seulement (gratuit)' : 'Faire venir l’entreprise (payant)' }]
      : []),
    ...(kindOfSite(site) === CASTLE_SITE_KIND ? [] : [{ action: 'all', label: 'Ordonner les chantiers' }]),
    ...(canKeep ? [{ action: 'keep', label: 'Garder le château' }] : []),
    { action: 'cancel', label: 'Annuler le chantier' },
  ].map(({ action, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'modal-btn secondary';
    button.dataset.action = action;
    button.textContent = label;
    return button;
  });
  actions.append(...buttons);
  content.append(progressBar(sitePercent(site)), actions);
  await confirmModal({
    title: `Chantier : ${siteName(site)}`,
    message: textOf(site, freeBuilders, canKeep),
    content,
    confirmLabel: 'Fermer',
    cancelLabel: null,
    onOpen: ({ confirm }) => {
      for (const button of buttons) {
        button.addEventListener('click', () => {
          asked = button.dataset.action;
          confirm.click();
        });
      }
    },
  });
  return asked;
}

/** What giving up works loses, in the player's words. @param {number} billed euros already billed */
export const siteLossText = (billed) => `${billed > 0 ? `Le travail déjà facturé est **perdu** : **${formatEuro(billed)}**. Le reste du devis ne sera pas demandé.\n\n` : ''}Les matériaux pas encore utilisés vont aux autres chantiers qui en manquent ; sans autre chantier, ils sont **perdus**.`;

/** @param {ReadonlyArray<ConstructionSite>} sites @returns {Promise<boolean>} */
export function confirmSiteCancellation(sites) {
  const billed = sites.reduce((sum, site) => sum + billedOf(site), 0) / 100;
  const takesDown = sites.every((site) => kindOfSite(site) === CASTLE_SITE_KIND);
  return confirmModal({
    title: sites.length > 1 ? `Annuler ${sites.length} chantiers ?` : 'Annuler ce chantier ?',
    message: takesDown ? 'Les murs déjà tombés ne se relèvent pas, et le travail du palier commencé est **perdu**. Vous pourrez **reprendre** ce chantier depuis la fiche du château.' : siteLossText(billed),
    items: sites.length > 1 ? sites.map((site) => `${siteName(site)} (${sitePercent(site)} %)`) : [],
    confirmLabel: 'Annuler le chantier',
    cancelLabel: 'Continuer les travaux',
  });
}
