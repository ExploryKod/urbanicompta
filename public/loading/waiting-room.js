/**
 * The clock of the waiting rooms, and their photos one at a time. A plain script, apart from the game's code, so that it runs as soon as the page is read and not once the whole game is downloaded.
 * Everything it needs is written on #game-loader (waitingRoomMarkup.js). The game's code speaks to it by two events (LoaderManager.js), each naming a room: `waiting-room:prepare`, the player is
 * about to need it, and `waiting-room:open`.
 */
(() => {
const start = () => {
  const screen = document.getElementById('game-loader');
  const turn = Number(screen.dataset.turn) * 1000;
  const fade = Number(screen.dataset.fade) * 1000;
  /** Each room, with the photo its next wait begins with: chosen now, so that it can be there before the press. */
  const rooms = new Map([...screen.querySelectorAll('.waiting-room')].map((el) => {
    const photos = [...el.querySelectorAll('.waiting-room__image')];
    return [el.dataset.room, { el, photos, first: Math.floor(Math.random() * photos.length) }];
  }));
  const roomOf = (name) => {
    const room = rooms.get(name);
    if (!room) throw new Error(`[loader] the waiting room "${name}" is not in this page`);
    return room;
  };

  const known = JSON.parse(sessionStorage.getItem(screen.dataset.clock));

  /** Under this time, in milliseconds, a photo was there already (the page before had it): it is shown at once. Any later and it comes up softly. */
  const AT_ONCE = 200;
  /** Past this time for a light photo, in milliseconds, the connection is slow: the large ones are not asked for, the game comes first. */
  const SLOW = 1000;
  // What the browser says of it (some do), what the page before found out, then what the photos tell
  const { connection } = navigator;
  let slow = Boolean(connection && (connection.saveData || /2g|3g/.test(connection.effectiveType))) || Boolean(known?.slow);

  /** Shows a photo in its place once it is whole. @returns {Promise<boolean>} whether it could be: if not, what was under it stays */
  const bring = async (image, src, priority) => {
    const asked = performance.now();
    // (a large one waits for the game's files: its delay says nothing)
    const late = priority === 'high' ? setTimeout(() => { slow = true; }, SLOW) : null;
    image.fetchPriority = priority;
    image.src = src;
    try {
      await image.decode();
    } catch (error) {
      console.warn(`[loader] ${src} could not be shown`, error);
      return false;
    } finally {
      clearTimeout(late);
    }
    if (performance.now() - asked < AT_ONCE) image.style.transition = 'none';
    image.classList.add('is-there');
    return true;
  };

  /**
   * Asks for a photo, once. The light one goes before the game's files, or a slow connection would bring it after them all, when nobody waits any more; it weighs next to nothing beside them. The
   * large one goes after them, over the light one, and only if the connection is quick and the screen wide enough to tell them apart.
   * @returns {Promise<void>} settled once it is on the screen
   */
  const fetchPhoto = ({ photos }, at) => {
    const light = photos[at % photos.length];
    light.arrival ??= (async () => {
      const there = await bring(light, light.dataset.light, 'high');
      const ratio = light.getAttribute('width') / light.getAttribute('height');
      const pixels = Math.max(window.innerWidth, window.innerHeight * ratio) * window.devicePixelRatio;
      if (!there || slow || pixels <= light.naturalWidth) return;
      const large = light.cloneNode(false);
      large.classList.remove('is-there');
      large.style.transition = '';
      light.after(large);
      await bring(large, light.dataset.large, 'low');
    })();
    return light.arrival;
  };

  /** The next photo's timer: one wait at a time. */
  let next = null;

  /** @param {string} name the room @param {number} opened when its first photo began, in milliseconds @returns {Promise<void>} once the photo on show is there */
  const show = (name, opened) => {
    const room = roomOf(name);
    const { el, photos } = room;
    for (const other of rooms.values()) other.el.hidden = other !== room;
    screen.dataset.room = name;
    const elapsed = (Date.now() - opened) % (Number(el.dataset.cycle) * 1000);
    screen.style.setProperty('--elapsed', `${elapsed / 1000}s`);

    let at = Math.floor(elapsed / turn);
    const arrival = fetchPhoto(room, at);
    // The next one is asked for halfway through the one on show, and only if the player still waits: a short wait downloads one photo, no more. On a slow connection, which makes for a long wait, as
    // soon as the one on show is there.
    void arrival.then(() => { if (slow && !screen.classList.contains('hidden')) void fetchPhoto(room, at + 1); });
    const fetchNext = () => {
      if (screen.classList.contains('hidden')) return;
      at += 1;
      void fetchPhoto(room, at);
      if (at < photos.length * 2) next = setTimeout(fetchNext, turn);
    };
    clearTimeout(next);
    next = setTimeout(fetchNext, Math.max(0, turn / 2 - (elapsed % turn)));
    return arrival;
  };

  /** A wait begins now, on this room's first photo, half there already: it ends its fade with the screen's own, and its card comes up. */
  const begin = (name) => {
    const room = roomOf(name);
    const opened = Date.now() - room.first * turn - fade / 2;
    // Only a wait that goes on to the page of the game is kept for it
    if (room.el.dataset.opening) sessionStorage.setItem(screen.dataset.clock, JSON.stringify({ room: name, opened, slow }));
    return show(name, opened);
  };

  screen.addEventListener('waiting-room:prepare', (event) => {
    const room = roomOf(event.detail);
    void fetchPhoto(room, room.first);
  });
  screen.addEventListener('waiting-room:open', (event) => { screen.dataset.drawn = ''; void begin(event.detail); });

  if (screen.classList.contains('hidden')) {
    // The menu: the game is what comes next. Once the page is complete, so that the photo takes nothing from it.
    window.addEventListener('load', () => fetchPhoto(roomOf('enter'), roomOf('enter').first));
    return;
  }
  // The page of the game: the wait begun on the page before goes on; a reload begins one
  const arrival = known ? show(known.room, known.opened) : begin('enter');
  document.getElementById('game-loader-step').textContent = roomOf(screen.dataset.room).el.dataset.opening;
  // Drawn once, whole: the browser keeps the page before on the screen until this one draws something, so the photo takes the place of itself. Never waited for long.
  void Promise.race([arrival, new Promise((done) => { setTimeout(done, AT_ONCE); })]).then(() => { screen.dataset.drawn = ''; });
};

// In the head of the game's page, this script is there before the screen: it starts as soon as the screen is read whole (its count is its last part), before it is drawn.
const isRead = () => document.getElementById('game-loader-count') !== null;
if (isRead()) start();
else {
  const reading = new MutationObserver(() => {
    if (!isRead()) return;
    reading.disconnect();
    start();
  });
  reading.observe(document, { childList: true, subtree: true });
}
})();
