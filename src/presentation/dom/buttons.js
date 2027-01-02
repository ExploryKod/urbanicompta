import './tools/TrimmedPictureElement.js';
import { initAppBoot } from './boot/initAppBoot.js';
import { redirectBareGameToHamlet } from './boot/redirectBareGame.js';

// As soon as the page is read, never at its `load`: that one waits for every picture and every sheet of the page.
document.addEventListener('DOMContentLoaded', async () => {
  if (await redirectBareGameToHamlet()) return;
  initAppBoot();
});
