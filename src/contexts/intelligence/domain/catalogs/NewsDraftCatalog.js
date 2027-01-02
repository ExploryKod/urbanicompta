/**
 * Catalogue des dépêches jouables (données gameplay).
 *
 * Le pipeline intelligence (génération, modal, archives) reste branché ;
 * seules ces listes déterminent ce qui est produit en jeu.
 *
 * Réactiver les brouillons MVP :
 *   export const CITY_NEWS_ENTRIES = CITY_NEWS_ENTRIES_MVP;
 *   export const CARAVAN_NEWS_ENTRIES = CARAVAN_NEWS_ENTRIES_MVP;
 */

import { FIRE_NEIGHBOURS } from '../../../../shared/fire/FireCatalog.js';
import { EQUIPMENT, HEARTHS, TENT_HEARTH, equipmentOf } from '../../../../shared/equipment/EquipmentCatalog.js';
import { FIRST_HOUSE_LEVEL } from '../../../../shared/building-identity/houseLevel.js';
import { heatNeedOf, winterLogsOf } from '../../../../shared/equipment/winterWood.js';
import { typesHoldingRole } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { getFoundingCamp } from '../../../../shared/gameplay/foundingCamp.js';
import { reserveStory } from '../../../../shared/gameplay/reserveStory.js';
import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { CASTLE_STAGES } from '../../../../shared/construction-catalog/CastleCatalog.js';
import { CASTLE_CHANGE_WORDS, castleFinds, castleKeeps, castleWorks } from '../../../../shared/construction-catalog/castleStory.js';
import { EQUIPMENT_MAKER, FIREWOOD_MAKER, FIRST_CHAIN, FIRST_TANK, TIMBER_CHAIN } from '../../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { FOUNDER_TRADES } from '../../../../shared/population/FounderTradeCatalog.js';
import { gatherersFor } from '../../../../shared/population/GatheringPolicy.js';
import { SKILL_CATALOG } from '../../../../shared/population/skillCatalog.js';
import { lowestHouseTierForWorkers } from '../../../../shared/population/workforceQueries.js';
import { FORAGING_MIN_WORK_PERCENT, HUNGER_STAGES, HUNGER_WINDOW_DAYS, PEOPLE_WARMED_BY_A_WOOD_GATHERER, STARVATION_DAYS, WOOD_GATHERING_WORDS } from '../../../../shared/population/MealCatalog.js';
import { BUILDER_POST, DIGGER_POST, FOUNDER_POSTS, FORAGER_POST, TAX_COLLECTOR_POST } from '../../../../shared/population/FounderPostCatalog.js';
import { EXPEDITION_MAX_GROUPS, EXPEDITION_MEALS_PER_GROUP, EXPEDITION_PAY, EXPLORER_WORDS, WEALTHY_HOME_LEVEL } from '../../../../shared/population/ImmigrationCatalog.js';
import { DEPARTURE_CAUSES } from '../../../../shared/population/DepartureCauseCatalog.js';
import { outbreakOf } from '../../../../shared/population/OutbreakCatalog.js';
import { LEVEL_FACTORS } from '../../../../shared/population/CityLevelCatalog.js';
import { prestigeFacts } from '../../../../shared/population/PrestigePolicy.js';
import { harvestEntryOf } from '../../../../shared/building-catalog/openPosts.js';
import { getResourceCategoryPresentation } from '../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { DIPLOMATIC_GESTURES, TRADE_FLOW_WORDING, TRADE_OPENING } from '../../../../shared/trade-catalog/TradeCatalog.js';
import { houseTypeOfGroup } from '../../../../shared/trade-catalog/TradeOpeningPolicy.js';
import { MONTHS } from '../../../../shared/time/TimeCalendar.js';
import { ratingReasonsOf, RATING_UNMOVED } from '../../../../shared/accounting-catalog/ratingWording.js';

/**
 * @typedef {object} CityNewsSignals
 * @property {number} [famishedPopulation]
 * @property {number} [totalPopulation]
 * @property {number} [unemploymentPercentage]
 * @property {number} [lack]
 */

/**
 * @typedef {object} CityNewsEntry
 * @property {string} [id]
 * @property {(signals: CityNewsSignals, rng: () => number) => boolean} when
 * @property {(signals: CityNewsSignals) => object} draft
 * @property {number} [sortScore]
 */

/**
 * @typedef {object} CaravanNewsEntry
 * @property {string} categoryId
 * @property {string} title
 * @property {string} body
 * @property {string} teaser
 * @property {number} weight
 */

/** Brouillons ville MVP (référence — non actifs en jeu). */
export const CITY_NEWS_ENTRIES_MVP = [
  {
    id: 'famine_revelation',
    sortScore: 0,
    when: (signals) => {
      const famished = Math.max(0, Number(signals.famishedPopulation) || 0);
      const pop = Math.max(0, Number(signals.totalPopulation) || 0);
      if (famished <= 0) return false;
      const ratio = pop > 0 ? famished / pop : 1;
      return ratio >= 0.15 || famished >= 20;
    },
    draft: (signals) => {
      const famished = Math.max(0, Number(signals.famishedPopulation) || 0);
      return {
        sourceId: 'city',
        categoryId: 'revelation',
        title: 'Les greniers se vident',
        body: `Des familles affamées sont signalées en ville (${famished} personnes). Vérifiez la distribution alimentaire et les stocks des maisons.`,
        teaser: 'Des rumeurs de famine circulent…',
        reliability: 'trusted',
        revelation: 'free',
      };
    },
  },
  {
    id: 'famine_complaint',
    sortScore: 1,
    when: (signals) => {
      const famished = Math.max(0, Number(signals.famishedPopulation) || 0);
      const pop = Math.max(0, Number(signals.totalPopulation) || 0);
      if (famished <= 0) return false;
      const ratio = pop > 0 ? famished / pop : 1;
      return ratio < 0.15 && famished < 20;
    },
    draft: (signals) => {
      const famished = Math.max(0, Number(signals.famishedPopulation) || 0);
      return {
        sourceId: 'city',
        categoryId: 'complaint',
        title: 'Plainte : « On a faim ! »',
        body: `Des citoyens se plaignent du manque de nourriture. Environ ${famished} personnes n'auraient pas mangé correctement ce mois-ci.`,
        teaser: 'Des habitants grognent près du forum…',
        reliability: famished > 0 ? 'trusted' : 'uncertain',
        revelation: 'free',
      };
    },
  },
  {
    id: 'employment_complaint',
    sortScore: 1,
    when: (signals) => {
      const unemployment = Math.max(0, Number(signals.unemploymentPercentage) || 0);
      const lack = Math.max(0, Number(signals.lack) || 0);
      return unemployment >= 25 || lack >= 10;
    },
    draft: (signals) => {
      const unemployment = Math.max(0, Number(signals.unemploymentPercentage) || 0);
      const lack = Math.max(0, Number(signals.lack) || 0);
      return {
        sourceId: 'city',
        categoryId: 'complaint',
        title: 'Plainte : chômage et bras inutiles',
        body:
          unemployment >= 25
            ? `Le chômage atteint environ ${Math.round(unemployment)} %. Des oisifs s'agglutinent aux carrefours.`
            : `Des postes restent vacants (manque estimé : ${lack}). Les ateliers peinent à recruter.`,
        teaser: 'Remue-ménage sur la place du travail…',
        reliability: 'uncertain',
        revelation: 'free',
      };
    },
  },
  {
    id: 'flavour',
    sortScore: 0,
    when: (_signals, rng) => rng() < 0.35,
    draft: () => ({
      sourceId: 'city',
      categoryId: 'revelation',
      title: 'Nouvelle du quartier',
      body: 'Les rues sont calmes ce mois-ci. Les citoyens vaquent à leurs occupations sans incident notable.',
      teaser: 'Un messager apporte une dépêche…',
      reliability: 'trusted',
      revelation: 'free',
    }),
  },
];

/** Brouillons caravane MVP (référence — non actifs en jeu). */
export const CARAVAN_NEWS_ENTRIES_MVP = [
  {
    categoryId: 'trade_rumor',
    title: 'Rumeur sur les marchés étrangers',
    body: 'Un commerçant de passage affirme que le blé se vend cher chez un partenaire voisin. Vérifiez vos stocks avant d’ouvrir de nouveaux échanges.',
    teaser: 'Un caravanier murmure des nouvelles des routes…',
    weight: 0.34,
  },
  {
    categoryId: 'partner_news',
    title: 'Tension chez un partenaire',
    body: 'Des voyageurs rapportent des troubles politiques chez l’un de vos partenaires commerciaux. Les prochaines caravanes pourraient être moins régulières.',
    teaser: 'Des nouvelles inquiétantes arrivent avec les mulets…',
    weight: 0.33,
  },
  {
    categoryId: 'foreign_market',
    title: 'Opportunité sur un marché extérieur',
    body: 'Un négociant propose une piste d’export rentable pour le bois, si vos granges et quotas le permettent. L’information seule ne crée pas le contrat.',
    teaser: 'Un négociant veut vendre une information…',
    weight: 0.33,
  },
];

/** The way to the Travail screen, drawn with its buttons (interfacePath.js). */
const WAY_TO_WORK = '> administrator > work';

