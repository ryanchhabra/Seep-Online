import { CAPTURE_VALUE, type Card, type FloorItem } from "@seep/shared";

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

export function cardValue(card: Card): number {
  return CAPTURE_VALUE[card.rank];
}

/**
 * Finds one subset of `cards` (returned as indexes into the original array)
 * summing to exactly `target`, skipping any indexes already in `excluded`.
 * Returns null if no subset works. Floor sizes are always small (well under
 * 20 loose cards even in a crowded 4-player game), so a plain backtracking
 * search is cheap — no need for memoized DP.
 *
 * If more than one valid subset exists, this returns the first one found by
 * the search order below (lower indexes preferred). Real Seep's rule for
 * auto-folding a matching stray loose card/set into a house doesn't specify
 * a tiebreak when multiple disjoint matches exist simultaneously — treating
 * that as vanishingly rare and picking any single valid match is a
 * deliberate, documented simplification.
 */
export function findSummingSubset(
  cards: Card[],
  target: number,
  excluded: Set<number> = new Set(),
): number[] | null {
  const values = cards.map(cardValue);
  const candidates = values
    .map((_, i) => i)
    .filter((i) => !excluded.has(i));

  function backtrack(
    pos: number,
    remaining: number,
    chosen: number[],
  ): number[] | null {
    if (remaining === 0 && chosen.length > 0) return chosen;
    if (remaining < 0 || pos >= candidates.length) return null;
    const idx = candidates[pos];
    if (values[idx] <= remaining) {
      const withIt = backtrack(pos + 1, remaining - values[idx], [
        ...chosen,
        idx,
      ]);
      if (withIt) return withIt;
    }
    return backtrack(pos + 1, remaining, chosen);
  }

  return backtrack(0, target, []);
}

/**
 * Repeatedly finds and removes disjoint subsets of `cards` summing to
 * `target`, until none remain — returned as index arrays into the original
 * `cards` array. Used to fold *every* stray loose card or set of the same
 * value into a house being established or cemented (see build.ts), not
 * just the first one `findSummingSubset` happens to find: real Seep
 * automatically absorbs all of them at once (e.g. establishing a
 * queen-house folds in both a loose queen AND an unrelated loose 8+4, in
 * the same move).
 */
export function findAllSummingSubsets(cards: Card[], target: number): number[][] {
  const excluded = new Set<number>();
  const groups: number[][] = [];
  for (;;) {
    const found = findSummingSubset(cards, target, excluded);
    if (!found) break;
    found.forEach((i) => excluded.add(i));
    groups.push(found);
  }
  return groups;
}

/**
 * Can `cards` be split into disjoint non-empty subsets that each sum to
 * exactly `target`, with nothing left over? Used to validate a player's
 * chosen capture selection: e.g. floor cards 2,3,5,6 with a played jack
 * (11) partitions validly as {2,3,6} + leaving 5 unselected, or {5,6} +
 * leaving 2,3 unselected, but a selection of all four does NOT partition
 * (2+3+5+6=16, not a multiple of 11 that fully resolves) and is rejected.
 */
export function partitionIntoGroups(cards: Card[], target: number): boolean {
  const n = cards.length;
  if (n === 0) return false;
  const values = cards.map(cardValue);
  const used: boolean[] = new Array(n).fill(false);

  function solve(): boolean {
    const first = used.findIndex((u) => !u);
    if (first === -1) return true;

    function tryGroup(
      startIdx: number,
      remaining: number,
      picked: number[],
    ): boolean {
      if (remaining === 0) {
        for (const idx of picked) used[idx] = true;
        if (solve()) return true;
        for (const idx of picked) used[idx] = false;
        return false;
      }
      if (remaining < 0 || startIdx >= n) return false;
      for (let k = startIdx; k < n; k++) {
        if (used[k] || values[k] > remaining) continue;
        if (tryGroup(k + 1, remaining - values[k], [...picked, k])) {
          return true;
        }
      }
      return false;
    }

    return tryGroup(first + 1, target - values[first], [first]);
  }

  return solve();
}

/**
 * True if the player has *any* legal capture available for a card worth
 * `playedValue` — a matching house, a single matching loose card, or a set
 * of loose cards summing to it. Used both to enforce the mandatory-capture
 * rule (a drop is illegal whenever this is true and the player isn't
 * building) and by the client to grey out the Drop option.
 */
export function canCapture(floor: FloorItem[], playedValue: number): boolean {
  const looseCards: Card[] = [];
  for (const item of floor) {
    if (item.type === "house") {
      if (item.house.value === playedValue) return true;
    } else {
      looseCards.push(item.card);
    }
  }
  if (looseCards.length === 0) return false;
  return findSummingSubset(looseCards, playedValue) !== null;
}
