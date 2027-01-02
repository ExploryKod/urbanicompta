import { entryRoadTool, listRoadTools } from '../../../../shared/building-catalog/roadQueries.js';
import { reserveStory } from '../../../../shared/gameplay/reserveStory.js';
import { BUILDER_POST } from '../../../../shared/population/FounderPostCatalog.js';
import { WAY_TO_BUILDERS } from '../policies/TutorialProgressPolicy.js';

/** Turns left to the player in the Travail screen before the roads are spoken of. */
const ROAD_DELAY = 2;

/** The way to a building: the hammer, the house-shaped button, the pill of who works or lives there, then its own button. */
const wayTo = (pill, type) => Object.freeze(['constructionMode', 'construction', pill, `tool:${type}`]);

/**
 * The construction buttons that work at the very start of the game: the administrators' camp, which already stands in the first hamlet. Every other building waits for a dépêche of the
 * tutorial to unlock it (`unlocks` of a step's or a dispatch's dépêche): until then its button is greyed out.
 */
export const TUTORIAL_START_TOOLS = Object.freeze(['House-Mayor']);

/**
 * The tutorial's script: the first steps of a solid economy, in the order a player should do them. Declarative: everything here is data, so the script
 * changes with the game by editing this file, never the code that runs it (see TutorialProgressPolicy.js, AdvanceTutorial.js).
 *
 * Two lists, two ways to speak to the player:
 * - TUTORIAL_STEPS: the sequence. The step the player is on is the first one not done; it gives one dépêche.
 * - TUTORIAL_DISPATCHES: dépêches outside the sequence, that come when their moment comes (a step is reached, a building stands, a delay has passed).
 * Nothing else speaks: no congratulation for what the player sees standing, no reminder of what the counter and the pulsing buttons already say.
 *
 * A step is `{ id, done, news, delay }`:
 * - `done`: the conditions that, all together, say the player has done what the step asks (the kinds are in TutorialProgressPolicy.js).
 * - `news`: the dépêche that gives the instruction, or `null` for a step that only waits because the game already guides that moment. Its `action` is a button on the dépêche that puts a building in hand; its `illustrations` are building ids
 *   shown as pictures under the text; its `image` is a file of public/. A dépêche is read a page at a time: `choices: [{ label, page }]` are buttons
 *   with their own sentence that open a page, and `next` is the page "Lire la suite" opens; a page is `{ body, action?, illustrations?, image?, choices?, next? }`.
 * - `counter` (optional): `{ label, after, items: [{ type, atLeast, highlight }] }` (`after`, always said: `null` to show the counter at once, or what must have
 *   happened before it shows, exactly one of `{ news: <dépêche id> }` closed, `{ event: [conditions] }` holding, read like a dispatch's `when`; a step's own dépêche always comes first), the progress shown on screen in the pills strip above the bottom buttons ("Maisons « Artisans » 2/3"). Keep its `label` SHORT, only what is counted and never the verb (the player knows it is about building): about 25 characters once the tokens are replaced. The pill is one line, a longer label is cut with an ellipsis on a phone; the explanation belongs to the step's dépêche,
 *   pulsing; each item counts the buildings of its type up to `atLeast` (a number, or `'foodCovered'`: the fields it takes to feed every house). `highlight`, on each item, is the way to what it
 *   asks: the buttons of the first item still to be ordered pulse. Once all is ordered, `counterOf` points at the builders if a site has none, or at the hammer, for the time to run again. When
 *   the step is done the counter stays on screen full, marked done, for a moment.
 * - `unlocks` (optional, on a step that has a dépêche, and on a dispatch): the construction buttons (building ids) that work from the moment that dépêche has
 *   been written. Before, they are greyed out: only TUTORIAL_START_TOOLS work at the start. Once the script is over, nothing is greyed out.
 * - `delay`: turns (days) to wait after the player reaches the step before its dépêche arrives; always said, 0 = at once (the same on dispatches).
 * Every `news` says `blocking`: `true` and the dépêche cannot be closed (its `action` button is the only way out, and it comes back until it is done), `false` otherwise.
 *
 * Words the catalogs decide are tokens, never typed: `{building:<id>}` (a building's name), `{skill:<id>}` (a skill's label), `{skillicon:<id>}` (its
 * emoji), `{harvest:Farm-Wheat}` (the month that field is harvested in), `{fields:Farm-Wheat}` (how many of that field feed every house of the city, in a dépêche only). A token never
 * takes an article before it (the catalog's name has a gender and an elision this file cannot know): the names are quoted with « ». The sentences
 * are narrative and carry no figure (costs, ranges and durations move with the balance); the counts of houses are the only numbers, in the data.
 *
 * @type {ReadonlyArray<import('../policies/TutorialProgressPolicy.js').TutorialStep>}
 */
