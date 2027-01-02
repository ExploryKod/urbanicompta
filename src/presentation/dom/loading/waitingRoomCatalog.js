/**
 * The waiting room: what there is to look at and to read while a game loads. One entry, one photo with its story on the history of the economy; the order is the order of the turns. Adding one is one
 * entry here and its two files: everything else (the turns, the fades) follows from the length of the list.
 *
 * It says nothing of the loading: what the game is really doing is told apart, in the bar under it (loadingSteps.js). The game opens as soon as it is ready, whatever the player was reading.
 *
 * `photo`: `/images/waiting-room/<photo>-1920.webp` and `-960.webp`, with their `width` and `height`; `focus`: the part of the photo a narrow screen keeps, from the left edge.
 * The originals are in `assets-src/waiting-room/` (not published); the authors are also in credits.html.
 */
export const WAITING_ROOM = Object.freeze([
  Object.freeze({
    photo: 'lille', width: 1920, height: 1440, focus: '54%', author: 'jovanel', source: 'Pixabay',
    place: 'Lille, la Vieille Bourse · 1653',
    title: 'Un toit pour s’accorder sur un prix',
    text: 'À Lille, les marchands obtiennent leur propre lieu pour négocier : vingt-quatre maisons identiques, serrées autour d’une cour. Une bourse, c’est d’abord cela : un endroit où se retrouver pour fixer un prix. Tout en haut veille Mercure, le dieu du commerce.',
  }),
  Object.freeze({
    photo: 'paris', width: 1920, height: 1280, focus: '30%', author: 'edmondlafoto', source: 'Pixabay',
    place: 'Paris, quai de l’Horloge · XIIe siècle',
    title: 'Le pont où l’on changeait l’argent',
    text: 'À deux pas de ces tours se trouve le Pont au Change. Le roi Louis VII y installe les changeurs : un marchand étranger y échange ses pièces avant d’acheter en ville. Le mot est resté : le change, c’est le prix d’une monnaie dans une autre.',
  }),
  Object.freeze({
    photo: 'pekin', width: 1920, height: 1278, focus: '42%', author: 'xiaoxiao1999', source: 'Pixabay',
    place: 'Pékin, la Cité interdite · 1375',
    title: 'Le billet que l’on imprima trop',
    text: 'Avant de bâtir ce palais, les Ming émettent un billet que personne ne peut échanger contre du métal. On en imprime trop : celui qui valait 1 000 pièces n’en vaut plus que 71 en 1398. Un billet ne vaut que la confiance qu’on lui porte.',
  }),
  Object.freeze({
    photo: 'dubai', width: 1920, height: 1280, focus: '84%', author: 'Pexels', source: 'Pixabay',
    place: 'Dubaï · années 1930',
    title: 'La ville qui vivait des perles',
    text: 'Avant le pétrole, découvert en 1966, Dubaï vit des perles pêchées au fond du Golfe. La crise mondiale et les perles de culture japonaises, bien moins chères, ruinent ce commerce. Vivre d’un seul produit, c’est dépendre de son prix.',
  }),
]);

/** How long a photo and its story stay before the next, in seconds: the time to read it without hurrying. */
export const TURN_SECONDS = 16;

/** How long one fades into the other, in seconds. */
export const FADE_SECONDS = 1.6;
