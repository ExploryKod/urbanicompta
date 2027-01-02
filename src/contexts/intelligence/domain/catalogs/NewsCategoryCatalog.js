/**
 * What kind of dépêche the player reads, and the group it belongs to.
 *
 * A group is what the player sees in the corner of a dépêche and turns off in the settings (« Notifications en jeu »): turned off, its dépêches are still written, they go straight to the
 * archives without interrupting. `about` says what the group holds, for the settings. `canSilence: false`: the group is always shown and is not in the settings.
 * `sound`: what is heard when one opens (SoundCatalog.js), unless the dépêche names its own.
 */

/** @type {Readonly<Record<string, Readonly<{ label: string, icon: string, about: string, canSilence: boolean, sound: string }>>>} */
export const NEWS_GROUPS = Object.freeze({
  guidance: Object.freeze({ label: 'Accompagnement', icon: '🧭', about: 'Les conseils, étape par étape. Sans eux, tous les écrans sont ouverts dès le début.', canSilence: true, sound: 'news' }),
  alert: Object.freeze({ label: 'Alertes', icon: '⚠️', about: 'Famine, maladies, départs, caisses vides, mauvaises récoltes.', canSilence: true, sound: 'alert' }),
  city: Object.freeze({ label: 'Vie de la ville', icon: '🏛️', about: 'Prestige, nouveaux venus, note de la ville.', canSilence: true, sound: 'news' }),
  partners: Object.freeze({ label: 'Villes voisines', icon: '🤝', about: 'Commerce, embargos, ruptures.', canSilence: true, sound: 'news' }),
  // Chosen with the game itself: whoever starts a tutorial wants it.
  tutorial: Object.freeze({ label: 'Tutoriel', icon: '🎓', about: 'Les étapes du tutoriel.', canSilence: false, sound: 'news' }),
});

/** @type {Readonly<Record<string, { id: string, labelFr: string, group: keyof typeof NEWS_GROUPS }>>} */
export const NEWS_CATEGORIES = Object.freeze({
  guidance: { id: 'guidance', labelFr: 'Conseil', group: 'guidance' },
  alert: { id: 'alert', labelFr: 'Alerte', group: 'alert' },
  city_life: { id: 'city_life', labelFr: 'Annonce', group: 'city' },
  partner_news: { id: 'partner_news', labelFr: 'Nouvelle partenaire', group: 'partners' },
  // The drafts of the first design, not produced in the game (NewsDraftCatalog.js).
  complaint: { id: 'complaint', labelFr: 'Plainte', group: 'alert' },
  revelation: { id: 'revelation', labelFr: 'Révélation', group: 'city' },
  trade_rumor: { id: 'trade_rumor', labelFr: 'Rumeur commerciale', group: 'partners' },
  foreign_market: { id: 'foreign_market', labelFr: 'Marché extérieur', group: 'partners' },
  // The tutorial's instructions (written by Gameplay's script, filed by AnnounceGuidance).
  tutorial: { id: 'tutorial', labelFr: 'Tutoriel', group: 'tutorial' },
});

/** @param {string} categoryId */
function categoryOf(categoryId) {
  const category = NEWS_CATEGORIES[categoryId];
  if (!category) throw new Error(`[news] "${categoryId}" is not a category of NewsCategoryCatalog.js`);
  return category;
}

/**
 * @param {string} categoryId
 * @returns {string}
 */
export function labelForNewsCategory(categoryId) {
  return categoryOf(categoryId).labelFr;
}

/** The group a dépêche belongs to, with its id. @param {string} categoryId */
export function newsGroupOf(categoryId) {
  const { group } = categoryOf(categoryId);
  return { id: group, ...NEWS_GROUPS[group] };
}
