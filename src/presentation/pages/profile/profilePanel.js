/**
 * Who is there, in two groups that are not to be mixed up: the account logged in (its crest and pseudo) and who plays, the profile: its name, a button that opens the dialog to choose, make or delete one, and the way to the profile's page and a "?". The profiles are the
 * account's: while the server does not answer there is none, and the dialog offers to ask it again. In the desktop application there is no account to show: the profiles are kept on the computer.
 */
import './profile-panel.css';
import { ServerUnreachable, accountLimits, createProfile, deleteProfile, listProfiles, serverSession } from '../../../composition/savesApi.js';
import { SERVER_STATES, serverState } from '../../../composition/serverStatus.js';
import { isDesktopApp } from '../../../config/desktopApp.js';
import { serverIndicator } from '../../dom/shell/serverIndicator.js';
import { playerNameProblem } from '../../../shared/player-identity/PlayerNamePolicy.js';
import { forgetLastProfile, keepLastProfile, readLastProfile } from '../../../shared/player-identity/lastProfile.js';
import { button, confirmButton, element, openDialog } from '../../dom/saves/dialog.js';
import { openHelpDialog } from '../../dom/saves/serverHelp.js';
import { accountCrest } from '../site/components/accountCrest.js';
import { openLogin } from '../../dom/saves/loginDialog.js';

/** The server's light, where there is a server to speak of. */
const lights = (state) => (isDesktopApp() ? [] : [serverIndicator(state)]);

/** A name under the word that says whose it is. */
const whose = (kind, name) => element('div', { className: 'who-bar__whose' }, element('span', { className: 'who-bar__kind', textContent: kind }), name);

/**
 * @param {object} params
 * @param {HTMLElement} params.host where the account and the profile are shown
 * @param {boolean} [params.onItsPage] the profile's own page, whose title is the name already: neither the name nor the way to the page is drawn
 * @param {() => void} params.onChange called each time the chosen profile, or why there is none, changes
 */
