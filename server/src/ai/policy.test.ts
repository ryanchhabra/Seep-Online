import { describe, expect, it } from "vitest";
import type { GameState } from "@seep/shared";
import { applyAction, createGame, dealNewRound, nextRandom } from "../engine";
import { card, makeSeat, makeState } from "../engine/test-helpers";
import { cardValue } from "../engine/utils";
import { greedyAction } from "./policy";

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
  temperature: number,
): void {
  let state: GameState = dealNewRound(createGame(playerCount, { seed }));
  let bidRngSeed = seed + 1;
  let policySeed = seed + 2;

  for (let move = 0; move < maxMoves; move++) {
    if (state.status === "round-over") {
      state = dealNewRound(state);
      continue;
    }
    if (state.status === "game-over") return;

    const seat = state.turn;
    const playerId = state.seats[seat].playerId;

    if (state.status === "bidding") {
      // Bidding has its own decision logic (Part 5); here just pick any
      // legal bid to keep the game moving through greedyAction's territory.
      const { item, nextSeed } = pickRandom(
        state.seats[seat].hand.filter(
          (c) => cardValue(c) >= 9 && cardValue(c) <= 13,
        ),
        bidRngSeed,
      );
      bidRngSeed = nextSeed;
      const next = applyAction(state, playerId, {
        type: "bid",
        value: cardValue(item),
      });
      if ("error" in next) throw new Error(next.error);
      state = next;
      continue;
    }

    const { action, nextSeed } = greedyAction(state, seat, {
      temperature,
      seed: policySeed,
    });
    policySeed = nextSeed;
    const next = applyAction(state, playerId, action);
    if ("error" in next) throw new Error(next.error);
    state = next;
  }
}

describe("greedyAction: correctness against the real engine (random self-play)", () => {
  it("produces only engine-accepted actions, deterministically (temperature 0)", () => {
    for (let seed = 0; seed < 15; seed++) {
      playRandomGame(seed * 7919, 4, 60, 0);
      playRandomGame(seed * 104729 + 1, 2, 80, 0);
    }
  });

  it("produces only engine-accepted actions when sampling softly (temperature > 0)", () => {
    for (let seed = 0; seed < 15; seed++) {
      playRandomGame(seed * 7919, 4, 60, 0.5);
      playRandomGame(seed * 104729 + 1, 2, 80, 1.0);
    }
  });
});

describe("greedyAction: ranking behavior", () => {
  it("prefers a capture over a build or a drop", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("5", "hearts"), card("2", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "diamonds")] }),
      ],
      floor: [{ type: "card", card: card("5", "spades") }],
      turn: 0,
    });

    const { action } = greedyAction(state, 0);
    expect(action.type).toBe("capture");
  });

  it("prefers a sweep over a same-points non-sweeping capture", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("A", "clubs"), card("3", "diamonds")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "diamonds")] }),
      ],
      floor: [
        { type: "card", card: card("A", "spades") },
        { type: "card", card: card("2", "hearts") },
      ],
      turn: 0,
    });

    // A-clubs captures only A-spades (1 point, floor left with 2-hearts).
    // 3-diamonds captures both (1+0 = 1 point too) but clears the floor.
    const { action } = greedyAction(state, 0);
    if (action.type !== "capture") throw new Error("expected a capture");
    expect(action.card).toEqual(card("3", "diamonds"));
    expect(
      action.looseCards.sort((a, b) => a.rank.localeCompare(b.rank)),
    ).toEqual(
      [card("2", "hearts"), card("A", "spades")].sort((a, b) =>
        a.rank.localeCompare(b.rank),
      ),
    );
  });

  it("prefers cementing a house its own team already owns over building a brand-new one", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("4", "diamonds"), card("6", "spades")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "diamonds")] }), // p0's partner (seats 0 and 2)
        makeSeat({ playerId: "p3", hand: [card("2", "diamonds")] }),
      ],
      floor: [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("7", "diamonds"), card("8", "diamonds")],
            cemented: false,
            owners: ["p2"],
          },
        },
        { type: "card", card: card("5", "clubs") }, // 4 + 5 = 9, cements house-1
        { type: "card", card: card("3", "hearts") }, // 6 + 3 = 9, builds a new house
      ],
      turn: 0,
    });

    const { action } = greedyAction(state, 0);
    if (action.type !== "build") throw new Error("expected a build");
    expect(action.targetHouseId).toBe("house-1");
  });

  it("never breaks a partner's house, even when it's the only build available", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("3", "spades"), card("Q", "hearts")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "diamonds")] }), // p0's partner
        makeSeat({ playerId: "p3", hand: [card("2", "diamonds")] }),
      ],
      floor: [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("6", "diamonds"), card("3", "clubs")],
            cemented: false,
            owners: ["p2"],
          },
        },
      ],
      turn: 0,
    });

    // Only legal non-drop action is breaking p2's house (9 -> 12); it must
    // be excluded, leaving only the two drops.
    const { action } = greedyAction(state, 0);
    expect(action.type).toBe("drop");
  });

  it("drops the safer of two otherwise-equal cards", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("Q", "clubs"), card("2", "hearts")],
        }),
        makeSeat({ playerId: "p1", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "diamonds")] }),
        makeSeat({ playerId: "p3", hand: [card("2", "diamonds")] }),
      ],
      floor: [],
      turn: 0,
    });

    const { action } = greedyAction(state, 0);
    expect(action).toEqual({ type: "drop", card: card("2", "hearts") });
  });
});
