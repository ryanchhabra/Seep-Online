import { describe, expect, it } from "vitest";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

// Filler cards keep both hands non-empty across a couple of moves so tests
// that chain two actions (e.g. build then capture) don't accidentally
// trigger the "all hands empty" end-of-round check mid-test.
function fourPlayerState(
  hands: ReturnType<typeof card>[][],
  floor: ReturnType<typeof makeState>["floor"],
) {
  return makeState({
    playerCount: 4,
    seats: hands.map((hand, i) => makeSeat({ playerId: `p${i}`, hand })),
    floor,
    turn: 0,
  });
}

describe("build", () => {
  it("creates a house whose value is the sum of the played card and the floor cards used", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("9", "clubs")], // p0: plays 4, must still hold a 9 to build value 9
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("5", "spades") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toEqual([
      {
        type: "house",
        house: {
          id: "house-1",
          value: 9,
          cards: [card("4", "hearts"), card("5", "spades")],
          builtBy: "p0",
        },
      },
    ]);
    expect(result.seats[0].hand).toEqual([card("9", "clubs")]);
    expect(result.turn).toBe(1);
    expect(result.nextHouseId).toBe(2);
  });

  it("rejects a declared value that doesn't match the combined total", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("9", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("5", "spades") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 8,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects a build whose value could never be captured (over 13)", () => {
    const state = fourPlayerState(
      [
        [card("K", "hearts"), card("K", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("Q", "spades") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("K", "hearts"),
      floorCards: [card("Q", "spades")],
      declaredValue: 25,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects building a value the builder can't eventually capture", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("2", "diamonds")], // no 9 left after playing the 4
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("5", "spades") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects building with a floor card that isn't available", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("9", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });

    expect(result).toHaveProperty("error");
  });

  it("lets ANY player capture a house later, not just its builder", () => {
    let state = fourPlayerState(
      [
        [card("4", "hearts"), card("9", "clubs")],
        [card("9", "hearts"), card("2", "diamonds")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("5", "spades") }],
    );

    const built = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });
    if ("error" in built) throw new Error(built.error);
    state = built;
    expect(state.turn).toBe(1);

    const captured = applyAction(state, "p1", {
      type: "capture",
      card: card("9", "hearts"),
      targets: [{ type: "house", houseId: "house-1" }],
    });
    if ("error" in captured) throw new Error(captured.error);

    expect(captured.floor).toHaveLength(0);
    expect(captured.seats[1].capturedCards).toEqual([
      card("9", "hearts"),
      card("4", "hearts"),
      card("5", "spades"),
    ]);
  });
});
