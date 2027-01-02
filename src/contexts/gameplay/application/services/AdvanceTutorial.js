import {
  counterOf,
  currentTutorialStep,
  isTutorialMomentOn,
  newsReadIdsIn,
  tutorialDraftOf,
  validateTutorialDispatches,
  validateTutorialStartTools,
  validateTutorialSteps,
} from '../../domain/policies/TutorialProgressPolicy.js';

/**
 * Moves the tutorial on: reads the city's facts, gives the instruction of the step the player is on as a dépêche, gives the dispatches whose moment
 * has come, and says what the screen points at. Called after a placement and at the end of a turn. The step is derived from the facts (the once-only
 * announcement of a dépêche belongs to the news), so calling it often is harmless.
 *
 * It remembers one thing, only for the session: since which turn the player is on
 * the current step or a dispatch's moment has lasted (for the `delay` of a step's dépêche and of a dispatch). Nothing is stored.
 *
 * The construction buttons that work are the start tools, plus what the dépêches already written `unlock`. That set is read once (from what Intelligence
 * filed, so a game reopened mid-tutorial has its buttons back) and then grows as a dépêche is written; it is not recomputed at each look.
 */
export class AdvanceTutorial {
  /**
   * @param {object} deps
   * @param {ReadonlyArray<import('../../domain/policies/TutorialProgressPolicy.js').TutorialStep>} deps.steps
   * @param {ReadonlyArray<import('../../domain/policies/TutorialProgressPolicy.js').TutorialDispatch>} deps.dispatches
   * @param {ReadonlyArray<string>} deps.startTools the construction buttons that work before any dépêche has unlocked another
   * @param {() => boolean} deps.isActive whether this game runs the tutorial (the composition root decides; the domain reads no session)
   * @param {import('../ports/TutorialFactsPort.js').TutorialFactsPort} deps.facts
   * @param {import('../ports/TutorialAnnouncerPort.js').TutorialAnnouncerPort} deps.announcer
   * @param {() => number} deps.getGameTime
   */
  constructor({ steps, dispatches, startTools, isActive, facts, announcer, getGameTime }) {
    validateTutorialSteps(steps);
    validateTutorialDispatches(dispatches, steps);
    validateTutorialStartTools(startTools);
    for (const step of steps) {
      if (!step.counter || step.counter.after === null) continue;
      const after = step.counter.after;
      const kinds = Object.keys(after);
      if (kinds.length !== 1 || !['news', 'event'].includes(kinds[0])) {
        throw new Error(`[tutorial] "${step.id}": its counter \`after\` is exactly one of { news } or { event }, got ${JSON.stringify(after)}`);
      }
      if (after.news !== undefined && !dispatches.some((dispatch) => dispatch.id === after.news) && !steps.some((other) => other.id === after.news && other.news)) {
        throw new Error(`[tutorial] "${step.id}": its counter \`after\` names the dépêche "${after.news}", which does not exist`);
      }
      if (after.event !== undefined && (!Array.isArray(after.event) || after.event.length === 0)) {
        throw new Error(`[tutorial] "${step.id}": its counter \`after.event\` is a list of conditions, read like a dispatch's \`when\``);
      }
    }
    // The dépêches some condition asks to be read (`newsRead`): each must be a step with a dépêche, or a dispatch.
    this.newsReadIds = [...new Set([
      ...steps.flatMap((step) => [...newsReadIdsIn(step.done), ...newsReadIdsIn(step.counter?.after?.event)]),
      ...dispatches.flatMap((dispatch) => [...newsReadIdsIn(dispatch.when), ...newsReadIdsIn(dispatch.unless)]),
    ])];
    for (const id of this.newsReadIds) {
      if (!dispatches.some((dispatch) => dispatch.id === id) && !steps.some((step) => step.id === id && step.news)) {
        throw new Error(`[tutorial] a condition \`newsRead\` names "${id}", which is neither a dispatch nor a step with a dépêche`);
      }
    }
    this.steps = steps;
    this.dispatches = dispatches;
    this.startTools = startTools;
    /** @type {Set<string> | null} what the dépêches written so far unlock; null before the first look */
    this.unlocked = null;
    this.isActive = isActive;
    this.facts = facts;
    this.announcer = announcer;
    this.getGameTime = getGameTime;
    /** @type {Map<string, number>} per dispatch whose moment is on: the turn it began */
    this.dispatchesSince = new Map();
    /** @type {{ stepId: string, since: number } | null} the step being waited on and the turn the player reached it */
    this.stepSince = null;
  }

