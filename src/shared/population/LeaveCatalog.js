import { HEALTH_LABELS } from './HealthFactorCatalog.js';

/**
 * Why somebody does not work for now ("En arrêt"), whatever the work, paid or not: every kind of leave the game knows. Illness is the first; a new kind is one entry here, its explanation in
 * HelpCatalog.js, and one line in `leaveReasonOf` (OnLeavePolicy.js) that says who is on it. The Travail panel lists them all, in this order.
 *
 * - `one`, `many`: what those on it are called;
 * - `keepsPost`: whether they keep the post they have. Those who can hold none are told apart beside the figure: they explain an empty post;
 * - `help`: what the "?" beside it explains (an entry of HelpCatalog.js): what puts somebody on it, and what becomes of their post.
 */
export const LEAVE_REASONS = Object.freeze({
  sick: Object.freeze({ one: HEALTH_LABELS.sick, many: HEALTH_LABELS.sickCount, keepsPost: true, help: 'leave.sick' }),
  invalid: Object.freeze({ one: HEALTH_LABELS.invalid, many: HEALTH_LABELS.invalidCount, keepsPost: false, help: 'leave.invalid' }),
});

/** Nobody on leave. @returns {Record<keyof typeof LEAVE_REASONS, number>} */
export const nobodyOnLeave = () => Object.fromEntries(Object.keys(LEAVE_REASONS).map((reason) => [reason, 0]));
