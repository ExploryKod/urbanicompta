/**
 * What the game does while it loads, in the order it does it: each step is told by the code that does the work, when it begins it (LoaderManager.step), and never by a clock. A loading goes through
 * some of them only (a new game reads no save). The place of a step in the list is how far the bar stands.
 *
 * `unit`: what a step that counts its work counts.
 */
export const LOADING_STEPS = Object.freeze([
  // On the page the player leaves (the menu)
  Object.freeze({ id: 'save', label: 'Lecture de la sauvegarde…' }),
  Object.freeze({ id: 'restore', label: 'Remise en place de votre partie…' }),
  // From the press to the first line of the game's code: the page of the game is written with this one (waitingRoomMarkup.js)
  Object.freeze({ id: 'page', label: 'Téléchargement du jeu…' }),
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
]);

/** @param {string} id @param {{ done?: number, total?: number }} [count] how much of the step is done, when it counts its work @returns {{ label: string, count: string, share: number }} `share`: how far the loading is, from 0 to 1 */
export function loadingStep(id, { done = 0, total = 0 } = {}) {
  const at = LOADING_STEPS.findIndex((step) => step.id === id);
  if (at === -1) throw new Error(`[loader] "${id}" is not a step of the loading (${LOADING_STEPS.map((step) => step.id).join(', ')})`);
  const { label, unit } = LOADING_STEPS[at];
  if (total > 0 && !unit) throw new Error(`[loader] the step "${id}" counts its work but names no \`unit\``);
  const figure = (value) => value.toLocaleString('fr-FR');
  return { label, count: total > 0 ? `${figure(done)} / ${figure(total)} ${unit}` : '', share: (at + (total > 0 ? done / total : 0)) / LOADING_STEPS.length };
}
