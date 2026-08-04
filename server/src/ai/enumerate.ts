import {
  cardScoreValue,
  partnershipOfSeat,
  type Card,
  type FloorItem,
  type GameState,
  type PlayAction,
  type PlayBuild,
  type PlayCapture,
} from "@seep/shared";
import { canCapture, cardValue } from "../engine/utils";

const MIN_HOUSE_VALUE = 9;
const MAX_HOUSE_VALUE = 13;
const MIN_BID_VALUE = 9;
const MAX_BID_VALUE = 13;

/** Max distinct capture variants kept per played card in the search-facing enumerator. */
const MAX_CAPTURE_VARIANTS_PER_CARD = 3;

function looseFloorCards(floor: FloorItem[]): Card[] {
  const cards: Card[] = [];
  for (const item of floor) {
    if (item.type === "card") cards.push(item.card);
  }
  return cards;
}

function cardKey(c: Card): string {
  return `${c.rank}${c.suit}`;
}

/** Stable identity for a `PlayAction`, order-independent within a card list. Also used by the search (Part 4) to key tree children. */
export function actionKey(action: PlayAction): string {
  switch (action.type) {
    case "capture": {
      const houses = [...action.houseIds].sort().join(",");
      const loose = action.looseCards.map(cardKey).sort().join(",");
      return `capture:${cardKey(action.card)}:h[${houses}]:l[${loose}]`;
    }
    case "build": {
      const loose = action.floorCards.map(cardKey).sort().join(",");
      return `build:${cardKey(action.card)}:t[${action.targetHouseId ?? "new"}]:l[${loose}]:v${action.declaredValue}`;
    }
    case "drop":
      return `drop:${cardKey(action.card)}`;
    case "bid":
      return `bid:${action.value}`;
  }
}

/**
 * All index-subsets of `cards` summing to exactly `target` (target > 0).
 * Pruned by remaining budget rather than a raw powerset, so it stays cheap
 * even with many loose cards on the floor: capture/build targets are always
 * <= 13, which bounds how many cards a valid subset can ever include.
 */
function allSummingSubsets(cards: Card[], target: number): number[][] {
  const values = cards.map(cardValue);
  const results: number[][] = [];

  function backtrack(pos: number, remaining: number, chosen: number[]): void {
    if (remaining === 0 && chosen.length > 0) {
      results.push([...chosen]);
    }
    if (remaining <= 0 || pos >= values.length) return;
    for (let i = pos; i < values.length; i++) {
      if (values[i] > remaining) continue;
      chosen.push(i);
      backtrack(i + 1, remaining - values[i], chosen);
      chosen.pop();
    }
  }

  backtrack(0, target, []);
  return results;
}

/** Same as `allSummingSubsets`, but a `target` of 0 yields the single empty subset (used by builds, where the loose-card contribution can legally be empty). */
function allSummingSubsetsAllowEmpty(
  cards: Card[],
  target: number,
): number[][] {
  if (target === 0) return [[]];
  if (target < 0) return [];
  return allSummingSubsets(cards, target);
}

/**
 * Every valid loose-card selection for a capture of `target` value: a
 * disjoint union of one or more "atomic" subsets that each sum to exactly
 * `target`, matching `partitionIntoGroups`'s validation in capture.ts
 * exactly by construction (no leftover cards are ever included, since every
 * chosen atom fully accounts for its own cards).
 */
function allCaptureLooseSelections(
  looseCards: Card[],
  target: number,
): number[][] {
  const atoms = allSummingSubsets(looseCards, target);
  const atomMasks = atoms.map((a) => a.reduce((m, i) => m | (1 << i), 0));
  const seen = new Set<number>();
  const results: number[][] = [];

  function backtrack(startAtomIdx: number, usedMask: number): void {
    if (usedMask !== 0 && !seen.has(usedMask)) {
      seen.add(usedMask);
      const indices: number[] = [];
      for (let i = 0; i < looseCards.length; i++) {
        if (usedMask & (1 << i)) indices.push(i);
      }
      results.push(indices);
    }
    for (let i = startAtomIdx; i < atoms.length; i++) {
      if ((atomMasks[i] & usedMask) !== 0) continue;
      backtrack(i + 1, usedMask | atomMasks[i]);
    }
  }

  backtrack(0, 0);
  return results;
}

function seatOfPlayer(state: GameState, playerId: string): number {
  return state.seats.findIndex((s) => s.playerId === playerId);
}

function sameTeam(
  state: GameState,
  playerIdA: string,
  playerIdB: string,
): boolean {
  const seatA = seatOfPlayer(state, playerIdA);
  const seatB = seatOfPlayer(state, playerIdB);
  return (
    partnershipOfSeat(seatA, state.playerCount) ===
    partnershipOfSeat(seatB, state.playerCount)
  );
}

/** Mirrors `resolveCementOwnership` in build.ts: whether cementing this house requires the actor to retain a spare matching card. */
function cementMustRetainCard(
  state: GameState,
  actorPlayerId: string,
  currentOwners: string[],
): boolean {
  if (currentOwners.includes(actorPlayerId)) return true;
  const partnerAlreadyOwns = currentOwners.some((ownerId) =>
    sameTeam(state, actorPlayerId, ownerId),
  );
  return !partnerAlreadyOwns;
}

