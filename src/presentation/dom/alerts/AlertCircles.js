import { buildingName } from '../shell/CatalogVocabulary.js';
import { PATH_TAKEN_EVENT } from '../shell/interfacePath.js';
import { renderRichText } from '../shell/richText.js';
import { AlertBoard } from './AlertBoard.js';

/**
 * The circles under the city's needs and levels, at the top of the screen: the problems of the city and what has just happened there (AlertBoard.js says which). The ring of an event empties with the time it has left; the
 * ring of a problem stays full, for only its solution takes it away. One that is pressing pulses until it is opened. A press opens a small card that says what it is and goes to the building.
 * Only a few are on show, the next to read: once one has been read, the next of the queue takes its place, and a figure says how many still wait.
 * The game's answers and errors have circles of their own, above every panel (playerMessages.js): the same component, in another place.
 *
 * Built with the DOM and text nodes only: a name in a sentence is never markup.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The circles on show at once, on a phone and elsewhere: the others wait for their turn. */
const SHOWN_ON_PHONE = 4;
const SHOWN = 6;
const PHONE = '(max-width: 600px)';

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className, text) => {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
};

/** An alert's icon: a picture of the game, or an emoji. @param {string} icon */
export function alertIcon(icon) {
  const node = element('span', 'alert-icon');
  node.setAttribute('aria-hidden', 'true');
  if (!icon.startsWith('/')) {
    node.textContent = icon;
    return node;
  }
  const image = document.createElement('img');
  image.src = icon;
  image.alt = '';
  node.append(image);
  return node;
}

/** The ring around a circle: the faint one under it is what is already gone. */
function ringElement() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('class', 'alert-circle__ring');
  svg.setAttribute('aria-hidden', 'true');
  for (const name of ['track', 'left']) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '22');
    circle.setAttribute('cy', '22');
    circle.setAttribute('r', '20.5');
    circle.setAttribute('pathLength', '100');
    circle.setAttribute('class', `alert-circle__${name}`);
    svg.append(circle);
  }
  return svg;
}

/**
 * @param {HTMLElement | null} root `#alert-circles`, or the place of the messages
 * @param {{ isPaused: () => boolean, goToBuilding: (instanceId: string) => void, stands: (instanceId: string) => boolean }} deps `stands`: the building is still on the map
 */
