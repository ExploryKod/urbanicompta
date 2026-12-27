import { newsGroupOf } from '../../../composition/intelligenceCatalog.js';

/** The sign of a dépêche's group: its icon, named for whoever hovers it or hears it. @param {string} categoryId @returns {HTMLSpanElement} */
export function newsGroupBadge(categoryId) {
  const { label, icon } = newsGroupOf(categoryId);
  const badge = document.createElement('span');
  badge.className = 'news-group-badge';
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', label);
  badge.title = label;
  badge.textContent = icon;
  return badge;
}
