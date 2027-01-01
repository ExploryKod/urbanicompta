import { entryRoadTool, listRoadTools } from '../../../../shared/building-catalog/roadQueries.js';
import { reserveStory } from '../../../../shared/gameplay/reserveStory.js';
import { TOAST_PRIORITIES } from '../policies/TutorialProgressPolicy.js';

/** How long a reminder toast stays on screen, in milliseconds. */
const REMINDER_MS = 8000;

/**
 * The construction buttons that work at the very start of the game: the administrators' camp, which already stands in the first hamlet. Every other building waits for a dépêche of the
 * tutorial to unlock it (`unlocks` of a step's or a dispatch's dépêche): until then its button is greyed out.
 */
export const TUTORIAL_START_TOOLS = Object.freeze(['House-Mayor']);

/**
 * The tutorial's script: the first steps of a solid economy, in the order a player should do them. Declarative: everything here is data, so the script
 * changes with the game by editing this file, never the code that runs it (see TutorialProgressPolicy.js, AdvanceTutorial.js).
 *
 * Three lists, three ways to speak to the player:
 * - TUTORIAL_STEPS: the sequence. The step the player is on is the first one not done; it gives one dépêche.
 * - TUTORIAL_DISPATCHES: dépêches triggered like toasts, outside the sequence (when a step is reached, a building stands, a delay has passed).
 * - TUTORIAL_TOASTS: short, non-blocking messages that underline a moment.
 *
 * A step is `{ id, done, news, delay }`:
 * - `done`: the conditions that, all together, say the player has done what the step asks (the kinds are in TutorialProgressPolicy.js).
 * - `news`: the dépêche that gives the instruction, or `null` for a step that only waits because the game already guides that moment. Its `action` is a button on the dépêche that puts a building in hand; its `illustrations` are building ids
 *   shown as pictures under the text; its `image` is a file of public/. A dépêche is read a page at a time: `choices: [{ label, page }]` are buttons
 *   with their own sentence that open a page, and `next` is the page "Lire la suite" opens; a page is `{ body, action?, illustrations?, image?, choices?, next? }`.
 * - `counter` (optional): `{ label, after, items: [{ type, atLeast }] }` (`after`, always said: `null` to show the counter at once, or what must have
 *   happened before it shows, exactly one of `{ news: <dépêche id> }` closed, `{ toast: <toast id> }` shown, `{ event: [conditions] }` holding, read like a toast's `when`; a step's own dépêche always comes first), the progress shown on screen in the pills strip above the bottom buttons ("Maisons « Artisans » 2/3"). Keep its `label` SHORT, only what is counted and never the verb (the player knows it is about building): about 25 characters once the tokens are replaced. The pill is one line, a longer label is cut with an ellipsis on a phone; the explanation belongs to the step's dépêche,
 *   pulsing; each item counts the buildings of its type up to `atLeast` (a number, or a token text such as `{farms:…}`). When the step is done the counter
 *   stays on screen full, marked done, for a moment (the congratulation toast comes with it).
 * - `unlocks` (optional, on a step that has a dépêche, and on a dispatch): the construction buttons (building ids) that work from the moment that dépêche has
 *   been written. Before, they are greyed out: only TUTORIAL_START_TOOLS work at the start. Once the script is over, nothing is greyed out.
 * - `delay`: turns (days) to wait after the player reaches the step before its dépêche arrives; always said, 0 = at once (the same on dispatches and toasts).
 * - `reminder` (optional): `{ after, every?, duration, text }`, a warning toast that reminds the player what the step asks when they have not done it:
 *   after `after` turns on the step, then every `every` turns (once without `every`); it goes away when the step is done.
 * Every `news` says `blocking`: `true` and the dépêche cannot be closed (its `action` button is the only way out, and it comes back until it is done), `false` otherwise.
 *
 * Words the catalogs decide are tokens, never typed: `{building:<id>}` (a building's name), `{skill:<id>}` (a skill's label), `{skillicon:<id>}` (its
 * emoji), `{harvest:Farm-Wheat}` (the month that field is harvested in), `{farms:3*House-Red/Farm-Wheat}` (the fields it takes to feed 3 such houses). A token never
 * takes an article before it (the catalog's name has a gender and an elision this file cannot know): the names are quoted with « ». The sentences
 * are narrative and carry no figure (costs, ranges and durations move with the balance); the counts of houses are the only numbers, in the data.
 *
 * @type {ReadonlyArray<import('../policies/TutorialProgressPolicy.js').TutorialStep>}
 */