export function createAlertCircles(root, { isPaused, goToBuilding, stands }) {
  if (!root) throw new Error('[alerts] the place of the circles (#alert-circles) is missing from game.html');
  const board = new AlertBoard();
  const row = element('div', 'alert-circles__row');
  const waiting = element('span', 'alert-circles__waiting');
  const card = element('div', 'alert-card');
  card.hidden = true;
  card.tabIndex = -1;
  card.setAttribute('role', 'dialog');
  const spoken = element('p', 'sr-only');
  spoken.setAttribute('role', 'status');
  root.replaceChildren(row, card, spoken);
  root.hidden = false;

  /** @type {Map<string, HTMLButtonElement>} the circles on the page, by alert: kept from one drawing to the next, so a circle that stays does not move */
  const circles = new Map();
  let openId = null;
  let hoveredId = null;
  /** What the open card says, to draw it again only when that changes (the focus would be lost each day otherwise). */
  let cardSays = '';

  /** The queue cut in two: what there is room for, and what waits. */
  function queue() {
    const alerts = board.list();
    const room = window.matchMedia(PHONE).matches ? SHOWN_ON_PHONE : SHOWN;
    return { shown: alerts.slice(0, room), behind: alerts.slice(room) };
  }

  const alertOf = (id) => board.list().find((alert) => alert.id === id);

  function circleOf({ id }) {
    const known = circles.get(id);
    if (known) return known;
    const circle = button('alert-circle');
    circle.append(ringElement(), element('span', 'alert-circle__face'), element('span', 'alert-circle__count'));
    circle.addEventListener('click', () => press(id));
    for (const type of ['pointerenter', 'focus']) circle.addEventListener(type, () => { hoveredId = id; });
    for (const type of ['pointerleave', 'blur']) circle.addEventListener(type, () => { if (hoveredId === id) hoveredId = null; });
    circle.addEventListener('animationend', () => circle.classList.remove('alert-circle--bump'));
    circles.set(id, circle);
    return circle;
  }

  function drawCircle(alert) {
    const circle = circleOf(alert);
    circle.dataset.tone = alert.tone;
    circle.classList.toggle('alert-circle--pulse', alert.pressing && alert.unread && openId !== alert.id);
    if (circle.dataset.icon !== alert.icon) {
      circle.dataset.icon = alert.icon;
      circle.querySelector('.alert-circle__face').replaceChildren(alertIcon(alert.icon));
    }
    const count = circle.querySelector('.alert-circle__count');
    count.hidden = alert.count < 2;
    count.textContent = String(alert.count);
    circle.querySelector('.alert-circle__left').style.strokeDashoffset = String(alert.remaining === null ? 0 : 100 * (1 - alert.remaining));
    const words = `${alert.title}${alert.count > 1 ? ` (${alert.count})` : ''}`;
    if (circle.title !== words) {
      circle.title = words;
      circle.setAttribute('aria-label', words);
    }
    circle.setAttribute('aria-expanded', String(openId === alert.id));
    return circle;
  }

  function draw() {
    const { shown, behind } = queue();
    const unseen = board.takeUnseen();
    /** What asks to be seen now: it has just come, or its turn has. */
    const bumping = shown.filter(({ id, unread }) => unseen.has(id) || (unread && !circles.has(id))).map(({ id }) => id);
    for (const id of [...circles.keys()]) {
      if (shown.some((alert) => alert.id === id)) continue;
      circles.get(id).remove();
      circles.delete(id);
      if (hoveredId === id) hoveredId = null;
    }
    const wanted = shown.map(drawCircle);
    if (behind.length > 0) {
      const words = behind.length > 1 ? `${behind.length} autres alertes attendent` : '1 autre alerte attend';
      waiting.textContent = `+${behind.length}`;
      waiting.title = words;
      waiting.setAttribute('aria-label', words);
      wanted.push(waiting);
    } else {
      waiting.remove();
    }
    // Only what is not at its place is moved: moving a button takes the focus away from it.
    wanted.forEach((node, at) => {
      if (row.children[at] !== node) row.insertBefore(node, row.children[at] ?? null);
    });
    for (const id of bumping) {
      const circle = circles.get(id);
      circle.classList.remove('alert-circle--bump');
      void circle.offsetWidth;
      circle.classList.add('alert-circle--bump');
    }
    const news = [...shown, ...behind].filter(({ id }) => unseen.has(id)).map(({ title }) => title);
    if (news.length > 0) spoken.textContent = news.join(', ');
    drawCard();
  }

  function lineElement(alert, line) {
    if (line.open) {
      const opener = button('alert-card__open', line.text);
      opener.addEventListener('click', () => {
        board.dropLine(alert.id, line);
        closeCard({ read: false });
        line.open();
      });
      return opener;
    }
    const block = element('div', 'alert-card__line');
    block.append(element('p', 'alert-card__text', line.text));
    if (line.more) {
      const more = element('div', 'alert-card__more');
      renderRichText(more, line.more);
      block.append(more);
    }
    const standing = (line.buildings ?? []).filter(({ instanceId }) => stands(instanceId));
    if (standing.length > 0) {
      const places = element('div', 'alert-card__places');
      places.append(...standing.map(({ instanceId, type }) => {
        const place = button('alert-card__place', buildingName(type));
        place.addEventListener('click', () => {
          closeCard();
          goToBuilding(instanceId);
        });
        return place;
      }));
      block.append(places);
    }
    return block;
  }

  function drawCard() {
    if (openId === null) return;
    const alert = alertOf(openId);
    // The problem was solved while its card was open.
    if (!alert) {
      closeCard({ read: false });
      return;
    }
    const says = JSON.stringify([alert.id, alert.title, alert.lines]);
    if (says === cardSays) return;
    cardSays = says;
    const close = button('alert-card__close', '×');
    close.setAttribute('aria-label', 'Fermer');
    close.addEventListener('click', () => closeCard());
    const head = element('div', 'alert-card__head');
    head.append(alertIcon(alert.icon), element('h2', 'alert-card__title', alert.title), close);
    const body = element('div', 'alert-card__body');
    body.append(...alert.lines.map((line) => lineElement(alert, line)));
    card.dataset.tone = alert.tone;
    card.setAttribute('aria-label', alert.title);
    card.replaceChildren(head, body);
  }

  function press(id) {
    if (openId === id) {
      closeCard();
      return;
    }
    closeCard();
    const alert = alertOf(id);
    if (!alert) return;
    // One dépêche behind the circle: it opens at once, a card would only name it.
    if (alert.lines.length === 1 && alert.lines[0].open) {
      const [line] = alert.lines;
      board.read(id);
      draw();
      line.open();
      return;
    }
    openId = id;
    cardSays = '';
    card.hidden = false;
    draw();
    card.focus({ preventScroll: true });
  }

  /** What has been read leaves its place to the next of the queue. */
  function closeCard({ read = true } = {}) {
    if (openId === null) return;
    const id = openId;
    openId = null;
    card.hidden = true;
    card.replaceChildren();
    if (read) board.read(id);
    draw();
    (circles.get(id) ?? row.querySelector('.alert-circle'))?.focus({ preventScroll: true });
    // The focus that is given back is not the player looking at a circle.
    hoveredId = null;
  }

  // A way drawn in the card leads to another screen: the card makes room for it.
  card.addEventListener(PATH_TAKEN_EVENT, () => closeCard());

  const onKey = (event) => {
    if (openId === null || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeCard();
  };
  const onPointer = (event) => {
    if (openId !== null && event.target instanceof Node && !root.contains(event.target)) closeCard();
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onPointer, true);
  const clock = setInterval(() => {
    if (isPaused() || document.hidden) return;
    board.elapse(1, [openId, hoveredId, ...queue().behind.map(({ id }) => id)]);
    draw();
  }, 1000);

  return {
    /** @param {ReadonlyArray<import('./AlertBoard.js').Alert>} problems */
    setProblems(problems) {
      board.setProblems(problems);
      draw();
    },
    /** @param {Parameters<AlertBoard['addEvent']>[0]} event */
    addEvent(event) {
      board.addEvent(event);
      draw();
    },
    /** Nothing of a game outlives it. */
    destroy() {
      clearInterval(clock);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
      root.replaceChildren();
    },
  };
}
