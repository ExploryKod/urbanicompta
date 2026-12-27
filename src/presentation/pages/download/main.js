import { bootSiteChrome } from '../site/bootSiteChrome.js';

/** The packages stand in a folder of their own on the server, filled by deploy/desktop.sh; this file says what is in it (desktop/describePackages.mjs). */
const FOLDER = '/downloads/';
const SYSTEMS = ['linux', 'windows'];

async function readLatest() {
  const response = await fetch(`${FOLDER}latest.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${FOLDER}latest.json: ${response.status}`);
  const latest = await response.json();
  if (typeof latest.published !== 'boolean') throw new Error('latest.json does not say whether the packages are published');
  if (!latest.published) return latest;
  if (!latest.version || Number.isNaN(Date.parse(latest.builtAt))) throw new Error('latest.json gives no version or no date');
  for (const system of SYSTEMS) {
    const { file, bytes, sha256 } = latest[system] ?? {};
    if (!file || !(bytes > 0) || !sha256) throw new Error(`latest.json does not describe the package for ${system}`);
  }
  return latest;
}

function showPackage(system, { file, bytes, sha256 }) {
  const section = document.querySelector(`[data-package="${system}"]`);
  const link = section.querySelector('[data-link]');
  link.href = FOLDER + encodeURIComponent(file);
  link.download = file;
  link.append(` (${Math.round(bytes / 1e6)} Mo)`);
  section.querySelector('[data-signature]').href = `${FOLDER}${encodeURIComponent(file)}.asc`;
  for (const name of section.querySelectorAll('[data-file]')) name.textContent = file;
  section.querySelector('[data-sha256]').textContent = sha256;
}

async function showLatest() {
  const status = document.getElementById('download-status');
  try {
    const latest = await readLatest();
    if (!latest.published) {
      status.textContent = "L'application n'est pas encore disponible au téléchargement.";
      return;
    }
    for (const system of SYSTEMS) showPackage(system, latest[system]);
    for (const part of document.querySelectorAll('[data-published]')) part.hidden = false;
    status.textContent = `Version ${latest.version} du ${new Date(latest.builtAt).toLocaleDateString('fr-FR', { dateStyle: 'long' })}`;
  } catch (error) {
    console.error('[download]', error);
    status.textContent = 'Le téléchargement est indisponible pour le moment.';
  }
}

bootSiteChrome();
void showLatest();
