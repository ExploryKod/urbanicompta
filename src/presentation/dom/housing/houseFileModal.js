import { noticeModal } from '../shell/ConfirmModal.js';
import { houseFileView } from './houseFileView.js';

/**
 * The screen of a home, opened from its sheet on the map.
 * @param {ReturnType<import('../../../composition/housingDesk.js').createHousingDesk>} desk
 * @param {string} houseId
 * @returns {Promise<boolean>} whether something was ordered
 */
export async function openHouseFile(desk, houseId) {
  let changed = false;
  const content = await houseFileView(desk, houseId, { onChanged: () => { changed = true; } });
  await noticeModal({ title: 'Se loger', message: null, content });
  return changed;
}
