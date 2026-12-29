import { NEWS_GROUPS } from '../../../composition/intelligenceCatalog.js';
import { QUIET_EVENTS_ID, isNewsGroupSilenced, setNewsGroupShown } from '../../../config/newsGroups.js';

/** The circles of what merely happens in the city (CityEventCatalog.js, `quiet`): turned off as a group of dépêches is, and kept in the archives all the same. */
const QUIET_EVENTS = Object.freeze({ label: 'Événements de la ville', icon: '🔔', about: 'Nouveaux habitants, maisons réservées, explorateurs prêts, chantiers terminés.' });

/** One switch per group of dépêches the player may turn off, with the icon it wears in the corner of a dépêche, then the city's events. @param {HTMLElement | null} container */
export function drawNewsGroupSwitches(container) {
  if (!container) throw new Error('[parameters] #news-group-switches is missing from game.html');
  const groups = [...Object.entries(NEWS_GROUPS).filter(([, { canSilence }]) => canSilence), [QUIET_EVENTS_ID, QUIET_EVENTS]];
  container.replaceChildren(...groups.map(([id, { label, icon, about }]) => {
    const row = document.createElement('div');
    row.className = 'parameters-control-group parameters-news-group';
    const line = document.createElement('label');
    line.className = 'parameters-control-label';
    const words = document.createElement('span');
    words.className = 'parameters-control-text';
    words.textContent = `${icon} ${label}`;
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.className = 'parameters-switch';
    toggle.checked = !isNewsGroupSilenced(id);
    const note = document.createElement('p');
    note.className = 'parameters-control-note';
    note.id = `news-group-${id}-note`;
    note.textContent = about;
    toggle.setAttribute('aria-describedby', note.id);
    toggle.addEventListener('change', () => setNewsGroupShown(id, toggle.checked));
    line.append(words, toggle);
    row.append(line, note);
    return row;
  }));
}
