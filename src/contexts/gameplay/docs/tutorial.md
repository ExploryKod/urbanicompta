# Gameplay — the tutorial

The tutorial teaches the first steps of a solid economy, one instruction at a time (founders who build, road, water tank and firewood, granary, first houses, builders' yard, artisans' houses, fields, market, workers, reserve): the work
comes before the people (`docs/gameplay/FIRST_STAGES.md`).
It is **Gameplay's**: the script and the rule that advances it. The instruction reaches the player as a **dépêche of category `tutorial`**, filed by
**Intelligence**.

## The first step: who builds

Nothing is built unless a founder is put to it, and at the start they all gather. So the script begins in the **Travail** screen (step `builders`): the dépêche shows the way
(`> administrator > work`) and explains the grip (drag the post to box 1), − and +, and the two figures. Elsewhere a text never explains a gesture the screen shows: this is the one
exception, asked by the user, because the whole game is played with this screen. Do not trim it.

The step is done once a founder is at the builders' post (`foundersAt`), or once the tank stands: after that the player may put them all to something else and the script does not come back to it.
Before the tank, taking the last builder away brings the step back, with its way pulsing. The roads are unlocked by this first dépêche, so that a player in construction mode (the time is
stopped) always has something to do. `road` comes two turns later: time to try − and +.

## The script is data

`domain/catalogs/TutorialCatalog.js` is an ordered list of steps `{ id, done, news }`.

- `done`: conditions that, all together, say the player has done what the step asks. A condition is `{ <kind>: <argument> }`.
- `news`: the dépêche that gives the instruction, or `null` for a step that only waits (the opening's dépêches already lead to the mayor's house,
  in every mode). Its `action` puts a building in hand, like the other dépêches' buttons.
- Words the catalogs decide are tokens, never typed: `{building:<id>}`, `{skill:<id>}`. No figure in a sentence.

Changing the tutorial with the game means editing this list. The only code that grows is the list of **kinds of condition**
(`CONDITION_KINDS` in `domain/policies/TutorialProgressPolicy.js`):

