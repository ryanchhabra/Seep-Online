import { describe, expect, it } from "vitest";
import { applyAction } from "./apply-action";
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

describe("capture", () => {
  it("captures a single matching loose floor card", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("7", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      targets: [{ type: "card", card: card("7", "clubs") }],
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

  it("rejects capturing a card that isn't in hand", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("7", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("8", "hearts"),
      targets: [{ type: "card", card: card("7", "clubs") }],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects a capture whose target value doesn't match the played card", () => {
    const state = twoPlayerState(
      [card("7", "hearts")],
      [{ type: "card", card: card("8", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      targets: [{ type: "card", card: card("8", "clubs") }],
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects capturing a floor card that isn't actually on the floor", () => {
    const state = twoPlayerState([card("7", "hearts")], []);

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("7", "hearts"),
      targets: [{ type: "card", card: card("7", "clubs") }],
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
      targets: [
        { type: "card", card: card("7", "clubs") },
        { type: "card", card: card("7", "clubs") },
      ],
    });

    expect(result).toHaveProperty("error");
  });

  it("captures a matching house", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: {
            id: "house-1",
            value: 9,
            cards: [card("4", "clubs"), card("5", "spades")],
            builtBy: "p1",
          },
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      targets: [{ type: "house", houseId: "house-1" }],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("9", "hearts"),
      card("4", "clubs"),
      card("5", "spades"),
    ]);
  });

  it("rejects capturing a house whose declared value doesn't match", () => {
    const state = twoPlayerState(
      [card("9", "hearts")],
      [
        {
          type: "house",
          house: { id: "house-1", value: 8, cards: [], builtBy: "p1" },
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("9", "hearts"),
      targets: [{ type: "house", houseId: "house-1" }],
    });

    expect(result).toHaveProperty("error");
  });

  it("detects a sweep when the whole floor is captured in one move", () => {
    const state = twoPlayerState(
      [card("6", "hearts")],
      [
        { type: "card", card: card("6", "clubs") },
        {
          type: "house",
          house: {
            id: "house-1",
            value: 6,
            cards: [card("2", "diamonds"), card("4", "spades")],
            builtBy: "p1",
          },
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("6", "hearts"),
      targets: [
        { type: "card", card: card("6", "clubs") },
        { type: "house", houseId: "house-1" },
      ],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].sweeps).toBe(1);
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
      targets: [{ type: "card", card: card("6", "clubs") }],
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(1);
    expect(result.seats[0].sweeps).toBe(0);
  });
});
