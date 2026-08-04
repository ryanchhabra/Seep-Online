import {
  CAPTURE_VALUE,
  cardScoreValue,
  partnershipOfSeat,
  type Card,
  type ClientGameState,
  type FloorItem,
  type PartnershipId,
} from "@seep/shared";

export function cardValue(card: Card): number {
  return CAPTURE_VALUE[card.rank];
}

const RANK_WORD: Record<Card["rank"], string> = {
  A: "ace",
  "2": "2",
  "3": "3",
  "4": "4",
  "5": "5",
  "6": "6",
  "7": "7",
  "8": "8",
  "9": "9",
  "10": "10",
  J: "jack",
  Q: "queen",
  K: "king",
};

/** Path (under /public) to this card's face SVG — see /client/public/cards. */
export function cardImageSrc(card: Card): string {
  return `/cards/${RANK_WORD[card.rank]}_of_${card.suit}.svg`;
}

/** Least to greatest, left to right — ties (same value, different suit) keep their relative order. */
export function sortHandCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => cardValue(a) - cardValue(b));
}

/**
 * Running point total for each partnership from the cards they've captured
 * so far this round, live as the round is played — not just the final
 * per-round tally computed server-side once the round ends. Mirrors the
 * server's own scoring in /server/src/engine/end-round.ts (card points +
 * accumulated sweep bonus), recomputed from the client-visible state that's
 * already broadcast on every move.
 */
export function liveRoundPoints(
  game: ClientGameState,
): Record<PartnershipId, number> {
  const points: Record<PartnershipId, number> = { 0: 0, 1: 0 };
  game.seats.forEach((seat, i) => {
    const partnership = partnershipOfSeat(i, game.playerCount);
    const cardPoints = seat.capturedCards.reduce(
      (sum, c) => sum + cardScoreValue(c),
      0,
    );
    points[partnership] += cardPoints + seat.sweepPoints;
  });
  return points;
}

export function floorItemValue(item: FloorItem): number {
  return item.type === "card" ? cardValue(item.card) : item.house.value;
}

export function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

export function floorItemsEqual(a: FloorItem, b: FloorItem): boolean {
  if (a.type === "house" && b.type === "house")
    return a.house.id === b.house.id;
  if (a.type === "card" && b.type === "card") return sameCard(a.card, b.card);
  return false;
}

/**
 * Bounded backtracking search for one subset of `values` summing to
 * `target`. Mirrors /server/src/engine/utils.ts's findSummingSubset —
 * duplicated here (rather than shared) since it's only needed for a
 * same-tab UI hint, and floor sizes are always small.
 */
function hasSummingSubset(values: number[], target: number): boolean {
  function backtrack(pos: number, remaining: number): boolean {
    if (remaining === 0) return true;
    if (remaining < 0 || pos >= values.length) return false;
    return (
      backtrack(pos + 1, remaining - values[pos]) || backtrack(pos + 1, remaining)
    );
  }
  return backtrack(0, target);
}

/**
 * Mirrors the server's mandatory-capture check (canCapture in
 * /server/src/engine/utils.ts): true if a house, a single loose card, or a
 * summed set of loose cards on the floor matches `playedValue`. Used only
 * to grey out the Drop button — the server remains the source of truth and
 * re-validates independently.
 */
export function canCaptureValue(floor: FloorItem[], playedValue: number): boolean {
  const looseValues: number[] = [];
  for (const item of floor) {
    if (item.type === "house") {
      if (item.house.value === playedValue) return true;
    } else {
      looseValues.push(cardValue(item.card));
    }
  }
  if (looseValues.length === 0) return false;
  return hasSummingSubset(looseValues, playedValue);
}

/**
 * Finds one subset of `values` (as indexes) summing to exactly `target`,
 * skipping any already in `excluded`. Mirrors the server's
 * findSummingSubset (/server/src/engine/utils.ts) — duplicated here for
 * the same reason as hasSummingSubset above.
 */
