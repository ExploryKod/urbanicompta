import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { isRoadType } from '../../../../shared/building-catalog/roadQueries.js';
import { harvestMonthOf } from '../../../../shared/building-catalog/openPosts.js';
import { getAnnualSupplyEntry, getConsumerEntries, getPerCapitaDemand, isRoomByStaff } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { BUILDER_POST, FOUNDER_POSTS } from '../../../../shared/population/FounderPostCatalog.js';
import { getSkillDisplay } from '../../../../shared/population/skillCatalog.js';
import { SOCIAL_CATEGORY } from '../../../../shared/population/socialCategoryCatalog.js';
import { MONTHS, MONTHS_PER_YEAR, SEASONS } from '../../../../shared/time/TimeCalendar.js';

/**
 * What the tutorial reads of the city, handed over by the composition root (see TutorialFactsPort.js). `calendar` is the game's clock read as the
 * player knows it: the turn, its season and month, and whether the annual harvest is on (the catalog's harvest schedule, matched by the root).
 * @typedef {{
 *   buildings: Array<{ type: string, pop: number, workers: number, workerNeed: number, understaffed: boolean, supplied: string[], fed: boolean, sold: boolean, level: number }>,
 *   sites?: Array<{ type: string, hasBuilders: boolean }>,
 *   founders?: Record<string, number>,
 *   calendar?: { turn: number, season: string, month: string, harvesting: boolean, monthsToHarvest: number | null },
 *   readNews?: string[],
 * }} TutorialFacts
 * `sites`: the buildings ordered and not standing yet, and whether anybody can be sent to build each; `founders`: how many founders are at each of their posts.
 *
 * A condition is one entry `{ <kind>: <argument> }`; the kinds are the keys of CONDITION_KINDS. A step is done when all its conditions hold.
 * `{ all: [...] }` and `{ any: [...] }` combine conditions (they nest).
 * @typedef {Record<string, unknown>} TutorialCondition
 *
 * `delay`: turns to wait, after the player reaches the step, before its dépêche is given (required, 0 = at once).
 * `counter`: `{ label, items: [{ type, atLeast, highlight }] }`, the progress the screen shows while the player is on the step ("2/3"): each item counts the buildings of its
 * type up to `atLeast` (a number, or `'foodCovered'`: the fields it takes to feed every house). `highlight` (a button or a list, null for none): the way to what the item asks. The buttons of
 * the first item still to be ordered pulse together, seen or not (the toggle of a folded row and the paging arrow are added by the screen); `tool:<building id>` is a building's button,
 * `post:<founders' post>` the grip of a post in the Travail screen. Once all is ordered, `counterOf` says what to do next: find builders, or let the time run.
 * `unlocks`: construction buttons (building ids) that work from the moment the step's dépêche has been written (so only on a step that has one). Only the
 * tutorial's start tools work before; every other construction button is greyed out until a dépêche unlocks it.
 * @typedef {{ id: string, done: TutorialCondition[], unlocks?: string[], delay: number, news: null | { title: string, body: string, teaser: string, blocking: boolean, action?: { kind: 'buildTool', toolId: string } } }} TutorialStep
 *
 * A dispatch is a dépêche outside the sequence of steps: it comes when its moment comes, whichever step the player is on. Its moment is on when its `when` conditions all hold, none of its
 * `unless` does, and — if it names a `step` — the player has reached that step (is on it or past it). At least one of `when` / `step` is required. `delay`: turns the moment must last
 * before it comes (required, 0 = at once). Announced once (Intelligence's once-only rule).
 * `unlocks`: construction buttons (building ids) that work from the moment the dépêche has been written.
 * @typedef {{ id: string, when?: TutorialCondition[], unless?: TutorialCondition[], step?: string, delay: number, unlocks?: string[], news: { title: string, body: string, teaser: string, blocking: boolean, action?: { kind: 'buildTool', toolId: string }, illustrations?: string[], image?: { src: string, alt: string }, choices?: Array<{ label: string, page: object }>, next?: object } }} TutorialDispatch
 */

function requireBuildingId(kind, argument) {
  if (typeof argument !== 'string' || !getBuildingDefinition(argument)) {
    throw new Error(`[tutorial] the condition "${kind}" names "${String(argument)}", which is not a building of the catalog`);
  }
}

/**
 * The argument of a counting condition: a building id (at least one) or `{ type, atLeast }`.
 * @returns {{ type: string, atLeast: number }}
 */
function countedBuilding(kind, argument) {
  if (typeof argument === 'string') return { type: argument, atLeast: 1 };
  if (argument && typeof argument.type === 'string' && Number.isInteger(argument.atLeast) && argument.atLeast >= 1) {
    return { type: argument.type, atLeast: argument.atLeast };
  }
  throw new Error(`[tutorial] the condition "${kind}" takes a building id or { type, atLeast }, got ${JSON.stringify(argument)}`);
}

/** @param {string} kind @param {unknown} post a founders' post of their own (FounderPostCatalog.js) */
function requireFounderPost(kind, post) {
  if (!Object.hasOwn(FOUNDER_POSTS, String(post))) throw new Error(`[tutorial] "${kind}" names "${String(post)}", which is not a founders' post (${Object.keys(FOUNDER_POSTS).join(', ')})`);
}

