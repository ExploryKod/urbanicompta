/**
 * What the game does during each wait (WAITING_ROOMS, waitingRoomCatalog.js), in the order it does it: each step is told by the code that does the work, when it begins it (LoaderManager.step), and never
 * by a clock. A wait goes through some of its steps only (a new game reads no save). The place of a step in the list is how far the bar stands.
 *
 * `unit`: what a step that counts its work counts.
 */

/** What the page of the game does, whether it is reached from the menu or from another hamlet */
const GAME_PAGE = [
  // On the page of the game
  Object.freeze({ id: 'ground', label: 'Chargement des terrains…', unit: 'modèles' }),
  Object.freeze({ id: 'catalog', label: 'Chargement du catalogue des bâtiments…' }),
  Object.freeze({ id: 'controls', label: 'Préparation des commandes…' }),
  Object.freeze({ id: 'clear', label: 'Suppression des données de la partie précédente…' }),
  Object.freeze({ id: 'database', label: 'Ouverture de la base de données de la partie…' }),
  Object.freeze({ id: 'prefab', label: 'Chargement de la ville de départ…' }),
  Object.freeze({ id: 'calendar', label: 'Chargement du calendrier…' }),
  Object.freeze({ id: 'hamlets', label: 'Création des hameaux…' }),
  Object.freeze({ id: 'city', label: 'Mise en place de la ville…' }),
  Object.freeze({ id: 'hamlet', label: 'Chargement du hameau…' }),
  Object.freeze({ id: 'rows', label: 'Lecture des bâtiments…' }),
  Object.freeze({ id: 'nature', label: 'Inventaire des arbres et des rochers…', unit: 'éléments' }),
  Object.freeze({ id: 'camp', label: 'Installation des fondateurs…' }),
  Object.freeze({ id: 'scene', label: 'Construction du terrain en 3D…' }),
  Object.freeze({ id: 'pieces', label: 'Plantation des arbres et des rochers…', unit: 'éléments' }),
  Object.freeze({ id: 'buildings', label: 'Pose des bâtiments sur la carte…' }),
  Object.freeze({ id: 'plots', label: 'Tracé des parcelles et des chantiers…' }),
  Object.freeze({ id: 'people', label: 'Derniers réglages de la ville…' }),
];

const DAY = Object.freeze({ id: 'day', label: 'Fin de la journée en cours…' });

export const LOADING_STEPS = Object.freeze({
  // A game opens, from the menu
  enter: Object.freeze([
    Object.freeze({ id: 'save', label: 'Lecture de la sauvegarde…' }),
    Object.freeze({ id: 'restore', label: 'Remise en place de votre partie…' }),
    Object.freeze({ id: 'page', label: 'Téléchargement du jeu…' }),
    ...GAME_PAGE,
  ]),
  // From a hamlet to another
  travel: Object.freeze([
    Object.freeze({ id: 'constructions', label: 'Prise en compte de vos dernières constructions…' }),
    DAY,
    Object.freeze({ id: 'road', label: 'Voyage vers l’autre hameau…' }),
    ...GAME_PAGE,
  ]),
  // A game is left: its data is deleted
  leave: Object.freeze([
    DAY,
    Object.freeze({ id: 'erase', label: 'Suppression des données de la partie…' }),
    Object.freeze({ id: 'home', label: 'Retour au menu…' }),
    Object.freeze({ id: 'quit', label: 'Fermeture de l’application…' }),
  ]),
});

/** The step during which one page gives way to the page of the game: it is said by both, so the bar does not change its mind in between. A wait without one ends on the page it began on. */
export const CROSSING_STEP = Object.freeze({ enter: 'page', travel: 'road' });

/**
 * @param {string} room the wait (a key of LOADING_STEPS)
 * @param {string} id
 * @param {{ done?: number, total?: number }} [count] how much of the step is done, when it counts its work
 * @returns {{ label: string, count: string, share: number }} `share`: how far the wait is, from 0 to 1
 */
export function loadingStep(room, id, { done = 0, total = 0 } = {}) {
  const steps = LOADING_STEPS[room];
  if (!steps) throw new Error(`[loader] "${room}" is not a wait (${Object.keys(LOADING_STEPS).join(', ')})`);
  const at = steps.findIndex((step) => step.id === id);
  if (at === -1) throw new Error(`[loader] "${id}" is not a step of "${room}" (${steps.map((step) => step.id).join(', ')})`);
  const { label, unit } = steps[at];
  if (total > 0 && !unit) throw new Error(`[loader] the step "${id}" counts its work but names no \`unit\``);
  const figure = (value) => value.toLocaleString('fr-FR');
  return { label, count: total > 0 ? `${figure(done)} / ${figure(total)} ${unit}` : '', share: (at + (total > 0 ? done / total : 0)) / steps.length };
}
