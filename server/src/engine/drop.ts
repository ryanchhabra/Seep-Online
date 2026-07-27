import type { GameState, PlayDrop } from "@seep/shared";
import { findCardIndex, removeCardAt } from "./utils";

/**
 * Places the played card face-up on the floor with no capture or build.
 * Always legal as long as the card is in the player's hand — Seep does not
 * force a capture even when one is available.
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
