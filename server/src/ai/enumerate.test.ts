import { describe, expect, it } from "vitest";
import type { Card, FloorItem, GameState, PlayAction } from "@seep/shared";
import { applyAction, createGame, dealNewRound, nextRandom } from "../engine";
import { card, makeSeat, makeState } from "../engine/test-helpers";
import {
  actionKey,
  enumerateActions,
  enumerateActionsForSearch,
} from "./enumerate";

// --- Part (a): many seeded random self-play games, driven entirely by the
// enumerator's own output. Every action it produces must be accepted by the
// real engine, and it must never leave a seat with zero legal moves on its
// turn. This is the load-bearing correctness net for everything the search
// (Part 4) will later build on top of enumerate.ts.

function pickRandom<T>(
  items: T[],
  seed: number,
): { item: T; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  const index = Math.min(items.length - 1, Math.floor(value * items.length));
  return { item: items[index], nextSeed };
}

function playRandomGame(
  seed: number,
  playerCount: 2 | 4,
  maxMoves: number,
): void {
  let state: GameState = dealNewRound(createGame(playerCount, { seed }));
  let rngSeed = seed + 1;

  for (let move = 0; move < maxMoves; move++) {
    if (state.status === "round-over") {
      state = dealNewRound(state);
      continue;
    }
    if (state.status === "game-over") {
      return;
    }

    const seat = state.turn;
    const playerId = state.seats[seat].playerId;

    const fullActions = enumerateActions(state, seat);
    expect(fullActions.length).toBeGreaterThan(0);

    for (const action of fullActions) {
      const result = applyAction(state, playerId, action);
      expect(result).not.toHaveProperty("error");
    }

    const searchActions = enumerateActionsForSearch(state, seat);
    expect(searchActions.length).toBeGreaterThan(0);
    for (const action of searchActions) {
      const result = applyAction(state, playerId, action);
      expect(result).not.toHaveProperty("error");
    }

    const picked = pickRandom(fullActions, rngSeed);
    rngSeed = picked.nextSeed;
    const next = applyAction(state, playerId, picked.item);
    if ("error" in next) throw new Error(next.error);
    state = next;
  }
}

describe("enumerateActions: correctness against the real engine (random self-play)", () => {
  it("produces only engine-accepted actions across many seeded 4-player games", () => {
    for (let seed = 0; seed < 25; seed++) {
      playRandomGame(seed * 7919, 4, 60);
    }
  });

  it("produces only engine-accepted actions across many seeded 2-player games", () => {
    for (let seed = 0; seed < 25; seed++) {
      playRandomGame(seed * 104729 + 1, 2, 80);
    }
  });
});

// --- Part (b): brute force every syntactically plausible action on small
// handcrafted states and assert the engine-accepted set is exactly what the
// enumerator produces. This pins correctness to applyAction, not to a
// re-reading of the rules.

function looseCardsOf(floor: FloorItem[]): Card[] {
  const cards: Card[] = [];
  for (const item of floor) if (item.type === "card") cards.push(item.card);
  return cards;
}

function powerSet<T>(items: T[]): T[][] {
  const result: T[][] = [[]];
  for (const item of items) {
    for (const existing of result.slice()) {
      result.push([...existing, item]);
    }
  }
  return result;
}

function bruteForceActions(state: GameState): PlayAction[] {
  const seatState = state.seats[state.turn];

  if (state.status === "bidding") {
    const actions: PlayAction[] = [];
    for (let value = 1; value <= 15; value++)
      actions.push({ type: "bid", value });
    return actions;
  }

  const loose = looseCardsOf(state.floor);
  const looseSubsets = powerSet(loose);
  const houseIds = state.floor
    .filter(
      (f): f is Extract<FloorItem, { type: "house" }> => f.type === "house",
    )
    .map((f) => f.house.id);
  const houseIdSubsets = powerSet(houseIds);

  const actions: PlayAction[] = [];
  for (const c of seatState.hand) {
    actions.push({ type: "drop", card: c });

    for (const ids of houseIdSubsets) {
      for (const looseCards of looseSubsets) {
        if (ids.length === 0 && looseCards.length === 0) continue;
        actions.push({ type: "capture", card: c, houseIds: ids, looseCards });
      }
    }

    for (const floorCards of looseSubsets) {
      for (const targetHouseId of [undefined, ...houseIds]) {
        for (let declaredValue = 0; declaredValue <= 20; declaredValue++) {
          actions.push({
            type: "build",
            card: c,
            floorCards,
            targetHouseId,
            declaredValue,
          });
        }
      }
    }
  }
  return actions;
}

function acceptedKeySet(
  state: GameState,
  candidates: PlayAction[],
): Set<string> {
  const playerId = state.seats[state.turn].playerId;
  const keys = new Set<string>();
  for (const action of candidates) {
    const result = applyAction(state, playerId, action);
    if (!("error" in result)) keys.add(actionKey(action));
  }
  return keys;
}

function enumeratedKeySet(state: GameState): Set<string> {
  return new Set(enumerateActions(state, state.turn).map(actionKey));
}

describe("enumerateActions: exact match against brute force on small states", () => {
  it("matches for a simple capture-or-drop state", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("4", "hearts"), card("9", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "clubs")] }),
      ],
      floor: [
        { type: "card", card: card("4", "spades") },
        { type: "card", card: card("5", "diamonds") },
      ],
      turn: 0,
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });

  it("matches for a state with a matching house plus loose cards to build/cement/break", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [
            card("4", "hearts"),
            card("9", "diamonds"),
            card("2", "hearts"),
          ],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "clubs")] }),
      ],
      floor: [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            cemented: false,
            owners: ["p1"],
          },
        },
        { type: "card", card: card("5", "spades") },
      ],
      turn: 0,
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });

  it("matches for a state with a cemented house (cement-only, never break)", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("9", "hearts"), card("9", "diamonds")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "clubs")] }),
      ],
      floor: [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            cemented: true,
            owners: ["p1"],
          },
        },
      ],
      turn: 0,
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });

  it("matches for a forced opening move constrained by pendingBidValue", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [
            card("9", "hearts"),
            card("4", "diamonds"),
            card("2", "clubs"),
          ],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
        makeSeat({ playerId: "p2", hand: [] }),
        makeSeat({ playerId: "p3", hand: [] }),
      ],
      floor: [
        { type: "card", card: card("5", "spades") },
        { type: "card", card: card("4", "spades") },
      ],
      turn: 0,
      pendingBidValue: 9,
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });

  it("matches for a 2-player state where cementing your own house is legal", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("2", "spades"), card("9", "diamonds")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
      ],
      floor: [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            cemented: false,
            owners: ["p0"],
          },
        },
        { type: "card", card: card("7", "diamonds") },
      ],
      turn: 0,
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });

  it("matches for a bidding state", () => {
    const state = makeState({
      playerCount: 4,
      status: "bidding",
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [
            card("9", "hearts"),
            card("4", "diamonds"),
            card("Q", "clubs"),
            card("2", "spades"),
          ],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
        makeSeat({ playerId: "p2", hand: [] }),
        makeSeat({ playerId: "p3", hand: [] }),
      ],
      floor: [],
      turn: 0,
      pendingFloorCards: [
        card("3", "clubs"),
        card("6", "hearts"),
        card("7", "clubs"),
        card("8", "diamonds"),
      ],
    });

    expect(acceptedKeySet(state, bruteForceActions(state))).toEqual(
      enumeratedKeySet(state),
    );
  });
});
