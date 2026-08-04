import {
  FIRST_PLAY_SWEEP_BONUS_POINTS,
  LAST_PLAY_SWEEP_BONUS_POINTS,
  SWEEP_BONUS_POINTS,
  type Card,
  type GameState,
  type PlayCapture,
} from "@seep/shared";
import {
  cardValue,
  cardsEqual,
  findCardIndex,
  findSummingSubset,
  partitionIntoGroups,
  removeCardAt,
} from "./utils";

/**
 * Captures one or more houses (each must match the played card's value
 * exactly, never as part of a sum) and/or a set of loose floor cards that
 * partitions into one or more disjoint groups summing to that value.
 * Capturing everything on the floor in one move is a sweep, whose bonus
 * depends on when in the round it happens (see scoring.ts): reduced if
 * this is literally the first move of the round (the bidder's forced
 * opening play — detected via `pendingBidValue`, which is only ever set
 * for exactly that one move), zero if it's the very last card played in
 * the round, and the normal bonus otherwise.
 *
 * Real Seep's mandatory-capture rule isn't just "you must capture if you
 * can" (see `canCapture`/`applyDrop`) — it's stronger: once you've played a
 * matching card, you must take *everything* it matches. It is never legal
 * to pick up just one of two loose cards of the same value, or a house
 * while leaving a same-value loose card behind. The only real choice a
 * player gets is between *overlapping* groups (e.g. floor 2,3,5,6 against
 * a played 11 lets you take {2,3,6} or {5,6}, but never leaves a disjoint,
 * still-capturable group untouched) — enforced below by checking that
 * nothing capturable remains among what's left on the floor.
 */
export function applyCapture(
  state: GameState,
  seat: number,
  action: PlayCapture,
): GameState | { error: string } {
  const seatState = state.seats[seat];
  const cardIndex = findCardIndex(seatState.hand, action.card);
  if (cardIndex === -1) {
    return { error: "Played card is not in your hand" };
  }

  if (action.houseIds.length === 0 && action.looseCards.length === 0) {
    return { error: "Capture requires at least one target" };
  }

  const playedValue = cardValue(action.card);
  const capturedCards: Card[] = [action.card];

  const capturedHouseIds = new Set<string>();
  for (const houseId of action.houseIds) {
    if (capturedHouseIds.has(houseId)) {
      return { error: `House ${houseId} targeted more than once` };
    }
    const item = state.floor.find(
      (f) => f.type === "house" && f.house.id === houseId,
    );
    if (!item || item.type !== "house") {
      return { error: `House ${houseId} is not on the floor` };
    }
    if (item.house.value !== playedValue) {
      return {
        error: `House value ${item.house.value} does not match played card's value ${playedValue}`,
      };
    }
    capturedHouseIds.add(houseId);
    capturedCards.push(...item.house.cards);
  }

  // There can never be more than one house of a given value on the floor
  // (applyBuild's auto-merge invariant), so if one matches the played
  // value there's no choice to make — it must be captured.
  const uncapturedMatchingHouse = state.floor.find(
    (f) =>
      f.type === "house" &&
      f.house.value === playedValue &&
      !capturedHouseIds.has(f.house.id),
  );
  if (uncapturedMatchingHouse) {
    return {
      error:
        "You must capture every house, card, and set of cards matching this value — nothing may be left on the floor",
    };
  }

  const capturedLooseIndexes = new Set<number>();
  if (action.looseCards.length > 0) {
    for (const target of action.looseCards) {
      const idx = state.floor.findIndex(
        (f, i) =>
          f.type === "card" &&
          cardsEqual(f.card, target) &&
          !capturedLooseIndexes.has(i),
      );
      if (idx === -1) {
        return {
          error: `Card ${target.rank} of ${target.suit} is not a loose card on the floor`,
        };
      }
      capturedLooseIndexes.add(idx);
    }

    if (!partitionIntoGroups(action.looseCards, playedValue)) {
      return {
        error:
          "Selected loose cards don't split into groups that each add up to the played card's value",
      };
    }
    capturedCards.push(...action.looseCards);
  }

  const leftoverLooseCards = state.floor
    .map((f, i) => ({ f, i }))
    .filter(({ f, i }) => f.type === "card" && !capturedLooseIndexes.has(i))
    .map(({ f }) => (f as { type: "card"; card: Card }).card);
  if (findSummingSubset(leftoverLooseCards, playedValue) !== null) {
    return {
      error:
        "You must capture every house, card, and set of cards matching this value — nothing may be left on the floor",
    };
  }

  const remainingFloor = state.floor.filter((f, i) => {
    if (f.type === "house") return !capturedHouseIds.has(f.house.id);
    return !capturedLooseIndexes.has(i);
  });

  const isSweep = remainingFloor.length === 0;
  const handAfterPlay = removeCardAt(seatState.hand, cardIndex);

  let sweepBonus = 0;
  if (isSweep) {
    const isFirstPlay = state.pendingBidValue !== null;
    const isLastPlay =
      handAfterPlay.length === 0 &&
      seatState.reserveHand.length === 0 &&
      state.deck.length === 0 &&
      state.seats.every(
        (s, i) =>
          i === seat || (s.hand.length === 0 && s.reserveHand.length === 0),
      );
    sweepBonus = isFirstPlay
      ? FIRST_PLAY_SWEEP_BONUS_POINTS
      : isLastPlay
        ? LAST_PLAY_SWEEP_BONUS_POINTS
        : SWEEP_BONUS_POINTS;
  }

  const seats = state.seats.map((s, i) =>
    i === seat
      ? {
          ...s,
          hand: handAfterPlay,
          capturedCards: [...s.capturedCards, ...capturedCards],
          sweepPoints: s.sweepPoints + sweepBonus,
        }
      : s,
  );

  return {
    ...state,
    seats,
    floor: remainingFloor,
    lastCapturerSeat: seat,
    turn: (seat + 1) % state.playerCount,
  };
}
