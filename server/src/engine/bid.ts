import type { GameState, PlayBid } from "@seep/shared";
import { cardValue } from "./utils";

const MIN_BID_VALUE = 9;
const MAX_BID_VALUE = 13;

/**
 * Resolves the bidder's opening bid: a value 9-13 backed by a card in
 * their hand. Reveals the floor (previously hidden in `pendingFloorCards`,
 * since the bid must be chosen blind, without seeing the table) and locks
 * the bidder's immediately following move to a card of this value — see
 * apply-action.ts, which enforces `pendingBidValue` on that next action and
 * clears it once it resolves.
 */
export function applySubmitBid(
  state: GameState,
  seat: number,
  action: PlayBid,
): GameState | { error: string } {
  if (state.status !== "bidding") {
    return { error: "No bid is currently expected" };
  }
  if (action.value < MIN_BID_VALUE || action.value > MAX_BID_VALUE) {
    return {
      error: `Bid must be between ${MIN_BID_VALUE} and ${MAX_BID_VALUE}`,
    };
  }

  const seatState = state.seats[seat];
  const hasMatchingCard = seatState.hand.some(
    (c) => cardValue(c) === action.value,
  );
  if (!hasMatchingCard) {
    return { error: "You must hold a card matching your bid" };
  }

  return {
    ...state,
    floor: state.pendingFloorCards.map((card) => ({
      type: "card" as const,
      card,
    })),
    pendingFloorCards: [],
    pendingBidValue: action.value,
    roundBidValue: action.value,
    status: "playing",
  };
}