| Kind | Holds when |
|---|---|
| `built` / `housed` / `staffed` | at least one (or `{ type, atLeast: N }`) building of that type stands / has residents / has all its workers |
| `foundersAt: { post, atLeast }` | at least N founders hold that post of theirs (`FounderPostCatalog.js`); a counter item `{ post, atLeast }` counts them |
| `roadBuilt: N` | at least N road tiles stand, whichever their variant (a counter item `{ roads: true, atLeast }` counts them the same way) |
| `all: [conditions]`, `any: [conditions]` | every one / at least one of the listed conditions holds; they nest, so `unless` can name a combination (`unless: [{ all: [...] }]`) |
| `fed: <house id>` | at least one house of that type has been fed: its diet (the need of the catalog's food stock) drew food in its last consumption, from the market |
| `leveled: { type, level, every? }` | at least one house of that type has reached that level (its stored `level`); with `every: true`, every house of that type has, and at least one stands |
| `newsRead: <dépêche id>` | the player has got past that dépêche (a step's or a dispatch's; closed, or left by its button); `AdvanceTutorial` puts the ids a condition asks about in the facts (`readNews`) |
| `sold: <building id>` | at least one building of that type has booked a sale of its production: a credit on the accounts of the "Production vendue" line of its income statement, read from the journal's fold (`hasBuildingSold`) |
| `supplied: { type, category }` | a house of that type was supplied with that good or service (`'water'`, ...) in its last consumption: its need of the category, filed under the catalog's `outcomeField`, drew something |
| `noWork: [ids]` or `'any'` | a building of one of those types (of any type for `'any'`) shows the no-work sprite: it is in the city's `understaffedBuildingIds` (the list the scene draws the sprite from, read from the employment summary into the facts) |
| `turnAtLeast` / `season` / `month` / `harvest` / `harvestWithin: N` | the game's clock: a turn reached, the season or month, the harvest month, the harvest at most N months away |
| `foodCovered: 'built' \| 'staffed'` | the fields' yearly harvest covers what the houses placed eat when full |

`foodCovered` is how "the right number of fields" is asked without writing a number: a field is recognised by `getAnnualSupplyEntry`, its
yield and a citizen's need (`getPerCapitaDemand`) come from the economy catalog, and a house's capacity is its first tier in
`socialCategoryCatalog.js`. Retune the economy and the tutorial asks for the new count by itself. The counts of houses are the only numbers in
the script.

## Dispatches

`TUTORIAL_DISPATCHES` are dépêches that are not a step's: `{ id, news, when?, unless?, step?, delay }`, so a
dépêche can come "when this building stands" or "N turns after this step was reached", whichever step the player is on. They are written once
(Intelligence's once-only rule, keyed by the dispatch id). A `body` is written with a blank line (`\n\n`) between paragraphs, `**bold**` for what
must stand out, and lines starting with `- ` for a list (left-aligned, under the sentence that introduces it); nothing else is interpreted. A `news` may carry `illustrations` (building ids, or `{ src, label }` for a picture of the tutorial's own,
shown in a row under the text, no button), an `image` (`{ src, alt }`, a file of `public/`, e.g. a screenshot of the interface) and, as before, an `action`. A dépêche
(a step's or a dispatch's) is read a page at a time inside the same modal: `choices` are buttons, each with a sentence of the catalog (`label`), that
open a page; `next` is the page "Lire la suite" opens. A page has the same fields as the dépêche (`body`, `action`, `illustrations`, `image`,
`choices`, `next`, and `legend`: icons of the interface with a word each, `[{ icon, word }]`, the icon being a key of `NEWS_LEGEND_ICONS` in
`NewsEventModal.js` whose button's own icon is copied), so a long explanation is cut into pages rather than spread over several dépêches.

Tokens added: `{skillicon:<id>}` (a skill's emoji), `{harvest:<field id>}` (the month it is harvested in), `{fields:<field id>}`
(how many of that field feed every house of the city; read from the city, so in a dépêche's body only).

## Construction buttons per step

Only `TUTORIAL_START_TOOLS` (the mayor's house, as at the start of any game) work at first. Every other construction button (every tool that is a building of
the catalog) is greyed out and does nothing until a dépêche of the tutorial unlocks it: a step that has a dépêche, or a dispatch, may carry
`unlocks: [building ids]`, and those buttons work from the moment that dépêche has been written, for good. Once the script is over, none is greyed. `AdvanceTutorial`
answers `allowed` (the start tools plus what the dépêches written so far unlock, or null once the script is over); that set is read once from what Intelligence
filed (`wasAnnounced`) and then grows as a dépêche is written, never recomputed at each look. The presentation applies it through
`ButtonStateManager.restrict`, which also reaches the buttons the build bar creates later. Today: the road (step `builders`), the water tank and the firewood
splitter (`tank`), the granary (`granary`), the scholars' and the merchants' houses (`first-homes`), the builders' yard (`yard`), the artisans' houses (`houses`), the field (`farms`), the market
(`trade-chain`), the timber chain (`timber-chain`), the doctor (`doctor-needed`). `workers-needed` is the general rule of the groups of inhabitants, for a shortage of any building; it unlocks nothing.

## Objective counter

A step may carry `counter: { label, after, items: [{ type, atLeast, highlight }] }`. `atLeast` is a number, or `'foodCovered'`: the fields it takes to feed every house of the city, the same
computation as the condition, so the counter is full exactly when the step is done.

Only what **stands** counts. What is ordered and being built is `underway`: the pill says "en chantier", or "sans bâtisseur" when nobody can be sent there.
`counterOf` also says what the player is to do next, and the screen pulses the way to it (`keepPointingAt`): the first item not ordered yet; then, if a site has no builders, the way to the
builders' post (`WAY_TO_BUILDERS`); then the hammer, to leave the construction mode, which stops the time. The buttons already passed do not pulse (`PASSED`, `tutorialHighlight.js`).

`AdvanceTutorial` answers `progress` (the current step's counter: label, have, target)
and `justCompleted` (the counter of the step the player has just finished, full). The HUD shows it as a pulsing pill above the bottom buttons
(`#tutorial-objective`, `TutorialObjective.js`): "Maisons « Artisans » 2/3". The counter of a step that has a dépêche appears only once the player got past it (closed it, or left by its button: it is then archived, `wasRead`);
the game looks at the tutorial as soon as the dépêche modal closes. A counter always says `after`: `null` to show at once, or what must have happened before it shows,
exactly one of `{ news: <dépêche id> }` (that dépêche, of the steps or of the dispatches, has been read) or `{ event: [conditions] }` (the conditions hold, read like a dispatch's `when`); the step's own dépêche still comes first. A bad `after` (several
kinds, an unknown dépêche, an empty event) throws when the contexts are built. A finished counter stays on screen, green, for a moment before the
next step's takes over.

## Blocking dépêches, history

- Every `news` says `blocking` (`true` or `false`). A dépêche whose `news` is `blocking: true` (it needs an `action`) cannot be closed: no close button, no Escape, no "next". Its button puts the
  building in hand; the dépêche is not archived and comes back two turns later while the building is still missing, until it stands. The tutorial's
  `famine-warning` is one: the fields are missing as the harvest comes close (`harvestWithin: N` months, read from the harvest schedule).
- Nothing comes before its time: a step is the first not done, and the dispatches tied to a `step` wait for that step to be reached, so the next
  dépêche of the sequence does not arrive before the player did what the current one asks.
- The history button (`#tutorial-history-btn`, in the "Aide" menu of the right column, tutorial games only) opens a list of the dépêches of category `tutorial`, newest first. Each row has
  "Lire" (the dépêche's pages and pictures, "Retour à la liste" to leave) and, once the dépêche is read, "Supprimer". Removing is `hideNewsItem`: the
  dépêche stays filed with `hidden: true` (deleting it would let the once-only rule write it again), and only this list stops showing it.

## Timing

A step carries `delay: N` — turns (days) between the player reaching the step (the previous one done) and its dépêche. A dispatch takes the same
`delay`: turns its moment must last before it comes. `delay` is always said, on steps and dispatches: `0` = at once (no default is assumed, a missing one throws). The turn the step was reached is session memory only:
a game reopened mid-tutorial restarts the wait, and a dépêche already announced is never repeated. The wait is counted on the game clock, so it
holds across a fast-forward batch.

## Nothing else speaks

The tutorial has no toast, no congratulation and no reminder (removed on 2027-01-02, at the user's request). A congratulation says what the player sees standing; a reminder says what the pill and the
pulsing buttons already say, all the time. What a building lacks (workers, a road) is told by the circles of alert, as in any game (`docs/gameplay/FIRST_STAGES.md`).

## The rule

The step the player is on is the **first one not done**, in the catalog's order. Progress is derived from the city's facts each time, never stored.
The only memory is Intelligence's once-only announcement (`tutorial:<step id>:<hamlet>`). A catalog mistake (unknown building, skill, kind of
condition, missing `news`) throws when the contexts are built and names the step (`validateTutorialSteps`).

## Boundaries

| | Owner | How |
|---|---|---|
| The script, the progress rule, `AdvanceTutorial` | Gameplay | `domain/`, `application/` |
| The city's facts (building rows: type, residents, workers) | Construction rows | `TutorialFactsPort`, implemented in `composition/createGameplayContext.js` |
| The dépêche, its category `tutorial`, the once-only rule | Intelligence | `TutorialAnnouncerPort` → `announceGuidance` → `AnnounceGuidance` |
| Whether this game is a tutorial | the session (`isTutorialMode`) | injected as `isActive`; the domain reads no session |

Gameplay never imports Intelligence (or any context): it hands a finished text to a port, and the composition root connects them.

## When it runs

- When the player changes who does what in the Travail screen (`game.followWorkChange()`), and when a site is ordered or given up.
- After a placement, those of the construction mode included (`presentation/three/game.js`, through `sessionApi.gameplay.advanceTutorial()`), once the open dépêche has been read.
- At the end of each turn (`composition/runGameTick.js`), before the news is presented; not on the silent days of a fast-forward batch (the
  batch's last day looks at the same city).

`advanceTutorial()` answers `{ news, allowed, progress, justCompleted }`. Outside a tutorial game it is a no-op.

## Open points

- Farms harvest once a year, in autumn: the last step ("staff the chain") says to wait for the harvest. A tutorial that starts late in the year
  would let the player see it sooner (a boot-config choice, not a change of the farm's schedule).
- Once the script is over, the end-of-turn check still reads the building rows in a tutorial game.
