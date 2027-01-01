/**
 * Sharing the treasure (docs/gameplay/FIRST_STAGES.md): gathering is free work, that sells nothing. The player may leave it free, or have the Treasury pay those who do it
 * (`gatheringAid` of the hamlet's rates, euros a month for each of them; 0: free). Paid, it counts as a job and an income for their house, so nobody leaves it for want of either; the Treasury
 * melts all the faster, since nothing comes back. Whoever gathers for pay draws no unemployment benefit.
 */

/** What the player reads of it. */
export const GATHERING_AID_WORDS = Object.freeze({ label: 'Partage du trésor' });

/** What the dépêche proposes for each of those who gather, in euros a month: a first value, not tuned by play. */
export const SUGGESTED_GATHERING_AID = 6;

/** Those of a house the city pays to gather. @param {{ gatherers: number, unemployed: number, aid: number }} house `gatherers`: who gathers; `unemployed`: who has no job, those included */
export const paidGatherersOf = ({ gatherers, unemployed, aid }) => (aid > 0 ? Math.min(gatherers, unemployed) : 0);

/** The free activities the sharing of the treasure pays: food and wood are gathered alike. */
export const GATHERING_ACTIVITIES = Object.freeze(['forage', 'wood']);

/** How many of a house gather, food or wood. @param {{ freeTime?: Record<string, number> | null }} house */
export const gatherersIn = ({ freeTime }) => (freeTime ? GATHERING_ACTIVITIES.reduce((sum, activity) => sum + (freeTime[activity] ?? 0), 0) : 0);

/** Whether the city pays somebody of a house to gather. @param {{ freeTime?: Record<string, number> | null }} house @param {number} aid */
export const isPaidToGather = (house, aid) => aid > 0 && gatherersIn(house) > 0;
