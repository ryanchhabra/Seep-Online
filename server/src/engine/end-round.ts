import {
  BAAZI_LEAD_POINTS,
  MINIMUM_ROUND_POINTS_TO_AVOID_INSTANT_LOSS,
  cardScoreValue,
  partnershipOfSeat,
  type GameState,
  type PartnershipId,
} from "@seep/shared";
import { flattenFloor } from "./utils";

/**
 * A round ends once every seat's active hand *and* reserve hand (2-player
 * mode only) are empty and the deck has nothing left to deal — no more
 * cards can ever be dealt or played. If a 2-player reserve hand still had
 * cards, `maybeSwapReserveHands` would already have swapped it into `hand`
 * before this runs, so checking both here is a defensive, self-consistent
 * guard rather than the primary mechanism.
 */
export function maybeEndRound(state: GameState): GameState {
  const allHandsEmpty = state.seats.every(
    (seat) => seat.hand.length === 0 && seat.reserveHand.length === 0,
  );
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
    roundScores[partnership] += cardPoints + seat.sweepPoints;
  });

  const scores: Record<PartnershipId, number> = {
    0: state.scores[0] + roundScores[0],
    1: state.scores[1] + roundScores[1],
  };

  // A side that captures under the minimum in a single deal instantly
  // loses the baazi, regardless of the running lead. Both sides can never
  // fall under this at once: the deal's point pool alone totals 100, so a
  // side scoring below the threshold implies the other captured the rest.
  const instantLossSide: PartnershipId | null =
    roundScores[0] < MINIMUM_ROUND_POINTS_TO_AVOID_INSTANT_LOSS
      ? 0
      : roundScores[1] < MINIMUM_ROUND_POINTS_TO_AVOID_INSTANT_LOSS
        ? 1
        : null;

  const lead = Math.abs(scores[0] - scores[1]);
  const gameOver = instantLossSide !== null || lead >= BAAZI_LEAD_POINTS;
  const winner: PartnershipId | null = !gameOver
    ? null
    : instantLossSide !== null
      ? instantLossSide === 0
        ? 1
        : 0
      : scores[0] > scores[1]
        ? 0
        : 1;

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
