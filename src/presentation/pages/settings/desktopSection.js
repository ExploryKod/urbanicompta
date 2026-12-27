/** The settings that only the desktop application has: the graphics card, and the folder the saved games are in. Applied at once. */
import { openSavesFolder, readDesktopSettings, setDesktopGraphics } from '../../../config/desktopApp.js';
import { button, element } from '../../dom/saves/dialog.js';

/** The card that really draws, as the driver names it. */
function cardInUse() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'aucune : la 3D ne peut pas s’afficher';
  const details = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(details ? details.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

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
  );
}
