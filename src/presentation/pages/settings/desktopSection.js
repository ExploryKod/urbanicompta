/** The settings that only the desktop application has: the graphics card, and the folder the saved games are in. Applied at once. */
import { openLogFolder, openSavesFolder, readDesktopSettings, setDesktopGraphics } from '../../../config/desktopApp.js';
import { cardInUse } from '../../../config/graphicsCard.js';
import { button, element } from '../../dom/saves/dialog.js';

/** @param {HTMLElement} panel the settings tab that takes the section */
export async function mountDesktopSection(panel) {
  const hint = element('p', { className: 'site-hint', textContent: `Carte utilisée en ce moment : ${cardInUse()}.` });
  const section = element('section', {}, element('h2', { className: 'site-section-title', textContent: 'Application' }));
  panel.append(section);

  const { graphics, hasNvidia } = await readDesktopSettings();
  if (hasNvidia) {
    const nvidia = element('input', { type: 'checkbox', id: 'settings-nvidia', className: 'site-switch', checked: graphics === 'nvidia' });
    nvidia.addEventListener('change', async () => {
      try {
        await setDesktopGraphics(nvidia.checked ? 'nvidia' : 'system');
        hint.textContent = 'S’applique au prochain lancement d’Urbanicompta.';
      } catch (error) {
        console.error(error);
        hint.textContent = `Non enregistré : ${error.message}`;
      }
    });
    section.append(element('div', { className: 'site-field' }, element('label', { htmlFor: nvidia.id, textContent: 'Utiliser la carte Nvidia' }), nvidia));
  }
  section.append(
    hint,
    element('div', { className: 'site-field' },
      element('span', { className: 'site-field__label', textContent: 'Parties sauvegardées' }),
      button('Ouvrir le dossier', () => void openSavesFolder(), 'site-btn site-btn--inline')),
    element('div', { className: 'site-field' },
      element('span', { className: 'site-field__label', textContent: 'Journal et notes' }),
      button('Ouvrir le dossier', () => void openLogFolder(), 'site-btn site-btn--inline')),
    element('p', { className: 'site-hint' }, element('kbd', { textContent: 'F8' }), ' : noter un point, avec la capture de l’écran. Tout reste sur cet ordinateur.'),
  );
}
