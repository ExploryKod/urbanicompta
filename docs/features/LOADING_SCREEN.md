# The loading screen

From the press in the menu to the city, one screen made of two parts that must never be taken for one another:

- **the waiting room**: a photo over the whole window and a dark card with a short story on the history of the economy. It knows nothing of the loading. The player reads it or not: the game opens as soon as it is ready, even in the middle of a sentence (playing comes first, so there is no "enter" button);
- **the loading bar**: the white strip at the bottom, which says what the game is really doing, with a count where the work can be counted.

## Where things are

| What | Where |
| --- | --- |
| The photos and the stories (one entry each) | `src/presentation/dom/loading/waitingRoomCatalog.js`, `public/images/waiting-room/` |
| The steps and their sentences, in order | `src/presentation/dom/loading/loadingSteps.js` |
| The markup and the turns of the photos | `waitingRoomMarkup.js`, written in each page by `vite.config.js` in place of `<!-- loading-screen: shown/hidden -->` |
| The clock and the download of the photos | `public/loading/waiting-room.js` |
| What the code calls | `LoaderManager.js`: `leaveForGame()` in the menu, `step(id)` where the work is done, `hide()` |

## Choices and their reasons

- **The screen is in the page itself**, not made by a script: the game's code weighs several megabytes, and nothing could be said before it was there. That was the blank.
- **The photos turn in CSS alone**: building the 3D scene holds the page's script for seconds, and an animation led by a script would freeze.
- **The same photo goes on from the menu to the game's page**: the moment the screen opened is kept in the tab (`sessionStorage`), and erased when the city shows.
- **The photos must not lengthen the loading**: the first one is downloaded while the player is still on the menu, once the menu itself is complete; each next one only halfway through the one on show, at low priority; a slow connection (when the browser tells it) or a data saver gets the small file. The originals stay out of the published site.
- **The bar is a place in the list of steps, not a share of the time**: no duration is known in advance, and none is pretended.
- **Leaving a game** shows the bar only (`plain`): it lasts a moment.

## Adding a photo

The photos come from Pixabay (its Content License: free, modification allowed, no credit asked; we name the authors all the same). Look at a photo for readable brands before adding it.

Two WebP files, 1920 and 960 wide (`ffmpeg -i photo.jpg -vf scale=1920:-2 -c:v libwebp -quality 74 name-1920.webp`), one entry in the catalog, and the author in `credits.html`.