export const TUTORIAL_STEPS = Object.freeze([
  {
    // The road is unlocked by its dépêche, which also teaches the shape key. The toast that points at the road button comes after it (see 'road-button').
    // The five pictures are the shapes the S key cycles through for a single tile (the `selectableMeshes` of the road): drawn from above, in public/tuto/roads/.
    id: 'road',
    delay: 0,
    unlocks: listRoadTools(),
    counter: { after: null, label: 'Routes', items: [{ roads: true, atLeast: 4 }], highlight: ['constructionMode', 'road'] },
    done: [{ roadBuilt: 4 }],
    reminder: { after: 15, every: 20, duration: REMINDER_MS, text: `Tracez quatre routes, avec le bouton de route de la barre du bas.` },
    news: {
      title: 'Des routes pour la cité',
      body: `Vos bâtiments communiquent par les **routes** : **tracez-en quatre**. Cliquez sur le bouton de route, à côté du bouton en forme de maison, `
        + `puis sur chaque endroit où la route doit passer : le chemin prévu s'éclaire. **Cliquez de nouveau sur l'un de ces points** pour la poser. `
        + `La forme de chaque case se choisit toute seule.\n\n`
        + `« {building:DirtPath-001} » est **gratuit**. Avec des **fonds** et des « {building:House-Red} », vous pourrez le remplacer par « {building:StonePath-001} », puis par « {building:MacadamRoad-001} » quand ils auront évolué.\n\n`
        + `Pour poser **une seule case**, cliquez deux fois dessus : la touche **S** change sa forme, et la touche **R** la tourne. Voici les formes possibles :`,
      teaser: 'Les bâtisseurs réclament des chemins…',
      blocking: false,
      action: { kind: 'buildTool', toolId: entryRoadTool() },
      illustrations: [
        { src: '/tuto/roads/straight.svg', label: 'Droite' },
        { src: '/tuto/roads/bend.svg', label: 'Virage' },
        { src: '/tuto/roads/tee.svg', label: 'Intersection' },
        { src: '/tuto/roads/cross.svg', label: 'Croisement' },
        { src: '/tuto/roads/end.svg', label: 'Bout' },
      ],
    },
  },
  {
    // The first workplace is one a founder can hold for nothing (docs/gameplay/FIRST_STAGES.md): the tank works before anybody else lives here.
    // The picture is a screenshot of the build bar (public/tuto/construction-citerne.png): the scholars' pill selected, the water tank under it.
    id: 'tank',
    delay: 0,
    // The firewood as well: it boils the water until the tank runs, and heats the tents. A founder knows both trades.
    unlocks: ['WaterTank', 'Lumberjack'],
    counter: { after: null, label: '{building:WaterTank}', items: [{ type: 'WaterTank', atLeast: 1 }], highlight: ['constructionMode', 'construction', 'scholars', 'tool:WaterTank'] },
    done: [{ built: 'WaterTank' }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Il manque « {building:WaterTank} » : l'eau des mares rend malade.` },
    news: {
      title: 'Une eau qui ne rend pas malade',
      body: `Pour l'instant, on boit l'eau des **mares** et le jus des fruits. Cette eau n'est pas filtrée : tôt ou tard, elle rend **malade**.\n\n`
        + `« **{building:WaterTank}** » donne une eau **propre**. Elle demande la compétence {skillicon:hydraulique} « {skill:hydraulique} ».\n\n`
        + `En attendant, un feu de bûches la **bout** : « **{building:Lumberjack}** » les fend et vous les apporte, s'il est bâti près du campement. Elles vous chaufferont cet hiver.\n\n`
        + `## Vos fondateurs la bâtissent\nMettez des fondateurs au poste « **{skill:construction-amateur}** ». Gardez assez de chasseurs-cueilleurs pour les nourrir.\n> administrator > work\n`
        + `**Cliquez sur un chantier** pour voir où il en est.\n\n`
        + `## Et l'un d'eux la fait tourner\nChaque fondateur a **un métier**, et l'un d'eux a celui-là. Une fois ce bâtiment debout, il peut y **travailler sans salaire**, tant que tous mangent et boivent assez.`,
      teaser: 'On se plaint du ventre au campement…',
      blocking: false,
      image: { src: '/tuto/construction-citerne.png', alt: 'La barre de construction : la pastille des savants sélectionnée, et sous elle la citerne' },
      action: { kind: 'buildTool', toolId: 'WaterTank' },
    },
  },
  {
    // The work comes before the people: no founder has the trade of the granary, and the merchants called next find it standing.
    id: 'granary',
    delay: 0,
    unlocks: ['Windmill-001'],
    counter: { after: null, label: '{building:Windmill-001}', items: [{ type: 'Windmill-001', atLeast: 1 }], highlight: ['constructionMode', 'construction', 'merchants', 'tool:Windmill-001'] },
    done: [{ built: 'Windmill-001' }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Posez « {building:Windmill-001} » au bord d'une route : il gardera vos vivres.` },
    news: {
      title: 'Mettre des vivres de côté',
      body: `Vos fondateurs vivent de **chasse et de cueillette**. Ce qu'ils ne mangent pas se perd en quelques jours.\n\n`
        + `## Une réserve commune\n« **{building:Windmill-001}** » garde ce surplus **bien plus longtemps**. Elle remplira le sac de vos **explorateurs** et nourrira ceux qui manquent de tout.\n\n`
        + `## Il lui faut quelqu'un\nAucun fondateur n'a le métier {skillicon:stockage-alimentaire} « {skill:stockage-alimentaire} » : il viendra avec les habitants d'une maison « {building:House-Blue} ».`,
      teaser: 'Des paniers pleins, et nulle part où les garder…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'Windmill-001' },
    },
  },
  {
    // Those who take the founder's place at the tank, and those who hold the granary. Their tents come before the explorer: he only leaves when a house has room.
    id: 'first-homes',
    delay: 0,
    unlocks: ['House-Purple', 'House-Blue'],
    counter: {
      after: null,
      label: '« {building:House-Purple} » et « {building:House-Blue} »',
      items: [{ type: 'House-Purple', atLeast: 1 }, { type: 'House-Blue', atLeast: 1 }],
      highlight: ['constructionMode', 'construction', 'scholars', 'tool:House-Purple'],
    },
    done: [{ built: 'House-Purple' }, { built: 'House-Blue' }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Il vous faut une maison « {building:House-Purple} » et une maison « {building:House-Blue} ».` },
    news: {
      title: 'Appelez vos premiers habitants',
      body: `Le travail les attend. Bâtissez :\n`
        + `- 📚 **Une** maison « {building:House-Purple} », pour « {building:WaterTank} »\n`
        + `- 📦 **Une** maison « {building:House-Blue} », pour « {building:Windmill-001} »\n\n`
        + `## Allez les chercher\nPersonne ne connaît votre ville : envoyez un fondateur en **explorateur**. Son sac se remplit de ce qui reste une fois tout le monde nourri.\n> administrator > work\n`
        + `## Eux veulent un salaire\nIls passent avant vos fondateurs, qui retourneront cueillir. Un habitant **sans travail payé** repart vite.`,
      teaser: 'Des exilés cherchent un toit…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'House-Purple' },
    },
  },
  {
    // The work comes before the people (docs/gameplay/FIRST_STAGES.md): a tent whose people find no paid job loses them. The yard stands before the artisans are called.
    id: 'yard',
    delay: 0,
    unlocks: ['BuildersYard'],
    counter: { after: null, label: '{building:BuildersYard}', items: [{ type: 'BuildersYard', atLeast: 1 }], highlight: ['constructionMode', 'construction', 'artisans', 'tool:BuildersYard'] },
    done: [{ built: 'BuildersYard' }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Posez « {building:BuildersYard} » au bord d'une route : vos artisans y auront un salaire.` },
    news: {
      title: 'Le travail d’abord',
      body: `La ville va grandir. N'appelez pas les artisans tout de suite : préparez leurs emplois **avant** leurs maisons.\n\n`
        + `## Un premier employeur\nPosez « **{building:BuildersYard}** » au bord d'une route. Cette entreprise bâtira la ville et paiera ceux qui ont la compétence « {skill:construction-simple} ». Vos fondateurs savent la bâtir.`,
      teaser: 'Qui bâtira la suite ?',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'BuildersYard' },
    },
  },
  {
    id: 'houses',
    delay: 0,
    unlocks: ['House-Red'],
    counter: {
      after: null,
      label: 'Maisons « {building:House-Red} »',
      items: [{ type: 'House-Red', atLeast: 2 }],
      highlight: ['constructionMode', 'construction', 'artisans', 'tool:House-Red'],
    },
    done: [{ built: { type: 'House-Red', atLeast: 2 } }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Il vous faut deux maisons « {building:House-Red} ».` },
    news: {
      title: 'Des bras pour bâtir et cultiver',
      body: `Bâtissez **deux** maisons « {building:House-Red} » : leurs habitants travailleront à « {building:BuildersYard} », et bientôt aux champs.\n\n`
        + `## Qui travaille, qui cueille ?\nChaque maison garde des bras pour les deux : les postes payés sont **partagés entre les foyers**, et ceux qui n'en ont pas cherchent à manger et à boire.\n\n`
        + `Un seul **salaire** suffit pour qu'un foyer ait un revenu.`,
      teaser: 'Les outils attendent des mains…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'House-Red' },
    },
  },
  {
    // Its own step, not a page of the houses' dépêche: clicking the button of a building closes the modal, so what comes after must be a dépêche of its own.
    // Direct: the text, and the button that puts the field in hand. The screenshot of the build bar (public/tuto/artisans-farms.png) is not shown for now.
    id: 'farms',
    delay: 0,
    unlocks: ['Farm-Wheat'],
    counter: { after: null, label: 'Champs « {building:Farm-Wheat} »', items: [{ type: 'Farm-Wheat', atLeast: '{farms:3*House-Red/Farm-Wheat}' }], highlight: ['constructionMode', 'construction', 'artisans', 'tool:Farm-Wheat'] },
    done: [{ built: 'Farm-Wheat' }, { foodCovered: 'built' }],
    reminder: { after: 20, every: 30, duration: REMINDER_MS, text: `Vos habitants ont besoin de champs : posez des « {building:Farm-Wheat} ».` },
    news: {
      title: 'La première chaîne',
      body: `Plus vos habitants ont de **salaires**, moins ils ont de temps pour **chasser et cueillir**. Il faut une nourriture qui se produit et se vend : « {building:Farm-Wheat} », puis « {building:Market-Stall-Red} », qui achète **directement aux champs**.\n\n`
        + `Commencez par la terre : posez {farms:3*House-Red/Farm-Wheat} « {building:Farm-Wheat} » pour les nourrir. Un champ n'a pas besoin de `
        + `route, mais il lui faut des travailleurs ayant la compétence « {skill:fermier} » : les habitants de vos maisons « {building:House-Red} » `
        + `les fourniront. Il ne donne sa récolte qu'une fois l'an.\n\n`
        + `Vos fondateurs savent bâtir les champs, et l'un d'eux est « {skill:fermier} » : il peut en tenir un poste, sans salaire. Sinon, « {building:BuildersYard} » les bâtit.`,
      teaser: 'Les habitants ont faim…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'Farm-Wheat' },
    },
  },
  {
    // The wait for the harvest: the market, recommended by a dispatch below and chosen from the build menu. It buys straight from the fields; what the granary, built first for the gathering, is to it is told later ('reserve').
    // No house is asked for: the merchants' one is what it needs, and the player finds out when the market lacks workers ('merchants-needed').
    id: 'trade',
    delay: 0,
    counter: {
      after: { news: 'trade-chain' },
      label: '{building:Market-Stall-Red}',
      items: [{ type: 'Market-Stall-Red', atLeast: 1 }],
      highlight: ['constructionMode', 'construction', 'merchants', 'tool:Market-Stall-Red'],
    },
    done: [{ built: 'Market-Stall-Red' }],
    reminder: { after: 60, every: 40, duration: REMINDER_MS, text: `Avant la vente, il vous reste à poser « {building:Market-Stall-Red} ».` },
    news: null,
  },
  {
    // Nothing to say: the dépêche comes from the shortage itself ('workers-needed', or 'merchants-needed' for the market), the toasts tell when each building has its workers.
    id: 'staff-the-chain',
    delay: 0,
    reminder: { after: 40, every: 60, duration: REMINDER_MS, text: `Un bâtiment sans travailleurs s’arrête. Il manque peut-être des maisons.` },
    done: [{ staffed: 'Farm-Wheat' }, { staffed: 'Market-Stall-Red' }],
    news: null,
  },
  {
    // The market sells: what a city that lives straight from its fields lacks, what the granary costs, and how each field ranks its buyers. Outside the tutorial the stages of the city tell the
    // same story ('granary-needed', cityStages.js).
    id: 'reserve',
    delay: 3,
    done: [{ foodCovered: 'staffed' }, { staffed: 'Windmill-001' }],
    reminder: { after: 40, every: 60, duration: REMINDER_MS, text: `Sans personne à « {building:Windmill-001} », rien ne reste entre deux récoltes.` },
    news: {
      title: 'Tenir jusqu’à la prochaine récolte',
      body: reserveStory({ field: 'Farm-Wheat', market: 'Market-Stall-Red', granary: 'Windmill-001' }).join('\n\n'),
      teaser: 'Les étals ne seront pas toujours pleins…',
      blocking: false,
    },
  },
]);

/** The sale's chain lacks hands: the market stands, and it or the granary shows the no-work sprite. 'merchants-needed' says it, and 'workers-needed' leaves that case to it. */
const SALE_CHAIN_LACKS_HANDS = Object.freeze([{ built: 'Market-Stall-Red' }, { noWork: ['Market-Stall-Red', 'Windmill-001'] }]);

/** The field the tutorial speaks of: its harvest month is the one the `harvest` condition waits for. */
export const TUTORIAL_FIELD = 'Farm-Wheat';

/**
 * The dispatches of the tutorial: dépêches that come when their moment comes, whichever step the player is on. A dispatch is
 * `{ id, news, when?, unless?, step?, delay? }`, its trigger read exactly like a toast's (see TUTORIAL_TOASTS), and it is written once.
 *
 * @type {ReadonlyArray<import('../policies/TutorialProgressPolicy.js').TutorialDispatch>}
 */
export const TUTORIAL_DISPATCHES = Object.freeze([
  {
    // The farms are still missing as the harvest comes close: a dépêche that cannot be closed (`blocking`), whose button is the only way out; it comes back
    // until a field stands. Without enough fields the harvest is missed, and the houses go hungry.
    id: 'famine-warning',
    step: 'farms',
    delay: 0,
    // A field must have grown for three months before its harvest (openPosts.js): a month is left to place it.
    when: [{ harvestWithin: 4 }],
    unless: [{ foodCovered: 'built' }],
    news: {
      title: 'La famine menace',
      body: `La moisson approche et vos habitants n'ont pas de quoi manger : les champs ne seront pas prêts à temps, la récolte sera manquée et la `
        + `famine guettera vos maisons. Posez sans attendre des « {building:Farm-Wheat} » : il en faut {farms:3*House-Red/Farm-Wheat} pour nourrir tout le monde.`,
      teaser: 'Un messager accourt, inquiet…',
      action: { kind: 'buildTool', toolId: 'Farm-Wheat' },
      blocking: true,
    },
  },
  {
    // Right after the first field: while it grows, the menu on the left of the screen. The legend copies the icons of its tabs (NEWS_LEGEND_ICONS in
    // NewsEventModal.js), each with a word.
    id: 'explore-menu',
    when: [{ built: 'Farm-Wheat' }],
    delay: 2,
    news: {
      title: 'Le menu de gauche',
      body: `Votre premier champ est posé. Profitez de l'attente de la récolte pour explorer le menu à gauche de l'écran : ses onglets vous renseignent `
        + `sur votre hameau, à tout moment. Passez la souris sur les icônes pour avoir une explication.`,
      teaser: 'Un messager vous montre un tableau…',
      blocking: false,
      legend: [
        { icon: 'rail-population', word: 'Population' },
        { icon: 'rail-employment', word: 'Emploi' },
        { icon: 'rail-city-stocks', word: 'Stocks' },
        { icon: 'rail-nature', word: 'Nature' },
      ],
    },
  },
  {
    // Soon after the fields: what to place to sell the harvest, before the merchants are called. No button: the player picks it in the build menu.
    id: 'trade-chain',
    step: 'trade',
    delay: 10,
    unlocks: ['Market-Stall-Red'],
    news: {
      title: 'Préparer la vente',
      body: `La récolte doit être vendue. Posez « {building:Market-Stall-Red} » : il l'achètera **directement aux champs**, sans intermédiaire. `
        + `C'est le **circuit court**, le moins cher pour vos habitants.\n\n`
        + `**Les fermiers vous ont peut-être déjà alerté** des risques : restez attentif. Faites un clic droit sur un « {building:Farm-Wheat} », `
        + `puis ouvrez l'onglet **« Messages »**.\n\n`
        + `Ce sont des « {building:House-Blue} » qui le tiendront. N'en appelez d'autres qu'**une fois « {building:Market-Stall-Red} » debout** : avant, ils n'auraient aucun travail.`,
      teaser: 'Les négociants se préparent à la moisson…',
      blocking: false,
      illustrations: ['Market-Stall-Red'],
      image: {
        src: '/tuto/messages.png',
        alt: 'L’onglet « Messages » d’un champ de blé : trop de champs, conservation insuffisante faute de grenier, impayés',
        caption: `L'onglet « Messages » d'un « {building:Farm-Wheat} » (clic droit sur le champ) : ici, trop de champs, aucun grenier en état de marche, et des impayés.`,
      },
    },
  },
  {
    // Once any building has shown the no-work sprite for a whole turn, whatever step the player is on: the rule of the groups of inhabitants. The tutorial
    // looks at the city once employment has hired and the sprites are drawn (after a placement, at the end of a turn), so it sees what the player sees; the
    // icon goes as soon as inhabitants arrive, so a lack that lasts a turn is a real one.
    // Not when the sale's chain is the one lacking hands: 'merchants-needed' says it, with the merchants' house.
    id: 'workers-needed',
    // The first workplaces, the tank and the granary, stand before anybody lives here: their own dépêches say who can hold them.
    step: 'first-homes',
    when: [{ noWork: 'any' }],
    unless: [{ all: SALE_CHAIN_LACKS_HANDS }],
    delay: 1,
    news: {
      title: 'Il manque des bras',
      // A blank line starts a paragraph, `**…**` is bold.
      body: `Un bâtiment qui affiche l'icône **« sans travailleurs »** n'a personne pour y travailler : il reste **à l'arrêt**.\n\n`
        + `Chaque bâtiment est relié à l'un des trois groupes d'habitants — « {building:House-Red} », « {building:House-Blue} » ou `
        + `« {building:House-Purple} » — et n'embauche que dans son groupe, selon leurs compétences.\n\n`
        + `Par exemple, « {building:Farm-Wheat} » demande des « {skill:fermier} », que seuls les « {building:House-Red} » ont.\n\n`
        + `**Quand un bâtiment attend ses travailleurs, bâtissez plus de maisons du groupe qui a les compétences voulues, et envoyez un explorateur `
        + `chercher des habitants.**`,
      teaser: 'Des bâtiments restent sans bras…',
      blocking: false,
      // The two small pictures, then the example in the game itself (a screenshot, public/tuto/no-work-farms.png). The sprite is the one the game draws above
      // a building (public/tuto/no-work-sprite.svg).
      illustrations: [{ src: '/tuto/no-work-sprite.svg', label: 'Sans travailleurs' }, 'Farm-Wheat'],
      image: { src: '/tuto/no-work-farms.png', alt: 'Des champs de blé, chacun avec l’icône « sans travailleurs » au-dessus' },
    },
  },
  {
    // Once the market stands and has shown the no-work sprite for a whole turn (see 'workers-needed'): who is missing, and
    // the button that puts the merchants' house in hand. Tied to the 'trade' step: it is said once that step is reached.
    id: 'merchants-needed',
    step: 'trade',
    when: SALE_CHAIN_LACKS_HANDS,
    delay: 1,
    news: {
      title: 'Il manque des commerçants',
      body: `« {building:Market-Stall-Red} » attend ses travailleurs. Il demande des habitants ayant la compétence {skillicon:vente-alimentaire} « {skill:vente-alimentaire} » : `
        + `seuls les « {building:House-Blue} » l'ont.\n\n`
        + `**Il vous faut des commerçants.**`,
      teaser: 'Les étals restent vides…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'House-Blue' },
    },
  },
  {
    // The moment the water tank reaches both the scholars' and the artisans' houses: how a house evolves, taking the scholars' step from level 1 to 2 as
    // the example. The two pictures above the screenshot are the previews of the house at each level (House-Purple's own button icon, and the model its
    // `levelVariants[2]` names, in buildingAssets.js); the screenshot is the "Services" tab of a house, with the needs of its evolution.
    id: 'house-evolution',
    when: [{ supplied: { type: 'House-Purple', category: 'water' } }, { supplied: { type: 'House-Red', category: 'water' } }],
    delay: 0,
    news: {
      title: 'Des maisons qui grandissent',
      body: `L'eau filtrée coule enfin jusqu'à vos maisons « {building:House-Purple} » et « {building:House-Red} » : celle des mares ne les rendra plus malades.\n\n`
        + `Pensez maintenant à **l'évolution** : une maison dont les besoins sont comblés passe au niveau supérieur, abrite plus d'habitants et leur donne de **nouveaux savoirs**.\n\n`
        + `Vos habitants dorment encore sous la **tente**. Des professionnels doivent d'abord y bâtir une **vraie maison**, faite de **planches**, que la SCI des fondateurs, un prêt ou l'argent des habitants peut payer.\n> administrator > housing\n\n`
        + `Une maison « {building:House-Purple} » passe ensuite du **niveau 1 au niveau 2** avec :\n`
        + `- 🛣️ une **route** ;\n`
        + `- 👤 au moins un **habitant** ;\n`
        + `- 🍽️ de la **nourriture** ;\n`
        + `- ⚕️ des **soins médicaux**.\n\n`
        + `Ces besoins se lisent dans l'onglet **« Services »** de sa fiche (clic droit sur la maison) :\n`
        + `- ✅ une **coche** : le besoin est comblé ;\n`
        + `- ❌ une **croix** : il manque encore ;\n`
        + `- 🚫 **« inexistant »** : aucun bâtiment ne fournit encore ce service à la maison, comme les soins médicaux ici.`,
      teaser: 'Un messager parle d’avenir…',
      blocking: false,
      illustrations: [
        { src: '/resources/kenney_city-kit-suburban_20/Previews/building-type-l.png', label: 'Niveau 1' },
        { src: '/resources/kenney_city-kit-suburban_20/Previews/building-type-s.png', label: 'Niveau 2' },
      ],
      image: { src: '/tuto/services.png', alt: 'L’onglet « Services » d’une maison : sa route, et ses besoins pour l’évolution (population, nourriture, eau, soins médicaux)' },
    },
  },
  {
    // The planks the real houses are made of: who fells, who saws, who builds. The people of a tent hold both trades, so nothing stands in the way (docs/gameplay/TENTS_AND_HOUSES.md).
    // Without it no house leaves the tent, and the script never ends ('houses-evolved').
    id: 'timber-chain',
    when: [{ newsRead: 'house-evolution' }],
    delay: 2,
    unlocks: ['Lumberjack-Industry', 'Sawmill'],
    news: {
      title: 'Du bois pour les vraies maisons',
      body: `Une tente se monte avec ce qu'on a. Une **vraie maison** demande des **planches**, et il faut les faire.\n\n`
        + `## De l'arbre à la maison\n`
        + `- 🌲 « **{building:Lumberjack-Industry}** » : il abat les arbres autour de lui\n`
        + `- 🪚 « **{building:Sawmill}** » : elle lui achète ses troncs et les scie\n`
        + `- 🔨 « **{building:BuildersYard}** » : ses salariés portent les planches au chantier\n\n`
        + `Les deux premiers embauchent des « {building:House-Red} » ({skillicon:bucheronnage} « {skill:bucheronnage} », {skillicon:travail-du-bois} « {skill:travail-du-bois} »), **même sous la tente**. Placez-les près l'un de l'autre, et près des arbres.\n\n`
        + `## Et pour l'hiver\n`
        + `Toutes les maisons **se chauffent**, tentes comprises. « **{building:Lumberjack}** » fend les bûches et **livre les maisons voisines**. « {building:Market-Stall-Red} » lui en achète toute l'année pour les autres.`,
      teaser: 'On entend une hache au loin…',
      blocking: false,
      illustrations: ['Lumberjack-Industry', 'Sawmill'],
      action: { kind: 'buildTool', toolId: 'Lumberjack-Industry' },
    },
  },
  {
    // The last one: once the market has been explained ('trade-chain' read, so it is unlocked) and the market has fed the houses, what the
    // houses still lack to evolve — the medical care — and the building that gives it. It is staffed by scholars (the skill is theirs from their first level).
    // It unlocks the doctor, whose button the dépêche offers: nothing before it can place one.
    id: 'doctor-needed',
    // The houses have filtered water too (the tank, introduced by the step 'tank', serves the scholars' and the artisans' houses, as 'house-evolution' waits for), so
    // that dépêche comes before this one.
    when: [
      { newsRead: 'trade-chain' },
      { fed: 'House-Red' },
      { supplied: { type: 'House-Purple', category: 'water' } },
      { supplied: { type: 'House-Red', category: 'water' } },
    ],
    delay: 0,
    unlocks: ['Doctor'],
    news: {
      title: 'Des soins pour vos habitants',
      body: `Le marché nourrit vos habitants. Pour qu'une maison évolue, il lui manque encore les **soins médicaux** : bâtissez un « {building:Doctor} ».\n\n`
        + `Il embauche des habitants ayant la compétence {skillicon:medecine-proximite} « {skill:medecine-proximite} », que seuls les « {building:House-Purple} » ont : leur maison `
        + `est donc indispensable.\n\n`
        + `**Quand la route, la nourriture et les soins sont réunis, vos vraies maisons passent au niveau 2.** Une tente, elle, reste une tente. Suivez-le dans l'onglet **« Services »** de leur fiche.`,
      teaser: 'Un messager réclame un médecin…',
      blocking: false,
      action: { kind: 'buildTool', toolId: 'Doctor' },
    },
  },
  {
    // The end of the tutorial, and not 'house-evolution' (which only explains how houses evolve, ahead of it): once EVERY house of the three groups has evolved to
    // level 2 — and a few turns later, time to see it — the player is congratulated, told what the level brings, and sent on to the other tutorials.
    id: 'houses-evolved',
    when: [
      { leveled: { type: 'House-Red', level: 2, every: true } },
      { leveled: { type: 'House-Blue', level: 2, every: true } },
      { leveled: { type: 'House-Purple', level: 2, every: true } },
    ],
    delay: 5,
    news: {
      title: 'Bravo, votre cité grandit',
      body: `**Bravo !** Vous avez fait passer vos maisons **au niveau 2** : elles abritent **plus d'habitants** et leur donnent de **nouvelles compétences**, `
        + `qui vous permettent de faire évoluer la ville.\n\n`
        + `Mais regardez vos finances : elles sont **dans le rouge**, et il reste de nombreux défis à relever.\n\n`
        + `**Explorez d'autres tutoriels** pour apprendre à aller plus loin.`,
      teaser: 'Le bilan de votre premier pas…',
      blocking: false,
    },
  },
  {
    // The moment a field has booked its first sale: the sale worked, and the field earned money. The picture is the "Finances" tab of a field right after a
    // sale (public/tuto/production_vendue_fermes.png): the income statement, with its "Production vendue" line.
    id: 'harvest-sold',
    when: [{ sold: 'Farm-Wheat' }],
    delay: 0,
    news: {
      title: 'La vente a réussi',
      body: `Votre récolte est vendue : **la vente a réussi**, et votre « {building:Farm-Wheat} » a **gagné de l'argent** grâce à elle.\n\n`
        + `Ce gain figure dans les comptes du champ, parmi ses **produits d'exploitation** : la ligne « Production vendue » (et, dessous, « Ventes du `
        + `bâtiment ») montre ce que la vente lui a rapporté cette année.\n\n`
        + `Vous pouvez le vérifier sur **chaque bâtiment** : faites un clic droit dessus, ouvrez l'onglet **« Finances »**, puis **« Compte de résultat »**.`,
      teaser: 'Les négociants font leurs comptes…',
      blocking: false,
      image: { src: '/tuto/production_vendue_fermes.png', alt: 'L’onglet « Finances » d’un champ de blé, compte de résultat : la production vendue et les ventes du bâtiment dans les produits d’exploitation' },
    },
  },
]);

/** How long a toast stays on screen, in milliseconds: long enough to be read while the player keeps playing. */
const TOAST_MS = 7000;
/** A toast that explains a gesture. */
const TOAST_LONG_MS = 10000;

/**
 * The toasts of the tutorial: short, non-blocking messages that underline a moment while the player works (see AdvanceTutorial.js). A toast shows once,
 * the moment its conditions all come true; it shows again only if that moment comes back after having gone. A toast is
 * `{ id, kind, duration, text, when?, unless?, step?, delay?, highlight? }`:
 * - `duration`: milliseconds on screen (required).
 * - `when` / `unless`: conditions that must all hold / none of which may hold. The kinds include the city's facts (`built`, `housed`, `staffed`,
 *   `foodCovered`) and the game's clock: `turnAtLeast: N`, `season: 'Automne'`, `month: 'Septembre'`, `harvest: true` (the harvest month of `TUTORIAL_FIELD`).
 * - `step`: a step id; the moment is on only once the player has reached that step (is on it or past it). Use it alone for "when this instruction arrives".
 * - `delay`: turns the moment must last before it shows (always said, 0 = at once).
 * - `until`: conditions that, once they all hold, take the toast off the screen (the player did what it points at) and clear its highlight; a toast
 *   whose `until` already holds is not shown. A toast is also taken off when its moment goes off (its `when` / `unless` no longer say so).
 * - `priority`: `TOAST_PRIORITIES.instruction` (points the player at something to do), `.lack` (a building still misses something) or `.news` (a
 *   congratulation, an arrival); always said. The screen shows only a few toasts at once: the higher priority shows first, the others wait their turn
 *   and are dropped if they wait as long as they would have stayed on screen (see `showTutorialToast`, game.js). A step's reminder is an instruction.
 * - `highlight`: 'construction' (the house-shaped button that opens the build bar), 'road' (the road button beside it) or 'history' (the button that
 *   opens the tutorial's dépêches again), 'pause' (the button that stops the clock), 'artisans', 'merchants' or 'scholars' (a pill of the build bar)
 *   turns yellow and
 *   pulses until the player clicks it. A list points at several buttons one after the other (`['construction', 'merchants']`: the one that opens the build
 *   bar, then the pill).
 * At least one of `when` / `step` is required.
 * Kinds: 'success' for something that works, 'info' for news, 'warning' for something still missing.
 *
 * @type {ReadonlyArray<import('../policies/TutorialProgressPolicy.js').TutorialToast>}
 */
export const TUTORIAL_TOASTS = Object.freeze([
  {
    id: 'road-button',
    priority: TOAST_PRIORITIES.instruction,
    delay: 0,
    duration: TOAST_LONG_MS,
    kind: 'info',
    step: 'road',
    until: [{ roadBuilt: 1 }],
    highlight: ['constructionMode', 'road'],
    text: `Pour tracer une route, cliquez sur le bouton de route, à côté du bouton en forme de maison.`,
  },
  {
    // From the first building on, everything is chosen from the build bar, opened by this button.
    id: 'houses-button',
    priority: TOAST_PRIORITIES.instruction,
    duration: TOAST_LONG_MS,
    kind: 'info',
    step: 'tank',
    delay: 0,
    until: [{ built: 'WaterTank' }],
    highlight: ['constructionMode', 'construction'],
    text: `Pour construire un bâtiment, cliquez sur le bouton en forme de maison de la barre du bas.`,
  },
  {
    // As soon as the dépêche of the sale ('trade-chain') is closed: where to click to reach the market. The button that opens the build bar
    // pulses, then the merchants' pill (the carousel of the market) once the player has clicked it. The toast waits for the dépêche to be closed.
    id: 'trade-build-hint',
    priority: TOAST_PRIORITIES.instruction,
    duration: TOAST_LONG_MS,
    kind: 'info',
    when: [{ newsRead: 'trade-chain' }],
    unless: [{ built: 'Market-Stall-Red' }],
    delay: 0,
    highlight: ['constructionMode', 'construction', 'merchants'],
    text: `« {building:Market-Stall-Red} » est sous la pastille « {building:House-Blue} ».`,
  },
  {
    // A little before the dépêche of the sale ('trade-chain', 10 turns after the step is reached): the wait is a good time to stop the clock. It says only
    // that the pause stops the game: building while paused is not possible yet.
    id: 'pause-hint',
    priority: TOAST_PRIORITIES.instruction,
    duration: TOAST_LONG_MS,
    kind: 'info',
    step: 'trade',
    delay: 5,
    highlight: 'pause',
    text: `Le temps file : le bouton pause, dans la barre du bas, arrête le jeu quand vous avez besoin de souffler.`,
  },
  {
    // As soon as the houses and the fields stand: the season of the sale, and the wait for it.
    id: 'harvest-season',
    priority: TOAST_PRIORITIES.news,
    duration: TOAST_MS,
    kind: 'info',
    step: 'trade',
    delay: 8,
    text: `Le blé se récolte en {harvest:Farm-Wheat} et se vend le mois suivant. D'ici là, vos champs poussent.`,
  },
  {
    // Due with the second dépêche of the tutorial (the tank's); a toast waits for the dépêche to be closed, so it comes right after it is read.
    id: 'history-button',
    priority: TOAST_PRIORITIES.instruction,
    delay: 0,
    duration: TOAST_LONG_MS,
    kind: 'info',
    step: 'tank',
    highlight: 'history',
    text: `Retrouvez toutes les dépêches du tutoriel en cliquant sur ce bouton.`,
  },
  // Congratulations: the moment an objective of the steps is reached, the toast says so (the same conditions as the step's `done`).
  {
    id: 'road-reached',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ roadBuilt: 1 }],
    text: `Bravo, votre première route est tracée !`,
  },
  {
    id: 'artisans-reached',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ built: 'House-Purple' }, { built: 'House-Blue' }],
    text: `Bravo ! Vos premières maisons sont debout.`,
  },
  {
    id: 'trade-reached',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ built: 'Market-Stall-Red' }],
    text: `Bravo ! « {building:Market-Stall-Red} » est posé : il achètera directement aux champs.`,
  },
  {
    id: 'chain-reached',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ foodCovered: 'staffed' }, { staffed: 'Windmill-001' }, { staffed: 'Market-Stall-Red' }],
    text: `Félicitations ! Tous vos bâtiments ont leurs travailleurs : votre économie tourne.`,
  },
  {
    id: 'artisans-settled',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'info',
    when: [{ housed: 'House-Red' }],
    text: `Les premiers habitants s'installent dans la maison « {building:House-Red} » !`,
  },
  {
    id: 'merchants-settled',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'info',
    when: [{ housed: 'House-Blue' }],
    text: `Les premiers habitants s'installent dans la maison « {building:House-Blue} » !`,
  },
  {
    id: 'field-not-enough',
    priority: TOAST_PRIORITIES.lack,
    delay: 0,
    duration: TOAST_MS,
    kind: 'warning',
    when: [{ built: 'Farm-Wheat' }],
    unless: [{ foodCovered: 'built' }],
    text: `Vos champs ne nourrissent pas encore tous vos habitants : posez-en d'autres.`,
  },
  {
    id: 'food-covered',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ built: 'Farm-Wheat' }, { foodCovered: 'built' }],
    text: `Bravo ! Vos champs nourriront tous vos habitants.`,
  },
  {
    id: 'farm-waits-workers',
    priority: TOAST_PRIORITIES.lack,
    duration: TOAST_MS,
    kind: 'warning',
    when: [{ built: 'Farm-Wheat' }],
    unless: [{ staffed: 'Farm-Wheat' }],
    delay: 10,
    text: `« {building:Farm-Wheat} » attend encore ses travailleurs : il lui faut des habitants ayant la compétence « {skill:fermier} ».`,
  },
  {
    id: 'farm-staffed',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ staffed: 'Farm-Wheat' }],
    text: `« {building:Farm-Wheat} » est maintenant pourvu en travailleurs !`,
  },
  {
    id: 'granary-waits-workers',
    priority: TOAST_PRIORITIES.lack,
    duration: TOAST_MS,
    kind: 'warning',
    when: [{ built: 'Windmill-001' }],
    unless: [{ staffed: 'Windmill-001' }],
    delay: 10,
    text: `« {building:Windmill-001} » attend encore ses travailleurs : des habitants ayant la compétence « {skill:stockage-alimentaire} ».`,
  },
  {
    id: 'granary-staffed',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ staffed: 'Windmill-001' }],
    text: `« {building:Windmill-001} » est maintenant pourvu en travailleurs !`,
  },
  {
    id: 'market-waits-workers',
    priority: TOAST_PRIORITIES.lack,
    duration: TOAST_MS,
    kind: 'warning',
    when: [{ built: 'Market-Stall-Red' }],
    unless: [{ staffed: 'Market-Stall-Red' }],
    delay: 10,
    text: `« {building:Market-Stall-Red} » attend encore ses travailleurs : il lui faut des habitants ayant la compétence « {skill:vente-alimentaire} ».`,
  },
  {
    id: 'market-staffed',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'success',
    when: [{ staffed: 'Market-Stall-Red' }],
    text: `« {building:Market-Stall-Red} » est maintenant pourvu en travailleurs !`,
  },
  {
    id: 'harvest-begins',
    priority: TOAST_PRIORITIES.news,
    delay: 0,
    duration: TOAST_MS,
    kind: 'info',
    when: [{ harvest: true }, { built: 'Farm-Wheat' }],
    text: `C'est la moisson : « {building:Farm-Wheat} » livre sa récolte.`,
  },
]);