/** How many founders hold a post. @param {TutorialFacts} facts @param {string} post */
function foundersAtPost(facts, post) {
  const count = facts.founders?.[post];
  if (!Number.isInteger(count)) throw new Error(`[tutorial] the facts say nothing of how many founders are at "${post}"`);
  return count;
}

function validateCounted(kind) {
  return (argument) => requireBuildingId(kind, countedBuilding(kind, argument).type);
}

const ofType = (facts, type) => facts.buildings.filter((building) => building.type === type);
const roadsOf = (facts) => facts.buildings.filter((building) => isRoadType(building.type));
/** A building whose room its workers open one by one (the granary) is staffed from the first of them: it stores and sells. */
const isStaffed = (building) => building.workerNeed > 0 && building.workers >= (isRoomByStaff(building.type) ? 1 : building.workerNeed);

/**
 * What a house of that type eats over a year when it is full, in units of the catalog: its first tier's population (houses start there) times a
 * citizen's monthly need, over the year. 0 for a building that is not a house.
 */
function annualFoodNeedOfHouse(type) {
  const group = getBuildingDefinition(type)?.residentialGroup;
  if (!group) return 0;
  const tier = SOCIAL_CATEGORY[group]?.tiers?.[1];
  if (!tier) throw new Error(`[tutorial] the house "${type}" belongs to the group "${group}", which has no first tier in the social categories`);
  const perCitizen = getPerCapitaDemand(type);
  if (perCitizen <= 0) throw new Error(`[tutorial] the house "${type}" declares no food need in the catalog`);
  return tier.maxPopulation * perCitizen * MONTHS_PER_YEAR;
}

/** What a field of that type harvests in a year, from the catalog; 0 for a building that is not one. */
const annualFoodYieldOfField = (type) => getAnnualSupplyEntry(type)?.amount ?? 0;

/** How many fields of that type it takes to feed every house that stands, the other fields counted: once they stand, `foodCovered: 'built'` holds. */
function fieldsNeeded(facts, fieldType) {
  const yearly = annualFoodYieldOfField(fieldType);
  if (yearly <= 0) throw new Error(`[tutorial] "${fieldType}" is not a field that supplies food in the catalog`);
  const { buildings } = factsOf(facts);
  const need = buildings.reduce((sum, { type }) => sum + annualFoodNeedOfHouse(type), 0);
  const others = buildings.reduce((sum, { type }) => sum + (type === fieldType ? 0 : annualFoodYieldOfField(type)), 0);
  return Math.max(1, Math.ceil((need - others) / yearly));
}

function calendarOf(facts) {
  if (!facts.calendar) throw new Error('[tutorial] the facts hold no `calendar`, which a calendar condition needs');
  return facts.calendar;
}

function validateCalendarName(kind, names) {
  return (argument) => {
    if (!names.includes(argument)) throw new Error(`[tutorial] the condition "${kind}" takes one of ${names.join(', ')}, got ${JSON.stringify(argument)}`);
  };
}

/**
 * The only code the tutorial grows by: one entry per kind of condition a step or a dispatch can use. `validate` rejects a bad argument when the catalog
 * is checked; `test` reads the facts.
 */
