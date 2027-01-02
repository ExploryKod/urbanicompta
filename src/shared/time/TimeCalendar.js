/** Nombre de mois par an : fixe pour tout le jeu (seul le nombre de jours par mois est un paramètre). */
export const MONTHS_PER_YEAR = 12;

/**
 * A turn count (days since the game began): a finite number, never negative.
 * @param {unknown} days
 * @param {string} what
 */
export function assertTurnCount(days, what = 'days') {
  if (typeof days !== 'number' || !Number.isFinite(days) || days < 0) {
    throw new Error(`[TimeCalendar] ${what} must be a finite number >= 0, got ${days}`);
  }
}

/** @param {unknown} daysPerMonth */
export function assertDaysPerMonth(daysPerMonth) {
  if (!Number.isInteger(daysPerMonth) || daysPerMonth < 1) {
    throw new Error(`[TimeCalendar] daysPerMonth must be a positive integer, got ${daysPerMonth}`);
  }
}

/**
 * Nombre de tours (jours) que dure une année pour un nombre de jours par mois donné.
 *
 * @param {number} daysPerMonth
 */
export function turnsPerYear(daysPerMonth) {
  assertDaysPerMonth(daysPerMonth);
  return daysPerMonth * MONTHS_PER_YEAR;
}

/** Nombre de mois par saison (calendrier civil du jeu). */
export const MONTHS_PER_SEASON = 3;

/** @readonly */
export const SEASONS = Object.freeze(['Printemps', 'Été', 'Automne', 'Hiver']);

/**
 * The ids of the seasons and the months, which the catalogs' schedules name (`values: ['autumn']`), index-aligned with SEASONS and MONTHS: the one place the calendar's
 * names and these ids meet. Every other list of them (the supply's, the labels the presentation reads) is derived from here.
 */
export const SEASON_IDS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
export const MONTH_IDS = Object.freeze(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']);

/** The month a hamlet begins in: the spring, so that its first winter is far enough to get ready for (docs/gameplay/FIRST_STAGES.md). */
export const FOUNDING_MONTH = 'march';

/** The turn of a hamlet's first day: the first one of the founding month of year 0. @param {number} daysPerMonth */
export function foundingTurn(daysPerMonth) {
  assertDaysPerMonth(daysPerMonth);
  return MONTH_IDS.indexOf(FOUNDING_MONTH) * daysPerMonth;
}

/** Whether a month is before a hamlet's first one: nothing of it can be shown. @param {{ year: number, monthIndex: number }} date */
export const isBeforeFounding = ({ year, monthIndex }) => year < 0 || (year === 0 && monthIndex < MONTH_IDS.indexOf(FOUNDING_MONTH));

/** Emoji affiché dans le HUD pour chaque saison */
export const SEASON_EMOJI = Object.freeze({
  Printemps: '🌸',
  Été: '☀️',
  Automne: '🍂',
  Hiver: '❄️',
});

/** Clé CSS stable pour chaque saison (ordre = SEASONS) */
export const SEASON_KEYS = Object.freeze(['printemps', 'ete', 'automne', 'hiver']);

/**
 * @param {string} [season]
 * @returns {{ season: string, seasonKey: string, emoji: string, title: string, ariaLabel: string }}
 */
export function getSeasonDisplay(season) {
  const index = SEASONS.indexOf(season);
  if (index < 0) {
    throw new Error(`[TimeCalendar] unknown season "${season}", expected one of ${SEASONS.join(', ')}`);
  }
  const label = SEASONS[index];
  return {
    season: label,
    seasonKey: SEASON_KEYS[index],
    emoji: SEASON_EMOJI[label],
    title: label,
    ariaLabel: `Saison : ${label}`,
  };
}

/** @readonly */
export const MONTHS = Object.freeze([
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
]);

/** Abréviations HUD (typographie française) — index aligné sur MONTHS. */
export const MONTH_ABBREVS = Object.freeze([
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juill.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
]);

/** The place in SEASONS of the season a month is in: winter from December to February, then three months each. @param {number} monthIndex 0 to 11 */
const seasonIndexOfMonth = (monthIndex) => (Math.floor((monthIndex + 1) / 3) + 3) % SEASONS.length;

/** @param {number} monthIndex 0 (January) to 11 @returns {string} one of SEASON_IDS */
export function seasonIdOfMonth(monthIndex) {
  if (!Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex >= MONTHS_PER_YEAR) throw new Error(`[TimeCalendar] a month's season needs its index from 0 to ${MONTHS_PER_YEAR - 1}, got ${monthIndex}`);
  return SEASON_IDS[seasonIndexOfMonth(monthIndex)];
}

/**
 * The number of a month since the game began, the first one being 1: what a record of a month is dated with (a service given, a need met), so that a month never reads as the same one
 * of another year. It is `getTimeInfo(...).monthNumber`, from a date that names its year and its month.
 * @param {{ year: number, monthIndex: number }} date
 * @returns {number}
 */
export function monthNumberOf({ year, monthIndex }) {
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex)) throw new Error(`[calendar] a month is numbered from its year and its index, got year ${year}, month ${monthIndex}`);
  return year * MONTHS_PER_YEAR + monthIndex + 1;
}

