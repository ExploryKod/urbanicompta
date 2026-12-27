import { NEWS_GROUPS } from '../../../composition/intelligenceCatalog.js';
import { isNewsGroupSilenced, setNewsGroupShown } from '../../../config/newsGroups.js';

/** One switch per group of dépêches the player may turn off, with the icon it wears in the corner of a dépêche. @param {HTMLElement | null} container */
export function drawNewsGroupSwitches(container) {
  if (!container) throw new Error('[parameters] #news-group-switches is missing from game.html');
  container.replaceChildren(...Object.entries(NEWS_GROUPS).filter(([, { canSilence }]) => canSilence).map(([id, { label, icon, about }]) => {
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