const CONDITION_KINDS = Object.freeze({
  // At least N buildings of that type stand (N = 1 for a bare id).
  built: Object.freeze({
    validate: validateCounted('built'),
    test: (argument, facts) => {
      const { type, atLeast } = countedBuilding('built', argument);
      return ofType(facts, type).length >= atLeast;
    },
  }),
  // At least N road tiles stand, whichever their variant.
  roadBuilt: Object.freeze({
    validate: (argument) => {
      if (!Number.isInteger(argument) || argument < 1) throw new Error(`[tutorial] the condition "roadBuilt" takes a number of roads (1 or more), got ${JSON.stringify(argument)}`);
    },
    test: (argument, facts) => roadsOf(facts).length >= argument,
  }),
  // At least N founders hold that post of theirs.
  foundersAt: Object.freeze({
    validate: (argument) => {
      requireFounderPost('foundersAt', argument?.post);
      if (!Number.isInteger(argument.atLeast) || argument.atLeast < 1) throw new Error(`[tutorial] the condition "foundersAt" takes { post, atLeast }, got ${JSON.stringify(argument)}`);
    },
    test: ({ post, atLeast }, facts) => foundersAtPost(facts, post) >= atLeast,
  }),
  // At least N houses of that type have residents.
  housed: Object.freeze({
    validate: validateCounted('housed'),
    test: (argument, facts) => {
      const { type, atLeast } = countedBuilding('housed', argument);
      return ofType(facts, type).filter((building) => building.pop > 0).length >= atLeast;
    },
  }),
  // At least N buildings of that type have all the workers they need.
  staffed: Object.freeze({
    validate: validateCounted('staffed'),
    test: (argument, facts) => {
      const { type, atLeast } = countedBuilding('staffed', argument);
      return ofType(facts, type).filter(isStaffed).length >= atLeast;
    },
  }),
  // At least one building of that type has booked a sale of its production (a credit on the "Production vendue" accounts of its income statement). The facts
  // say, per building, whether it has (`sold`).
  sold: Object.freeze({
    validate: (argument) => requireBuildingId('sold', argument),
    test: (argument, facts) => ofType(facts, argument).some((building) => {
      if (typeof building.sold !== 'boolean') throw new Error(`[tutorial] the facts say nothing of whether "${building.type}" has sold its production`);
      return building.sold;
    }),
  }),
  // At least one house of that type was supplied with that good or service (`category`: 'water', ...) in its last consumption: the tank (or the market, ...)
  // reaches it. The facts say, per building, which categories it was supplied with (`supplied`).
  supplied: Object.freeze({
    validate: (argument) => {
      if (typeof argument?.type !== 'string' || typeof argument?.category !== 'string') {
        throw new Error(`[tutorial] the condition "supplied" takes { type, category }, got ${JSON.stringify(argument)}`);
      }
      requireBuildingId('supplied', argument.type);
      if (!getConsumerEntries(argument.type).some((entry) => entry.categories.includes(argument.category))) {
        throw new Error(`[tutorial] the condition "supplied" names the category "${argument.category}", which "${argument.type}" does not consume`);
      }
    },
    test: (argument, facts) => ofType(facts, argument.type).some((building) => {
      if (!Array.isArray(building.supplied)) throw new Error(`[tutorial] the facts say nothing of what "${building.type}" was supplied with`);
      return building.supplied.includes(argument.category);
    }),
  }),
  // At least one building of those types shows the no-work sprite: it is in the city's `understaffedBuildingIds` (computeCityEmploymentSummary.js), the
  // list the scene draws the sprite from, handed over in the facts as `understaffed`. A list of building ids, or 'any' for a building of any type.
  noWork: Object.freeze({
    validate: (argument) => {
      if (argument === 'any') return;
      if (!Array.isArray(argument) || argument.length === 0) throw new Error(`[tutorial] the condition "noWork" takes 'any' or a list of building ids, got ${JSON.stringify(argument)}`);
      argument.forEach((type) => requireBuildingId('noWork', type));
    },
    test: (argument, facts) => facts.buildings.some((building) => {
      if (typeof building.understaffed !== 'boolean') throw new Error(`[tutorial] the facts say nothing of whether "${building.type}" is understaffed`);
      return building.understaffed && (argument === 'any' || argument.includes(building.type));
    }),
  }),
  // The fields feed every house placed: their yearly harvest covers what the houses eat when full. 'built' counts every field standing, 'staffed'
  // only those with their workers. The number of fields it takes comes from the catalog (a field's yield, a citizen's need, a house's capacity).
  foodCovered: Object.freeze({
    validate: (argument) => {
      if (argument !== 'built' && argument !== 'staffed') throw new Error(`[tutorial] the condition "foodCovered" takes 'built' or 'staffed', got ${JSON.stringify(argument)}`);
    },
    test: (argument, facts) => {
      const need = facts.buildings.reduce((sum, building) => sum + annualFoodNeedOfHouse(building.type), 0);
      const fields = argument === 'staffed' ? facts.buildings.filter(isStaffed) : facts.buildings;
      const harvest = fields.reduce((sum, building) => sum + annualFoodYieldOfField(building.type), 0);
      return need > 0 && harvest >= need;
    },
  }),
  // The game's turn has reached N (the tutorial starts at turn 0).
  turnAtLeast: Object.freeze({
    validate: (argument) => {
      if (!Number.isInteger(argument) || argument < 0) throw new Error(`[tutorial] the condition "turnAtLeast" takes a turn (0 or more), got ${JSON.stringify(argument)}`);
    },
    test: (argument, facts) => calendarOf(facts).turn >= argument,
  }),
  // The game is in that season / month (names of the calendar).
  season: Object.freeze({
    validate: validateCalendarName('season', SEASONS),
    test: (argument, facts) => calendarOf(facts).season === argument,
  }),
  month: Object.freeze({
    validate: validateCalendarName('month', MONTHS),
    test: (argument, facts) => calendarOf(facts).month === argument,
  }),
  // The harvest is at most N months away (0 = it is on now): the time left to have the fields grown.
  harvestWithin: Object.freeze({
    validate: (argument) => {
      if (!Number.isInteger(argument) || argument < 0) throw new Error(`[tutorial] the condition "harvestWithin" takes a number of months (0 or more), got ${JSON.stringify(argument)}`);
    },
    test: (argument, facts) => {
      const months = calendarOf(facts).monthsToHarvest;
      return Number.isInteger(months) && months <= argument;
    },
  }),
  // The annual harvest is on: the harvest month of the tutorial's field.
  harvest: Object.freeze({
    validate: (argument) => {
      if (argument !== true) throw new Error('[tutorial] the condition "harvest" takes `true`');
    },
    test: (_argument, facts) => calendarOf(facts).harvesting === true,
  }),
  // At least one house of that type has been fed: its diet drew food in its last consumption (the market serves it). The facts say it per building (`fed`).
  fed: Object.freeze({
    validate: (argument) => requireBuildingId('fed', argument),
    test: (argument, facts) => ofType(facts, argument).some((building) => {
      if (typeof building.fed !== 'boolean') throw new Error(`[tutorial] the facts say nothing of whether "${building.type}" has been fed`);
      return building.fed;
    }),
  }),
  // At least one house of that type has reached that level (its stored `level`: 0 for a tent, 1 for a new house, more as it evolves); with `every: true`, every house of that
  // type has (and at least one stands).
  leveled: Object.freeze({
    validate: (argument) => {
      if (typeof argument?.type !== 'string' || !Number.isInteger(argument.level) || argument.level < 1 || (argument.every !== undefined && typeof argument.every !== 'boolean')) {
        throw new Error(`[tutorial] the condition "leveled" takes { type, level, every? } (a building id, a level of 1 or more, \`every\` true or false), got ${JSON.stringify(argument)}`);
      }
      requireBuildingId('leveled', argument.type);
    },
    test: (argument, facts) => {
      const reached = (building) => {
        if (typeof building.level !== 'number') throw new Error(`[tutorial] the facts say nothing of the level of "${building.type}"`);
        return building.level >= argument.level;
      };
      const houses = ofType(facts, argument.type);
      return argument.every === true ? houses.length > 0 && houses.every(reached) : houses.some(reached);
    },
  }),
  // That dépêche of the tutorial (a step's or a dispatch's id) has been got past by the player (closed, or left by its button). The service hands the ids it
  // knows to be read in the facts (`readNews`).
  newsRead: Object.freeze({
    validate: (argument) => {
      if (typeof argument !== 'string' || argument === '') throw new Error(`[tutorial] the condition "newsRead" takes the id of a dépêche, got ${JSON.stringify(argument)}`);
    },
    test: (argument, facts) => {
      if (!Array.isArray(facts.readNews)) throw new Error('[tutorial] the facts hold no `readNews`, which a "newsRead" condition needs');
      return facts.readNews.includes(argument);
    },
  }),
  // Conditions made of conditions: `all` holds when every one of its list holds, `any` when at least one does. They nest, so a moment can say
  // "(this OR that) AND the other" and `unless` can name a combination, not only single facts.
  all: Object.freeze({
    validate: (argument, ownerId) => validateConditionList('all', ownerId, argument),
    test: (argument, facts, ownerId) => argument.every((condition) => allHold(ownerId, [condition], facts)),
  }),
  any: Object.freeze({
    validate: (argument, ownerId) => validateConditionList('any', ownerId, argument),
    test: (argument, facts, ownerId) => argument.some((condition) => allHold(ownerId, [condition], facts)),
  }),
});