function handRetains(
  hand: Card[],
  excludeIndex: number,
  value: number,
): boolean {
  return hand.some((c, i) => i !== excludeIndex && cardValue(c) === value);
}

/** Total floor items (houses + loose cards) a capture removes — captures maximizing this dominate their own subsets, since captured points are never negative. */
export function capturedItemCount(action: PlayCapture): number {
  return action.houseIds.length + action.looseCards.length;
}

/** Total `cardScoreValue` of everything a capture would take (excludes the played card itself, which every candidate captures equally). */
export function capturedPoints(state: GameState, action: PlayCapture): number {
  const houseCardPoints = action.houseIds.reduce((sum, houseId) => {
    const item = state.floor.find(
      (f) => f.type === "house" && f.house.id === houseId,
    );
    return (
      sum +
      (item && item.type === "house"
        ? item.house.cards.reduce((s, c) => s + cardScoreValue(c), 0)
        : 0)
    );
  }, 0);
  const looseCardPoints = action.looseCards.reduce(
    (s, c) => s + cardScoreValue(c),
    0,
  );
  return houseCardPoints + looseCardPoints;
}

/** Whether this capture would clear the floor entirely. */
export function isSweepCapture(state: GameState, action: PlayCapture): boolean {
  return (
    state.floor.length > 0 && capturedItemCount(action) === state.floor.length
  );
}

/**
 * Whether `selection` (indexes into `loose`) is a legal capture under the
 * real mandatory-capture rule: nothing summing to `target` may remain among
 * whatever's left unselected (see applyCapture's leftover check in
 * capture.ts) — the only real choice is between *overlapping* candidate
 * groups, never leaving a disjoint, still-capturable one untouched.
 */
function isMaximalLooseSelection(
  loose: Card[],
  selection: number[],
  target: number,
): boolean {
  const usedMask = selection.reduce((m, i) => m | (1 << i), 0);
  const leftover = loose.filter((_, i) => (usedMask & (1 << i)) === 0);
  return allSummingSubsets(leftover, target).length === 0;
}

function enumerateCapturesForCard(state: GameState, card: Card): PlayCapture[] {
  const playedValue = cardValue(card);
  const loose = looseFloorCards(state.floor);
  const matchingHouse = state.floor.find(
    (f): f is Extract<FloorItem, { type: "house" }> =>
      f.type === "house" && f.house.value === playedValue,
  );

  // A matching house is never optional (there's at most one, so there's no
  // choice to make), and a loose selection is only legal if it's maximal —
  // see isMaximalLooseSelection.
  const maximalLooseSelections = allCaptureLooseSelections(
    loose,
    playedValue,
  ).filter((selection) => isMaximalLooseSelection(loose, selection, playedValue));
  const looseSelections =
    maximalLooseSelections.length > 0 ? maximalLooseSelections : [[]];

  const actions: PlayCapture[] = [];
  for (const looseSelection of looseSelections) {
    if (!matchingHouse && looseSelection.length === 0) continue;
    actions.push({
      type: "capture",
      card,
      houseIds: matchingHouse ? [matchingHouse.house.id] : [],
      looseCards: looseSelection.map((i) => loose[i]),
    });
  }
  return actions;
}

function enumerateBuildsForCard(
  state: GameState,
  seat: number,
  card: Card,
  cardHandIndex: number,
): PlayBuild[] {
  const seatState = state.seats[seat];
  const loose = looseFloorCards(state.floor);
  const handAfterPlay = seatState.hand.filter((_, i) => i !== cardHandIndex);
  const actions: PlayBuild[] = [];

  // New house: any non-empty loose subset bringing the total to 9-13.
  for (
    let declaredValue = MIN_HOUSE_VALUE;
    declaredValue <= MAX_HOUSE_VALUE;
    declaredValue++
  ) {
    const needed = declaredValue - cardValue(card);
    if (needed <= 0) continue;
    for (const subset of allSummingSubsets(loose, needed)) {
      const floorCards = subset.map((i) => loose[i]);
      if (!handRetains(seatState.hand, cardHandIndex, declaredValue)) continue;
      actions.push({ type: "build", card, floorCards, declaredValue });
    }
  }

  for (const item of state.floor) {
    if (item.type !== "house") continue;
    const house = item.house;

    // Cement: legal on a non-cemented or already-cemented house, including your own.
    const cementNeeded = house.value - cardValue(card);
    if (cementNeeded >= 0) {
      for (const subset of allSummingSubsetsAllowEmpty(loose, cementNeeded)) {
        const floorCards = subset.map((i) => loose[i]);
        const mustRetain = cementMustRetainCard(
          state,
          seatState.playerId,
          house.owners,
        );
        if (
          mustRetain &&
          !handRetains(seatState.hand, cardHandIndex, house.value)
        )
          continue;
        actions.push({
          type: "build",
          card,
          floorCards,
          targetHouseId: house.id,
          declaredValue: house.value,
        });
      }
    }

    // Break: only a non-cemented house you don't already own, single hand card, no floor cards.
    if (!house.cemented && !house.owners.includes(seatState.playerId)) {
      const brokenValue = house.value + cardValue(card);
      if (
        brokenValue <= MAX_HOUSE_VALUE &&
        handRetains(handAfterPlay, -1, brokenValue)
      ) {
        actions.push({
          type: "build",
          card,
          floorCards: [],
          targetHouseId: house.id,
          declaredValue: brokenValue,
        });
      }
    }
  }

  return actions;
}

