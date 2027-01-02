import { getResidentialGroupLabel } from '../../shell/ResidentialGroupLabels.js';
import { listHamlets, requireActiveHamletId } from '../../../../core/persistence/hamlet/hamletSession.js';
import { tellPlayer } from '../../alerts/playerMessages.js';
import { noticeModal } from '../../shell/ConfirmModal.js';
import { helpButton } from '../../shell/HelpButton.js';
import { glossaryButton } from '../../shell/glossary.js';
import { openAdministratorSection } from '../AdministratorPanel.js';
import { LABOUR_SIGNS, signElement } from '../../shell/SignCatalog.js';
import { sitePercent } from '../../../../contexts/construction/application/queries/ReadConstructionSite.js';
import { CASTLE_SITE_TYPE, CASTLE_STAGES, CASTLE_STAGE_WORK } from '../../../../shared/construction-catalog/CastleCatalog.js';
import { SITE_PRIORITY_BOXES, SITE_WAITS } from '../../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { GATHERING_ACTIVITIES } from '../../../../shared/accounting-catalog/GatheringAidCatalog.js';
import { DIGGER_POST, EXPLORER_POST, FORAGER_POST, TAX_COLLECTOR_POST } from '../../../../shared/population/FounderPostCatalog.js';
import { foundersHouseOf } from '../../../../shared/population/workforceQueries.js';
import { gatheringSentence } from '../../shell/gatheringWords.js';
import { explorerWords } from '../../info/presenters/formats/houseMovesFormat.js';
import { LEAVE_REASONS } from '../../../../shared/population/LeaveCatalog.js';
import { SITES_TAB, makeBlocksDraggable, renderStaffingBoard } from './staffingBoardView.js';

/** The tab of the skills several groups hold: no social category, so no name in the catalog. */
const SHARED_TAB_LABEL = 'Commun';

const SITES_TAB_LABEL = 'Chantiers';
const SITES_HINT = 'Chaque jour, la priorité 1 reçoit ses bâtisseurs d’abord ; dans une même priorité, le plus ancien passe avant.';

const GIFT_HINT = 'La ville vit de dons : chacun travaille sans salaire, et tout ce qui est produit est donné.';
const AGREED_HINT = 'La ville vit encore de dons. Les salaires commencent le 1er du mois prochain.';
const WORKPLACE_HINT = 'Un bâtiment dont vous fermez des postes produit moins, mais libère des bras pour les autres. Bâtir en amateur est libre et sans salaire ; cueillir aussi, sauf si la ville partage son trésor.';
const FOUNDERS_HINT = 'La priorité 1 est servie d’abord. Chaque fondateur a un métier : lui seul peut tenir le poste libre d’un bâtiment qui le demande, sans salaire, tant qu’ils mangent et boivent assez. Qui n’a pas de poste cueille et chasse.';

/**
 * Quick changes (posts opened one by one) are applied once, this long after the last (milliseconds): the workers are shared out again each time, and a server
 * day computed meanwhile is dropped and played again.
 */
const APPLY_DELAY = 400;

function required(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`[work] #${id} is missing from game.html`);
  return node;
}

const countOnLeave = (onLeave) => Object.values(onLeave).reduce((sum, count) => sum + count, 0);

/** Every kind of leave with how many are on it, figures only: what each is stands behind its "?". @param {string} title @param {Record<string, number>} onLeave */
function openLeaveList(title, onLeave) {
  const list = document.createElement('ul');
  list.className = 'leave-list';
  list.append(...Object.entries(LEAVE_REASONS).map(([reason, { many, help }]) => {
    const line = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = many;
    const count = document.createElement('span');
    count.className = 'leave-list__count';
    count.textContent = String(onLeave[reason]);
    line.append(name, count, helpButton(help));
    return line;
  }));
  return noticeModal({ title: `${title} : ${countOnLeave(onLeave)}`, message: null, content: list });
}

