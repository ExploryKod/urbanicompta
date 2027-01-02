/**
 * The city's needs (CityNeedPolicy.js), then its levels: prestige, economy, health (CityLevelCatalog.js), always on screen, one figure each in the top bar. Under the mouse, or on a press
 * (which keeps it open), a panel unfolds with a bar for each need, or with every factor of the level.
 * They follow the funds, as the budget's dot does: read again each time those are drawn (`urbanicompta:funds-shown`), so once a day and after what the player builds.
 */
import { readCityLevels } from '../../../composition/cityLevels.js';
import { CITY_LEVELS } from '../../../shared/population/CityLevelCatalog.js';
import { CITY_MEAL_WORDS } from '../../../shared/population/MealCatalog.js';
import { arrivalsList, explorersList } from './arrivalsList.js';
import { FUNDS_SHOWN_EVENT } from './budgetPulseHud.js';
import { helpButton } from './HelpButton.js';
import { levelGauges, levelTitle, prestigeGauges } from './levelGauges.js';
import { addGoodsTables, needGauges, needsMetOf } from './needGauges.js';

const NEEDS = 'needs';
/** What the bar shows, in its order: the needs come first, before any level. */
const CHIPS = Object.freeze({ [NEEDS]: Object.freeze({ label: 'Besoins', emoji: CITY_MEAL_WORDS.needed.emoji }), ...CITY_LEVELS });

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** How long the panel stays once the mouse has left: the time to cross the gap between the bar and it. */
const LEAVE_MS = 200;

/** What stands for a figure there is none of: nothing to measure yet, or a reading that failed. */
const NOT_MEASURED_ICON = '/icons/user-round-clock.svg';
const UNREAD_ICON = '/icons/triangle-exclamation-point.svg';
function iconOf(src) {
  const icon = el('img', 'city-levels__icon');
  // Said by the button's own label.
  Object.assign(icon, { src, alt: '', width: 18, height: 18 });
  return icon;
}

/** @param {string} kind */
function chipOf(kind) {
  const { label, emoji } = CHIPS[kind];
  const button = el('button', 'city-levels__chip');
  button.type = 'button';
  button.dataset.level = kind;
  // Its panel opens on hover: a tooltip would cover it.
  button.dataset.noTooltip = 'true';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'city-levels-panel');
  button.setAttribute('aria-label', `${label} : chargement…`);
  const sign = el('span', 'city-levels__sign', emoji);
  sign.setAttribute('aria-hidden', 'true');
  const figure = el('strong', 'city-levels__figure', '…');
  button.append(sign, el('span', 'city-levels__label', label), figure);
  return { button, figure };
}

/** Why a level has no figure yet. */
const NOT_MEASURED = { prestige: 'Il se mesure à la fin de chaque journée.', health: 'Les fondateurs ne tombent pas malades : elle se mesure dès qu’un groupe s’installe.' };

/** What a chip says: its figure (null when there is nothing to measure yet) and the same in words. */
function sayingOf(kind, reading) {
  if (kind !== NEEDS) return { figure: reading.level === null ? null : String(reading.level), words: levelTitle(kind, reading.level) };
  const needs = needsMetOf(reading);
  const { label } = CHIPS[NEEDS];
  return needs === null
    ? { figure: null, words: `${label} : personne n’habite encore ici` }
    : { figure: `${needs.met}/${needs.asked}`, words: `${label} : ${needs.met} sur ${needs.asked} ${needs.met >= 2 ? 'couverts' : 'couvert'} pour tous` };
}

/** @param {() => Promise<object>} readFlows the year's figures of the goods, read only while the needs are looked at */
function drawPanel(panel, kind, reading, readFlows) {
  const title = el('p', 'city-levels__title', sayingOf(kind, reading).words);
  panel.replaceChildren(title);
  if (kind === NEEDS) {
    const gauges = needGauges(reading);
    panel.append(gauges);
    readFlows().then((flows) => addGoodsTables(gauges, flows), (error) => console.error('[city-levels] the goods of the city could not be read:', error));
    return;
  }
  if (reading.level === null) panel.append(el('p', 'level-gauges__goal', NOT_MEASURED[kind]));
  else panel.append(kind === 'prestige' ? prestigeGauges(reading) : levelGauges(kind, reading));
  if (kind !== 'prestige') return;
  title.append(helpButton('city.prestige'));
  const arrivals = arrivalsList(reading.arrivals, reading.turn);
  if (arrivals) panel.append(arrivals);
  panel.append(...explorersList(reading.arrivals, reading.turn));
}