/**
 * Every action `applyAction` would accept for `seat` in `state` — the
 * uncapped, exhaustively-correct enumerator. Used directly by tests and by
 * the bidding EV search (Part 5), which only ever runs on shallow, freshly
 * dealt positions. For the hot search path see `enumerateActionsForSearch`.
 */
export function enumerateActions(state: GameState, seat: number): PlayAction[] {
  const seatState = state.seats[seat];

  if (state.status === "bidding") {
    const values = new Set<number>();
    for (const c of seatState.hand) {
      const v = cardValue(c);
      if (v >= MIN_BID_VALUE && v <= MAX_BID_VALUE) values.add(v);
    }
    return [...values]
      .sort((a, b) => a - b)
      .map((value) => ({ type: "bid", value }));
  }

  const actions: PlayAction[] = [];
  seatState.hand.forEach((card, cardHandIndex) => {
    // The bid only constrains a capture/drop to the literal bid-value card
    // — a build just needs its resulting house to be worth the bid, so any
    // hand card can be the one played (see apply-action.ts).
    const isBidValueCard =
      state.pendingBidValue === null ||
      cardValue(card) === state.pendingBidValue;

    if (isBidValueCard) {
      actions.push(...enumerateCapturesForCard(state, card));
    }
    const builds = enumerateBuildsForCard(state, seat, card, cardHandIndex);
    actions.push(
      ...(state.pendingBidValue === null
        ? builds
        : builds.filter((b) => b.declaredValue === state.pendingBidValue)),
    );
    if (isBidValueCard && !canCapture(state.floor, cardValue(card))) {
      actions.push({ type: "drop", card });
    }
  });
  return actions;
}

export interface EnumerateForSearchOptions {
  /** Max distinct capture variants kept per played card. Raising it broadens the candidate menu (used by the Impossible tier) rather than just being a no-op cap — see the round-robin fill below. */
  captureVariantCap?: number;
}

/**
 * Capped variant for the search hot path (Part 4): identical build/drop/bid
 * actions, but captures are reduced per played card to at most
 * `captureVariantCap` distinct selections — always any sweep first, then
 * alternating the next-best by card count and by points until the cap is
 * filled. Capturing more never leaves an opponent worse off for a fixed
 * played card — captured points are always non-negative — so the top
 * selections by those two rankings dominate the rest; the uncapped
 * enumerator above remains available wherever exhaustiveness actually
 * matters (tests, bidding EV).
 */
export function enumerateActionsForSearch(
  state: GameState,
  seat: number,
  options: EnumerateForSearchOptions = {},
): PlayAction[] {
  const cap = options.captureVariantCap ?? MAX_CAPTURE_VARIANTS_PER_CARD;
  const seatState = state.seats[seat];
  if (state.status === "bidding") return enumerateActions(state, seat);

  const actions: PlayAction[] = [];

  seatState.hand.forEach((card, cardHandIndex) => {
    // The bid only constrains a capture/drop to the literal bid-value card
    // — a build just needs its resulting house to be worth the bid, so any
    // hand card can be the one played (see apply-action.ts).
    const isBidValueCard =
      state.pendingBidValue === null ||
      cardValue(card) === state.pendingBidValue;

    if (isBidValueCard) {
      const captures = enumerateCapturesForCard(state, card);
      if (captures.length > 0) {
        const byCardCount = [...captures].sort(
          (a, b) => capturedItemCount(b) - capturedItemCount(a),
        );
        const byPoints = [...captures].sort(
          (a, b) => capturedPoints(state, b) - capturedPoints(state, a),
        );
        const sweep = captures.find((a) => isSweepCapture(state, a));

        const variants = new Map<string, PlayCapture>();
        if (sweep) variants.set(actionKey(sweep), sweep);
        for (
          let i = 0;
          variants.size < cap &&
          (i < byCardCount.length || i < byPoints.length);
          i++
        ) {
          if (i < byCardCount.length && variants.size < cap) {
            variants.set(actionKey(byCardCount[i]), byCardCount[i]);
          }
          if (i < byPoints.length && variants.size < cap) {
            variants.set(actionKey(byPoints[i]), byPoints[i]);
          }
        }
        actions.push(...[...variants.values()].slice(0, cap));
      }
    }

    const builds = enumerateBuildsForCard(state, seat, card, cardHandIndex);
    actions.push(
      ...(state.pendingBidValue === null
        ? builds
        : builds.filter((b) => b.declaredValue === state.pendingBidValue)),
    );
    if (isBidValueCard && !canCapture(state.floor, cardValue(card))) {
      actions.push({ type: "drop", card });
    }
  });

  return actions;
}
