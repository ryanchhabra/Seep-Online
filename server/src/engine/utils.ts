import type { Card, FloorItem } from "@seep/shared";

export function cardsEqual(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

export function findCardIndex(hand: Card[], card: Card): number {
  return hand.findIndex((c) => cardsEqual(c, card));
}

export function removeCardAt(hand: Card[], index: number): Card[] {
  return [...hand.slice(0, index), ...hand.slice(index + 1)];
}

export function flattenFloor(floor: FloorItem[]): Card[] {
  return floor.flatMap((item) =>
    item.type === "card" ? [item.card] : item.house.cards,
  );
}
