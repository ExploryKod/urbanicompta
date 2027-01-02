/**
 * @jest-environment jsdom
 */
import { html, raw, escapeHtml } from '../../../../src/presentation/dom/shell/safeHtml.js';
import { tellPlayer } from '../../../../src/presentation/dom/alerts/playerMessages.js';
import { playerNameProblem } from '../../../../src/shared/player-identity/PlayerNamePolicy.js';

const PAYLOAD = '<img src=x onerror="window.__pwned = true"><script>window.__pwned = true</script>';

// What a player types (a profile, the pseudo other players read in a message) must never become markup.
describe('XSS guards', () => {
  test('a message shows what it is given as text, its explanation included', () => {
    // jsdom has neither, which the circles use (the width of a phone, the height of the city's circles).
    window.matchMedia = () => ({ matches: false });
    window.ResizeObserver = class { observe() {} };
    document.body.innerHTML = '<div id="alert-circles"></div>';
    tellPlayer('refusal', `${PAYLOAD} a rejoint`, `## Pourquoi\n**${PAYLOAD}**`);
    const circle = document.querySelector('#message-circles .alert-circle');
    expect(circle.classList.contains('alert-circle--pulse')).toBe(true);
    circle.click();
    expect(circle.classList.contains('alert-circle--pulse')).toBe(false);
    const card = document.querySelector('#message-circles .alert-card');
    expect(card.textContent).toContain('<img src=x');
    expect(card.querySelector('.alert-card__more h3').textContent).toBe('Pourquoi');
    expect(card.querySelector('.alert-card__line img, script')).toBeNull();
    expect(window.__pwned).toBeUndefined();
  });

  test('html`` escapes every value, in text and in an attribute, and does not escape its own markup twice', () => {
    const container = document.createElement('div');
    container.innerHTML = html`<ul data-name="${'"><img src=x>'}">${[PAYLOAD, 'b'].map((value) => html`<li>${value}</li>`)}<li>${raw('<b>icône</b>')}</li></ul>`;
    expect(container.querySelector('img, script')).toBeNull();
    expect(container.querySelectorAll('li')).toHaveLength(3);
    expect(container.querySelector('b').textContent).toBe('icône');
    expect(container.querySelector('ul').dataset.name).toBe('"><img src=x>');
    expect(escapeHtml('<&>"\'`')).toBe('&lt;&amp;&gt;&quot;&#39;&#96;');
  });

  test('a player name that is markup is refused by the rule, a real name is not', () => {
    for (const bad of [PAYLOAD, '"><svg onload=1>', '', '   ', '-tiret', 'a'.repeat(33), 'a<b']) {
      expect(playerNameProblem(bad)).not.toBeNull();
    }
    for (const good of ['Démo', "Jean-Luc O'Neil", '李雷', 'Joueur 2', 'a'.repeat(32)]) {
      expect(playerNameProblem(good)).toBeNull();
    }
  });
});
