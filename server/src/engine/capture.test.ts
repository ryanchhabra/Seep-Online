import { describe, expect, it } from "vitest";
import type { House } from "@seep/shared";
import { applyAction } from "./apply-action";
import { applyCapture } from "./capture";
import { card, makeSeat, makeState } from "./test-helpers";

// p1 always keeps a filler card in hand so a single p0 move never trips the
// "all hands empty" end-of-round check these capture tests aren't about.
function twoPlayerState(
  p0Hand: ReturnType<typeof card>[],
  floor: ReturnType<typeof makeState>["floor"],
) {
  return makeState({
    playerCount: 2,
    seats: [
      makeSeat({ playerId: "p0", hand: p0Hand }),
      makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
    ],
    floor,
    turn: 0,
  });
}

function house(overrides: Partial<House> = {}): House {
  return {
    id: "house-1",
    value: 9,
    cards: [],
    cemented: false,
    owners: ["p1"],
    ...overrides,
  };
}

describe("capture", () => {
  it("captures a single matching loose floor card", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("7", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [card("7", "clubs")],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].hand).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("7", "hearts"),
      card("7", "clubs"),
    ]);
    expect(result.lastCapturerSeat).toBe(0);
    expect(result.turn).toBe(1);
  });

  it("captures a set of loose cards summing to the played value", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [
        { type: "card", card: card("3", "clubs") },
        { type: "card", card: card("4", "diamonds") },
        { type: "card", card: card("9", "spades") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [card("3", "clubs"), card("4", "diamonds")],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toEqual([
      { type: "card", card: card("9", "spades") },
    ]);
    expect(result.seats[0].capturedCards).toEqual([
      card("7", "hearts"),
      card("3", "clubs"),
      card("4", "diamonds"),
    ]);
  });

  it("captures multiple disjoint groups of loose cards in one move", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [
        { type: "card", card: card("3", "clubs") },
        { type: "card", card: card("4", "diamonds") },
        { type: "card", card: card("2", "spades") },
        { type: "card", card: card("5", "hearts") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [
        card("3", "clubs"),
        card("4", "diamonds"),
        card("2", "spades"),
        card("5", "hearts"),
      ],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
  });

  it("rejects a loose-card selection that doesn't partition into groups summing to the played value", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [
        { type: "card", card: card("3", "clubs") },
        { type: "card", card: card("5", "diamonds") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [card("3", "clubs"), card("5", "diamonds")],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects capturing a card that isn't in hand", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("7", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("8", "hearts"),
      houseIds: [],
      looseCards: [card("7", "clubs")],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects capturing a floor card that isn't actually on the floor", () => {
    const state = twoPlayerState([card("7", "hearts")], []);

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [card("7", "clubs")],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects picking up only one of two loose cards sharing the played value", () => {
    const state = twoPlayerState(
      [card("8", "hearts")],
      [
        { type: "card", card: card("8", "clubs") },
        { type: "card", card: card("8", "spades") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("8", "hearts"),
      houseIds: [],
      looseCards: [card("8", "clubs")],
    });

    expect(result).toHaveProperty("error");
  });

  it("captures every loose card sharing the played value in one move", () => {
    const state = twoPlayerState(
      [card("8", "hearts")],
      [
        { type: "card", card: card("8", "clubs") },
        { type: "card", card: card("8", "spades") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("8", "hearts"),
      houseIds: [],
      looseCards: [card("8", "clubs"), card("8", "spades")],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("8", "hearts"),
      card("8", "clubs"),
      card("8", "spades"),
    ]);
  });

  it("rejects capturing a house while leaving a same-value loose card behind", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "spades")],
          }),
        },
        { type: "card", card: card("9", "diamonds") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      houseIds: ["house-1"],
      looseCards: [],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects targeting the same loose floor card twice", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("7", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      houseIds: [],
      looseCards: [card("7", "clubs"), card("7", "clubs")],
    });

    expect(result).toHaveProperty("error");
  });

  it("captures a matching house", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "spades")],
          }),
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      houseIds: ["house-1"],
      looseCards: [],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("9", "hearts"),
      card("4", "clubs"),
      card("5", "spades"),
    ]);
  });

  it("rejects capturing a house whose declared value doesn't match, even though its cards would sum to the played value", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: house({
            value: 10,
            cards: [card("4", "clubs"), card("5", "spades")],
          }),
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      houseIds: ["house-1"],
      looseCards: [],
    });

    expect(result).toHaveProperty("error");
  });

  it("captures a house and a summed set of loose cards together in one move", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "spades")],
          }),
        },
        { type: "card", card: card("6", "diamonds") },
        { type: "card", card: card("3", "spades") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      houseIds: ["house-1"],
      looseCards: [card("6", "diamonds"), card("3", "spades")],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("9", "hearts"),
      card("4", "clubs"),
      card("5", "spades"),
      card("6", "diamonds"),
      card("3", "spades"),
    ]);
  });

  describe("sweeps", () => {
    it("awards the normal sweep bonus when the whole floor is captured mid-round", () => {
      const state = twoPlayerState(
        [card("6", "hearts"), card("2", "hearts")],
        [{ type: "card", card: card("6", "clubs") }],
      );

      const result = applyAction(state, "p0", {
        type: "capture",
        card: card("6", "hearts"),
        houseIds: [],
        looseCards: [card("6", "clubs")],
      });

      if ("error" in result) throw new Error(result.error);
      expect(result.floor).toHaveLength(0);
      expect(result.seats[0].sweepPoints).toBe(50);
    });

    it("does not count a sweep if any floor item remains", () => {
      const state = twoPlayerState(
        [card("6", "hearts")],
        [
          { type: "card", card: card("6", "clubs") },
          { type: "card", card: card("9", "diamonds") },
        ],
      );

      const result = applyAction(state, "p0", {
        type: "capture",
        card: card("6", "hearts"),
        houseIds: [],
        looseCards: [card("6", "clubs")],
      });

      if ("error" in result) throw new Error(result.error);
      expect(result.floor).toHaveLength(1);
      expect(result.seats[0].sweepPoints).toBe(0);
    });

    it("awards only the reduced first-play bonus when the bidder sweeps the initial floor", () => {
      // Calls applyCapture directly (not applyAction) so this test isolates
      // the sweep-bonus tiering logic from apply-action's completeDeal
      // side effect, which fires whenever pendingBidValue is set.
      const state = makeState({
        playerCount: 2,
        seats: [
          makeSeat({ playerId: "p0", hand: [card("6", "hearts")] }),
          makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
        ],
        floor: [{ type: "card", card: card("6", "clubs") }],
        turn: 0,
        pendingBidValue: 6,
      });

      const result = applyCapture(state, 0, {
        type: "capture",
        card: card("6", "hearts"),
        houseIds: [],
        looseCards: [card("6", "clubs")],
      });

      if ("error" in result) throw new Error(result.error);
      expect(result.seats[0].sweepPoints).toBe(25);
    });

    it("awards no bonus for a sweep on the very last play of the round", () => {
      const state = makeState({
        playerCount: 2,
        seats: [
          makeSeat({ playerId: "p0", hand: [card("6", "hearts")] }),
          makeSeat({ playerId: "p1", hand: [], reserveHand: [] }),
        ],
        floor: [{ type: "card", card: card("6", "clubs") }],
        deck: [],
        turn: 0,
      });

      const result = applyAction(state, "p0", {
        type: "capture",
        card: card("6", "hearts"),
        houseIds: [],
        looseCards: [card("6", "clubs")],
      });

      if ("error" in result) throw new Error(result.error);
      expect(result.seats[0].sweepPoints).toBe(0);
    });
  });
});
