/**
 * What is said while a page of the site opens, from the press on the page before until the page is there. The key is its address. `filled`: the page shows nothing useful before its script has run, so
 * it goes on saying it is opening until then; the others are read as soon as they are drawn. The game has its loading screen instead (loadingSteps.js).
 */
export const PAGE_OPENINGS = Object.freeze({
  '/': Object.freeze({ sentence: 'Ouverture du menu…', filled: true }),
  '/missions': Object.freeze({ sentence: 'Ouverture des missions…', filled: true }),
  '/profile': Object.freeze({ sentence: 'Ouverture du profil…', filled: true }),
  '/editor': Object.freeze({ sentence: 'Ouverture de l’éditeur…', filled: true }),
  '/settings': Object.freeze({ sentence: 'Ouverture des paramètres…', filled: true }),
  '/world': Object.freeze({ sentence: 'Ouverture de la carte du monde…', filled: true }),
  '/download': Object.freeze({ sentence: 'Ouverture de la page d’installation…', filled: true }),
  '/assets': Object.freeze({ sentence: 'Ouverture de la galerie…', filled: true }),
  '/credits': Object.freeze({ sentence: 'Ouverture des crédits…', filled: false }),
  '/legal': Object.freeze({ sentence: 'Ouverture des mentions légales…', filled: false }),
  '/terms': Object.freeze({ sentence: 'Ouverture des conditions d’utilisation…', filled: false }),
  '/privacy': Object.freeze({ sentence: 'Ouverture de la politique de confidentialité…', filled: false }),
});
