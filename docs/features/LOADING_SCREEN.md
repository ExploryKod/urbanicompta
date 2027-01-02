# The loading screen

One screen for every wait of the game, shown at the press and made of two parts that must never be taken for one another:

- **the waiting room**: a photo over the whole window and a dark card with a short story on the history of the economy. It knows nothing of the loading. The player reads it or not: the wait ends as soon as the work is done, even in the middle of a sentence (playing comes first, so there is no "enter" button);
- **the loading bar**: the white strip at the bottom, which says what the game is really doing, with a count where the work can be counted.

## The waits

Each has its own series of stories (`WAITING_ROOMS`) and its own steps (`LOADING_STEPS`), under the same name; a story may be in several series.

| Wait | When | Ends when |
| --- | --- | --- |
| `enter` | a game opens: mission, tutorial, save, editor, back from the world map, reload | the city shows |
| `travel` | the player goes to another hamlet | the other hamlet shows |
| `leave` | a game is left or started over: the day finishes, its data is deleted | the menu replaces the game, or the application closes |

## Where things are

| What | Where |
| --- | --- |
| The photos and the stories (one entry each) | `src/presentation/dom/loading/waitingRoomCatalog.js`, `public/images/waiting-room/` |
| The steps and their sentences, in order | `src/presentation/dom/loading/loadingSteps.js` |
| The markup and the turns of the photos | `waitingRoomMarkup.js`, written in each page by `vite.config.js` in place of `<!-- loading-screen: shown/hidden -->` |
| The clock and the download of the photos | `public/loading/waiting-room.js` |
| What the code calls | `LoaderManager.js`: `open(wait, step)` at the press, `step(id)` where the work is done, `hide()`, and `prepare(wait)` when the player may be about to go |

## Choices and their reasons

- **The screen is in the page itself**, not made by a script: the game's code weighs several megabytes, and nothing could be said before it was there. That was the blank.
- **The photos turn in CSS alone**: building the 3D scene holds the page's script for seconds, and an animation led by a script would freeze.
- **The same photo goes on from one page to the next**: the wait and the moment it began are kept in the tab (`sessionStorage`), and erased when the city shows.
- **Nothing may jump** when the game's page takes over from the one before. The screen is drawn once, whole: its clock is the first script of the head, its sheet the only one of the head (the game's own sheets come after the screen, `sheetsAfterLoadingScreen`), and the browser keeps the page before on show until then. Every photo has a preview of 160 pixels written in the page, so a photo that is late comes up over itself instead of a dark ground. The menu loses its scroll bar at the press, the bar at the bottom keeps its height, and on a phone the words have the height of the longest story.
- **Two photos, two places in the queue.** The light one (800 pixels, 25 to 45 KB) goes before the game's files: asked for after them, as it once was, a slow connection never brought it and the preview stayed until the end. It weighs next to nothing beside the game. The large one goes after everything, and only on a quick connection (a light photo that takes more than a second says it is slow) and a screen that shows the difference.
- **No photo for nothing**: the first one is downloaded while the player is still on the menu, once the menu itself is complete; each next one only halfway through the one on show (at once on a slow connection, where the wait is long). The originals stay out of the published site.
- **The first photo of `travel` and `leave`** is downloaded when the list of hamlets or the game's menu opens: a player who never goes there downloads nothing.
- **The bar is a place in the list of steps, not a share of the time**: no duration is known in advance, and none is pretended.
- **Each photo says where its card stands** (`card` in the catalog), over its sky and never over its subject; the card comes up and goes with its photo. On a phone the words come first: the photo is the top of the screen only, with its whole subject, and the story is written under it over the full width, with no card.
- **A series may hold one story only**: its photo and its words then stay all along, without a fade.

## Between two pages of the site

A page of the menu weighs little and has no waiting room, but on a slow connection a press must not look like nothing happened: the same white bar comes up at the bottom (`page-opening`), with the
name of what opens, and stays on the next page until that page is filled.

- The sentences: `pageOpenings.js`, one entry per page (a new page needs one: a test says so). The markup is written in each page by `vite.config.js`.
- Every link is watched (`watchLinks`, `pageOpening.js`), with nothing to add to it; code that changes page calls `openPage(path)`. A way to the game opens the loading screen instead.
- It waits a quarter of a second before it shows, so a quick page comes without a flash of it.
- A page shows what it has at once: the missions no longer wait for the list of maps, which only one of them needs.

## Adding a photo

The photos come from Pixabay (its Content License: free, modification allowed, no credit asked; we name the authors all the same). Look at a photo for readable brands before adding it.

Three WebP files, 1920, 800 and 160 wide (at quality 74, 50 and 30; `ffmpeg -i photo.jpg -vf scale=1920:-2 -c:v libwebp -quality 74 name-1920.webp`), one entry in the catalog, its name in the series of each wait it is for, and the author in `credits.html`.
