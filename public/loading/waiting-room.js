/**
 * The clock of the waiting room, and its photos one at a time. A plain script, apart from the game's code, so that it runs as soon as the page is read and not once the whole game is downloaded.
 * Everything it needs is written on #game-loader (waitingRoomMarkup.js).
 */
(() => {
  const screen = document.getElementById('game-loader');
  const photos = [...screen.querySelectorAll('.waiting-room__photo')];
  const turn = Number(screen.dataset.turn) * 1000;
  const fade = Number(screen.dataset.fade) * 1000;
  const cycle = turn * photos.length;
  /** The photo the next wait begins with: chosen now, so that the menu has it ready before the press. */
  const first = Math.floor(Math.random() * photos.length);

  // A slow connection, or a player who asked to save data (the browsers that tell it): the small file is enough, the game comes first
  const { connection } = navigator;
  const slow = Boolean(connection) && (connection.saveData || /2g|3g/.test(connection.effectiveType));

  const fetchPhoto = (at) => {
    const photo = photos[at % photos.length];
    if (photo.src) return;
    if (slow) {
      photo.src = photo.dataset.small;
      return;
    }
    // As wide as the window, or more when the window is taller than the photo (its own size, as written: `photo.width` is the size it is drawn at)
    photo.sizes = `max(100vw, ${Math.round((100 * photo.getAttribute('width')) / photo.getAttribute('height'))}vh)`;
    photo.srcset = `${photo.dataset.small} 960w, ${photo.dataset.large} 1920w`;
    photo.src = photo.dataset.large;
  };

  const open = () => {
    const known = sessionStorage.getItem(screen.dataset.clock);
    // The first photo is there at once, not in the middle of its fade
    const opened = known === null ? Date.now() - first * turn - fade : Number(known);
    if (known === null) sessionStorage.setItem(screen.dataset.clock, String(opened));
    const elapsed = (Date.now() - opened) % cycle;
    screen.style.setProperty('--elapsed', `${elapsed / 1000}s`);

    let at = Math.floor(elapsed / turn);
    fetchPhoto(at);
    // The next one is asked for halfway through the one on show, and only if the player still waits: a short loading downloads one photo, no more.
    const fetchNext = () => {
      if (screen.classList.contains('hidden')) return;
      at += 1;
      fetchPhoto(at);
      if (at < photos.length * 2) setTimeout(fetchNext, turn);
    };
    setTimeout(fetchNext, Math.max(0, turn / 2 - (elapsed % turn)));
  };

  screen.addEventListener('waiting-room:open', open);
  if (!screen.classList.contains('hidden')) open();
  else window.addEventListener('load', () => fetchPhoto(first));
})();
