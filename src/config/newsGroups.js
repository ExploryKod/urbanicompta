/**
 * The groups of dépêches the player has turned off (Paramètres, in game: « Notifications en jeu »). A preference of the device: it stays from one game to the next.
 * Default: none is off. The groups are NewsCategoryCatalog.js's.
 */
const STORAGE_KEY = 'urbanicompta.silencedNews';

/** The city's quiet events (CityEventCatalog.js), turned off with the same switch as a group of dépêches. */
export const QUIET_EVENTS_ID = 'city-events';

/** Told on `window` when a group is turned on or off. */
export const NEWS_GROUPS_CHANGED_EVENT = 'urbanicompta:news-groups';

/** @returns {ReadonlyArray<string>} */
const silenced = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');

/** @param {string} groupId */
export const isNewsGroupSilenced = (groupId) => silenced().includes(groupId);

/** @param {string} groupId @param {boolean} shown */
export function setNewsGroupShown(groupId, shown) {
  const others = silenced().filter((id) => id !== groupId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(shown ? others : [...others, groupId]));
  window.dispatchEvent(new CustomEvent(NEWS_GROUPS_CHANGED_EVENT));
}
