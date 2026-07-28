import type { GameState, PlayDrop } from "@seep/shared";
import { canCapture, cardValue, findCardIndex, removeCardAt } from "./utils";

/**
 * Places the played card face-up on the floor with no capture or build.
 * Mandatory capture: illegal if any capture is available for this card's
 * value (a matching house, loose card, or summing set of loose cards) —
 * the player must take it instead. Building remains a free choice
 * regardless, so this check only ever blocks drop.
 */
export function applyDrop(
  state: GameState,
  seat: number,
  action: PlayDrop,
): GameState | { error: string } {
  const seatState = state.seats[seat];
  const cardIndex = findCardIndex(seatState.hand, action.card);
  if (cardIndex === -1) {
    return { error: "Played card is not in your hand" };
  }

  if (canCapture(state.floor, cardValue(action.card))) {
    return {
      error: "You must capture when a capture is available for this card",
    };
  }

  const seats = state.seats.map((s, i) =>
    i === seat ? { ...s, hand: removeCardAt(s.hand, cardIndex) } : s,
  );
  const floor = [...state.floor, { type: "card" as const, card: action.card }];

  return {
    ...state,
    seats,
    floor,
    turn: (seat + 1) % state.playerCount,
  };
}