/** @param {Parameters<typeof readCityLevels>[0]} deps */
export function initCityLevelsHud(deps) {
  const root = document.getElementById('city-levels');
  if (!root) throw new Error('cityLevelsHud: #city-levels is missing from game.html');
  const chips = Object.fromEntries(Object.keys(CHIPS).map((kind) => [kind, chipOf(kind)]));
  root.replaceChildren(...Object.values(chips).map(({ button }) => button));

  const panel = el('div', 'city-levels__panel');
  panel.id = 'city-levels-panel';
  panel.hidden = true;
  document.body.append(panel);

  /** The last reading; null while there is none, or when it could not be read. @type {Awaited<ReturnType<typeof readCityLevels>> | null} */
  let levels = null;
  /** @type {string | null} */
  let opened = null;
  /** The goods of the last reading, asked for once. @type {Promise<object> | null} */
  let flows = null;
  const readFlows = () => (flows ??= deps.supply.describeGoodsFlows());
  // Opened by a press: it stays when the mouse goes away.
  let kept = false;
  let leaving = 0;

  const open = (kind, keep = false) => {
    clearTimeout(leaving);
    opened = levels === null ? null : kind;
    kept = opened !== null && keep;
    panel.hidden = opened === null;
    for (const [id, { button }] of Object.entries(chips)) button.setAttribute('aria-expanded', id === opened ? 'true' : 'false');
    if (opened === null) return;
    drawPanel(panel, opened, levels[opened], readFlows);
    const bar = root.getBoundingClientRect();
    const width = panel.offsetWidth;
    panel.style.top = `${bar.bottom + 8}px`;
    panel.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, bar.left + (bar.width - width) / 2))}px`;
    panel.style.maxHeight = `${window.innerHeight - bar.bottom - 16}px`;
  };
  for (const [kind, { button }] of Object.entries(chips)) {
    button.addEventListener('click', () => open(opened === kind && kept ? null : kind, true));
    // A finger has no hover: its press alone opens.
    button.addEventListener('pointerenter', ({ pointerType }) => {
      if (pointerType === 'mouse' && !kept && opened !== kind) open(kind);
    });
  }
  for (const zone of [root, panel]) {
    zone.addEventListener('pointerenter', () => clearTimeout(leaving));
    zone.addEventListener('pointerleave', ({ pointerType }) => {
      if (pointerType !== 'mouse' || kept) return;
      clearTimeout(leaving);
      leaving = window.setTimeout(() => open(null), LEAVE_MS);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') open(null);
  });
  document.addEventListener('pointerdown', (event) => {
    if (opened !== null && !root.contains(event.target) && !panel.contains(event.target)) open(null);
  });
  window.addEventListener('resize', () => open(null));

  const show = () => {
    for (const [kind, { button, figure }] of Object.entries(chips)) {
      const said = levels === null ? { figure: iconOf(UNREAD_ICON), words: `${CHIPS[kind].label} : lecture impossible` } : sayingOf(kind, levels[kind]);
      figure.replaceChildren(said.figure ?? iconOf(NOT_MEASURED_ICON));
      button.setAttribute('aria-label', said.words);
    }
    if (opened !== null) open(opened, kept);
  };

  // One reading at a time: what is asked meanwhile is read once, at the end.
  let reading = false;
  let askedAgain = false;
  const read = async () => {
    if (reading) {
      askedAgain = true;
      return;
    }
    reading = true;
    try {
      do {
        askedAgain = false;
        levels = await readCityLevels(deps);
        flows = null;
      } while (askedAgain);
    } catch (error) {
      // A level that may be out of date is taken away, and the cause is said.
      levels = null;
      console.error('[city-levels] the levels could not be read:', error);
    } finally {
      reading = false;
    }
    show();
  };
  document.addEventListener(FUNDS_SHOWN_EVENT, read);
  void read();
}
