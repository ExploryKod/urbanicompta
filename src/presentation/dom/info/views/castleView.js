import { getAppService } from '../../../../composition/appServices.js';
import { PATH_TAKEN_EVENT } from '../../shell/interfacePath.js';
import { renderRichText } from '../../shell/richText.js';
import { castleSheetOf } from '../presenters/formats/castleInfoFormat.js';

/** Presses the sheet's own close button: it gives the map and the clock back. @param {HTMLElement} inside */
const closeSheet = (inside) => inside.closest('.info-building-overlay').querySelector('.panel-close-btn').click();

/** The sheet of the abandoned castle: its story in a quiet box, and what the player can make of it. @param {HTMLElement} container @param {Parameters<typeof castleSheetOf>[0]} model */
export function renderCastleView(container, model) {
  const { text, answers } = castleSheetOf(model);
  const box = document.createElement('div');
  box.className = 'nature-story';
  const words = document.createElement('div');
  renderRichText(words, text);
  box.append(words);
  // The way to a screen, pressed in the text: the sheet leaves it the place.
  box.addEventListener(PATH_TAKEN_EVENT, (event) => {
    event.preventDefault();
    closeSheet(box);
    event.detail.go();
  });
  if (answers.length > 0) {
    const row = document.createElement('div');
    row.className = 'nature-story__answers';
    row.append(...answers.map(({ label, answer, main }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = main ? 'modal-btn' : 'modal-btn secondary';
      button.textContent = label;
      button.addEventListener('click', () => {
        closeSheet(box);
        void getAppService('castleChoice')[answer]();
      });
      return button;
    }));
    box.append(row);
  }
  container.replaceChildren(box);
}
