import {
  CAPTURE_VALUE,
  type GameState,
  type House,
  type PlayBuild,
} from "@seep/shared";
import { cardsEqual, findCardIndex, removeCardAt } from "./utils";

const MAX_CAPTURE_VALUE = 13;

/**
 * Combines the played card with one or more LOOSE floor cards into a new
 * house whose declared value is the sum of every combined card's capture
 * value. Building directly on top of an existing house (stacking builds) is
 * out of scope for this ruleset — a build only ever consumes loose floor
 * cards plus the played card, keeping "what can this house be captured
 * with" unambiguous. A house sits on the floor until captured; per the
 * spec, ANY player (not just the builder) may capture it later by playing
 * a card whose capture value matches the house's declared value — there is
 * no builder-exclusive claim, only `House.builtBy` for informational
 * display.
 *
 * To stop players from parking an uncapturable pile on the floor forever,
 * the builder must still hold, in their hand after playing this card, at
 * least one card whose capture value equals the declared build value.
 */
export function applyBuild(
  state: GameState,
  seat: number,
  action: PlayBuild,
): GameState | { error: string } {
  const seatState = state.seats[seat];
  const cardIndex = findCardIndex(seatState.hand, action.card);
  if (cardIndex === -1) {
    return { error: "Played card is not in your hand" };
  }

  if (action.floorCards.length === 0) {
    return { error: "Build requires at least one floor card" };
  }

  const looseIndexes: number[] = [];
  for (const floorCard of action.floorCards) {
    const idx = state.floor.findIndex(
      (f, i) =>
        f.type === "card" &&
        cardsEqual(f.card, floorCard) &&
        !looseIndexes.includes(i),
    );
    if (idx === -1) {
      return {
        error: `Card ${floorCard.rank} of ${floorCard.suit} is not a loose card available to build with`,
      };
    }
    looseIndexes.push(idx);
  }

  const combinedValue =
    CAPTURE_VALUE[action.card.rank] +
    action.floorCards.reduce((sum, c) => sum + CAPTURE_VALUE[c.rank], 0);

  if (combinedValue !== action.declaredValue) {
    return {
      error: `Declared value ${action.declaredValue} does not match the combined total ${combinedValue}`,
    };
  }
  if (combinedValue < 1 || combinedValue > MAX_CAPTURE_VALUE) {
    return {
      error: `Build value ${combinedValue} could never be captured by any card`,
    };
  }

  const handAfterPlay = removeCardAt(seatState.hand, cardIndex);
  const canEventuallyCapture = handAfterPlay.some(
    (c) => CAPTURE_VALUE[c.rank] === combinedValue,
  );
  if (!canEventuallyCapture) {
    return {
      error:
        "You must hold a card matching the build's declared value to build it",
    };
  }

  const house: House = {
    id: `house-${state.nextHouseId}`,
    value: combinedValue,
    cards: [action.card, ...action.floorCards],
    builtBy: seatState.playerId,
  };

  const floor = [
    ...state.floor.filter(
      (f, i) => !(f.type === "card" && looseIndexes.includes(i)),
    ),
    { type: "house" as const, house },
  ];

  const seats = state.seats.map((s, i) =>
    i === seat ? { ...s, hand: handAfterPlay } : s,
  );

  return {
    ...state,
    seats,
    floor,
    turn: (seat + 1) % state.playerCount,
    nextHouseId: state.nextHouseId + 1,
  };
}