/** The month a stored record is dated with, as `monthNumberOf` gives it. @param {unknown} month @returns {number} */
export function requireMonthNumber(month) {
  if (!Number.isInteger(month) || month < 1) throw new Error(`[calendar] a record is dated with the number of its month, got ${month}`);
  return month;
}

/**
 * Calcule les informations de temps à partir du nombre de jours.
 *
 * @param {number} days
 * @param {number} daysPerMonth
 */
export function getTimeInfo(days, daysPerMonth) {
  assertTurnCount(days);
  assertDaysPerMonth(daysPerMonth);
  days = Math.floor(days);

  const adjustedDays = days;
  const dayInMonth = (adjustedDays % daysPerMonth) + 1;
  const monthIndexAdjusted = Math.floor(adjustedDays / daysPerMonth) % MONTHS_PER_YEAR;
  const monthNumber = Math.floor(adjustedDays / daysPerMonth) + 1;
  const year = Math.floor(adjustedDays / turnsPerYear(daysPerMonth));

  const seasonIndex = seasonIndexOfMonth(monthIndexAdjusted);

  const month = MONTHS[monthIndexAdjusted];
  const season = SEASONS[seasonIndex];

  return {
    days,
    dayInMonth,
    month,
    monthIndex: monthIndexAdjusted,
    monthNumber,
    season,
    seasonIndex,
    year,
  };
}

/**
 * @param {number|undefined|null} days
 * @param {number} daysPerMonth
 * @param {{ abbreviated?: boolean }} [options]
 */
export function formatTime(days, daysPerMonth, options = {}) {
  const timeInfo = getTimeInfo(days, daysPerMonth);

  let yearDisplay;
  if (timeInfo.year === 0) {
    yearDisplay = '0 JC';
  } else {
    yearDisplay = `${timeInfo.year} ap JC`;
  }

  const abbreviated = options.abbreviated !== false;
  const showDay = daysPerMonth > 1;
  const monthLabel = abbreviated
    ? MONTH_ABBREVS[timeInfo.monthIndex]
    : timeInfo.month;
  const dateLabel = showDay
    ? `${timeInfo.dayInMonth} ${monthLabel}`
    : `${monthLabel}`;

  return `${dateLabel} | ${yearDisplay}`;
}

/**
 * Worst-case HUD date label (longest month + day + year) for stable chip width.
 * @param {number} [maxDaysPerMonth=30]
 */
export function getHudTimeBarLabelMaxSample(maxDaysPerMonth = 30) {
  const longestMonth = MONTH_ABBREVS.reduce((best, month) => (month.length > best.length ? month : best));
  const dayPrefix = maxDaysPerMonth > 1 ? `${maxDaysPerMonth} ` : '';
  return `${dayPrefix}${longestMonth} | 9999 ap JC`;
}

/** @readonly */
export const HUD_TIME_BAR_LABEL_MAX = getHudTimeBarLabelMaxSample(30);

/** @param {number} days @param {number} daysPerMonth */
export function formatTimeShort(days, daysPerMonth) {
  const timeInfo = getTimeInfo(days, daysPerMonth);
  const showDay = daysPerMonth > 1;
  const dayLabel = showDay ? `J${timeInfo.dayInMonth}` : `M${timeInfo.monthNumber}`;

  return `${dayLabel} | ${timeInfo.month} | ${timeInfo.season}`;
}