/**
 * The ids of the dépêches a list of conditions asks to be read (`newsRead`, also inside `all` / `any`).
 * @param {ReadonlyArray<TutorialCondition>} [conditions]
 * @returns {string[]}
 */
export function newsReadIdsIn(conditions = []) {
  return conditions.flatMap((condition) => {
    const [kind] = Object.keys(condition ?? {});
    if (kind === 'newsRead') return [condition.newsRead];
    if (kind === 'all' || kind === 'any') return newsReadIdsIn(condition[kind]);
    return [];
  });
}

function validateConditionList(kind, ownerId, conditions) {
  if (!Array.isArray(conditions) || conditions.length < 2) {
    throw new Error(`[tutorial] "${ownerId}": the condition "${kind}" takes a list of two conditions or more, got ${JSON.stringify(conditions)}`);
  }
  validateConditions(ownerId, conditions);
}

function conditionOf(ownerId, condition) {
  const kinds = Object.keys(condition ?? {});
  if (kinds.length !== 1) {
    throw new Error(`[tutorial] "${ownerId}": a condition holds exactly one kind, got ${JSON.stringify(condition)}`);
  }
  const kind = kinds[0];
  const definition = CONDITION_KINDS[kind];
  if (!definition) {
    throw new Error(`[tutorial] "${ownerId}": "${kind}" is not a kind of condition (${Object.keys(CONDITION_KINDS).join(', ')})`);
  }
  return { definition, argument: condition[kind] };
}

function validateConditions(ownerId, conditions) {
  for (const condition of conditions) {
    const { definition, argument } = conditionOf(ownerId, condition);
    definition.validate(argument, ownerId);
  }
}

/** `delay` is required (0 = at once): a whole number of turns, 0 or more. */
function validateDelay(ownerId, delay) {
  if (!Number.isInteger(delay) || delay < 0) {
    throw new Error(`[tutorial] "${ownerId}": \`delay\` is a whole number of turns (0 or more), got ${JSON.stringify(delay)}`);
  }
}

function factsOf(facts) {
  if (!Array.isArray(facts?.buildings)) {
    throw new Error('[tutorial] the facts hold no `buildings` list');
  }
  return facts;
}

/** Whether every condition holds (an empty list holds). */
function allHold(ownerId, conditions, facts) {
  return conditions.every((condition) => {
    const { definition, argument } = conditionOf(ownerId, condition);
    return definition.test(argument, factsOf(facts), ownerId);
  });
}

const TOKEN = /\{([a-z]+):([^}]+)\}/g;

