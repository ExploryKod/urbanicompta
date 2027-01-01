import { PricesSectionPresenter } from './PricesSectionPresenter.js';
import { showGiftNoticeIn } from '../giftNotice.js';

/** @param {{ accounting: object, trade?: object }} deps */
export function initPricesSection(deps) {
  if (typeof document === 'undefined') return;
  const section = document.getElementById('admin-section-prices');
  if (!section) return;

  const presenter = new PricesSectionPresenter(deps);
  const open = async () => {
    await showGiftNoticeIn(section, deps.accounting);
    await presenter.refresh();
  };

  new MutationObserver(() => {
    if (section.classList.contains('active')) void open();
  }).observe(section, { attributes: true, attributeFilter: ['class'] });
  if (section.classList.contains('active')) void open();
}