  /**
   * @returns {Promise<{
   *   news: object | null,
   *   allowed: string[] | null,
   *   progress: ReturnType<typeof counterOf>,
   *   justCompleted: ReturnType<typeof counterOf>,
   * }>} `news`: the last dépêche just written (null when not a tutorial game, nothing is due, it was announced before, or the script is over);
   *   `allowed`: the construction buttons that work on the current step (the others are greyed
   *   out), null when nothing is restricted (not a tutorial game, or the script is over);
   *   `progress`: the counter of the current step ("2/3"; null when it has none, or while the player has not yet got past the
   *   step's dépêche); `justCompleted`: the counter of the step the player has just finished
   *   (full), so the screen can show it done before moving to the next
   */
  async execute() {
    if (!this.isActive()) return { news: null, allowed: null, progress: null, justCompleted: null };
    const facts = { ...(await this.facts.read()), readNews: await this.#readNews() };
    const turn = this.getGameTime();
    let news = null;

    const step = currentTutorialStep(this.steps, facts);
    let justCompleted = null;
    if (step?.id !== this.stepSince?.stepId) {
      // The player moved on: the counter of the step they left is shown full for a moment.
      const left = this.stepSince ? this.steps.find((candidate) => candidate.id === this.stepSince.stepId) : null;
      if (left) justCompleted = counterOf(left, facts);
      this.stepSince = step ? { stepId: step.id, since: turn } : null;
    }
    if (step?.news && turn - this.stepSince.since >= step.delay) {
      news = await this.announcer.announce({ stepId: step.id, turn, ...tutorialDraftOf(step, facts) });
      this.#unlock(step);
    }

    for (const dispatch of this.#dispatchesDue(facts, turn)) {
      news = (await this.announcer.announce({ stepId: dispatch.id, turn, ...tutorialDraftOf(dispatch, facts) })) ?? news;
      this.#unlock(dispatch);
    }
    return {
      news,
      allowed: await this.#allowedTools(step),
      progress: await this.#progressOf(step, facts),
      justCompleted,
    };
  }

  /** Of the dépêches a condition of the script asks about (`newsRead`), the ones the player has got past. Only those are looked up, not every dépêche. */
  async #readNews() {
    const read = [];
    for (const id of this.newsReadIds) {
      if (await this.announcer.wasRead(id)) read.push(id);
    }
    return read;
  }

  /** The step's counter, once its explanation has been got past (a step with no dépêche shows it at once); null before, and for a step with no counter. */
  async #progressOf(step, facts) {
    if (!step?.counter) return null;
    if (step.news && !(await this.announcer.wasRead(step.id))) return null;
    if (!(await this.#counterAfterHolds(step, facts))) return null;
    return counterOf(step, facts);
  }

  /** The counter's `after`, when it has one: a dépêche closed (`news`), or an event whose conditions hold (`event`). */
  async #counterAfterHolds(step, facts) {
    const after = step.counter.after;
    if (after === null) return true;
    if (after.news !== undefined) return this.announcer.wasRead(after.news);
    return isTutorialMomentOn({ id: `counter:${step.id}`, when: after.event }, facts, this.steps);
  }

  /** The start tools plus what the dépêches written so far unlock; null once the script is over (nothing is restricted any more). */
  async #allowedTools(step) {
    if (step === null) return null;
    this.unlocked ??= await this.#readUnlocked();
    return [...this.startTools, ...this.unlocked];
  }

  /** What every dépêche already filed (by a step or a dispatch) unlocks: read once, when the set is first needed. */
  async #readUnlocked() {
    const unlocked = new Set();
    for (const source of [...this.steps.filter((step) => step.news), ...this.dispatches]) {
      if (source.unlocks && (await this.announcer.wasAnnounced(source.id))) source.unlocks.forEach((type) => unlocked.add(type));
    }
    return unlocked;
  }

  /** A dépêche has been written: its buttons work from now on (before the set is first read, the filed dépêche is read with the others). */
  #unlock(source) {
    source.unlocks?.forEach((type) => this.unlocked?.add(type));
  }

  /** The dispatches whose moment has lasted their `delay` turns (0 = at once). The announcer's once-only rule keeps one from being written twice. */
  #dispatchesDue(facts, turn) {
    const due = [];
    for (const dispatch of this.dispatches) {
      if (!isTutorialMomentOn(dispatch, facts, this.steps)) {
        this.dispatchesSince.delete(dispatch.id);
        continue;
      }
      if (!this.dispatchesSince.has(dispatch.id)) this.dispatchesSince.set(dispatch.id, turn);
      if (turn - this.dispatchesSince.get(dispatch.id) >= dispatch.delay) due.push(dispatch);
    }
    return due;
  }
}
