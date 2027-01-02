/**
 * The waiting rooms: what there is to look at and to read while the player waits. A story is a photo with its words on the history of the economy; each wait (WAITING_ROOMS, below) has its own series,
 * which turns in its order, and may share stories with another. Adding one is an entry here, its two files, and its name in the series it is for: everything else follows from the length of the series
 * (a series of one shows its photo and its words all along).
 *
 * It says nothing of the work under way: what the game is really doing is told apart, in the bar under it (loadingSteps.js). The wait ends as soon as the work is done, whatever the player was reading.
 *
 * `photo`: `/images/waiting-room/<photo>-1920.webp`, `-800.webp` and `-160.webp`, with their `width` and `height`; `focus`: the part of the photo that is kept when the window
 * has not its shape (across, then down). `card`: where its words stand on a wide screen, from the left edge and from the top (0% against it, 100% against the other one): over the sky or whatever says
 * the least in that photo, never over its subject. On a phone the photo is the top of the screen and the words have the rest.
 * The originals are in `assets-src/waiting-room/` (not published); the authors are also in credits.html.
 */
const LILLE = Object.freeze({
  photo: 'lille', width: 1920, height: 1440, focus: '54% 4%', card: { x: '100%', y: '0%' }, author: 'jovanel', source: 'Pixabay',
  place: 'Lille, la Vieille Bourse · 1653',
  title: 'Un toit pour s’accorder sur un prix',
  text: 'À Lille, les marchands obtiennent leur propre lieu pour négocier : vingt-quatre maisons identiques, serrées autour d’une cour. Une bourse, c’est d’abord cela : un endroit où se retrouver pour fixer un prix. Tout en haut veille Mercure, le dieu du commerce.',
});

const PARIS = Object.freeze({
  photo: 'paris', width: 1920, height: 1280, focus: '30% 0%', card: { x: '100%', y: '25%' }, author: 'edmondlafoto', source: 'Pixabay',
  place: 'Paris, quai de l’Horloge · XIIe siècle',
  title: 'Le pont où l’on changeait l’argent',
  text: 'À deux pas de ces tours se trouve le Pont au Change. Le roi Louis VII y installe les changeurs : un marchand étranger y échange ses pièces avant d’acheter en ville. Le mot est resté : le change, c’est le prix d’une monnaie dans une autre.',
});

const PEKIN = Object.freeze({
  photo: 'pekin', width: 1920, height: 1278, focus: '42% 15%', card: { x: '100%', y: '0%' }, author: 'xiaoxiao1999', source: 'Pixabay',
  place: 'Pékin, la Cité interdite · 1375',
  title: 'Le billet que l’on imprima trop',
  text: 'Avant de bâtir ce palais, les Ming émettent un billet que personne ne peut échanger contre du métal. On en imprime trop : celui qui valait 1 000 pièces n’en vaut plus que 71 en 1398. Un billet ne vaut que la confiance qu’on lui porte.',
});

const DUBAI = Object.freeze({
  photo: 'dubai', width: 1920, height: 1280, focus: '84% 0%', card: { x: '0%', y: '0%' }, author: 'Pexels', source: 'Pixabay',
  place: 'Dubaï · années 1930',
  title: 'La ville qui vivait des perles',
  text: 'Avant le pétrole, découvert en 1966, Dubaï vit des perles pêchées au fond du Golfe. La crise mondiale et les perles de culture japonaises, bien moins chères, ruinent ce commerce. Vivre d’un seul produit, c’est dépendre de son prix.',
});

/** The series of each wait: a game that opens, the way to another hamlet, a game that is left. Each has its steps under the same name (loadingSteps.js). */
export const WAITING_ROOMS = Object.freeze({
  enter: Object.freeze([LILLE, PARIS, PEKIN, DUBAI]),
  travel: Object.freeze([DUBAI, PARIS, LILLE, PEKIN]),
  leave: Object.freeze([PARIS, PEKIN, LILLE, DUBAI]),
});

/** How long a photo and its story stay before the next, in seconds: the time to read it without hurrying. */
export const TURN_SECONDS = 16;

/** How long one fades into the other, in seconds. */
export const FADE_SECONDS = 1.6;