/** `{harvest:<field id>}`: the month that field is harvested in, without the capital of the calendar's name. */
function harvestWhen(fieldType) {
  const month = harvestMonthOf(fieldType);
  if (month === null) throw new Error(`[tutorial] "{harvest:${fieldType}}": the catalog gives it no harvest`);
  return MONTHS[month].toLowerCase();
}

/**
 * The words the catalog decides, put into a text: `{building:<id>}` is that building's name, `{skill:<id>}` that skill's label, `{skillicon:<id>}` its
 * emoji, `{harvest:<field id>}` the month that field is harvested in, `{fields:<field id>}` how many of them it takes to feed every house of the city.
 * An id the catalogs do not know throws: no stand-in word.
 * @param {string} text
 * @param {TutorialFacts} [facts] the city, needed by a text that holds `{fields:…}` (it throws without)
 * @returns {string}
 */
export function resolveTutorialText(text, facts) {
  const resolved = text.replace(TOKEN, (_whole, kind, id) => {
    if (kind === 'fields') return String(fieldsNeeded(facts, id));
    if (kind === 'harvest') return harvestWhen(id);
    if (kind === 'skillicon') {
      const emoji = getSkillDisplay(id).emoji;
      if (emoji === '…') throw new Error(`[tutorial] "{skillicon:${id}}" is not a skill of the skill catalog`);
      return emoji;
    }
    if (kind === 'building') {
      const name = getBuildingDefinition(id)?.displayName;
      if (!name) throw new Error(`[tutorial] "{building:${id}}" is not a building of the catalog with a displayName`);
      return name;
    }
    if (kind === 'skill') {
      const label = getSkillDisplay(id).label;
      // The skill vocabulary answers "…" for a skill it does not know.
      if (label === '…') throw new Error(`[tutorial] "{skill:${id}}" is not a skill of the skill catalog`);
      return label;
    }
    throw new Error(`[tutorial] "{${kind}:${id}}": "${kind}" is not a kind of token (building, skill, skillicon, harvest, fields)`);
  });
  if (/[{}]/.test(resolved)) {
    throw new Error(`[tutorial] the text keeps a brace after its tokens were resolved: ${text}`);
  }
  return resolved;
}

/**
 * Checks the whole script once, when the game's contexts are built, so a mistake in the catalog shows at boot and names its step.
 * @param {ReadonlyArray<TutorialStep>} steps
 */
export function validateTutorialSteps(steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error('[tutorial] the catalog holds no step');
  }
  const seen = new Set();
  for (const step of steps) {
    if (typeof step?.id !== 'string' || step.id === '') throw new Error('[tutorial] a step has no id');
    if (seen.has(step.id)) throw new Error(`[tutorial] the step id "${step.id}" is used twice`);
    seen.add(step.id);
    if (!Array.isArray(step.done) || step.done.length === 0) {
      throw new Error(`[tutorial] step "${step.id}" has no condition to be done`);
    }
    validateConditions(step.id, step.done);
    validateDelay(step.id, step.delay);
    validateCounter(step.id, step.counter);
    // `news: null` is a step that only waits (the game already guides that moment); it must be said, not left out.
    if (step.news === undefined) throw new Error(`[tutorial] step "${step.id}" has no \`news\` (null for a step that says nothing)`);
    if (step.news === null) {
      // A button is unlocked by a dépêche being written: a step that says nothing cannot unlock one.
      if (step.unlocks !== undefined) throw new Error(`[tutorial] step "${step.id}" says nothing (\`news: null\`), so it cannot \`unlocks\` a building`);
      continue;
    }
    if (step.unlocks !== undefined) validateUnlocks(step.id, step.unlocks);
    validateNews(step.id, step.news);
  }
}

/** `unlocks` (a step's or a dispatch's): the construction buttons that work once its dépêche has been written, a list of building ids. */
function validateUnlocks(ownerId, unlocks) {
  if (!Array.isArray(unlocks) || unlocks.length === 0) throw new Error(`[tutorial] "${ownerId}": \`unlocks\` is a list of building ids`);
  unlocks.forEach((type) => requireBuildingId('unlocks', type));
}

/**
 * The construction buttons that work before any dépêche has unlocked another (the first steps of the game: the mayor's house).
 * @param {ReadonlyArray<string>} startTools
 */
export function validateTutorialStartTools(startTools) {
  if (!Array.isArray(startTools) || startTools.length === 0) throw new Error('[tutorial] the start tools are a list of building ids (the mayor\'s house)');
  startTools.forEach((type) => requireBuildingId('start tools', type));
}

/** An empty city: the texts of the dépêches are checked at boot, before there is one to read. */
const NO_CITY = Object.freeze({ buildings: Object.freeze([]) });