export const TUTORIAL_STEPS = Object.freeze([
  {
    // Before anything: nothing is built without a founder put to it, and at the start they all gather. So this is where the Travail screen is taught, its gestures included (the grip, − and +): it is
    // the one dépêche that explains them, at the user's request, because the whole game is played with this screen.
    // Done as well once the tank stands: later the player may put all the founders to something else, and the script must not come back here.
    // The roads work from here on, so that a player who already holds the hammer, which stops the time, is never left with nothing to do.
    id: 'builders',
    delay: 0,
    unlocks: listRoadTools(),
    counter: { after: null, label: 'Poste « {skill:construction-amateur} »', items: [{ post: BUILDER_POST, atLeast: 1, highlight: WAY_TO_BUILDERS }] },
    done: [{ any: [{ foundersAt: { post: BUILDER_POST, atLeast: 1 } }, { built: 'WaterTank' }] }],
    news: {
      title: 'D’abord, des bâtisseurs',
      body: `Rien ne se bâtit tout seul : il faut des **fondateurs-bâtisseurs**. Pour l'instant, tous vos fondateurs cherchent à manger.\n\n`
        + `## Le panneau à connaître\nC'est là que vous décidez **qui fait quoi**. Vous y reviendrez toute la partie.\n> administrator > work\n\n`
        + `## 1. Donner la priorité\nAttrapez {skillicon:construction-amateur} « **{skill:construction-amateur}** » par sa poignée **⠿** et **glissez-le** dans la case **1**, avec « {skill:chasse-cueillette} ». `
        + `La case 1 est servie d'abord, les suivantes prennent ceux qui restent.\n\n`
        + `## 2. Régler le nombre\n`
        + `- ➖ **Fermer une place** : le fondateur en trop passe à une autre tâche\n`
        + `- ➕ **Rouvrir une place**\n`
        + `- 👥 **Les deux chiffres** : ceux qui y travaillent, puis les places ouvertes\n\n`
        + `Gardez assez de **cueilleurs** : un fondateur qui a faim bâtit moins vite.`,
      teaser: 'Qui va bâtir la ville ?',
      blocking: false,
    },
  },
  {
    // Its dépêche also teaches the hammer and the shape key.
    // It waits a little: the player is still in the Travail screen, trying the − and + of the step before.
    // The five pictures are the shapes the S key cycles through for a single tile (the `selectableMeshes` of the road): drawn from above, in public/tuto/roads/.
    id: 'road',
    delay: ROAD_DELAY,
    counter: { after: null, label: 'Routes', items: [{ roads: true, atLeast: 4, highlight: ['constructionMode', 'road'] }] },
    done: [{ roadBuilt: 4 }],
    news: {
      title: 'Des routes pour la cité',
      body: `Vos bâtiments communiquent par les **routes** : **tracez-en quatre**.\n\n`
        + `## Le marteau ouvre la construction\nDans la barre du bas, il met le jeu en **pause** et montre trois boutons : **bâtir**, **route** et **démolir**.\n\n`
        + `## Tracer\nAvec le bouton de **route**, cliquez sur chaque endroit où elle doit passer : le chemin prévu s'éclaire. **Cliquez de nouveau sur l'un de ces points** pour la poser. `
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
    // The firewood as well, second: it boils the water until the tank runs, and heats the tents. The founders know both trades.
    unlocks: ['WaterTank', 'Lumberjack'],
    counter: {
      after: null,
      label: 'Eau et bûches',
      items: [
        { type: 'WaterTank', atLeast: 1, highlight: wayTo('scholars', 'WaterTank') },
        { type: 'Lumberjack', atLeast: 1, highlight: wayTo('artisans', 'Lumberjack') },
      ],
    },
    done: [{ built: 'WaterTank' }, { built: 'Lumberjack' }],
    news: {
      title: 'Une eau qui ne rend pas malade',
      body: `Pour l'instant, on boit l'eau des **mares** et le jus des fruits. Cette eau n'est pas filtrée : tôt ou tard, elle rend **malade**.\n\n`
        + `« **{building:WaterTank}** » donne une eau **propre**. Elle demande la compétence {skillicon:hydraulique} « {skill:hydraulique} ».\n\n`
        + `En attendant, un feu de bûches la **bout** : « **{building:Lumberjack}** » les fend et vous les apporte, s'il est bâti près du campement. Elles vous chaufferont cet hiver.\n\n`
        + `## Posez-les, puis relancez le temps\nVos bâtisseurs s'en chargent, mais un chantier n'avance pas pendant la **pause** : cliquez de nouveau sur le **marteau** pour en sortir. `
        + `**Cliquez sur un chantier** pour voir où il en est.\n\n`
        + `## Un fondateur les fait tourner\nChaque fondateur a **un métier**. Une fois le bâtiment debout, celui qui le connaît peut y **travailler sans salaire**, tant que tous mangent et boivent assez.\n> administrator > work`,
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
    counter: { after: null, label: '{building:Windmill-001}', items: [{ type: 'Windmill-001', atLeast: 1, highlight: wayTo('merchants', 'Windmill-001') }] },
    done: [{ built: 'Windmill-001' }],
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
      items: [
        { type: 'House-Purple', atLeast: 1, highlight: wayTo('scholars', 'House-Purple') },
        { type: 'House-Blue', atLeast: 1, highlight: wayTo('merchants', 'House-Blue') },
      ],
    },
    done: [{ built: 'House-Purple' }, { built: 'House-Blue' }],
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
    counter: { after: null, label: '{building:BuildersYard}', items: [{ type: 'BuildersYard', atLeast: 1, highlight: wayTo('artisans', 'BuildersYard') }] },
    done: [{ built: 'BuildersYard' }],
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
      items: [{ type: 'House-Red', atLeast: 2, highlight: wayTo('artisans', 'House-Red') }],
    },
    done: [{ built: { type: 'House-Red', atLeast: 2 } }],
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
    counter: { after: null, label: 'Champs « {building:Farm-Wheat} »', items: [{ type: 'Farm-Wheat', atLeast: 'foodCovered', highlight: wayTo('artisans', 'Farm-Wheat') }] },
    done: [{ built: 'Farm-Wheat' }, { foodCovered: 'built' }],
    news: {
      title: 'La première chaîne',
      body: `Plus vos habitants ont de **salaires**, moins ils ont de temps pour **chasser et cueillir**. Il faut une nourriture qui se produit et se vend : « {building:Farm-Wheat} », puis « {building:Market-Stall-Red} », qui achète **directement aux champs**.\n\n`
        + `Commencez par la terre. Pour nourrir toute la ville, il faut **{fields:Farm-Wheat}** « {building:Farm-Wheat} ». Un champ n'a pas besoin de `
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
      items: [{ type: 'Market-Stall-Red', atLeast: 1, highlight: wayTo('merchants', 'Market-Stall-Red') }],
    },
    done: [{ built: 'Market-Stall-Red' }],
    news: null,
  },
  {
    // Nothing to say: the dépêche comes from the shortage itself ('workers-needed', or 'merchants-needed' for the market), and a circle says which buildings have nobody.
    id: 'staff-the-chain',
    delay: 0,
    done: [{ staffed: 'Farm-Wheat' }, { staffed: 'Market-Stall-Red' }],
    news: null,
  },
  {
    // The market sells: what a city that lives straight from its fields lacks, what the granary costs, and how each field ranks its buyers. Outside the tutorial the stages of the city tell the
    // same story ('granary-needed', cityStages.js).
    id: 'reserve',
    delay: 3,
    done: [{ foodCovered: 'staffed' }, { staffed: 'Windmill-001' }],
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
 * `{ id, news, when?, unless?, step?, delay }`, and it is written once:
 * - `when` / `unless`: conditions that must all hold / none of which may hold.
 * - `step`: the moment is on only once the player has reached that step (is on it or past it). At least one of `when` / `step` is required.
 * - `delay`: turns the moment must last before it comes (always said, 0 = at once).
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
        + `famine guettera vos maisons. Posez sans attendre des « {building:Farm-Wheat} » : il en faut {fields:Farm-Wheat} en tout pour nourrir tout le monde.`,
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
        + `sur votre hameau, à tout moment. Passez la souris sur les icônes pour avoir une explication.\n\n`
        + `Et ce que je vous ai déjà écrit se garde ici :\n> archives : Relire les dépêches`,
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
      body: `Le blé se récolte en **{harvest:Farm-Wheat}** et se vend le mois suivant. Posez « {building:Market-Stall-Red} » : il l'achètera **directement aux champs**, sans intermédiaire. `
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