function findSummingIndices(
  values: number[],
  target: number,
  excluded: Set<number>,
): number[] | null {
  const candidates = values.map((_, i) => i).filter((i) => !excluded.has(i));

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
 * Real Seep's mandatory-capture rule is stronger than "you must capture if
 * you can" — once you've played a matching card you must take *everything*
 * it matches (e.g. both loose cards if there are two of the same value on
 * the floor), never just one. Used to pre-select the obvious default the
 * instant a player enters capture mode, so the common case (duplicate
 * values, non-overlapping sums) needs no manual multi-select. Mirrors the
 * server's findAllSummingSubsets (/server/src/engine/utils.ts) — the
 * server remains the source of truth and re-validates independently.
 */
export function findMaximalLooseCapture(
  floor: FloorItem[],
  target: number,
): Card[] {
  const looseCards = floor
    .filter((item): item is { type: "card"; card: Card } => item.type === "card")
    .map((item) => item.card);
  const values = looseCards.map(cardValue);
  const excluded = new Set<number>();
  const result: Card[] = [];
  for (;;) {
    const found = findSummingIndices(values, target, excluded);
    if (!found) break;
    for (const idx of found) {
      excluded.add(idx);
      result.push(looseCards[idx]);
    }
  }
  return result;
}

/**
 * True if some house, loose card, or summing set of loose cards matching
 * `target` remains uncaptured given the current selection — meaning the
 * selection isn't yet the mandatory maximal capture (see
 * findMaximalLooseCapture above). Used to keep "Confirm capture" disabled
 * until nothing capturable is left behind, mirroring the server's own
 * rejection of an incomplete capture.
 */
export function hasLeftoverCapture(
  floor: FloorItem[],
  target: number,
  selectedHouseIds: string[],
  selectedLooseCards: Card[],
): boolean {
  const houseLeftover = floor.some(
    (item) =>
      item.type === "house" &&
      item.house.value === target &&
      !selectedHouseIds.includes(item.house.id),
  );
  if (houseLeftover) return true;

  const selectedKeys = new Set(
    selectedLooseCards.map((c) => `${c.rank}-${c.suit}`),
  );
  const leftoverValues = floor
    .filter(
      (item): item is { type: "card"; card: Card } =>
        item.type === "card" && !selectedKeys.has(`${item.card.rank}-${item.card.suit}`),
    )
    .map((item) => cardValue(item.card));
  return hasSummingSubset(leftoverValues, target);
}

/**
 * Mirrors the server's partitionIntoGroups (/server/src/engine/utils.ts):
 * can `values` be split into disjoint non-empty groups that each sum to
 * exactly `target`, with nothing left over? Used only to enable/disable the
 * "Confirm capture" button as loose cards are toggled — the server
 * re-validates independently and is the final authority.
 */
export function canPartitionIntoGroups(values: number[], target: number): boolean {
  const n = values.length;
  if (n === 0) return false;
  const used: boolean[] = new Array(n).fill(false);

  function solve(): boolean {
    const first = used.findIndex((u) => !u);
    if (first === -1) return true;

    function tryGroup(startIdx: number, remaining: number, picked: number[]): boolean {
      if (remaining === 0) {
        for (const idx of picked) used[idx] = true;
        if (solve()) return true;
        for (const idx of picked) used[idx] = false;
        return false;
      }
      if (remaining < 0 || startIdx >= n) return false;
      for (let k = startIdx; k < n; k++) {
        if (used[k] || values[k] > remaining) continue;
        if (tryGroup(k + 1, remaining - values[k], [...picked, k])) return true;
      }
      return false;
    }

    return tryGroup(first + 1, target - values[first], [first]);
  }

  return solve();
}

const MIN_HOUSE_VALUE = 9;
const MAX_HOUSE_VALUE = 13;

/**
 * Infers what value a brand-new house should be declared at, given the
 * played card plus whatever loose floor cards are selected to combine with
 * it. Mirrors the server's applyBuild (/server/src/engine/build.ts): most
 * builds are a single group summing to a value in 9-13 (an ordinary
 * house), but playing a card onto an existing card/set of the exact same
 * value (e.g. a jack onto a loose jack) combines them as separate copies
 * of that value instead of summing them — which is unambiguous, since two
 * copies of even the smallest house value (9) already total 18, above the
 * single-group range. Returns null if no valid declared value exists for
 * the current selection.
 */
export function inferNewHouseDeclaredValue(cards: Card[]): number | null {
  const values = cards.map(cardValue);
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total >= MIN_HOUSE_VALUE && total <= MAX_HOUSE_VALUE) return total;
  for (let value = MIN_HOUSE_VALUE; value <= MAX_HOUSE_VALUE; value++) {
    if (total % value === 0 && canPartitionIntoGroups(values, value)) {
      return value;
    }
  }
  return null;
}