/** A dépêche's words, action and illustrations. */
function validateNews(ownerId, news) {
  for (const field of ['title', 'teaser']) {
    if (typeof news[field] !== 'string' || news[field] === '') {
      throw new Error(`[tutorial] "${ownerId}": its news has no ${field}`);
    }
    resolveTutorialText(news[field]);
  }
  validatePage(ownerId, news);
  // A blocking dépêche cannot be closed: the only way out is its button, so it must have one.
  if (typeof news.blocking !== 'boolean') throw new Error(`[tutorial] "${ownerId}": \`blocking\` is \`true\` or \`false\`, said on every dépêche, got ${JSON.stringify(news.blocking)}`);
  if (news.blocking && !news.action) throw new Error(`[tutorial] "${ownerId}": a blocking dépêche needs an \`action\` (its only way out)`);
}

/**
 * A page of a dépêche (the dépêche itself is its first page): its text, and what it offers — an action, a picture, `choices` (buttons, each with a
 * sentence of the catalog and the page it opens) and `next` (the page "Lire la suite" opens).
 */
function validatePage(ownerId, page) {
  if (typeof page.body !== 'string' || page.body === '') throw new Error(`[tutorial] "${ownerId}": a page of its news has no body`);
  resolveTutorialText(page.body, NO_CITY);
  if (page.choices !== undefined) {
    if (!Array.isArray(page.choices) || page.choices.length === 0) throw new Error(`[tutorial] "${ownerId}": \`choices\` is a list of { label, page }`);
    for (const choice of page.choices) {
      if (typeof choice?.label !== 'string' || choice.label === '' || !choice.page) {
        throw new Error(`[tutorial] "${ownerId}": a choice is { label, page }, got ${JSON.stringify(choice)}`);
      }
      resolveTutorialText(choice.label);
      validatePage(ownerId, choice.page);
    }
  }
  if (page.next !== undefined) validatePage(ownerId, page.next);
  validatePageContent(ownerId, page);
}

function validatePageContent(ownerId, news) {
  if (news.action) {
    if (news.action.kind !== 'buildTool') {
      throw new Error(`[tutorial] "${ownerId}": "${news.action.kind}" is not a kind of action (buildTool)`);
    }
    requireBuildingId('buildTool', news.action.toolId);
  }
  if (news.illustrations !== undefined) {
    if (!Array.isArray(news.illustrations) || news.illustrations.length === 0) {
      throw new Error(`[tutorial] "${ownerId}": \`illustrations\` is a list of building ids or { src, label }`);
    }
    for (const entry of news.illustrations) {
      if (typeof entry === 'string') {
        requireBuildingId('illustrations', entry);
      } else if (typeof entry?.src !== 'string' || !entry.src.startsWith('/') || typeof entry.label !== 'string' || entry.label === '') {
        throw new Error(`[tutorial] "${ownerId}": an illustration is a building id or { src: '/path/in/public.svg', label: '…' }, got ${JSON.stringify(entry)}`);
      }
    }
  }
  if (news.legend !== undefined) {
    if (!Array.isArray(news.legend) || news.legend.length === 0) throw new Error(`[tutorial] "${ownerId}": \`legend\` is a list of { icon, word }`);
    for (const entry of news.legend) {
      if (typeof entry?.icon !== 'string' || entry.icon === '' || typeof entry.word !== 'string' || entry.word === '') {
        throw new Error(`[tutorial] "${ownerId}": a legend entry is { icon, word }, got ${JSON.stringify(entry)}`);
      }
      resolveTutorialText(entry.word);
    }
  }
  if (news.image !== undefined) {
    if (typeof news.image?.src !== 'string' || !news.image.src.startsWith('/') || typeof news.image.alt !== 'string' || news.image.alt === '') {
      throw new Error(`[tutorial] "${ownerId}": \`image\` is { src: '/path/in/public.png', alt: '…', caption?: '…' }, got ${JSON.stringify(news.image)}`);
    }
    if (news.image.caption !== undefined) {
      if (typeof news.image.caption !== 'string' || news.image.caption === '') throw new Error(`[tutorial] "${ownerId}": the \`caption\` of its image is a text`);
      resolveTutorialText(news.image.caption);
    }
  }
}

/** What decides when a dispatch is on: `when` / `unless` conditions, the `step` reached, and the `delay`. At least one of `when` / `step`. */
function validateMoment(ownerId, moment, steps) {
  if (moment.when === undefined && moment.step === undefined) throw new Error(`[tutorial] "${ownerId}" has no \`when\` and no \`step\` to trigger it`);
  if (moment.when !== undefined) {
    if (!Array.isArray(moment.when) || moment.when.length === 0) throw new Error(`[tutorial] "${ownerId}": \`when\` is a list of conditions`);
    validateConditions(ownerId, moment.when);
  }
  if (moment.step !== undefined && !steps.some((step) => step.id === moment.step)) {
    throw new Error(`[tutorial] "${ownerId}" names the step "${String(moment.step)}", which is not in the script`);
  }
  if (moment.unless !== undefined) {
    if (!Array.isArray(moment.unless)) throw new Error(`[tutorial] "${ownerId}": \`unless\` is a list of conditions`);
    validateConditions(ownerId, moment.unless);
  }
  validateDelay(ownerId, moment.delay);
}

/**
 * Checks the dispatches (dépêches outside the sequence of steps): ids, trigger, and the dépêche itself.
 * @param {ReadonlyArray<TutorialDispatch>} dispatches
 * @param {ReadonlyArray<TutorialStep>} steps
 */
