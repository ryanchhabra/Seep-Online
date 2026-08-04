import type { GameState, PlayAction } from "@seep/shared";
import { applyCapture } from "./capture";
import { applyBuild } from "./build";
import { applyDrop } from "./drop";
import { applySubmitBid } from "./bid";
import { completeDeal, maybeSwapReserveHands } from "./deal";
import { maybeEndRound } from "./end-round";
import { cardValue } from "./utils";

/**
 * Validates and applies a single player action against the current game
 * state. Never trusts the caller: turn order, hand contents, and every
 * capture/build/bid rule are re-checked here regardless of what a client
 * thinks is legal. Returns a plain `{ error }` object (not a thrown
 * exception) so the server layer can forward the message straight to the
 * client as a `game:error` event.
 *
 * While `status === "bidding"`, only a `"bid"` action is accepted. Once the
 * bid resolves, `pendingBidValue` constrains the bidder's immediately
 * following move to a card of that value — cleared right after that move
 * resolves, at which point `completeDeal` finishes dealing everyone's hand.
 */
export function applyAction(
  state: GameState,
  playerId: string,
  action: PlayAction,
): GameState | { error: string } {
  if (state.status !== "playing" && state.status !== "bidding") {
    return { error: "No round is currently in progress" };
  }

  const seat = state.seats.findIndex((s) => s.playerId === playerId);
  if (seat === -1) {
    return { error: "Unknown player" };
  }
  if (seat !== state.turn) {
    return { error: "It is not your turn" };
  }

  if (action.type === "bid") {
    if (state.status !== "bidding") {
      return { error: "No bid is currently expected" };
    }
    return applySubmitBid(state, seat, action);
  }

  if (state.status !== "playing") {
    return { error: "A bid is expected before any other action" };
  }

  const isForcedOpeningMove = state.pendingBidValue !== null;
  if (isForcedOpeningMove) {
    // The bid only pins down the resulting house's value for a build — the
    // played card itself just needs to combine with floor cards to reach
    // it (e.g. bidding 11 lets you play a 6 onto a floor 5, same as any
    // other house build), matching the "create a house of the bid value"
    // rule as distinct from "play a card of the bid value" (capture/drop).
    if (action.type === "build") {
      if (action.declaredValue !== state.pendingBidValue) {
        return {
          error: `Your opening move must build a house worth ${state.pendingBidValue}`,
        };
      }
    } else if (cardValue(action.card) !== state.pendingBidValue) {
      return {
        error: `Your opening move must play a card worth ${state.pendingBidValue}`,
      };
    }
  }

  let result: GameState | { error: string };
  switch (action.type) {
    case "capture":
      result = applyCapture(state, seat, action);
      break;
    case "build":
      result = applyBuild(state, seat, action);
      break;
    case "drop":
      result = applyDrop(state, seat, action);
      break;
  }

  if ("error" in result) {
    return result;
  }

  if (isForcedOpeningMove) {
    result = completeDeal({ ...result, pendingBidValue: null });
  }

  result = maybeSwapReserveHands(result);
  result = maybeEndRound(result);
  return result;
}
