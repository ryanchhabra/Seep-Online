import type { GameState, PlayAction } from "@seep/shared";
import { applyCapture } from "./capture";
import { applyBuild } from "./build";
import { applyDrop } from "./drop";
import { maybeRedealHands } from "./deal";
import { maybeEndRound } from "./end-round";

/**
 * Validates and applies a single player action against the current game
 * state. Never trusts the caller: turn order, hand contents, and every
 * capture/build rule are re-checked here regardless of what a client thinks
 * is legal. Returns a plain `{ error }` object (not a thrown exception) so
 * the server layer (added later) can forward the message straight to the
 * client as a `game:error` event.
 */
export function applyAction(
  state: GameState,
  playerId: string,
  action: PlayAction,
): GameState | { error: string } {
  if (state.status !== "playing") {
    return { error: "No round is currently in progress" };
  }

  const seat = state.seats.findIndex((s) => s.playerId === playerId);
  if (seat === -1) {
    return { error: "Unknown player" };
  }
  if (seat !== state.turn) {
    return { error: "It is not your turn" };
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

  result = maybeRedealHands(result);
  result = maybeEndRound(result);
  return result;
}