export function validateTutorialDispatches(dispatches, steps) {
  if (!Array.isArray(dispatches)) throw new Error('[tutorial] the dispatches are not a list');
  const seen = new Set();
  for (const dispatch of dispatches) {
    if (typeof dispatch?.id !== 'string' || dispatch.id === '') throw new Error('[tutorial] a dispatch has no id');
    if (seen.has(dispatch.id) || steps.some((step) => step.id === dispatch.id)) throw new Error(`[tutorial] the id "${dispatch.id}" is used twice (steps and dispatches share the once-only ids)`);
    seen.add(dispatch.id);
    validateMoment(dispatch.id, dispatch, steps);
    if (dispatch.unlocks !== undefined) validateUnlocks(dispatch.id, dispatch.unlocks);
    if (!dispatch.news) throw new Error(`[tutorial] dispatch "${dispatch.id}" has no \`news\``);
    validateNews(dispatch.id, dispatch.news);
  }
}

const HIGHLIGHT_TARGETS = Object.freeze(['constructionMode', 'leaveConstructionMode', 'construction', 'road', 'artisans', 'merchants', 'scholars', 'administrator', 'work', 'foundersTab']);
/** An objective may also point at a building's button in the build bar (`tool:House-Red`), or at a founders' post in the Travail screen (`post:founder-builder`). */
const TOOL_TARGET_PREFIX = 'tool:';
const POST_TARGET_PREFIX = 'post:';

/** The way to the founders who build: the administrator panel, its Travail screen, the founders' tab, then the grip of the builders' post. */
export const WAY_TO_BUILDERS = Object.freeze(['administrator', 'work', 'foundersTab', `${POST_TARGET_PREFIX}${BUILDER_POST}`]);
/** All is ordered: the time must run for the sites to go on, so the construction mode, which stops it, is to be left. */
const WAY_TO_LET_TIME_RUN = Object.freeze(['leaveConstructionMode']);

/**
 * @param {TutorialStep} step
 * @param {TutorialFacts} facts
 * @returns {boolean}
 */
export function isTutorialStepDone(step, facts) {
  return allHold(step.id, step.done, facts);
}

/**
 * The step the player is on: the first one not done, in the catalog's order. Null once the whole script is done. Progress is derived from the
 * facts each time, never stored.
 * @param {ReadonlyArray<TutorialStep>} steps
 * @param {TutorialFacts} facts
 * @returns {TutorialStep | null}
 */
export function currentTutorialStep(steps, facts) {
  return steps.find((step) => !isTutorialStepDone(step, facts)) ?? null;
}

/** A counter item's target: a whole number, or `'foodCovered'`, the fields of its type it takes to feed every house of the city. */
function counterTargetOf({ type, atLeast }, facts) {
  return atLeast === 'foodCovered' ? fieldsNeeded(facts, type) : atLeast;
}

function validateCounter(ownerId, counter) {
  if (counter === undefined) return;
  if (typeof counter.label !== 'string' || counter.label === '') throw new Error(`[tutorial] "${ownerId}": its counter has no label`);
  resolveTutorialText(counter.label);
  // `after` is said on every counter: null shows it at once (the shape of what it names is checked by AdvanceTutorial, which knows the dépêches).
  if (counter.after === undefined) throw new Error(`[tutorial] "${ownerId}": its counter has no \`after\` (null to show at once)`);
  if (!Array.isArray(counter.items) || counter.items.length === 0) throw new Error(`[tutorial] "${ownerId}": its counter \`items\` is a list of { type, atLeast }`);
  for (const item of counter.items) {
    // `{ roads: true }` counts the road tiles, whichever their variant, `{ post }` the founders at a post of theirs, otherwise the buildings of one type.
    if (item?.post !== undefined) requireFounderPost(`${ownerId}: counter`, item.post);
    else if (item?.roads !== true) requireBuildingId('counter', item?.type);
    if (item.atLeast === 'foodCovered') fieldsNeeded(NO_CITY, item.type);
    else if (!Number.isInteger(item.atLeast) || item.atLeast < 1) throw new Error(`[tutorial] "${ownerId}": a counter target is a whole number of 1 or more, or 'foodCovered', got ${JSON.stringify(item.atLeast)}`);
    validateCounterHighlight(ownerId, item.highlight);
  }
}

/** The way to what an item of a counter asks: said on every item, null for none. */
function validateCounterHighlight(ownerId, highlight) {
  if (highlight === null) return;
  const targets = Array.isArray(highlight) ? highlight : [highlight];
  const startsWith = (prefix) => (target) => typeof target === 'string' && target.startsWith(prefix);
  const [isTool, isPost] = [TOOL_TARGET_PREFIX, POST_TARGET_PREFIX].map(startsWith);
  if (targets.length === 0 || !targets.every((target) => HIGHLIGHT_TARGETS.includes(target) || isTool(target) || isPost(target))) {
    throw new Error(`[tutorial] "${ownerId}": the \`highlight\` of a counter item is null, or one of ${HIGHLIGHT_TARGETS.join(', ')}, "${TOOL_TARGET_PREFIX}<building id>" or "${POST_TARGET_PREFIX}<founders' post>" (or a list of them), got ${JSON.stringify(highlight)}`);
  }
  for (const target of targets.filter(isTool)) requireBuildingId('counter highlight', target.slice(TOOL_TARGET_PREFIX.length));
  for (const target of targets.filter(isPost)) requireFounderPost('counter highlight', target.slice(POST_TARGET_PREFIX.length));
}