/** A yearly rate as the player reads it. */
const ratePercent = (rate) => `${(rate * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

/** A dépêche of the city. @param {string} categoryId its kind, so its group (NewsCategoryCatalog.js) @param {{ title: string, body: string[], teaser: string }} text */
const told = (categoryId, { title, body, teaser, sound = null }) => ({ sourceId: 'city', categoryId, sound, title, body: body.join('\n\n'), teaser, reliability: 'trusted', revelation: 'free' });

/** The name of the houses of a social category. @param {string} group */
const houseNameOfGroup = (group) => getBuildingDefinition(houseTypeOfGroup(group)).displayName;

const listOf = (names) => new Intl.ListFormat('fr').format(names);

/**
 * What can be exchanged now, one line per good with the cities that take or sell it: the surplus first, then what is lacking.
 * @param {ReadonlyArray<{ name: string, sells: string[], buys: string[] }>} cities
 */
function exchangeLists(cities) {
  const linesOf = (flow) => [...new Set(cities.flatMap((city) => city[flow]))].map((good) => {
    const { emoji, label } = getResourceCategoryPresentation(good);
    return `- ${emoji} **${label}** : ${listOf(cities.filter((city) => city[flow].includes(good)).map(({ name }) => name))}`;
  });
  const [sells, buys] = [linesOf('sells'), linesOf('buys')];
  return [
    ...(sells.length > 0 ? [`## À vendre : votre surplus\n${sells.join('\n')}`] : []),
    ...(buys.length > 0 ? [`## À acheter : ce qui vous manque\n${buys.join('\n')}`] : []),
  ];
}

/**
 * Les dépêches qui marquent un moment de la partie (récit écrit à la main), une par identifiant de jalon : voir AnnounceMilestone.js.
 * Chacune reçoit ce que son texte demande (une somme déjà écrite par la monnaie du jeu, par exemple).
 * @type {Record<string, (params: any) => object>}
 */