/**
 * Those on leave, whatever the reason, and apart those who can hold no post (LeaveCatalog.js).
 * @param {string} id the figure's; its button (`${id}-open`) opens the list, but where the figure is no one group's
 * @param {Record<string, number> | null} onLeave null: no one group's
 */
function showOnLeave(id, onLeave) {
  const node = required(id);
  required(`${id}-open`).disabled = onLeave === null;
  node.textContent = onLeave ? String(countOnLeave(onLeave)) : '—';
  const apart = onLeave ? Object.entries(LEAVE_REASONS).filter(([reason, { keepsPost }]) => !keepsPost && onLeave[reason] > 0) : [];
  if (apart.length === 0) return;
  const note = document.createElement('span');
  note.className = 'work-summary-note';
  note.textContent = ` dont ${apart.map(([reason, { one, many }]) => `${onLeave[reason]} ${(onLeave[reason] > 1 ? many : one).toLowerCase()}`).join(', ')}`;
  node.append(note);
}

/** @param {ReadonlyArray<import('../../../../contexts/construction/domain/policies/SiteWorkPolicy.js').ConstructionSite>} sites in the order they are served */
function sitesTab(sites) {
  return {
    id: SITES_TAB,
    boxes: SITE_PRIORITY_BOXES,
    blocks: sites.map((site) => ({ type: site.id, priority: site.priority, buildingType: site.type, percent: sitePercent(site), builders: site.builders, waiting: site.waiting })),
  };
}

/** How the castle's works go. @param {import('../../../../contexts/construction/domain/policies/SiteWorkPolicy.js').ConstructionSite} site */
function digWords(site) {
  const stage = `Palier ${Math.floor(site.workDone / CASTLE_STAGE_WORK) + 1} sur ${CASTLE_STAGES.count}`;
  return site.waiting === SITE_WAITS.builders ? `${stage} : à l’arrêt, il en faut au moins ${CASTLE_STAGES.builders}` : `${stage} : fait à ${Math.floor(((site.workDone % CASTLE_STAGE_WORK) * 100) / CASTLE_STAGE_WORK)} %`;
}

/** The Travail section: the staffing plan of the hamlet the player is in (priority boxes, open posts), one tab per social group, then the construction sites. */
export class WorkSectionPresenter {
  #applying = null;
  #board = null;
  #tabId = null;
  #drag;

