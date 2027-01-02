/**
 * What happens in the city without the player having asked for it, kept in the Archives and, when the player could miss it, told by a circle on the screen (AlertCircles.js). A dépêche is something else: a message to the player,
 * with its own window (NewsCategoryCatalog.js). The answer to the player's own gesture (a placement refused) is a message (playerMessages.js).
 *
 * `circle`: false for what the map shows by itself whatever its filters (a building that stands): it is only written in the Archives. `pressing`: its circle pulses, and stays until it has been
 * read. `tone` says how serious it is; `quiet`: the player may turn its circle off (settings, « Notifications en jeu »), it is then only written in the Archives. `sound`: what is heard then (SoundCatalog.js).
 * @typedef {'urgent' | 'warning' | 'info' | 'good'} AlertTone
 * @type {Readonly<Record<string, Readonly<{ label: string, icon: string, tone: AlertTone, circle: boolean, pressing: boolean, quiet: boolean, sound: string }>>>}
 */
export const CITY_EVENTS = Object.freeze({
  arrival: Object.freeze({ label: 'Nouveaux habitants', icon: '/icons/user-plus.svg', tone: 'good', circle: true, pressing: false, quiet: true, sound: 'arrival' }),
  departure: Object.freeze({ label: 'Départs', icon: '/icons/user-minus.svg', tone: 'warning', circle: true, pressing: false, quiet: false, sound: 'departure' }),
  booking: Object.freeze({ label: 'Maison réservée', icon: '/icons/map-pin-house.svg', tone: 'info', circle: true, pressing: false, quiet: true, sound: 'notice' }),
  explorerReady: Object.freeze({ label: 'Explorateur prêt', icon: '/icons/compass.svg', tone: 'info', circle: true, pressing: false, quiet: true, sound: 'notice' }),
  explorerBack: Object.freeze({ label: 'Explorateur de retour', icon: '/icons/compass.svg', tone: 'good', circle: true, pressing: false, quiet: false, sound: 'notice' }),
  siteDelivered: Object.freeze({ label: 'Chantier terminé', icon: '/icons/construction.svg', tone: 'good', circle: false, pressing: false, quiet: true, sound: 'siteDelivered' }),
  castleStage: Object.freeze({ label: 'Le château : un palier de plus', icon: '/icons/construction.svg', tone: 'good', circle: true, pressing: false, quiet: false, sound: 'demolish' }),
  collapse: Object.freeze({ label: 'Bâtiment perdu', icon: '/icons/house-crack-ground.svg', tone: 'urgent', circle: true, pressing: true, quiet: false, sound: 'collapse' }),
  // The building that burns has its own circle as long as it does (buildingProblems.js), and its flames on the map.
  fireStarted: Object.freeze({ label: 'Incendie', icon: '🔥', tone: 'urgent', circle: false, pressing: true, quiet: false, sound: 'alert' }),
  fireOut: Object.freeze({ label: 'Incendie éteint', icon: '🧯', tone: 'good', circle: true, pressing: false, quiet: false, sound: 'notice' }),
  burnt: Object.freeze({ label: 'Bâtiment brûlé', icon: '/icons/house-crack-ground.svg', tone: 'urgent', circle: true, pressing: true, quiet: false, sound: 'collapse' }),
  bankruptcy: Object.freeze({ label: 'Faillite', icon: '/icons/octagon-x.svg', tone: 'urgent', circle: true, pressing: true, quiet: false, sound: 'alert' }),
  disaster: Object.freeze({ label: 'Catastrophe', icon: '/icons/triangle-exclamation-point.svg', tone: 'urgent', circle: true, pressing: true, quiet: false, sound: 'collapse' }),
});

/** @param {string} kind */
export function cityEventOf(kind) {
  const event = CITY_EVENTS[kind];
  if (!event) throw new Error(`[city events] "${kind}" is not a kind of CityEventCatalog.js`);
  return event;
}
