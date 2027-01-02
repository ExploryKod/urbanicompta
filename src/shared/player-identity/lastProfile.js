/** The profile last chosen on this device, so that it is chosen again, and the one a game begins with. */
const LAST_KEY = 'urbanicompta.profile';

/** @returns {string | null} null when nobody has chosen one */
export const readLastProfile = () => localStorage.getItem(LAST_KEY);

/** @param {string} name */
export const keepLastProfile = (name) => localStorage.setItem(LAST_KEY, name);

/** The account holds no profile any more. */
export const forgetLastProfile = () => localStorage.removeItem(LAST_KEY);
