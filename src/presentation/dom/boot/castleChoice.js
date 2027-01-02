import { tellPlayer } from '../alerts/playerMessages.js';

/**
 * What the player makes of the abandoned castle, whoever asks: the dépêche of the first day, or the castle's own sheet any day after.
 * @param {{ castle: ReturnType<typeof import('../../../composition/castleDesk.js').createCastleDesk>, game: { dismantleCastle: () => Promise<void> }, getGameTime: () => number, presentNews: () => Promise<void> }} deps
 */
export async function createCastleChoice({ castle, game, getGameTime, presentNews }) {
  let open = false;
  /** The answer being written: the opening of a game waits for it. */
  let answer = Promise.resolve();

  const refresh = async () => {
    const { standing, choice } = await castle.describe({ turn: getGameTime() });
    open = standing > 0 && choice === null;
  };
  const decide = (write) => {
    open = false;
    answer = write().catch(async (error) => {
      console.error('[castle] The choice could not be followed:', error);
      tellPlayer('error', `Votre choix pour le château n’a pas pu être suivi : ${error.message}`);
      await refresh();
    });
    return answer;
  };

  await refresh();
  return {
    /** Whether the choice is still to make (a castle that was kept can be taken down all the same, from its sheet). */
    isOpen: () => open,
    refresh,
    /** Once the answer, if there is one, is followed. The dépêche closes before its button acts: that is let happen first. */
    settled: async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await answer;
    },
    dismantle: () => decide(async () => game.dismantleCastle()),
    keep: () => decide(async () => {
      await castle.keep({ turn: getGameTime() });
      await presentNews();
    }),
  };
}
