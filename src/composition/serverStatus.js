/**
 * What the server answers: it computes every day, so there is no game without it. It is asked once per browsing session (and again when the player
 * asks): after that, the calls made to it say whether it still answers.
 */
import { NotLoggedIn, ServerUnreachable, lastReachability, whoAmI } from './savesApi.js';

/** `CONNECTING` is only shown while the server is being asked: `serverState` never answers it. */
export const SERVER_STATES = Object.freeze({ CONNECTING: 'connecting', ONLINE: 'online', OFFLINE: 'offline' });

/** Whether the server has yet to be asked: the screen says it is connecting while it does. */
export const isServerUnasked = () => lastReachability() === null;

/** @param {{ again?: boolean }} [options] `again`: asks the server even if it has already answered */
export async function serverState({ again = false } = {}) {
  if (again || isServerUnasked()) {
    try {
      await whoAmI();
    } catch (error) {
      if (!(error instanceof NotLoggedIn || error instanceof ServerUnreachable)) throw error;
    }
  }
  return lastReachability() ? SERVER_STATES.ONLINE : SERVER_STATES.OFFLINE;
}
