import {
  CAPTURE_VALUE,
  type Card,
  type GameState,
  type PlayCapture,
} from "@seep/shared";
import { cardsEqual, findCardIndex, removeCardAt } from "./utils";

/**
 * Captures one or more floor items (loose cards and/or houses) whose value
 * equals the played card's capture value. The caller must name every
 * target explicitly (there's no "auto-capture everything eligible" — if two
 * separate 7s are sitting on the floor, the player chooses which to take).
 * Capturing every card that was on the floor in one move is a sweep.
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

  if (action.targets.length === 0) {
    return { error: "Capture requires at least one target" };
  }

  const captureValue = CAPTURE_VALUE[action.card.rank];
  const capturedCards: Card[] = [action.card];
  const capturedHouseIds = new Set<string>();
  const capturedLooseIndexes = new Set<number>();

  for (const target of action.targets) {
    if (target.type === "house") {
      if (capturedHouseIds.has(target.houseId)) {
        return { error: `House ${target.houseId} targeted more than once` };
      }
      const item = state.floor.find(
        (f) => f.type === "house" && f.house.id === target.houseId,
      );
      if (!item || item.type !== "house") {
        return { error: `House ${target.houseId} is not on the floor` };
      }
      if (item.house.value !== captureValue) {
        return {
          error: `House value ${item.house.value} does not match played card's value ${captureValue}`,
        };
      }
      capturedHouseIds.add(target.houseId);
      capturedCards.push(...item.house.cards);
    } else {
      const idx = state.floor.findIndex(
        (f, i) =>
          f.type === "card" &&
          cardsEqual(f.card, target.card) &&
          !capturedLooseIndexes.has(i),
      );
      if (idx === -1) {
        return {
          error: `Card ${target.card.rank} of ${target.card.suit} is not a loose card on the floor`,
        };
      }
      const floorItem = state.floor[idx];
      if (
        floorItem.type === "card" &&
        CAPTURE_VALUE[floorItem.card.rank] !== captureValue
      ) {
        return {
          error: `Floor card value does not match played card's value ${captureValue}`,
        };
      }
      capturedLooseIndexes.add(idx);
      if (floorItem.type === "card") {
        capturedCards.push(floorItem.card);
      }
    }
  }

  const remainingFloor = state.floor.filter((f, i) => {
    if (f.type === "house") return !capturedHouseIds.has(f.house.id);
    return !capturedLooseIndexes.has(i);
  });

  const isSweep = remainingFloor.length === 0;

  const seats = state.seats.map((s, i) =>
    i === seat
      ? {
          ...s,
          hand: removeCardAt(s.hand, cardIndex),
          capturedCards: [...s.capturedCards, ...capturedCards],
          sweeps: s.sweeps + (isSweep ? 1 : 0),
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
