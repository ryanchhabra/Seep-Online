import {
  BAAZI_LEAD_POINTS,
  SWEEP_BONUS_POINTS,
  cardScoreValue,
  partnershipOfSeat,
  type GameState,
  type PartnershipId,
} from "@seep/shared";
import { flattenFloor } from "./utils";

/**
 * A round ends once the deck is empty and every hand is empty too (no more
 * cards can ever be dealt or played). If this fires right after a capture,
 * maybeRedealHands has already had its chance to top up hands from the
 * deck and declined to (because the deck was empty), so this check is safe
 * to run unconditionally after every action.
 */
export function maybeEndRound(state: GameState): GameState {
  const allHandsEmpty = state.seats.every((seat) => seat.hand.length === 0);
  if (!allHandsEmpty || state.deck.length > 0) {
    return state;
  }

  // Any cards still on the floor (loose or in unresolved houses) go to
  // whoever captured last — a standard tiebreak in this family of games. If
  // nobody ever captured this round, those cards simply score for no one;
  // that's an intentional, if rare, edge case rather than a bug.
  let seats = state.seats;
  if (state.floor.length > 0 && state.lastCapturerSeat !== null) {
    const leftoverCards = flattenFloor(state.floor);
    seats = seats.map((seat, idx) =>
      idx === state.lastCapturerSeat
        ? { ...seat, capturedCards: [...seat.capturedCards, ...leftoverCards] }
        : seat,
    );
  }

  const roundScores: Record<PartnershipId, number> = { 0: 0, 1: 0 };
  seats.forEach((seat, idx) => {
    const partnership = partnershipOfSeat(idx, state.playerCount);
    const cardPoints = seat.capturedCards.reduce(
      (sum, card) => sum + cardScoreValue(card),
      0,
    );
    const sweepPoints = seat.sweeps * SWEEP_BONUS_POINTS;
    roundScores[partnership] += cardPoints + sweepPoints;
  });

  const scores: Record<PartnershipId, number> = {
    0: state.scores[0] + roundScores[0],
    1: state.scores[1] + roundScores[1],
  };

  const lead = Math.abs(scores[0] - scores[1]);
  const gameOver = lead >= BAAZI_LEAD_POINTS;
  const winner: PartnershipId | null = gameOver
    ? scores[0] > scores[1]
      ? 0
      : 1
    : null;

  return {
    ...state,
    seats,
    floor: [],
    scores,
    roundScores,
    status: gameOver ? "game-over" : "round-over",
    winner,
  };
}