/** The sites that build that type now. @param {TutorialFacts} facts @param {string} type */
function sitesOf(facts, type) {
  if (!Array.isArray(facts.sites)) throw new Error('[tutorial] the facts hold no `sites`, which the counter of a building needs');
  return facts.sites.filter((site) => site.type === type);
}

/** What stands for an item of a counter: the founders at a post, the road tiles, or the buildings of a type. */
function standingFor(item, facts) {
  if (item.post !== undefined) return foundersAtPost(facts, item.post);
  return (item.roads === true ? roadsOf(facts) : ofType(facts, item.type)).length;
}

/**
 * What the player has done towards the step's objective, for the counter the screen shows ("2/3"): each item counts the buildings of its type up to
 * its target. Null for a step with no counter.
 * `underway`: what is ordered and being built, not counted in `have`; `waitsForBuilders`: nobody can be sent to one of those sites.
 * `highlight`: the way to what is left to do. First what is not ordered yet, item after item; then the builders, if a site has none; then leaving the construction mode, which stops the time.
 * Null once the counter is full.
 * @param {TutorialStep} step
 * @param {TutorialFacts} facts
 * @returns {{ label: string, have: number, target: number, underway: number, waitsForBuilders: boolean, highlight: string | ReadonlyArray<string> | null } | null}
 */
export function counterOf(step, facts) {
  if (!step.counter) return null;
  const city = factsOf(facts);
  const items = step.counter.items.map((item) => {
    const target = counterTargetOf(item, city);
    const have = Math.min(standingFor(item, city), target);
    const sites = item.type === undefined ? [] : sitesOf(city, item.type).slice(0, target - have);
    return { target, have, sites, highlight: item.highlight };
  });
  const sum = (valueOf) => items.reduce((total, item) => total + valueOf(item), 0);
  const [have, target, underway] = [sum((item) => item.have), sum((item) => item.target), sum((item) => item.sites.length)];
  const waitsForBuilders = items.some(({ sites }) => sites.some(({ hasBuilders }) => !hasBuilders));
  const toOrder = items.find((item) => item.have + item.sites.length < item.target);
  let highlight = null;
  if (toOrder) highlight = toOrder.highlight;
  else if (waitsForBuilders) highlight = WAY_TO_BUILDERS;
  else if (underway > 0) highlight = WAY_TO_LET_TIME_RUN;
  return { label: resolveTutorialText(step.counter.label), have, target, underway, waitsForBuilders, highlight };
}

/**
 * The dépêche of a step, its words resolved from the catalogs.
 * @param {TutorialStep} step a step with `news`
 * @param {TutorialFacts} facts the city it is written for
 * @returns {{ title: string, body: string, teaser: string, action: { kind: 'buildTool', toolId: string } | null }}
 */
export function tutorialDraftOf(step, facts) {
  if (!step.news) throw new Error(`[tutorial] step "${step.id}" says nothing: it has no dépêche to draft`);
  return {
    title: resolveTutorialText(step.news.title),
    teaser: resolveTutorialText(step.news.teaser),
    blocking: step.news.blocking,
    ...pageDraftOf(step.news, facts),
  };
}

/** A page with its words resolved: `{ body, action, illustrations, image, choices: [{ label, page }], next }` (empty / null when it has none). */
function pageDraftOf(page, facts) {
  return {
    body: resolveTutorialText(page.body, facts),
    action: page.action ?? null,
    illustrations: page.illustrations ?? [],
    // The caption under the picture is a text of the catalog like any other: its tokens are resolved.
    image: page.image ? { ...page.image, ...(page.image.caption ? { caption: resolveTutorialText(page.image.caption) } : {}) } : null,
    legend: page.legend ?? [],
    choices: (page.choices ?? []).map((choice) => ({ label: resolveTutorialText(choice.label), page: pageDraftOf(choice.page, facts) })),
    next: page.next ? pageDraftOf(page.next, facts) : null,
  };
}

/**
 * Whether a dispatch's moment is on: the player has reached its `step` (if it names one), its `when` all hold and none of its `unless` does.
 * @param {{ id: string, when?: TutorialCondition[], unless?: TutorialCondition[], step?: string }} moment
 * @param {TutorialFacts} facts
 * @param {ReadonlyArray<TutorialStep>} steps
 * @returns {boolean}
 */
export function isTutorialMomentOn(moment, facts, steps) {
  if (moment.step !== undefined) {
    const current = currentTutorialStep(steps, facts);
    const reached = current === null || steps.findIndex((step) => step.id === current.id) >= steps.findIndex((step) => step.id === moment.step);
    if (!reached) return false;
  }
  return allHold(moment.id, moment.when ?? [], facts) && !(moment.unless ?? []).some((condition) => allHold(moment.id, [condition], facts));
}
