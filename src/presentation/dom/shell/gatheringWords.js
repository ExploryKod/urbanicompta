import { WILD_FOODS } from '../../../shared/resource-catalog/WildFoodCatalog.js';

/** How the gathering of a house goes, in words (GatheringPolicy.js): read by the house's sheet and by the Travail screen. */

const meals = (count) => `${count.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} repas`;
const people = (count) => `${count} habitant${count > 1 ? 's' : ''}`;

const SENTENCES = Object.freeze({
  nobody: () => 'Personne ne cueille ni ne chasse',
  nothing: () => 'À l’arrêt : plus rien à cueillir ni à chasser à portée en cette saison',
  short: ({ perDay, toFeed, needed }) => `Au travail, mais pas assez nombreux : ${meals(perDay)} par jour au mieux pour ${people(toFeed)}, il en faut ${needed}`,
  enough: ({ perDay, toFeed }) => `Au travail : jusqu’à ${meals(perDay)} par jour pour ${people(toFeed)}`,
});

/** @param {ReturnType<typeof import('../../../shared/population/GatheringPolicy.js').gatheringOf>} gathering @returns {string} */
export function gatheringSentence(gathering) {
  const { status, foragers, brought } = gathering;
  const sentence = SENTENCES[status];
  if (!sentence) throw new Error(`[gathering] "${status}" is no state of the gathering this screen can word`);
  return `${sentence(gathering)}.${foragers > 0 ? ` Rapporté hier : ${meals(brought)}.` : ''}`;
}

/** How many days wild food keeps, from the one that spoils first to the one that lasts. */
export function wildFoodKeeps() {
  const days = Object.values(WILD_FOODS).map(({ keepsDays }) => keepsDays);
  return `${Math.min(...days)} à ${Math.max(...days)} jours`;
}
