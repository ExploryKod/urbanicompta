/**
 * The tutorial points at the buttons of the interface that lead to the objective of the step (`keepPointingAt`), for as long as it is not reached.
 * It lights the whole way at once, seen or not: the player may see several buttons pulse and reads the way from them.
 */

import { foldToggleOf } from '../shell/hudFoldGroup.js';
import { helpOpenerOf } from '../shell/helpMenu.js';
import { isConstructionModeActive } from '../tools/ConstructionMode.js';

/** What a group folding or a carousel scrolling takes to settle, before the way to the target is read again. */
const PATH_SETTLE_MS = 450;

/** The targets a counter may name (`highlight` in the tutorial catalog) and the button each one is. */
const TARGETS = Object.freeze({
  // The hammer: the construction mode's switch, which shows the house, road and eraser buttons.
  constructionMode: '#toolbar-construction-mode-btn',
  // The house-shaped button that opens the build bar (shown while the construction mode runs).
  construction: '#toolbar-mobile-toggle',
  // The road tool's own button, next to it.
  road: '#toolbar-road-btn',
  // The pills of the build bar: each lists the tools of its category (the artisans' house and the fields; the merchants' house, the market and the granary).
  artisans: '.mobile-build-bar__pill[data-category="artisans"]',
  merchants: '.mobile-build-bar__pill[data-category="merchants"]',
  scholars: '.mobile-build-bar__pill[data-category="scholars"]',
  // The hammer again, to leave the mode: the time is stopped as long as it runs, and no site goes on.
  leaveConstructionMode: '#toolbar-construction-mode-btn',
  // The way to who does what: the administrator panel, its Travail screen, the founders' tab.
  administrator: '#administrator-btn',
  work: '#admin-nav-work',
  foundersTab: '#work-group-tabs [data-tab="administrators"]',
});

const isActive = (selector) => document.querySelector(selector)?.classList.contains('active') === true;

/** The steps of a way the player has already taken, or that have no use now: they do not pulse. A target not listed always does. */
const PASSED = Object.freeze({
  constructionMode: () => isConstructionModeActive(),
  leaveConstructionMode: () => !isConstructionModeActive(),
  administrator: () => isActive('#administrator-panel'),
  work: () => isActive('#admin-section-work'),
  foundersTab: () => isActive(TARGETS.foundersTab),
});

/** Set on every button of the way to the objective (tutorial.css). */
const OBJECTIVE_PULSE_ATTRIBUTE = 'data-tutorial-objective-pulse';
/** The prefix of a target that is a building's button in the build bar (`tool:House-Red`). */
const TOOL_TARGET_PREFIX = 'tool:';
/** The prefix of a target that is the grip of a founders' post in the Travail screen (`post:founder-builder`). */
const POST_TARGET_PREFIX = 'post:';
/** What the Travail screen draws anew each time it reads the city: the pulse is set again on the new buttons. */
const REDRAWN = Object.freeze(['work-group-tabs', 'staffing-board']);
/** The targets the objective of the step keeps pointing at (see `keepPointingAt`), null when it points at none. */
let standing = null;
let standingWatched = false;

/** @param {string} name a name of TARGETS, `tool:<building id>` or `post:<founders' post>` @returns {string} the selector of the button(s) */
function selectorOf(name) {
  if (name.startsWith(TOOL_TARGET_PREFIX)) return `.mobile-build-bar [data-toolid="${name.slice(TOOL_TARGET_PREFIX.length)}"]`;
  if (name.startsWith(POST_TARGET_PREFIX)) return `#staffing-board [data-type="${name.slice(POST_TARGET_PREFIX.length)}"] .staffing-block__grip`;
  if (!TARGETS[name]) throw new Error(`[tutorial] cannot point at "${name}": not one of ${Object.keys(TARGETS).join(', ')}, "${TOOL_TARGET_PREFIX}<building id>" or "${POST_TARGET_PREFIX}<founders' post>"`);
  return TARGETS[name];
}

/**
 * Keep pointing at the way to the step's objective for as long as it is not reached: every button of the way pulses at once, seen or not (the player may see
 * several and reads the way from them), but those already taken (`PASSED`). To the buttons named is added, for each one, the toggle of its row when the row is folded, or the arrow that
 * pages toward it when the row scrolls (a phone). A button that is not on screen yet (the pill, then the building's button, once the bar is open) is lit as soon as it
 * appears: the way is read again after every click. Null ends it.
 * @param {string | ReadonlyArray<string> | null} target a name of TARGETS, `tool:<building id>` or `post:<founders' post>`, or a list of them
 */
export function keepPointingAt(target) {
  standing = target === null ? null : (Array.isArray(target) ? target : [target]);
  for (const name of standing ?? []) selectorOf(name);
  if (standing !== null && !standingWatched) {
    standingWatched = true;
    // A click may fold a row, open the bar or change its category: look again once it has
    document.addEventListener('click', () => {
      setTimeout(pulseObjective, 60);
      // (and once more when a row has finished scrolling)
      setTimeout(pulseObjective, PATH_SETTLE_MS);
    }, true);
    window.addEventListener('resize', () => setTimeout(pulseObjective, 60));
    const redrawn = new MutationObserver(pulseObjective);
    for (const id of REDRAWN) {
      const container = document.getElementById(id);
      if (!container) throw new Error(`[tutorial] #${id} is missing from game.html: the way to the founders' work cannot be shown`);
      redrawn.observe(container, { childList: true });
    }
  }
  pulseObjective();
}

function pulseObjective() {
  for (const element of document.querySelectorAll(`[${OBJECTIVE_PULSE_ATTRIBUTE}]`)) element.removeAttribute(OBJECTIVE_PULSE_ATTRIBUTE);
  if (standing === null) return;
  const way = new Set();
  for (const name of standing) {
    if (PASSED[name]?.()) continue;
    for (const button of document.querySelectorAll(selectorOf(name))) {
      way.add(button);
      const before = nextStepTo(button);
      if (before) way.add(before);
    }
  }
  for (const element of way) element.setAttribute(OBJECTIVE_PULSE_ATTRIBUTE, '');
}

/**
 * The button to press before a target can be pressed, or null when the target is there to press: the toggle of the folded group it hides in, then, in a
 * row that scrolls sideways, the arrow that pages toward it (a scroller names its arrows in `data-page-arrow`, and `data-page-prev-arrow` for the way back).
 * @param {HTMLElement} element
 * @returns {HTMLElement | null}
 */
function nextStepTo(element) {
  const toggle = foldToggleOf(element);
  if (toggle) return toggle;
  const opener = helpOpenerOf(element);
  if (opener) return opener;
  const scroller = element.closest('[data-page-arrow]');
  if (!(scroller instanceof HTMLElement)) return null;
  // What the player sees of the row: its padding is where the paging arrow sits, a button under it is not in view
  const frame = scroller.getBoundingClientRect();
  const style = getComputedStyle(scroller);
  const view = { left: frame.left + (parseFloat(style.paddingLeft) || 0), right: frame.right - (parseFloat(style.paddingRight) || 0) };
  const box = element.getBoundingClientRect();
  const ahead = box.right > view.right + 1;
  const behind = box.left < view.left - 1;
  if (!ahead && !behind) return null;
  const arrowId = behind && scroller.dataset.pagePrevArrow ? scroller.dataset.pagePrevArrow : scroller.dataset.pageArrow;
  const arrow = document.getElementById(arrowId);
  if (!arrow) throw new Error(`[tutorial] the row names the paging arrow #${arrowId}, which is not on the page`);
  return arrow.hidden || arrow.disabled ? null : arrow;
}
