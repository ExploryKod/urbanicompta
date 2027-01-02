/**
 * What the game lets hear, moment by moment. To change a sound: name another file here, then run `node scripts/audio/makeSounds.mjs`, which takes it out of its pack (`assets-src/audio/`) and brings it to
 * the same loudness as the others. Who plays what: the moment is asked for by its name (`playSound`, SoundPlayer.js); a dépêche and an event of the city name theirs in their own catalogs.
 *
 * - `files`: one is taken after the other, so what is done twenty times in a row does not sound like a machine;
 * - `volume`: 0 to 1, against the other sounds (the player sets the volume of them all);
 * - `gap`: seconds before the same moment is heard again: when the days run fast, they must not rattle.
 */

const KENNEY = '/resources/sounds/kenney/';

/** A sound of one of Kenney's packs. @param {string} pack the archive, `kenney_<pack>.zip` @param {...string} names */
const kenney = (pack, ...names) => names.map((name) => `${KENNEY}${pack}_${name}.mp3`);
const numbered = (name, count) => Array.from({ length: count }, (_, at) => `${name}_00${at}`);

const sound = (files, volume, gap = 0.05) => Object.freeze({ files: Object.freeze(files), volume, gap });

export const SOUNDS = Object.freeze({
  // The interface
  click: sound(kenney('ui-audio', 'click2'), 0.35),
  toggle: sound(kenney('interface-sounds', 'select_002'), 0.4),
  confirm: sound(kenney('interface-sounds', 'confirmation_001'), 0.5),
  panelOpen: sound(kenney('interface-sounds', 'maximize_008'), 0.35),
  panelClose: sound(kenney('interface-sounds', 'minimize_008'), 0.35),
  question: sound(kenney('interface-sounds', 'question_004'), 0.45),
  refusal: sound(kenney('interface-sounds', 'error_008'), 0.6, 0.5),
  notice: sound(kenney('interface-sounds', 'pluck_002'), 0.45, 3),
  // What the player does on the map
  buildingOpen: sound(['/resources/sounds/fletchpike-door-opening-353874.mp3'], 0.45),
  natureOpen: sound(kenney('impact-sounds', ...numbered('footstep_grass', 5)), 0.6),
  place: sound(kenney('impact-sounds', ...numbered('impactWood_medium', 5)), 0.6, 0.15),
  road: sound(kenney('impact-sounds', ...numbered('footstep_concrete', 5)), 0.7, 0.15),
  demolish: sound(kenney('impact-sounds', ...numbered('impactPlank_medium', 3)), 0.55, 0.3),
  clearNature: sound(kenney('rpg-audio', 'chop'), 0.5, 0.3),
  // What happens in the city
  siteDelivered: sound(kenney('interface-sounds', 'confirmation_002'), 0.4, 4),
  arrival: sound(kenney('rpg-audio', 'doorClose_2'), 0.5, 6),
  departure: sound(kenney('rpg-audio', 'creak3'), 0.45, 6),
  collapse: sound(kenney('impact-sounds', 'impactMining_000'), 0.8, 2),
  // The dépêches
  news: sound(kenney('rpg-audio', 'bookFlip1'), 0.5, 1),
  alert: sound(kenney('impact-sounds', 'impactBell_heavy_003'), 0.6, 2),
  coins: sound(kenney('rpg-audio', 'handleCoins'), 0.5, 1),
  success: sound(kenney('interface-sounds', 'confirmation_004'), 0.55, 2),
});

/** @param {string} moment @returns {typeof SOUNDS[keyof typeof SOUNDS]} */
export function soundOf(moment) {
  if (!Object.hasOwn(SOUNDS, moment)) throw new Error(`[sound] "${moment}" is no moment of SoundCatalog.js`);
  return SOUNDS[moment];
}

/** Where a file made from a pack comes from; null for one that is used as it was given. @param {string} file @returns {{ pack: string, name: string } | null} */
export function packOf(file) {
  if (!file.startsWith(KENNEY)) return null;
  const [pack, ...name] = file.slice(KENNEY.length, -'.mp3'.length).split('_');
  return { pack, name: name.join('_') };
}