  /**
   * @param {{ accounting: object, employment: object, construction: object, housing: object, supply: object, currentTurn: () => number, refreshStatus: () => Promise<void> }} deps `refreshStatus` redraws the status bar and the map's icons, and tells the tutorial and the circles
   */
  constructor({ accounting, employment, construction, housing, supply, currentTurn, refreshStatus }) {
    this.accounting = accounting;
    this.housing = housing;
    this.supply = supply;
    this.currentTurn = currentTurn;
    this.employment = employment;
    this.construction = construction;
    this.refreshStatus = refreshStatus;
    // Each figure has its sign; a narrow panel shows it without its word, which the glossary behind the "?" gives.
    for (const item of required('work-board').querySelectorAll('[data-sign]')) {
      const sign = LABOUR_SIGNS[item.dataset.sign];
      if (!sign) throw new Error(`[work] "${item.dataset.sign}" is not a sign of SignCatalog.js`);
      item.title = sign.name;
      item.prepend(signElement(sign));
    }
    required('work-glossary').append(glossaryButton());
    required('work-on-leave-open').addEventListener('click', () => { void openLeaveList(LABOUR_SIGNS.onLeave.name, this.#board.onLeave); });
    required('work-group-on-leave-open').addEventListener('click', () => {
      const { figures } = this.#board.tabs.find((tab) => tab.id === this.#tabId);
      void openLeaveList(`${LABOUR_SIGNS.onLeave.name} · ${getResidentialGroupLabel(this.#tabId)}`, figures.onLeave);
    });
    this.#drag = makeBlocksDraggable(required('staffing-board'), {
      onDrop: (type, priority) => this.#move(type, priority),
      onEnd: () => { void this.load(); },
    });
  }

  /** Opens the section on a tab of the board (a building's sheet leads here). @param {string} tabId */
  open(tabId) {
    this.#tabId = tabId;
    openAdministratorSection('work');
    // The section may be the one already on show, which tells nobody.
    void this.load();
  }

  /** Reads the board and draws it. Nothing is drawn under a pressed pointer: the change it ends on, or the next day, loads again. */
  async load() {
    const [board, summary, hamlets, sites, states, { gatheringAid, administratorStipend }, stage] = await Promise.all([
      this.employment.getStaffingBoard(), this.employment.getCityEmploymentSummary(), listHamlets(), this.construction.listOpenSites(), this.#foundersStates(),
      this.accounting.getSalarySettings(), this.accounting.getMoneyStage(),
    ]);
    if (this.#drag.held()) return;
    const hamlet = hamlets.find(({ id }) => id === requireActiveHamletId());
    if (!hamlet) throw new Error(`[work] active hamlet ${requireActiveHamletId()} is not in the catalogue`);
    required('work-hamlet-label').textContent = hamlet.name;
    required('work-employed').textContent = String(summary.totalAssigned);
    required('work-lack').textContent = String(summary.lack);
    required('work-unemployed').textContent = `${summary.unemployed} (${summary.unemploymentPercentage} %)`;

    const castle = sites.find(({ type }) => type === CASTLE_SITE_TYPE);
    if (castle) states[DIGGER_POST] = digWords(castle);
    const withStates = (tab) => (tab.founders ? { ...tab, blocks: tab.blocks.map((block) => (block.workers > 0 && states[block.type] ? { ...block, state: states[block.type] } : block)) } : tab);
    const aids = { gatheringAid, stipend: stage === 'money' ? administratorStipend : 0 };
    const withPay = async (tab) => ({ ...tab, blocks: await Promise.all(tab.blocks.map(async (block) => ({ ...block, pay: await this.#payOf(block, tab, aids) }))) });
    const tabsWithPay = await Promise.all(board.tabs.map(withStates).map(withPay));
    if (this.#drag.held()) return;
    this.#board = { ...board, stage, tabs: [...tabsWithPay, sitesTab(sites.filter((site) => site !== castle))] };
    showOnLeave('work-on-leave', board.onLeave);
    const { tabs } = this.#board;
    if (!tabs.some((tab) => tab.id === this.#tabId)) this.#tabId = (tabs.find((tab) => tab.blocks.length > 0) ?? tabs[0]).id;
    this.#render();
  }

  /**
   * What each who works there is paid a month, in euros, the lowest first; empty for work given for nothing: the founders' (but who collects the taxes, for the city), the free activities the
   * player does not pay, and everybody's while the city lives on gifts.
   */
  async #payOf({ type, activity, buildings }, { founders }, { gatheringAid, stipend }) {
    if (founders) return type === TAX_COLLECTOR_POST && stipend > 0 ? [stipend] : [];
    if (buildings === null) return GATHERING_ACTIVITIES.includes(activity) && gatheringAid > 0 ? [gatheringAid] : [];
    const byTrade = await this.accounting.getWagesByTrade(type);
    const wages = byTrade ? Object.values(byTrade) : [await this.accounting.getWagePerWorkerOf(type)];
    return wages.filter((wage) => wage > 0).sort((a, b) => a - b);
  }

  /** How the work goes at the founders' posts that can come to a stop. @returns {Promise<Record<string, string>>} by post */
  async #foundersStates() {
    const camp = foundersHouseOf(await this.construction.listAllBuildingRows());
    if (!camp) return {};
    const turn = this.currentTurn();
    const [{ gathering }, { explorersByHouse }] = await Promise.all([this.supply.describeHouseMeals(camp.instanceId), this.housing.describePrestige({ turn })]);
    const explorer = explorersByHouse.find(({ id }) => id === camp.instanceId);
    return { [FORAGER_POST]: gatheringSentence(gathering), ...(explorer ? { [EXPLORER_POST]: explorerWords(explorer, turn) } : {}) };
  }

  #render() {
    required('work-group-tabs').replaceChildren(...this.#board.tabs.map((tab) => {
      const active = tab.id === this.#tabId;
      const node = document.createElement('button');
      node.type = 'button';
      node.className = `work-tab-btn${active ? ' active' : ''}`;
      node.textContent = tab.id === SITES_TAB ? SITES_TAB_LABEL : tab.shared ? SHARED_TAB_LABEL : getResidentialGroupLabel(tab.id);
      node.setAttribute('role', 'tab');
      // What the tutorial finds a tab by (tutorialHighlight.js)
      node.dataset.tab = tab.id;
      node.setAttribute('aria-selected', String(active));
      node.addEventListener('click', () => {
        this.#tabId = tab.id;
        this.#render();
      });
      return node;
    }));
    const { blocks, figures, founders, boxes = this.#board.boxes } = this.#board.tabs.find((tab) => tab.id === this.#tabId);
    const kind = this.#tabId === SITES_TAB ? 'sites' : founders ? 'founders' : 'workplaces';
    const workplaceHint = { gift: GIFT_HINT, agreed: AGREED_HINT, money: WORKPLACE_HINT }[this.#board.stage];
    required('staffing-hint').textContent = { sites: SITES_HINT, founders: FOUNDERS_HINT, workplaces: workplaceHint }[kind];
    renderStaffingBoard(required('staffing-board'), { boxes, blocks, kind }, {
      onMove: (type, priority) => this.#move(type, priority),
      onLimit: (type, limit) => this.#change(type, { limit }),
    });
    // A site has no posts: the figures of a group say nothing of it.
    required('work-group-summary').hidden = kind === 'sites';
    if (kind === 'sites') return;
    required('work-group-employed').textContent = String(figures.workers);
    // The founders' posts lack nobody: any number of them may stay empty.
    required('work-group-lack').textContent = figures.vacancies === null ? '—' : String(figures.vacancies);
    // The shared tab is no one group's: it has no unemployed of its own.
    required('work-group-unemployed').textContent = figures.unemployed ? `${figures.unemployed.count} (${figures.unemployed.percentage} %)` : '—';
    showOnLeave('work-group-on-leave', figures.onLeave);
  }

  /** Puts a block of the tab on screen in another box. */
  #move(type, priority) {
    if (this.#tabId === SITES_TAB) void this.#moveSite(type, priority);
    else this.#change(type, { priority });
  }

  /** The builders go by it from the next day on. A site finished meanwhile is no longer on the board once it is read again. */
  async #moveSite(id, priority) {
    try {
      await this.construction.setSitePriority({ id, priority });
    } catch (error) {
      console.error('[work] the priority of a construction site could not be kept:', error);
      tellPlayer('error', `La priorité du chantier n'a pas pu être changée : ${error.message}`);
      return;
    }
    try {
      await this.load();
    } catch (error) {
      console.error('[work] the board could not be read again:', error);
      tellPlayer('error', `La priorité du chantier est enregistrée, mais l'écran Travail n'a pas pu être relu : ${error.message}`);
    }
  }

  /** Changes a rule, shows it at once, and hires by it a moment after the last change. */
  #change(type, change) {
    this.employment.changeStaffingRule(type, change);
    void this.load();
    clearTimeout(this.#applying);
    this.#applying = setTimeout(() => { void this.#apply(); }, APPLY_DELAY);
  }

  async #apply() {
    try {
      await this.employment.applyStaffingPlan();
      await this.load();
      await this.refreshStatus();
    } catch (error) {
      console.error('[work] the staffing plan could not be applied:', error);
      tellPlayer('error', `Les travailleurs n'ont pas pu être répartis : ${error.message}`);
    }
  }
}