export function createProfilePanel({ host, onItsPage = false, onChange }) {
  /** null while the list is not known: it is being read, or `problem` says why it could not be. */
  let names = null;
  let selected = '';
  let problem = '';
  /** How many profiles the account may keep (null: any number), and whether it holds them all. */
  let most = null;
  let full = false;
  let state = SERVER_STATES.CONNECTING;
  /** The dialog while it is open. */
  let view = null;

  const shownPseudo = element('span', { className: 'who-bar__name' });
  const account = element('div', { className: 'who-bar__account' }, accountCrest('who-bar__crest', 32), whose('Compte', shownPseudo));
  const shownName = element('span', { className: 'who-bar__name' });
  /** An icon alone: its words are its label and its tooltip. */
  const iconAction = (tag, icon, label, properties) => {
    const drawing = element('span', { className: `who-bar__icon who-bar__icon--${icon}` });
    drawing.setAttribute('aria-hidden', 'true');
    const action = element(tag, { className: 'who-bar__action', title: label, ...properties }, drawing);
    action.setAttribute('aria-label', label);
    return action;
  };
  const opener = iconAction('button', 'manage', 'Ajouter, changer ou supprimer un profil', { type: 'button', onclick: () => void open() });
  opener.setAttribute('aria-haspopup', 'dialog');
  const page = iconAction('a', 'page', 'Voir la page du profil', { href: '/profile' });
  const help = iconAction('button', 'help', 'Qu’est-ce qu’un profil ?', { type: 'button', onclick: () => openHelpDialog(isDesktopApp() ? 'profile.role.desktop' : 'profile.role') });
  help.setAttribute('aria-haspopup', 'dialog');
  const group = element('div', { className: 'who-bar__profile' }, ...(onItsPage ? [] : [whose('Profil', shownName)]), element('div', { className: 'who-bar__actions' }, ...(onItsPage ? [opener, help] : [opener, page, help])));
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Profil');
  host.classList.add('who-bar');
  host.classList.toggle('who-bar--own-page', onItsPage);
  host.append(account, group);

  async function open() {
    if (view) return;
    view = openDialog('Qui joue ?');
    view.dialog.classList.add('profile-dialog');
    draw();
    await view.closed;
    view = null;
  }

  function choose(name) {
    selected = name;
    if (name) keepLastProfile(name);
    else if (names !== null) forgetLastProfile();
    draw();
  }

  /** The profile chosen before, if the list still holds it, or else the first one. */
  function chooseAgain() {
    const last = readLastProfile();
    choose(names?.includes(selected) ? selected : names?.includes(last) ? last : (names?.[0] ?? ''));
  }

  /** The account's profiles; throws `ServerUnreachable` when there is no server to ask. */
  async function readAccount() {
    if ((await serverState({ again: true })) === SERVER_STATES.OFFLINE) throw new ServerUnreachable('Le serveur ne fonctionne pas pour le moment.');
    if (!serverSession.load()) await openLogin();
    const held = await listProfiles();
    ({ profiles: most } = await accountLimits());
    full = most !== null && held.length >= most;
    // A name read back is as untrusted as one typed (PlayerNamePolicy.js).
    names = held.filter((name) => playerNameProblem(name) === null);
  }

  async function load() {
    problem = '';
    names = null;
    state = SERVER_STATES.CONNECTING;
    draw();
    try {
      await readAccount();
    } catch (error) {
      names = null;
      problem = error.message;
    }
    state = await serverState();
    chooseAgain();
  }

  /** Runs a change of the list, then reads it again. A refusal is thrown to whoever asked for the change. */
  async function change(work, then) {
    try {
      await work();
    } catch (error) {
      // The server stopped answering: reading the list again says so, with the way to try again.
      if (error instanceof ServerUnreachable) return load();
      throw error;
    }
    if (then) selected = then;
    return load();
  }

  /** Why nobody is chosen, or an empty text. */
  function missing() {
    if (names === null) return problem || 'Lecture des profils…';
    return selected ? '' : 'Créez un profil pour commencer.';
  }

  function draw() {
    // An account is only shown once the server has answered for it.
    account.hidden = names === null || isDesktopApp();
    shownPseudo.textContent = account.hidden ? '' : serverSession.load().pseudo;
    shownPseudo.title = shownPseudo.textContent;
    shownName.textContent = names === null ? '' : selected;
    shownName.title = shownName.textContent;
    page.hidden = !shownName.textContent;
    if (view) drawDialog();
    onChange();
  }

  const text = (textContent) => element('p', { className: 'profile-note', textContent });

  function drawDialog() {
    const foot = (...others) => element('div', { className: 'saves-dialog__actions saves-dialog__actions--single' }, ...others, button('Fermer', view.close));
    if (names === null) {
      const retry = problem ? [button('Réessayer', () => void load())] : [];
      view.body.replaceChildren(...lights(state), element('p', { className: problem ? 'profile-error' : 'profile-note', textContent: missing() }), foot(...retry));
      return;
    }
    const refused = element('p', { className: 'profile-error' });
    refused.setAttribute('role', 'alert');
    /** Runs a change asked for in the dialog; the list is drawn again, so the keyboard is put back on the profile chosen. */
    const ask = (work, then) => change(work, then).then(
      () => view?.body.querySelector('.profile-pick[aria-pressed="true"]')?.focus(),
      (error) => { refused.textContent = error.message; },
    );

    const rows = names.map((name) => {
      const pick = button(name, () => {
        choose(name);
        view.close();
      }, 'profile-pick');
      pick.setAttribute('aria-pressed', String(name === selected));
      // No label: the bin is the Lucide icon of the saved games (saves.css), the words show only while it waits for the second hit.
      const remove = confirmButton('', 'Supprimer ?', () => void ask(() => deleteProfile(name)), { className: 'profile-delete saves-list__delete', title: `Supprimer le profil ${name}` });
      return element('li', {}, pick, remove);
    });
    const list = rows.length > 0 ? [element('ul', { className: 'profile-list' }, ...rows)] : [];

    const input = element('input', { type: 'text', placeholder: 'Nouveau profil', maxLength: 32, autocomplete: 'off' });
    input.setAttribute('aria-label', 'Nom du nouveau profil');
    const form = element('form', { className: 'saves-new' }, input, element('button', { type: 'submit', textContent: 'Créer' }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = input.value.trim();
      refused.textContent = playerNameProblem(name) ?? '';
      if (!refused.textContent) void ask(() => createProfile(name), name);
    });

    const quota = most === null ? [] : [text(full ? `${most} profils au plus pour ce compte : supprimez-en un pour en créer un autre.` : `${most} profils au plus pour ce compte.`)];
    view.body.replaceChildren(...lights(state), ...list, ...(full ? [] : [form]), refused, ...quota, foot());
  }

  return {
    // Nobody is chosen while the list is being read.
    selected: () => (names === null ? '' : selected),
    missing,
    state: () => state,
    load,
  };
}