const MILESTONE_DRAFTS = {
  // Le début de l'histoire, là où le château abandonné se dresse sur la carte (castleRuin.js) : les fondateurs le trouvent, et le trésor dedans.
  'castle-found': ({ amountLabel }) => told('guidance', {
    sound: 'coins',
    title: 'Un château abandonné',
    body: [
      `Au bout de la route, vos **${getFoundingCamp().founders} fondateurs** découvrent un **château en ruine**. Ses murs s’écroulent, sa porte est ouverte, et plus personne n’y vit.`,
      `## Dans la plus haute tour\nSous les pierres, un coffre oublié. Et dans le coffre, un **trésor** : **${amountLabel}**.`,
      'De quoi cesser de fuir, et **bâtir une ville** au pied de ces murs.',
    ],
    teaser: 'Des tours au bout de la route…',
  }),
  // Juste après : ce que le joueur en fait. Fermée sans réponse, le choix l'attend sur la fiche du château.
  'castle-choice': () => ({
    ...told('guidance', {
      title: 'Que faire du château ?',
      body: ['Vous avez découvert ce château. Et maintenant, **qu’en faire** ?', ...castleFinds(), castleWorks(), castleKeeps(), CASTLE_CHANGE_WORDS],
      teaser: 'Un grenier, un puits, des murs…',
    }),
    action: { kind: 'dismantleCastle' },
    choices: [{ label: 'Garder le château', action: { kind: 'keepCastle' } }],
  }),
  'castle-kept': () => told('guidance', {
    title: 'Le château, un atout pour plus tard',
    body: [
      castleKeeps(),
      'Si la faim ou le manque de matériaux vous font changer d’avis, sa fiche permet toujours de le **déconstruire**. Son prestige serait alors **perdu**.',
    ],
    teaser: 'De vieilles pierres ont de l’avenir…',
  }),
  // L'eau du puits, les jours que dit CastleCatalog.js.
  'castle-water-illness': ({ illness, people, houses }) => {
    const { icon, label, days } = outbreakOf(illness);
    return told('alert', {
      title: `L’eau du vieux puits : ${people} malade${people > 1 ? 's' : ''}`,
      body: [
        `${icon} **${label}**. L’eau du château était bien mauvaise : **${people} habitant${people > 1 ? 's' : ''}**${houses > 1 ? ` dans **${houses} maisons**` : ''} au lit pour **${days} jours**, sans travailler ni cueillir.`,
        'Vos fondateurs s’en remettront. Ailleurs, les plus faibles peuvent en **mourir**.',
      ],
      teaser: 'On se tord de douleur…',
    });
  },
  'castle-stores-low': ({ days }) => told('alert', {
    title: 'Le vieux grenier se vide',
    body: [
      `Encore **${days} jour${days > 1 ? 's' : ''}** de vivres au château. Ensuite, toute la ville devra de nouveau **chercher à manger et à boire**.`,
      '> work : Remettre des cueilleurs',
    ],
    teaser: 'On racle le fond des sacs…',
  }),
  // Avant le tour où la ville reçoit son argent de départ : le trésor (`amountLabel` : « 500 € ») et le campement des fondateurs, déjà debout, puis les premières
  // actions. Plusieurs façons de commencer marchent : le texte les donne, sans en imposer une. Le nombre de fondateurs, leurs postes et leurs métiers viennent des catalogues, et `foragerPortions` (ce que
  // rapporte un cueilleur à cette difficulté) dit combien doivent cueillir.
  // `dismantles` : le joueur a choisi de déconstruire le château, qui ne nourrit personne avant son premier palier.
  'starting-fortune': ({ amountLabel, foragerPortions, dismantles }) => {
    const { buildingType: camp, founders } = getFoundingCamp();
    const forager = FOUNDER_POSTS[FORAGER_POST];
    const builder = FOUNDER_POSTS[BUILDER_POST];
    const nameOf = (type) => getBuildingDefinition(type).displayName;
    // Where everybody has to gather, one of them leaves it all the same: nothing would ever be built.
    const everybodyGathers = gatherersFor(founders, foragerPortions) >= founders;
    const gatherers = everybodyGathers ? founders - 1 : gatherersFor(founders, foragerPortions);
    return told('guidance', {
      sound: 'coins',
      title: 'Vous décidez de rester',
      body: [
        `Vos **${founders} fondateurs** ont dressé leur campement. Votre trésor, **${amountLabel}**, est tout l’argent de la ville. Entre vous, **tout est donné** : seul ce qui vient du dehors se paie.`,
        `## 1. Partager le travail\nTous cherchent à manger. Gardez au moins **${gatherers} cueilleurs**${everybodyGathers ? ', au prix d’une petite faim' : ''}, et mettez ${founders - gatherers > 1 ? 'les autres' : 'le dernier'} à bâtir.\n- ${forager.emoji} **${forager.plural}**\n- ${builder.emoji} **${builder.plural}**\n> work : Décider qui fait quoi`,
        ...(dismantles ? [`🏰 Le **château** attend au moins **${CASTLE_STAGES.builders} ${FOUNDER_POSTS[DIGGER_POST].plural.toLowerCase()}**. Il ne nourrit personne avant son **premier palier** : d’ici là, seuls vos cueilleurs vous nourrissent.`] : []),
        `## 2. À chacun son métier\nChaque fondateur a **un métier**. Lui seul peut tenir, sans salaire, le poste qui le demande :\n${FOUNDER_TRADES.map((trade) => `- ${SKILL_CATALOG[trade].emoji} **${SKILL_CATALOG[trade].label}**`).join('\n')}`,
        `## 3. Choisir votre départ\n- 🏕️ **L’économie d’abord** : « ${nameOf(FIRST_TANK)} », « ${nameOf(FIRST_CHAIN.field)} » et « ${nameOf(FIRST_CHAIN.market)} », tenus par vos fondateurs. Les habitants arrivent plus tard, avec des réserves.\n- ${EXPLORER_WORDS.emoji} **Les habitants d’abord** : une maison libre et un **explorateur**. La ville grandit vite, mais il faut vite nourrir et payer tout ce monde.\n\nUn bâtiment de trop videra le trésor : un jour, il faudra payer ceux qui y travaillent.`,
        `## 4. Penser à l’hiver dès maintenant\nVous êtes au **printemps**. Dès l’automne, le feu devant les tentes devra aussi vous **chauffer**, sinon le froid rend malade.\n- 🪵 **Environ ${winterLogsOf({ type: camp, level: FIRST_HOUSE_LEVEL }, founders)} bûches** pour passer le froid\n- 🏕️ **${heatNeedOf(camp).stockRoom.tent} au plus** tiennent à l’abri de vos tentes, et elles y pourrissent comme dehors\n- 🌲 **${nameOf(FIREWOOD_MAKER)}** : un de vos fondateurs connaît ce métier. Qu’il en fende **dès l’été**, et tout l’hiver`,
        '## 5. Garder vos habitants\nLa fiche d’une maison dit ce qu’elle attend :\n- 👁️ **Résumé** : ce qui va, ce qui manque\n- 👥 **Habitants** : ce qui les ferait partir\n- 🌱 **Évolution** : ce qui la fait grandir',
        '## Votre premier but\nUne **ville stable** : une récolte rentrée, de quoi manger jusqu’à la suivante, et personne qui parte.',
      ],
      teaser: 'Vous avez fait votre choix…',
    });
  },
  // The first workplaces stand while nobody of their trade lives here (cityStages.js): the granary waits for its people, no founder has its trade; the tank can be held by the founder who has it.
  'granary-stands': ({ granaryType }) => {
    const { displayName, employment } = getBuildingDefinition(granaryType);
    return told('guidance', {
      title: `« ${displayName} » attend quelqu’un`,
      body: [
        `Ce métier, « **${SKILL_CATALOG[employment.requiredSkill].label}** », aucun de vos fondateurs ne l’a. Il viendra avec les habitants d’une maison « **${houseNameOfGroup('merchants')}** ».`,
        '## La réserve commune\nUne fois quelqu’un au travail, vos cueilleurs y portent ce qui dépasse les repas du jour. Elle remplit le sac de l’**explorateur**, puis nourrit ceux qui manquent de tout.',
      ],
      teaser: 'Des étagères vides…',
    });
  },
  'tank-stands': ({ tankType }) => {
    const { displayName, employment } = getBuildingDefinition(tankType);
    return told('guidance', {
      title: `« ${displayName} » attend quelqu’un`,
      body: [
        'Son eau est **filtrée** : elle évite les maladies que donnent les mares. Mais personne n’y travaille.',
        `Un seul de vos fondateurs a ce métier, « **${SKILL_CATALOG[employment.requiredSkill].label}** ». Il peut tenir un des **${employment.workerNeed} postes**, **sans salaire**, tant que tous mangent et boivent assez : moins d’eau, mais assez pour commencer.`,
        '> work : Ouvrir ce poste à un fondateur',
      ],
      teaser: 'L’eau ne coule pas encore…',
    });
  },
  // The first residents who can hold a post a founder holds: they take it, and they want a wage.
  'residents-take-over': ({ workplaces }) => told('guidance', {
    title: 'Ils prennent la relève',
    body: [
      `De nouveaux habitants connaissent le métier. Ils remplacent vos fondateurs :\n${workplaces.map((type) => `- 💼 **${getBuildingDefinition(type).displayName}**`).join('\n')}`,
      'Les fondateurs libérés **retournent cueillir**.',
      '## Eux veulent un salaire\nUn fondateur vit de son engagement. Un habitant **sans emploi ni revenu** finit par partir. Ceux qui n’ont pas de poste peuvent cueillir, ou partir en **explorateur**, payés par le Trésor.',
      '> work : Ouvrir juste assez de postes\n> services : Payer la cueillette',
    ],
    teaser: 'On se passe les outils…',
  }),
  // The founders are hungry or thirsty: they left the posts they held for nothing.
  'founders-left-posts': ({ workplaces, founders, foragerPortions, thirsty }) => ({
    ...told('alert', {
      title: 'Vos fondateurs ont quitté leurs postes',
      body: [
        `Ils ont **${thirsty ? 'soif' : 'faim'}** et sont repartis chercher à manger et à boire. Ils ne tiennent plus :\n${workplaces.map((type) => `- 💼 **${getBuildingDefinition(type).displayName}**`).join('\n')}`,
        `Ils y retourneront **d’eux-mêmes** une fois rétablis. Pour nourrir ${founders} fondateurs, il faut **${gatherersFor(founders, foragerPortions)} cueilleurs**.`,
        '> work : Garder plus de cueilleurs',
      ],
      teaser: 'Des outils posés à terre…',
    }),
    quietAfterFirst: true,
  }),
  // The first settlers without a wage begin to complain: gathering may stay free, or be paid by the Treasury (GatheringAidCatalog.js). The sums are already written in euros.
  'share-treasure': ({ gatherers, aidLabel, costLabel, treasuryLabel, tents, homesLabel, months }) => told('guidance', {
    title: 'Partager le trésor ?',
    body: [
      'Ces habitants cueillent **gratuitement**. Ils ne vendent rien, donc ne gagnent rien. Contribuer ne leur suffit pas : sans **motivation**, ils partiront.',
      '## Si la ville paie la cueillette\n- 🏠 Elle compte comme un **emploi** et un **revenu** : ils restent\n- 🛒 Ils ont de quoi acheter au **marché**\n- 🍽️ La **faim**, elle, fait toujours partir',
      `## Le revers : un seul coffre pour tout\n- 🪙 À **${aidLabel}** par mois chacun, vos **${gatherers}** cueilleurs coûtent **${costLabel}** par mois. Cet argent **ne revient pas**\n${[
        ...(tents > 0 ? [`- 🏠 De **vraies maisons** à la place de vos **${tents}** tente${tents > 1 ? 's' : ''} : environ **${homesLabel}**, à apporter à la **SCI** ou à prêter aux habitants`] : []),
        '- 🏭 Chaque nouvelle **entreprise** y prend son capital de départ, et les **aides** aux loyers et à l’entretien en sortent chaque mois',
      ].join('\n')}`,
      months === null
        ? `Le trésor (**${treasuryLabel}**) ne paie déjà pas toutes ces maisons : chaque euro partagé les **retarde**.`
        : `Le trésor contient **${treasuryLabel}** : ${tents > 0 ? 'une fois ces maisons payées, ' : ''}de quoi payer la cueillette **${months} mois au mieux**. Avec les autres dépenses, ce sera **bien moins**.`,
      `## Le vrai risque : l’argent rentre tard\nPour vivre avec peu d’aides, la ville a besoin du **commerce**, et il est long à bâtir :\n- 🛒 **${TRADE_OPENING.homes.count} foyers** de « ${houseNameOfGroup(TRADE_OPENING.homes.group)} »\n- 🏬 « **${getBuildingDefinition(TRADE_OPENING.building).displayName}** »\n- 📦 De quoi **échanger** avec vos voisins\n\nLe trésor doit **tenir jusque-là**. Partagez pour garder vos habitants, pas pour remplacer de vrais emplois.`,
      '> services : Partager le trésor, ou garder la cueillette libre\n> housing : Préparer les vraies maisons',
    ],
    teaser: 'On parle du coffre autour du feu…',
  }),
  // The first chain has its hands, but the city does not live on it yet (stabilityOf, cityStages.js): what is still missing, and the hands that must go on gathering meanwhile.
  'chain-works': ({ chain, quietMonths, harvested, saleMonth, foodDays, neededDays, calm }) => {
    const month = MONTHS[saleMonth].toLowerCase();
    const missing = [
      ...(harvested ? [] : [`- 🌾 Rentrer une **première récolte** : elle se vendra en **${month}**`]),
      ...(foodDays >= neededDays ? [] : [`- 🧺 De quoi manger jusqu’en **${month}** : **${foodDays} jour${foodDays > 1 ? 's' : ''}** d’avance, il en faut **${neededDays}**`]),
      ...(calm ? [] : [`- 🧳 **${quietMonths} mois** sans faim ni départ`]),
    ];
    return told('guidance', {
      sound: 'success',
      title: 'La chaîne tourne, mais la ville reste fragile',
      body: [
        `Vos champs, « ${getBuildingDefinition(chain.granary).displayName} » et « ${getBuildingDefinition(chain.market).displayName} » ont leurs travailleurs. Mais un champ ne récolte qu’**une fois par an**.`,
        `## Ce qui manque pour être stable\n${missing.join('\n')}`,
        '## D’ici là, gardez des cueilleurs\nL’embauche passe **avant** la cueillette : chaque poste ouvert peut vider les tables. Limitez les postes tant que la réserve n’est pas là.\n> work : Garder des bras pour cueillir\n> services : Payer la cueillette pour retenir les habitants',
      ],
      teaser: 'Les greniers sonnent encore creux…',
    });
  },
  // The first goal is reached (stabilityOf, cityStages.js): the next one is the Treasury.
  'stable-city': ({ quietMonths }) => told('guidance', {
    sound: 'success',
    title: 'Votre ville est stable',
    body: [
      `Une récolte est rentrée, vous avez **de quoi manger jusqu’à la suivante**, et personne n’est parti depuis **${quietMonths} mois**. Bravo !`,
      '## Prochain but : gagner de l’argent\nLe trésor n’est pas éternel. La ville doit finir par **gagner plus qu’elle ne dépense**.\n> finances : Ce qui entre, ce qui sort',
      `## Gagner plus\nVos voisins commercent avec vous dès que vous avez **${TRADE_OPENING.homes.count} foyers** de « ${houseNameOfGroup(TRADE_OPENING.homes.group)} », « **${getBuildingDefinition(TRADE_OPENING.building).displayName}** » et de quoi échanger.\n> commerce : Voir ce qui manque, ville par ville\n> taxes : Lever l’impôt, peu à peu`,
      '## Dépenser moins\n> services : Baisser les aides aux habitants\n> cityBuildings : Baisser les aides aux entreprises',
      '## Garder l’équilibre\n- ⚖️ Ne coupez pas **toutes** les aides : sans elles, l’activité ne démarre pas\n- 💼 Trop de **chômeurs** coûtent cher ; sans aide, ils partent en masse\n- 🤝 La **coopérative** de chaque maison fait aussi vivre ses habitants',
    ],
    teaser: 'On ne parle plus de partir…',
  }),
  // The first month a stable city earned more than it spent: what comes next, and the finer screens.
  'city-gains': ({ incomeLabel, spendingLabel }) => told('guidance', {
    title: 'La ville gagne de l’argent',
    body: [
      `En un mois, elle a reçu **${incomeLabel}** et dépensé **${spendingLabel}**. Reste à **tenir** ce rythme.`,
      '## La suite\n- 🔨 De **vraies maisons** à la place des tentes : elles ouvrent de nouveaux métiers\n- ⭐ Du **prestige** : des habitants viendront d’eux-mêmes\n- 🪙 Moins d’**aides**, un peu à la fois',
      '## Voir plus loin\n> economy : La richesse produite et la dette\n> wages : Le salaire de chaque métier\n> ownership : Qui possède quoi',
    ],
    teaser: 'Les pièces s’empilent…',
  }),
  // The accounts are long enough to measure the economy (MINIMUM_MEASURED_MONTHS): the statisticians the screens spoke of (surveyNote.js) give their first figures.
  'first-statistics': ({ months, losing, productLabel, perInhabitantLabel, debtLabel }) => told('city_life', {
    title: 'Nos statisticiens rendent leur premier rapport',
    body: [
      `**${months} mois** de comptes : c’est assez pour **mesurer votre économie**.`,
      `## Les premiers chiffres\n- ${LEVEL_FACTORS.product.emoji} **Production (PIB)** : **${productLabel}** sur une année${perInhabitantLabel ? `, soit **${perInhabitantLabel}** par habitant` : ''}\n- 🏛️ **Dette de la ville** : ${debtLabel ? `**${debtLabel}**` : 'aucune'}`,
      ...(losing ? ['Une production **négative** est courante au début : vos entreprises achètent encore plus qu’elles ne vendent.'] : []),
      '## Et vos habitants ?\nL’**IDH** dit comment ils vivent : nourriture et soins, école, revenu. Il est dans l’onglet **Développement**.\n> economy : La richesse, la dette et la vie des habitants',
    ],
    teaser: 'Un gros dossier vient d’être posé sur votre bureau…',
  }),
  // The first neighbouring cities start to trade (TradeOpeningPolicy.js): why now, what can be exchanged with whom, and what is still missing before a deal is made.
  'first-trade': ({ cities, staffed }) => {
    const { homes, building } = TRADE_OPENING;
    const { displayName, employment } = getBuildingDefinition(building);
    const tier = lowestHouseTierForWorkers(employment.requiredSkill, 1, false);
    return told('guidance', {
      title: cities.length > 1 ? 'Des villes voisines veulent commercer' : `${cities[0].name} veut commercer avec vous`,
      body: [
        `Vous avez des foyers de « **${houseNameOfGroup(homes.group)}** », « **${displayName}** » est debout et vous avez **de quoi échanger**. ${cities.length > 1 ? 'Vos voisins s’y intéressent' : 'Votre voisine s’y intéresse'}.`,
        ...exchangeLists(cities),
        ...(staffed ? [] : [`## Avant le premier échange\nPersonne ne travaille encore à « ${displayName} ». Il faut le métier « **${SKILL_CATALOG[employment.requiredSkill].label}** », appris dans une **maison de niveau ${tier}**.`]),
        '## À savoir\n- 🍽️ Ne vendez que le **surplus** : vos habitants mangent d’abord\n- 🪙 **Vendre** fait entrer de l’argent, **acheter** en fait sortir',
        '> commerce : Vos échanges, ville par ville\n> customs : Taxer ce qui passe la frontière\n> prices : Suivre un prix, du champ à la maison\n> market : Les prix du monde et la nourriture de la ville',
      ],
      teaser: 'Une caravane se met en route…',
    });
  },
  // Other cities start to trade later on, once there is something to exchange with them.
  'trade-opens': ({ cities }) => ({
    ...told('partner_news', {
      title: cities.length > 1 ? 'De nouvelles villes veulent commercer' : `${cities[0].name} veut commercer avec vous`,
      body: [
        `**${listOf(cities.map(({ name }) => name))}** ${cities.length > 1 ? 'ouvrent leurs' : 'ouvre ses'} portes à vos marchands.`,
        ...exchangeLists(cities),
        '> commerce : Vos échanges, ville par ville',
      ],
      teaser: 'Une nouvelle route se dessine…',
    }),
    quietAfterFirst: true,
  }),
  'first-bank': ({ bankType }) => told('guidance', {
    title: `« ${getBuildingDefinition(bankType).displayName} » ouvre ses portes`,
    body: [
      '- 🏦 Les habitants y mettent leurs **économies**\n- 🏭 Les entreprises y **empruntent** quand il leur manque de quoi payer le mois\n- 🏛️ La **ville** aussi peut emprunter : elle rendra plus qu’elle n’a reçu',
      '> centralBank : Rendre l’argent plus cher ou moins cher',
    ],
    teaser: 'Un coffre lourd traverse la ville…',
  }),
  // Many people without a job, once the city has its market: what it costs and what to do. Told once a year at most.
  'idle-hands': ({ percent, benefitsLabel }) => ({
    ...told('guidance', {
      title: `${percent} % des habitants sont sans emploi`,
      body: [
        `${benefitsLabel === null ? 'La ville ne leur verse **aucune allocation**' : `Leurs allocations ont coûté **${benefitsLabel}** à la ville ce mois-ci`}. Sans emploi, ils finiront par **partir**.`,
        '## Que faire ?\n- 💼 Ouvrir des **postes** pour leur métier avant de loger d’autres familles\n- 🛟 Les aider en attendant : cela coûte, mais les retient\n> work : Voir quel métier manque de postes\n> services : Régler les allocations',
      ],
      teaser: 'On s’ennuie sur la place…',
    }),
    quietAfterFirst: true,
  }),
  // The Treasury will soon be empty at this pace. Told once a year at most.
  'treasury-melting': ({ months, aids }) => ({
    ...told('alert', {
      title: months > 0 ? `Le trésor fond : ${months} mois devant vous` : 'Le trésor sera vide dans un mois',
      body: [
        'La ville dépense **plus qu’elle ne gagne**. Trésor vide, elle ne paiera plus ni ses aides ni ses chantiers.',
        ...(aids.length > 0 ? [`## Ses aides du dernier mois\n${aids.map(({ label, costLabel }) => `- 🪙 ${label} : **${costLabel}**`).join('\n')}`] : []),
        '## Que faire ?\n> finances : Voir où part l’argent\n> services : Baisser une aide, sans tout couper\n> commerce : Vendre votre surplus',
      ],
      teaser: 'Le coffre sonne creux…',
    }),
    quietAfterFirst: true,
  }),
  // The first house whose business received its founding capital (FundNewCompanies.js): why the city paid, told once in the game. The sums are already written in euros.
  'first-cooperative': ({ houseType, capitalLabel, upkeepLabel, cityPercent }) => {
    const { displayName } = getBuildingDefinition(houseType);
    return {
      sourceId: 'city',
      categoryId: 'guidance',
      title: 'Une coopérative s’installe',
      body: [
        `Vos fondateurs ont déposé une part du **trésor**, convertie en euros, dans la maison « ${displayName} ». De quoi **attirer ses habitants** et les aider à lancer leur petite **coopérative**.`,
        `## Ce que paie la ville\n- 🪙 **Fonds de départ** : **${capitalLabel}**, une seule fois par maison\n- 🔧 **Entretien** : ${cityPercent > 0 ? `**${cityPercent} %** des **${upkeepLabel}** par mois` : 'rien, vous ne le subventionnez pas'}`,
        `## Changer l’aide à l’entretien\n> administrator > services`,
      ].join('\n\n'),
      teaser: 'Une maison attend ses habitants…',
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // The first resident took a post (gift.rs): an event the player witnesses, nothing is asked of him. Money starts on the first of the next month.
  'money-agreed': () => {
    const collector = FOUNDER_POSTS[TAX_COLLECTOR_POST].label.toLowerCase();
    return told('guidance', {
      sound: 'coins',
      title: 'Vos habitants veulent être payés',
      body: [
        'Ils sont **heureux de tout recevoir** sans rien payer. Mais s’ils travaillent, ils veulent un **salaire** : ils n’ont pas l’idéal désintéressé de vos fondateurs.',
        'Les fondateurs ont accepté, à deux conditions : que les biens soient **vendus**, et que des **impôts** puissent être perçus.',
        `## Dès le 1er du mois prochain\n- 💶 **Salaires** : tout habitant qui tient un poste est payé\n- 🏷️ **Prix** : les biens ne sont plus donnés, ils s’achètent\n- 🏛️ **Impôts** : perçus dès qu’un fondateur est **${collector}**\n- 🪙 **Capital** : le trésor lance chaque entreprise, et ce qu’elle a en stock compte dans sa mise\n- 🍞 **Fondateurs** : ils travaillent toujours par don, et la ville paie leurs repas, leur eau et leurs bûches`,
        '## Si le trésor est trop maigre\nLes entreprises sont lancées **une à une**, dans l’ordre de vos priorités. Celles qui attendent n’embauchent personne, mais un fondateur du métier peut y travailler.',
        '> work : Choisir qui passe d’abord\n> taxes : Régler les impôts',
      ],
      teaser: 'On parle de paie autour du feu…',
    });
  },
  // The first stages of the city (cityStages.js): each says what happens, why it will not last, and the next step.
  'first-wages': () => told('guidance', {
    sound: 'coins',
    title: 'Les premiers salaires',
    body: [
      'Des habitants ont un **emploi payé**. Leur foyer a enfin un revenu : ils ont moins de raisons de partir.',
      '## Cela ne durera pas\nPresque tout sort encore du **trésor de la ville** : salaires, aides aux entreprises, explorateurs. Rien ne le remplit pour l’instant.',
      '## La suite\n- 🌾 **Produire** et vendre de la nourriture\n- 🏛️ **Lever l’impôt**, quand il y aura de quoi le payer',
    ],
    teaser: 'Une première paie change de main…',
  }),
  'cold-illness': ({ illness, houses, people, makerStands }) => {
    const { icon, label, days, workPercent, deathChancePercent } = outbreakOf(illness);
    const { displayName } = getBuildingDefinition(FIREWOOD_MAKER);
    return {
      ...told('alert', {
        title: `${label} : ${people} malade${people > 1 ? 's' : ''}`,
        body: [
          `${icon} Il fait froid et le **feu manque** dans ${houses > 1 ? `**${houses} maisons**` : '**une maison**'}. ${workPercent === 0 ? `Les malades restent au lit **${days} jours**.` : `Les malades travaillent moins bien pendant **${days} jours**.`}`,
          deathChancePercent > 0 ? 'Les plus faibles peuvent en **mourir**. Vos fondateurs, eux, s’en remettent.' : 'Plus le froid dure, plus la maladie est **grave**.',
          `## Que faire ?\n- ${WOOD_GATHERING_WORDS.emoji} **${WOOD_GATHERING_WORDS.label}** : chacun en chauffe ${PEOPLE_WARMED_BY_A_WOOD_GATHERER}\n- 🌲 **${displayName}** : ${makerStands ? 'il est debout, mais ne sert pas ces habitants' : 'à bâtir près des arbres, il chauffe bien plus de monde'}\n\n> administrator > work`,
        ],
        teaser: 'On tousse dans les maisons…',
      }),
      quietAfterFirst: true,
    };
  },
  'raw-water-illness': ({ illness, houses, people, tankType, tankStands }) => {
    const { icon, label, days } = outbreakOf(illness);
    return {
      ...told('alert', {
        title: `${label} : ${people} malade${people > 1 ? 's' : ''}`,
        body: [
          `${icon} L’**eau des mares** n’est pas filtrée. La **bouillir** sur un feu de bûches écarte presque tout le risque. Dans ${houses > 1 ? `**${houses} maisons**` : '**une maison**'}, des habitants sont au lit pour **${days} jours** : ils ne travaillent plus et ne cueillent plus.`,
          'Ils guérissent presque toujours, mais les plus faibles peuvent en **mourir**. Vos fondateurs, eux, s’en remettent.',
          tankStands
            ? `## Que faire ?\n« **${getBuildingDefinition(tankType).displayName}** » est debout, mais ne sert pas ces habitants : il lui faut des **travailleurs**, et que la maison soit **à sa portée**.`
            : `## Que faire ?\nBâtissez « **${getBuildingDefinition(tankType).displayName}** » et logez ceux qui savent la faire tourner : son eau est **filtrée**. Vos fondateurs peuvent bâtir la première.`,
        ],
        teaser: 'On se tord de douleur…',
      }),
      quietAfterFirst: true,
    };
  },
  // The market lives straight from the fields: why a granary, what a basket then costs, and whom the fields serve first (reserveStory.js; the tutorial tells it with its own step).
  'granary-needed': ({ chain, granaryStands }) => ({
    ...told('guidance', { title: 'Tenir jusqu’à la prochaine récolte', body: reserveStory(chain), teaser: 'Les étals ne seront pas toujours pleins…' }),
    ...(granaryStands ? {} : { action: { kind: 'buildTool', toolId: chain.granary } }),
  }),
  'first-chain': ({ paid, people, chain }) => told('guidance', {
    title: 'Qui va encore chercher à manger ?',
    body: [
      `**${paid}** de vos **${people}** habitants ${paid > 1 ? 'ont' : 'a'} un emploi payé. Ils ne chassent plus et ne cueillent plus : la nourriture sauvage ne suffira bientôt pas.`,
      [
        '## La première chaîne',
        `- 🌾 **${getBuildingDefinition(chain.field).displayName}** : sa récolte ne vient qu’une fois l’an, commencez par là`,
        `- 🛒 **${getBuildingDefinition(chain.market).displayName}** : il achète directement aux champs, au meilleur prix`,
        `- 📦 **${getBuildingDefinition(chain.granary).displayName}**, plus tard : il garde la récolte d’une année à l’autre`,
      ].join('\n'),
      'Vos fondateurs peuvent bâtir les premiers.',
      '> supplyBalance : Ce que la ville produit et mange\n> storage : Ce que gardent ses greniers',
    ],
    teaser: 'Les paniers rentrent à moitié vides…',
  }),
  // The granary's sales pay less than half of what it costs (CompanyCoveragePolicy.js): who pays the rest, for how long, and what ends it. The months are null when the Treasury does not go down.
  'granary-carried': ({ granaryType, marketType, marketStands, cityPercent, missingLabel, cashMonths, treasuryMonths, people, peopleNeeded, tents }) => {
    const granary = getBuildingDefinition(granaryType).displayName;
    return {
      ...told('alert', {
        title: `« ${granary} » vit aux frais de la ville`,
        body: [
          `**${cityPercent} %** de ses charges reposent sur l’**argent de la ville**, soit environ **${missingLabel}** par mois. ${cityPercent < 100 ? 'Ses ventes ne paient que le reste' : 'Ses ventes n’en paient rien'} : la ville n’a que **${people} habitant${people > 1 ? 's' : ''}** à nourrir.`,
          'Cela garde vos commerçants au début, mais **ne peut pas durer** : le renflouer sans fin mènerait la ville à la **faillite**.',
          [
            '## Combien de temps ?',
            cashMonths > 0 ? `- 📦 Sa caisse tient encore environ **${cashMonths} mois**` : '- 📦 Sa caisse est **presque vide** : ses salaires ne sont plus sûrs',
            ...(treasuryMonths === null ? [] : [`- 🏛️ Le trésor de la ville, au rythme actuel : **${treasuryMonths} mois**`]),
          ].join('\n'),
          [
            '## Que faire ?',
            ...(marketStands ? [] : [`- 🛒 Bâtir « **${getBuildingDefinition(marketType).displayName}** » : sans lui, les habitants ne peuvent rien lui acheter`]),
            `- 🏠 **Faire grandir la ville** : ${peopleNeeded === null ? 'chaque habitant de plus le fait vivre' : `il lui faudrait environ **${peopleNeeded} habitants**`}`,
            ...(tents ? ['- 🔨 Remplacer les **tentes** par de vraies maisons : elles ouvrent de nouveaux métiers'] : []),
            '- 👷 Lui laisser **moins de postes**, si ses commerçants ont du travail ailleurs',
          ].join('\n'),
          WAY_TO_WORK,
          '- 🪙 En attendant, lui fixer une **aide mensuelle** : elle ne paie que ce qui lui manque, jusqu’au plafond choisi\n> administrator > cityBuildings',
        ],
        teaser: 'Un grenier plein d’employés, une caisse qui se vide…',
      }),
      quietAfterFirst: true,
      ...(marketStands ? {} : { action: { kind: 'buildTool', toolId: marketType } }),
    };
  },
  'homes-without-wage': () => told('guidance', {
    title: 'Ils envient leurs voisins',
    body: [
      'Des foyers vivent de **chasse et de cueillette** à côté d’autres qui touchent un **salaire**. Ils veulent un vrai travail, eux aussi.',
      '## Que faire ?\n- 💼 Ouvrir des **postes** pour leur métier : un seul salaire par foyer suffit\n- 🧭 En envoyer un comme **explorateur** : la ville le paie, et il ramène du monde',
      'Les ennuis **s’ajoutent** : sans travail, sans revenu et le ventre vide, ils partiront bien plus vite.',
      WAY_TO_WORK,
      '> services : Payer la cueillette',
    ],
    teaser: 'On murmure devant les tentes…',
  }),
  'home-without-work': ({ houseType, workplaces }) => told('guidance', {
    title: `« ${getBuildingDefinition(houseType).displayName} » : aucun travail pour eux`,
    body: [
      'Rien dans la ville n’emploie leur métier. Sans emploi ni revenu, ils **repartiront**.',
      ...(workplaces.length > 0 ? [`## Où travailleraient-ils ?\n${workplaces.map((type) => `- 💼 **${getBuildingDefinition(type).displayName}**`).join('\n')}`, 'Vos fondateurs peuvent bâtir le premier de chaque.'] : []),
      'En attendant, ils peuvent cueillir, ou partir comme **explorateurs**.',
    ],
    teaser: 'Des bras cherchent un métier…',
  }),
  'wages-without-collector': () => {
    const collector = FOUNDER_POSTS[TAX_COLLECTOR_POST].label.toLowerCase();
    return told('guidance', {
      title: 'Des salaires, mais personne pour cotiser',
      body: [
        `Plusieurs foyers touchent un salaire. Avec un fondateur **${collector}**, une part irait à la **caisse sociale**.`,
        '## Ce que cela change\n- 🛟 Les **sans-emploi** touchent une allocation : ils patientent plus longtemps\n- 🤒 Les **malades** sont couverts\n- 💶 Les salariés, eux, gagnent un peu **moins**',
        'Sans cotisations, **pas d’allocation** : l’une paie l’autre.',
        WAY_TO_WORK,
      ],
      teaser: 'Les bourses se remplissent, la caisse reste vide…',
    });
  },
  // From the tents to the real houses (housingGuidance.js): each told once, when it can be of use.
  'first-tent': () => told('guidance', {
    title: 'Ils dorment sous la tente',
    body: [
      'Vos premiers habitants vivent sous une **tente**. Elle est gratuite, mais ils y tombent plus souvent malades et ne font que les métiers **indispensables**.',
      '## Bâtir de vraies maisons\n- 🔑 **Louer** : la SCI des fondateurs bâtit, avec un capital que vous lui apportez\n- 🏦 **Acheter avec un prêt** : de la ville ou de la banque\n- 💶 **Payer comptant** : avec l’argent du foyer',
      'Chaque choix a son prix. Rien ne presse : on peut vivre longtemps sous la tente.',
      '> housing : Louer ou acheter\n> health : Suivre la santé des habitants',
    ],
    teaser: 'Des toiles claquent au vent…',
  }),
  'tents-without-planks': () => {
    const { logs, planks } = TIMBER_CHAIN;
    const nameOf = (type) => getBuildingDefinition(type).displayName;
    const { emoji, label } = SKILL_CATALOG[getBuildingDefinition(planks).employment.requiredSkill];
    return told('guidance', {
      title: 'Pas de vraie maison sans planches',
      body: [
        'Une tente se monte sans rien. Une **vraie maison** demande des **planches**.',
        `## De l’arbre à la planche\n- 🌲 **${nameOf(logs)}** : il abat les arbres autour de lui\n- 🪚 **${nameOf(planks)}** : elle lui achète ses troncs et les scie`,
        `Les deux embauchent des habitants qui savent le **${label.toLowerCase()}** (${emoji}), même s’ils dorment sous la **tente** : autant de salaires dès maintenant. Placés **près l’un de l’autre**, ils se passent d’entrepôt.`,
      ],
      teaser: 'On entend une hache au loin…',
    });
  },
  // A month before the houses are heated (housingGuidance.js).
  'winter-coming': ({ homes, short, held, needed }) => told('alert', {
    title: 'L’hiver se prépare maintenant',
    body: [
      `Dans un mois, il faudra **chauffer**. ${homes > 1 ? `**${short} maison${short > 1 ? 's' : ''} sur ${homes}** n’${short > 1 ? 'ont' : 'a'} pas fait ${short > 1 ? 'leur' : 'sa'} réserve` : 'Votre réserve n’est **pas faite**'}.`,
      `- 🪵 **${held} bûche${held > 1 ? 's' : ''}** en réserve\n- ❄️ **${needed} bûches** à brûler d’ici au printemps`,
      `## Que faire ?\n- 🌲 **${getBuildingDefinition(FIREWOOD_MAKER).displayName}** : mettez-y du monde maintenant, il livre les maisons voisines\n- ${WOOD_GATHERING_WORDS.emoji} **${WOOD_GATHERING_WORDS.label}** : à la main, pour dépanner\n> administrator > work`,
      'Sans feu, le froid rend **malade**, et les plus faibles peuvent en mourir.',
    ],
    teaser: 'Les soirées fraîchissent…',
  }),
  // The first real house somebody lives in (housingGuidance.js).
  'first-equipment': () => told('guidance', {
    title: 'Une maison se meuble',
    body: [
      `Une **vraie maison** a une **cheminée** : plus de chaleur, moins de bois et bien moins de maladies que le ${HEARTHS[TENT_HEARTH].label.toLowerCase()}.`,
      `## Elle peut avoir mieux\n${['stove', 'washstand', 'medicineCabinet', 'smokeDetector'].map((id) => { const { emoji, label } = getResourceCategoryPresentation(id); return `- ${emoji} **${label}** : ${equipmentOf(id).gives.toLowerCase()}`; }).join('\n')}`,
      `Le bâtiment « **${getBuildingDefinition(EQUIPMENT_MAKER).displayName}** » fabrique ces **${Object.keys(EQUIPMENT).length} équipements**. Vous les choisissez sur la **fiche d’une maison**, et ses habitants les paient.`,
      'Une tente n’en prend aucun.',
    ],
    teaser: 'Ça sent le feu de cheminée…',
  }),
  'first-fire': () => {
    const [station] = typesHoldingRole('distributor', ['fire']);
    return told('alert', {
      title: 'Au feu !',
      body: [
        'Un bâtiment **brûle**. Le feu grandit chaque jour : si personne ne l’éteint, le bâtiment est **perdu**, et le feu peut passer aux voisins.',
        `## Qui l’éteint ?\n- 🧑‍🤝‍🧑 **Les habitants** : ils laissent leur travail, et ne peuvent rien sans **eau** à moins de ${FIRE_NEIGHBOURS.water.at(-1).within} cases\n- 🚒 **Les pompiers** : bien plus efficaces, et la ville continue de tourner`,
        `Le bâtiment « **${getBuildingDefinition(station).displayName}** » fait aussi des **rondes** : les feux deviennent plus rares.`,
      ],
      teaser: 'Une fumée noire monte…',
    });
  },
  'homes-without-firewood': () => {
    const { displayName, employment } = getBuildingDefinition(FIREWOOD_MAKER);
    const { emoji, label } = SKILL_CATALOG[employment.requiredSkill];
    return told('guidance', {
      title: 'Pas de feu sans bûches',
      body: [
        'Chaque maison, **tente** comprise, allume un feu : il **bout l’eau** toute l’année, et il **chauffe** en automne et en hiver. Sans lui, l’eau et le froid rendent malade.',
        `## Deux façons d’en avoir\n- ${WOOD_GATHERING_WORDS.emoji} **${WOOD_GATHERING_WORDS.label}** : à la main, de quoi chauffer ${PEOPLE_WARMED_BY_A_WOOD_GATHERER} habitants\n- 🌲 **${displayName}** : près des arbres, il en fournit bien plus et **livre les maisons voisines**. Il demande le **${label.toLowerCase()}** (${emoji}), qu’un de vos fondateurs connaît`,
        `« **${getBuildingDefinition(FIRST_CHAIN.market).displayName}** » lui achète le reste **toute l’année**, pour les maisons plus lointaines, et le garde **à l’abri** : dehors, les bûches pourrissent avant l’hiver.`,
      ],
      teaser: 'Une cheminée attend son premier feu…',
    });
  },
  'tents-without-yard': ({ yardType }) => told('guidance', {
    title: 'Personne pour bâtir de vraies maisons',
    body: [
      `Seuls des **professionnels** bâtissent une vraie maison. Il faut un bâtiment « **${getBuildingDefinition(yardType).displayName}** », avec une route et des salariés.`,
      'Ses salaires font aussi vivre des habitants.',
    ],
    teaser: 'Les marteaux se taisent…',
  }),
  'company-can-build': () => told('guidance', {
    title: 'La SCI peut faire bâtir',
    body: ['La SCI des fondateurs a de quoi remplacer une **tente** par une vraie maison. Elle la louera ensuite à ses habitants.', '> administrator > housing'],
    teaser: 'La caisse des fondateurs se remplit…',
  }),
  'loan-ready': () => told('guidance', {
    title: 'Des habitants voudraient acheter leur maison',
    body: [
      'Un groupe a un **salaire** suffisant pour rembourser un prêt, mais la ville n’a réservé **aucun argent** pour cela.',
      'Vous pouvez en réserver. Cet argent ne servira plus à autre chose, et si le groupe perd son emploi, la ville peut le **perdre**.',
      '> administrator > housing',
    ],
    teaser: 'On frappe à la porte de la ville…',
  }),
  'lending-at-a-loss': ({ paid, received }) => told('alert', {
    title: 'La ville prête à perte',
    body: [
      `Elle paie **${ratePercent(paid)}** par an sur ses emprunts, et ses prêts aux habitants lui rapportent **${ratePercent(received)}**.`,
      'Aider les habitants peut valoir ce prix. Sinon, relevez le **taux** des prêts ou remboursez vos emprunts.',
      '> administrator > housing',
    ],
    teaser: 'Les comptes grincent…',
  }),
  'mortgage-lost': ({ houses }) => told('alert', {
    title: houses > 1 ? `${houses} foyers partis pour dettes` : 'Un foyer parti pour dettes',
    body: [
      'Ils n’arrivaient plus à **rembourser** leur maison et ont quitté la ville. Ce qu’ils devaient encore est **perdu**.',
      'La ville récupère les murs. Elle peut les laisser à de nouveaux habitants sans loyer, les **vendre** ou les **donner** à la SCI.',
      '> administrator > housing',
    ],
    teaser: 'Une porte reste fermée…',
  }),
  'wealthy-arrived': () => told('city_life', {
    title: 'Des habitants fortunés s’installent',
    body: [
      'Votre **prestige** a attiré des gens riches. Ils ont acheté leur maison avec leur propre argent, venu d’ailleurs.',
      `## Ce qu’ils attendent\n- 🏠 Une maison de **niveau ${WEALTHY_HOME_LEVEL}**\n- 💼 Un **métier** que ce niveau ouvre : ils refusent les autres`,
      `En attendant, ils vivent de leur **fortune**, sans aide de la ville. Déçus pendant **${DEPARTURE_CAUSES.disappointed.threshold} mois**, ils repartent avec elle.`,
    ],
    teaser: 'De beaux équipages passent la porte…',
  }),
  // A founder does not eat enough (HUNGER_STAGES, MealCatalog.js): told once in the game.
  'founders-hungry': ({ workPercent, canDie }) => ({
    sourceId: 'city',
    categoryId: 'alert',
    title: 'Vos fondateurs ont faim',
    body: [
      `Il n’y a plus assez à manger au campement : au moins **${HUNGER_STAGES.find(({ unfed }) => unfed).fromMissed} repas manqués en ${HUNGER_WINDOW_DAYS} jours**. Vos fondateurs sont à **${workPercent} %** de leur forme.`,
      'Ce n’est **pas encore la famine** : ils tiennent, mais tout avance plus lentement.',
      foragersAdvice(),
      canDie ? `Sans rien manger, un fondateur meurt au bout de **${STARVATION_DAYS} jours**, et les autres abandonnent la ville.` : 'Bien nourris, ils retrouveront leur forme en quelques jours.',
    ].join('\n\n'),
    teaser: 'Les ventres crient au campement…',
    reliability: 'trusted',
    revelation: 'free',
  }),
  // A founder has eaten nothing for days, and does not work any more: told once a year.
  'founders-famine': ({ workPercent, canDie }) => ({
    sourceId: 'city',
    categoryId: 'alert',
    title: 'C’est la famine au campement',
    body: [
      `Des fondateurs n’ont **rien mangé** depuis **${HUNGER_WINDOW_DAYS} jours**. Ils ne bâtissent plus et ne perçoivent plus d’impôts : le campement est à **${workPercent} %** de sa forme.`,
      `Ils ont encore la force de **cueillir**, à **${FORAGING_MIN_WORK_PERCENT} %** : c’est ce qui peut les sauver.`,
      foragersAdvice(),
      ...(canDie ? [`Au bout de **${STARVATION_DAYS} jours** sans manger, un fondateur meurt et les autres abandonnent la ville.`] : []),
    ].join('\n\n'),
    teaser: 'Plus un bruit au campement…',
    reliability: 'trusted',
    revelation: 'free',
  }),
  // A founder is about to starve to death, which ends the game: told as the day comes closer.
  'founders-starving': ({ daysLeft, workPercent }) => ({
    sourceId: 'city',
    categoryId: 'alert',
    title: `Un fondateur va mourir de faim : ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`,
    body: [
      `Sans repas, il mourra dans **${daysLeft} jour${daysLeft > 1 ? 's' : ''}**. Les autres perdront la foi et **abandonneront la ville** : ce sera la fin de la partie.`,
      `Ils ne sont plus qu’à **${workPercent} %** de leur forme.`,
      foragersAdvice(),
    ].join('\n\n'),
    teaser: 'Un fondateur ne se lève plus…',
    reliability: 'trusted',
    revelation: 'free',
  }),
  // A harvest is a month away and the order of work in force would leave its fields short of hands. `fields`: by type of field, the hands missing; `tab`: the tab of the Travail screen that staffs them.
  'harvest-hands': ({ monthIndex, fields, tab }) => {
    const missing = fields.reduce((sum, field) => sum + field.missing, 0);
    return {
      sourceId: 'city',
      categoryId: 'alert',
      title: `Récolte de ${MONTHS[monthIndex].toLowerCase()} : il manquera ${missing} ${missing > 1 ? 'saisonniers' : 'saisonnier'}`,
      body: [
        `Dans un mois, ces champs manqueront de bras :\n${fields.map((field) => `- ${getResourceCategoryPresentation(harvestEntryOf(field.type).categories[0]).emoji} ${getBuildingDefinition(field.type).displayName} : **${field.missing}**`).join('\n')}`,
        'Chaque jour sans saisonnier fait perdre une **part de la récolte**.',
        `## Que faire ?\nFaites passer les champs **avant** les autres métiers et les chantiers. Les saisonniers repartiront seuls à la fin du mois.\n${WAY_TO_WORK}`,
      ].join('\n\n'),
      teaser: 'Les champs seront bientôt mûrs…',
      reliability: 'trusted',
      revelation: 'free',
      quietAfterFirst: true,
      action: { kind: 'openWork', tab: tab },
    };
  },
  // Houses whose people will leave if nothing changes (DepartureCauseCatalog.js): told once a month for each cause.
  'group-leaving': ({ houses, label, icon, delay, advice }) => ({
    sourceId: 'city',
    categoryId: 'alert',
    title: `${label} : des habitants vont partir`,
    body: [
      `${icon} **${houses} maison${houses > 1 ? 's' : ''}** ${houses > 1 ? 'sont concernées' : 'est concernée'}. Sans changement, un premier groupe s’en ira dans **${delay}**.`,
      `## Que faire ?\n${advice}`,
      'Une maison quittée reste **vide** un moment avant que d’autres veuillent s’y installer.',
    ].join('\n\n'),
    teaser: 'On parle de faire ses bagages…',
    reliability: 'trusted',
    revelation: 'free',
    quietAfterFirst: true,
  }),
  // A first house stands, and nobody has heard of the hamlet: only an explorer brings people (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md). Told once in the game.
  'explorer-needed': () => ({
    sourceId: 'city',
    categoryId: 'guidance',
    title: 'Personne ne connaît votre hameau',
    body: [
      'Vos maisons sont **vides**, et le resteront : dans la région, personne ne sait que le hameau existe.',
      `## Que faire ?\nNommez un ${EXPLORER_WORDS.emoji} **${EXPLORER_WORDS.label.toLowerCase()}** parmi vos fondateurs. Il ira parler du hameau dans les villes voisines.\n${WAY_TO_WORK}`,
      `## Ce qu’il lui faut\n- 🏠 une **maison libre** à proposer\n- 🍖 **${EXPEDITION_MEALS_PER_GROUP} repas** par ville : son sac se remplit de ce que sa maison a en trop, une fois tout le monde nourri\n- 🪙 **${EXPEDITION_PAY} €**, payés par la ville`,
      `## C’est vous qui décidez\nDans la **maison des fondateurs**, choisissez le nombre de villes qu’il visitera (**${EXPEDITION_MAX_GROUPS}** au plus, ${EXPEDITION_MEALS_PER_GROUP} jours chacune). Un message vous prévient quand son sac est plein : il part **à votre ordre**.`,
      '## Ce que cela vous coûte\nUn fondateur de moins au travail. Part celui dont le **métier** manque le moins à la ville. Sa place dans la maison l’attend, et un message vous prévient de son retour.',
      'Dès qu’il a convaincu un groupe, la maison réservée l’indique sur sa fiche.',
    ].join('\n\n'),
    teaser: 'Les maisons neuves restent silencieuses…',
    reliability: 'trusted',
    revelation: 'free',
  }),
  // The city has reached a level of prestige it never had (PRESTIGE_LEVELS): told once for each level.
  'prestige-level': ({ level }) => {
    const { label, enough, asks, floors, everyDays, waitingGroups, nestEgg } = prestigeFacts(level);
    const listOf = (thresholds) => Object.entries(thresholds).map(([factor, threshold]) => `- ${LEVEL_FACTORS[factor].emoji} ${LEVEL_FACTORS[factor].label} : **${threshold}${LEVEL_FACTORS[factor].unit}**`).join('\n');
    return {
      sourceId: 'city',
      categoryId: 'city_life',
      sound: 'success',
      title: `Prestige ${level} : ${label.toLowerCase()}`,
      body: [
        `La réputation de la ville grandit. Un groupe vient maintenant **de lui-même** ${everyDays === 1 ? '**chaque jour**' : `tous les **${everyDays} jours**`}, tant qu’il reste des maisons libres.`,
        `Les arrivants ont aussi plus de moyens : **${nestEgg} €** chacun, à dépenser chez vous.`,
        ...(waitingGroups > 0 ? [`Quand tout est plein, jusqu’à **${waitingGroups} groupes** attendent qu’une maison se construise, et s’y installent aussitôt.`] : []),
        `## Rien n’est acquis\nLe prestige peut **baisser**. Il faut garder **${enough} de ces atouts**, au choix :\n${listOf(asks)}`,
        `Et toujours, au minimum :\n${listOf(floors)}`,
      ].join('\n\n'),
      teaser: 'On parle de vous sur les routes…',
      reliability: 'trusted',
      revelation: 'free',
      quietAfterFirst: true,
    };
  },
  // Most houses earn enough to pay their rent: the city can lower its housing aid (HousingAidPolicy.js).
  'housing-aid-ready': ({ houses, able, percent, halfPercent, shortAtHalf }) => ({
    sourceId: 'city',
    categoryId: 'guidance',
    title: 'Les habitants peuvent payer leur loyer',
    body: [
      `Depuis deux mois, **${able} maison${able > 1 ? 's' : ''} sur ${houses}** ${able > 1 ? 'gagnent' : 'gagne'} assez pour payer tout ${able > 1 ? 'leur' : 'son'} loyer, une fois les dépenses courantes payées.`,
      `La ville paie encore **${percent} %** des loyers.`,
      `## Que faire ?\nBaissez l’**aide au logement**. À **${halfPercent} %**, ${shortAtHalf === 0 ? 'toutes les maisons paieraient leur part' : `**${shortAtHalf} maison${shortAtHalf > 1 ? 's' : ''}** ne ${shortAtHalf > 1 ? 'pourraient' : 'pourrait'} plus payer`}.\n> administrator > services`,
    ].join('\n\n'),
    teaser: 'Les bourses se remplissent…',
    reliability: 'trusted',
    revelation: 'free',
    quietAfterFirst: true,
    action: { kind: 'openServices' },
  }),
  // November came and no founder is at the collector's post: the housing tax of the year was not collected. Says who collects it.
  'tax-uncollected': () => {
    const collector = FOUNDER_POSTS[TAX_COLLECTOR_POST].label.toLowerCase();
    return {
      sourceId: 'city',
      categoryId: 'alert',
      title: "L'impôt n'a pas été levé",
      body: [
        `Aucun fondateur n'est **${collector}** : la taxe d’habitation de l'année **n'a pas été collectée**.`,
        `## Que faire ?\nMettez au moins un fondateur au poste de **${collector}**.\n${WAY_TO_WORK}`,
      ].join('\n\n'),
      teaser: 'Les caisses restent vides…',
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // The State may not spend more than its Treasury holds (docs/gameplay/PLAN_BANK_MONEY.md): in a month it could not pay what it owed, the player is told what stayed unpaid
  // and how to fill the Treasury again. `items`: what was left unpaid, by kind of payment (`{ label, amount }` in euros).
  'state-unpaid': ({ items }) => {
    if (!Array.isArray(items) || items.length === 0) throw new Error('[news] the State\'s unpaid payments are announced with what stayed unpaid (items)');
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    // One list line per payment: the amount in bold, the label first (the layout is richText.js's: headings with `## `, lists with `- `, bold with `**`).
    const listOf = (list, icon) => list.map((item) => `- ${icon} ${item.label} : **${item.amount.toLocaleString('fr-FR')} €**`).join('\n');
    // What the State still owes (it will pay it, the households first, as soon as its Treasury allows) is told apart from what is lost for good.
    const carried = items.filter((item) => item.carried);
    const lost = items.filter((item) => !item.carried);
    return {
      sourceId: 'city',
      categoryId: 'alert',
      title: `Trésor vide : ${total.toLocaleString('fr-FR')} € impayés`,
      body: [
        carried.length > 0 ? `## Payé plus tard\n${listOf(carried, '⏳')}` : null,
        lost.length > 0 ? `## Perdu\n${listOf(lost, '❌')}` : null,
        '**À faire :** impôts, exportations ou emprunt.',
      ].filter(Boolean).join('\n\n'),
      teaser: 'Les caisses de l\'État sonnent creux…',
      reliability: 'trusted',
      revelation: 'free',
      quietAfterFirst: true,
    };
  },
  // The year opens in a phase that is not an ordinary one (src/shared/climate): the fields will yield more or less than the catalog says.
  'climate-year': ({ year, phase, harvestFactor }) => {
    const words = {
      plentiful: { title: 'Une année généreuse s’annonce', body: 'Le ciel est clément : les champs promettent plus que de coutume. Les greniers se rempliront, mais une récolte trop abondante fait baisser les prix.' },
      poor: { title: 'Une mauvaise année s’annonce', body: 'Le temps est mauvais : les champs donneront moins que de coutume. Les grains seront plus rares et plus chers.' },
      disastrous: { title: 'Une année désastreuse s’annonce', body: 'Hiver rigoureux, puis un **été sans pluie** : les récoltes seront très en deçà de ce que la ville mange. Prévoyez des greniers, et attendez-vous à la cherté du grain.\n\n💧 Cet été, **les mares seront à sec**. Seules les maisons servies par « **${getBuildingDefinition(FIRST_TANK).displayName}** » auront à boire.' },
    }[phase];
    if (!words) throw new Error(`[news] "${phase}" is not a phase of the climate that is announced`);
    const share = Math.round(harvestFactor * 100);
    return {
      sourceId: 'city',
      categoryId: phase === 'plentiful' ? 'city_life' : 'alert',
      title: words.title,
      body: `${words.body} (Année ${year + 1} : les récoltes de blé seront à environ ${share} % de l'ordinaire.)`,
      teaser: words.title,
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // A partner city offers the city a gift when it has no money left (BenefactorGiftCatalog.js). The dépêche's button accepts it, its choice refuses it (no consequence yet).
  'benefactor-gift': ({ cityName, amount }) => {
    if (!cityName || !Number.isFinite(amount)) throw new Error(`[news] the gift needs the benefactor city's name and the amount, got ${cityName} and ${amount}`);
    const sum = amount.toLocaleString('fr-FR');
    return {
      sourceId: 'city',
      categoryId: 'partner_news',
      sound: 'coins',
      title: `${cityName} vous offre un don`,
      body: `Curieuse, ${cityName} aimerait vous voir évoluer et sait que vous le lui revaudrez : elle vous donne donc ${sum} € pour vous aider à démarrer.`,
      teaser: `${cityName} tend la main…`,
      action: { kind: 'acceptGift', cityName, amount },
      choices: [{ label: 'Refuser', action: { kind: 'refuseGift' }, page: { body: `Vous remerciez ${cityName} et déclinez son offre. Elle n'en tiendra pas rigueur.` } }],
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // A partner city decrees an embargo on us (PartnerPolicy): to answer an embargo of ours, or of its own initiative. `flow` is ours (`export`: it stops buying our good, `import`: it stops selling us its own).
  'trade-partner-embargo': ({ cityName, goodName, flow, months, reason }) => {
    if (!cityName || !goodName || !TRADE_FLOW_WORDING[flow] || !Number.isFinite(months)) throw new Error(`[news] a partner embargo needs the city, the good, the flow and its length, got ${cityName}, ${goodName}, ${flow}, ${months}`);
    if (!['retaliation', 'spontaneous'].includes(reason)) throw new Error(`[news] "${reason}" is not a reason of a partner embargo`);
    const why = reason === 'retaliation'
      ? `C'est la **réponse** à l'embargo que vous avez décrété : ${cityName} ne laisse pas passer.`
      : `Ses marchands jugent la relation **dégradée** : un climat tendu, des **droits de douane** trop hauts ou vos propres **embargos** pèsent sur la décision.`;
    return {
      sourceId: 'city',
      categoryId: 'partner_news',
      title: `${cityName} décrète un embargo`,
      body: [
        `**${cityName}** a décrété un embargo sur **${goodName}** (${TRADE_FLOW_WORDING[flow]}) pour **${months} mois**.`,
        `## Pourquoi ?\n${why}`,
        '## Que faire ?\n- 🤝 **lever vos propres embargos** sur cette ville\n- 🎁 **faire un don** pour apaiser la relation\n- ⏳ **attendre** : l\'embargo se lève à son terme',
      ].join('\n\n'),
      teaser: `${cityName} ferme sa porte à ${goodName}…`,
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // A partner city cuts the relation (its `embargoReaction` is to break, and the relation fell under its threshold): no more exchange until a mission renews it.
  'trade-relation-broken': ({ cityName }) => {
    if (!cityName) throw new Error('[news] a broken relation needs the partner\'s name');
    const { cooldownMonths, cost } = DIPLOMATIC_GESTURES.renewal;
    return {
      sourceId: 'city',
      categoryId: 'partner_news',
      title: `${cityName} rompt la relation`,
      body: [
        `**${cityName}** met fin à toutes ses relations commerciales avec vous : **plus aucun échange** tant que la relation n'est pas renouée.`,
        `## Que faire ?\nAttendez **${cooldownMonths} mois**, puis envoyez une **mission de renouement** (**${cost.toLocaleString('fr-FR')} €**) depuis la fiche de la ville.\n> administrator > commerce`,
      ].join('\n\n'),
      teaser: `${cityName} tourne le dos…`,
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // The city's credit rating, with what moved it (SovereignRatingPolicy.js): the price and the length of what it can borrow.
  'credit-rating': ({ grade, criteria }) => {
    if (!grade || !criteria) throw new Error('[news] the credit rating needs its grade and its criteria');
    const reasons = ratingReasonsOf({ criteria }).map(({ text, up }) => `- ${up ? '✅' : '⚠️'} ${text}`);
    return {
      sourceId: 'city',
      categoryId: 'city_life',
      title: `Note de la ville : ${grade}`,
      body: [
        grade === 'D' ? 'La ville est en **défaut** : **plus personne ne lui prête**.' : `La ville est notée **${grade}** : la note fixe le **taux** et la **durée** de ses prêts.`,
        reasons.length ? `## Ce qui la fait\n${reasons.join('\n')}` : RATING_UNMOVED,
      ].join('\n\n'),
      teaser: 'Les prêteurs ont fait leurs comptes…',
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // The bank's capital is thin against its loans: warned, then its lending frozen by the supervisor (LoanRatePolicy.capitalStatusOf), before it is insolvent.
  'bank-capital': ({ bankType, status, ratio }) => {
    const bank = getBuildingDefinition(bankType)?.displayName;
    if (!bank) throw new Error(`[news] the bank (${bankType}) has no catalog name: its capital cannot be announced`);
    if (!['warning', 'frozen'].includes(status)) throw new Error(`[news] "${status}" is not a state of the bank's capital that is announced`);
    const share = `${(ratio * 100).toFixed(1).replace('.', ',')} %`;
    const frozen = status === 'frozen';
    return {
      sourceId: 'city',
      categoryId: 'alert',
      title: frozen ? `${bank} ne peut plus prêter` : `${bank} manque de fonds propres`,
      body: `Les fonds propres de la banque ne représentent plus que ${share} de ses prêts. `
        + (frozen
          ? 'Le superviseur a gelé ses prêts : ni la ville ni les entreprises ne peuvent emprunter, tant qu\'elle n\'est pas recapitalisée ou que ses prêts n\'ont pas diminué. '
          : 'Si cela baisse encore, le superviseur gèlera ses prêts. ')
        + '\n\n## Que faire ?\nLa ville peut la **recapitaliser**.\n> administrator > centralBank',
      teaser: frozen ? 'Le crédit est gelé…' : 'La banque s\'amincit…',
      reliability: 'trusted',
      revelation: 'free',
    };
  },
  // The bank's losses ate its capital: it is insolvent. Once a month while it stays so, the player is told what he can do, from the central bank's section.
  'bank-insolvent': ({ bankType, equity }) => {
    const bank = getBuildingDefinition(bankType)?.displayName;
    if (!bank) throw new Error(`[news] the bank (${bankType}) has no catalog name: the insolvency cannot be announced`);
    const shortfall = Math.ceil(-equity).toLocaleString('fr-FR');
    return {
      sourceId: 'city',
      categoryId: 'alert',
      title: `${bank} est insolvable`,
      body: `Ses pertes dépassent son capital de ${shortfall} € : elle doit plus qu'elle ne possède. Tant que rien n'est décidé, elle continue de fonctionner.\n\n`
        + '## Que faire ?\n- 💰 **la recapitaliser** : la ville apporte ce qui manque\n'
        + '- 🔚 **la liquider** : ses épargnants sont remboursés, la ville garantissant ce que sa caisse ne couvre pas\n'
        + '> administrator > centralBank',
      teaser: 'Les épargnants s\'inquiètent…',
      reliability: 'trusted',
      revelation: 'free',
    };
  },
};

/** What feeds the founders again, said the same way in every dépêche about their hunger. */
function foragersAdvice() {
  return `## Que faire ?\nMettez plus de **${FOUNDER_POSTS[FORAGER_POST].plural.toLowerCase()}**. Ils ne trouvent que la nourriture **sauvage, proche et de saison** ; un marché nourrit aussi les fondateurs.\n${WAY_TO_WORK}`;
}

/**
 * @param {string} milestoneId
 * @param {object} [params]
 */
export function milestoneDraft(milestoneId, params = {}) {
  const draft = MILESTONE_DRAFTS[milestoneId];
  if (!draft) throw new Error(`[news] "${milestoneId}" is not a milestone of NewsDraftCatalog.js: it has no dépêche to announce`);
  return draft(params);
}

/** Catalogue actif — vide jusqu’au prochain design gameplay. */
export const CITY_NEWS_ENTRIES = [];

/** Catalogue actif — vide jusqu’au prochain design gameplay. */
export const CARAVAN_NEWS_ENTRIES = [];
