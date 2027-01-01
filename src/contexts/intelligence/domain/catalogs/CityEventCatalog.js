/**
 * What happens in the city without the player having asked for it, told by a circle on the screen (AlertCircles.js) then kept in the Archives. A dépêche is something else: a message to the player,
 * with its own window (NewsCategoryCatalog.js). The answer to the player's own gesture (a placement refused) is a toast.
 *
 * `tone` says how serious it is; `quiet`: the player may turn its circle off (settings, « Notifications en jeu »), it is then only written in the Archives.
 * @typedef {'urgent' | 'warning' | 'info' | 'good'} AlertTone
 * @type {Readonly<Record<string, Readonly<{ label: string, icon: string, tone: AlertTone, quiet: boolean }>>>}
 */
export const CITY_EVENTS = Object.freeze({
  arrival: Object.freeze({ label: 'Nouveaux habitants', icon: '/icons/user-plus.svg', tone: 'good', quiet: true }),
  departure: Object.freeze({ label: 'Départs', icon: '/icons/user-minus.svg', tone: 'warning', quiet: false }),
  booking: Object.freeze({ label: 'Maison réservée', icon: '/icons/map-pin-house.svg', tone: 'info', quiet: true }),
  explorerReady: Object.freeze({ label: 'Explorateur prêt', icon: '/icons/compass.svg', tone: 'info', quiet: true }),
  explorerBack: Object.freeze({ label: 'Explorateur de retour', icon: '/icons/compass.svg', tone: 'good', quiet: false }),
  siteDelivered: Object.freeze({ label: 'Chantier terminé', icon: '/icons/construction.svg', tone: 'good', quiet: true }),
  collapse: Object.freeze({ label: 'Bâtiment perdu', icon: '/icons/house-crack-ground.svg', tone: 'urgent', quiet: false }),
  bankruptcy: Object.freeze({ label: 'Faillite', icon: '/icons/octagon-x.svg', tone: 'urgent', quiet: false }),
  disaster: Object.freeze({ label: 'Catastrophe', icon: '/icons/triangle-exclamation-point.svg', tone: 'urgent', quiet: false }),
});

/** @param {string} kind */
export function cityEventOf(kind) {
  const event = CITY_EVENTS[kind];
  if (!event) throw new Error(`[city events] "${kind}" is not a kind of CityEventCatalog.js`);
  return event;
}
