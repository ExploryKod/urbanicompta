/** What a section about money says while the city lives on gifts (docs/gameplay/GIFT_TO_MONEY.md): the rates can be set, they are not in force yet. */
const NOTICES = Object.freeze({
  gift: 'La ville vit de dons : rien ne se vend, personne n’est payé, aucun impôt n’est perçu. Ces réglages serviront quand des habitants travailleront.',
  agreed: 'La ville vit encore de dons. Ces réglages s’appliquent dès le 1er du mois prochain.',
  money: '',
});

/**
 * Shows it in the section's own line (`[data-gift-notice]`), hidden once money has started.
 * @param {HTMLElement} section
 * @param {{ getMoneyStage: () => Promise<'gift' | 'agreed' | 'money'> }} accounting
 */
export async function showGiftNoticeIn(section, accounting) {
  const notice = section.querySelector('[data-gift-notice]');
  if (!notice) throw new Error(`[admin] #${section.id} has no [data-gift-notice] in game.html`);
  const stage = await accounting.getMoneyStage();
  notice.textContent = NOTICES[stage];
  notice.hidden = stage === 'money';
}
