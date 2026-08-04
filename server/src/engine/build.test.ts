import { describe, expect, it } from "vitest";
import type { House } from "@seep/shared";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

// Filler cards keep hands non-empty across chained moves so tests that
// apply two actions in sequence don't accidentally trigger the "all hands
// empty" end-of-round check mid-test.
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

function house(overrides: Partial<House> = {}): House {
  return {
    id: "house-1",
    value: 9,
    cards: [],
    cemented: false,
    owners: ["p0"],
    ...overrides,
  };
}

describe("build: establishing a new house", () => {
  it("creates an ordinary house owned solely by the builder", () => {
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
          cemented: false,
          owners: ["p0"],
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

  it("rejects a house value outside 9-13", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("2", "diamonds")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("2", "spades") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("2", "spades")],
      declaredValue: 6,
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

  it("rejects establishing a house with zero floor cards", () => {
    const state = fourPlayerState(
      [
        [card("9", "hearts"), card("9", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("9", "hearts"),
      floorCards: [],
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
      houseIds: ["house-1"],
      looseCards: [],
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

describe("build: combining a card with a floor card of the same value", () => {
  it("establishes a cemented house directly, without the floor card needing to sum with the played card", () => {
    const state = fourPlayerState(
      [
        [card("J", "hearts"), card("J", "diamonds")], // p0 plays one J onto the floor J, keeps the other
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("J", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("J", "hearts"),
      floorCards: [card("J", "clubs")],
      declaredValue: 11,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.value).toBe(11);
    expect(item.house.cemented).toBe(true);
    expect(item.house.owners).toEqual(["p0"]);
    expect(item.house.cards).toEqual([
      card("J", "hearts"),
      card("J", "clubs"),
    ]);
    expect(result.seats[0].hand).toEqual([card("J", "diamonds")]);
  });

  it("still rejects a declared value the combined cards can't fully split into", () => {
    const state = fourPlayerState(
      [
        [card("J", "hearts"), card("J", "diamonds")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [{ type: "card", card: card("9", "clubs") }],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("J", "hearts"),
      floorCards: [card("9", "clubs")],
      declaredValue: 11,
    });

    expect(result).toHaveProperty("error");
  });
});

describe("build: cementing an ordinary house", () => {
  it("lets the existing owner top it up, requiring a spare matching card", () => {
    const state = fourPlayerState(
      [
        [card("2", "spades"), card("9", "diamonds")], // p0 owns house-1, adds a 2, must keep a 9
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
        { type: "card", card: card("7", "diamonds") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("2", "spades"),
      floorCards: [card("7", "diamonds")],
      targetHouseId: "house-1",
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.cemented).toBe(true);
    expect(item.house.owners).toEqual(["p0"]);
    expect(item.house.value).toBe(9);
  });

  it("rejects cementing your own house without a spare matching card left", () => {
    const state = fourPlayerState(
      [
        [card("2", "spades")], // no 9 left after playing
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
        { type: "card", card: card("7", "diamonds") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("2", "spades"),
      floorCards: [card("7", "diamonds")],
      targetHouseId: "house-1",
      declaredValue: 9,
    });

    expect(result).toHaveProperty("error");
  });

  it("lets a partner add to the house freely, without becoming a co-owner", () => {
    // p0 and p2 are partners (seats 0 and 2 in 4-player mode).
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "spades"), card("2", "diamonds")], // p2 adds a 2, no retention needed
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
        { type: "card", card: card("7", "diamonds") },
      ],
    );
    const seeded = { ...state, turn: 2 };

    const result = applyAction(seeded, "p2", {
      type: "build",
      card: card("2", "spades"),
      floorCards: [card("7", "diamonds")],
      targetHouseId: "house-1",
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.owners).toEqual(["p0"]);
    // p2 needed no retained spare, so their other card is untouched.
    expect(result.seats[2].hand).toEqual([card("2", "diamonds")]);
  });

  it("makes an opponent who cements a co-owner, requiring them to retain a spare", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("2", "spades"), card("9", "clubs")], // p1 (opponent of p0) cements, retains a 9
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
        { type: "card", card: card("7", "diamonds") },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("2", "spades"),
      floorCards: [card("7", "diamonds")],
      targetHouseId: "house-1",
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.owners.sort()).toEqual(["p0", "p1"]);
  });
});

describe("build: breaking an ordinary house", () => {
  it("lets a non-owner raise the value, seizing sole ownership", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("3", "spades"), card("Q", "clubs")], // p1 breaks the 9-house to 12, keeps a Q
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("3", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 12,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.value).toBe(12);
    expect(item.house.owners).toEqual(["p1"]);
    expect(item.house.cemented).toBe(false);
    expect(item.house.cards).toEqual([
      card("4", "clubs"),
      card("5", "hearts"),
      card("3", "spades"),
    ]);
  });

  it("rejects breaking your own house", () => {
    const state = fourPlayerState(
      [
        [card("3", "spades"), card("Q", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("3", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 12,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects lowering a house's value", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("A", "spades")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("A", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 1,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects breaking a house above value 13", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("K", "spades")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 12,
            cards: [card("Q", "clubs")],
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("K", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 25,
    });

    expect(result).toHaveProperty("error");
  });

  it("rejects breaking using a loose floor card, even if the sum would otherwise work out", () => {
    // Breaking raises a house's value with a single card from hand only —
    // per the rules, loose floor cards can never be combined into a break,
    // even when they'd add up to a plausible new value.
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("A", "spades")], // 9-house + ace(1) + loose 2 = 12, but this isn't allowed
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
        { type: "card", card: card("2", "diamonds") },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("A", "spades"),
      floorCards: [card("2", "diamonds")],
      targetHouseId: "house-1",
      declaredValue: 12,
    });

    expect(result).toHaveProperty("error");
  });

  it("requires the breaker to retain a matching card for the new value", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("3", "spades")], // nothing left to match a 12-house
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("3", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 12,
    });

    expect(result).toHaveProperty("error");
  });
});

describe("build: cemented houses can never be broken", () => {
  it("rejects raising a cemented house's value", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("3", "spades"), card("9", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            cemented: true,
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("3", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 12,
    });

    expect(result).toHaveProperty("error");
  });

  it("allows matching its exact value, cementing further with the same ownership rules", () => {
    const state = fourPlayerState(
      [
        [card("2", "clubs")],
        [card("9", "spades"), card("9", "clubs")], // opponent cements again, retains a 9
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        {
          type: "house",
          house: house({
            value: 9,
            cards: [card("4", "clubs"), card("5", "hearts")],
            cemented: true,
            owners: ["p0"],
          }),
        },
      ],
    );
    const seeded = { ...state, turn: 1 };

    const result = applyAction(seeded, "p1", {
      type: "build",
      card: card("9", "spades"),
      floorCards: [],
      targetHouseId: "house-1",
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.cemented).toBe(true);
    expect(item.house.owners.sort()).toEqual(["p0", "p1"]);
  });
});

describe("build: auto-merge invariant", () => {
  it("merges a build that collides with an existing separate house of the same value into one cemented house", () => {
    const state = fourPlayerState(
      [
        [card("5", "hearts"), card("Q", "clubs")], // p0 builds a 12-house...
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        { type: "card", card: card("7", "spades") }, // ...combined with this 7
        {
          type: "house",
          house: house({
            id: "house-existing",
            value: 12,
            cards: [card("Q", "hearts")],
            owners: ["p1"],
          }),
        },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("5", "hearts"),
      floorCards: [card("7", "spades")],
      declaredValue: 12,
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(1);
    const item = result.floor[0];
    if (item.type !== "house") throw new Error("expected a house");
    expect(item.house.cemented).toBe(true);
    expect(item.house.value).toBe(12);
    expect(item.house.owners.sort()).toEqual(["p0", "p1"]);
    expect(item.house.cards).toEqual(
      expect.arrayContaining([
        card("5", "hearts"),
        card("7", "spades"),
        card("Q", "hearts"),
      ]),
    );
  });

  it("folds in every disjoint stray match of the new value, not just the first", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("K", "clubs")], // p0 builds a king-house (13)...
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        { type: "card", card: card("9", "spades") }, // ...combined with this 9
        { type: "card", card: card("K", "diamonds") }, // stray loose king (13 alone)
        { type: "card", card: card("6", "hearts") }, // stray loose 6+7 (13 together)
        { type: "card", card: card("7", "clubs") },
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("9", "spades")],
      declaredValue: 13,
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(1);
    const item = result.floor[0];
    if (item.type !== "house") throw new Error("expected a house");
    expect(item.house.cemented).toBe(true);
    expect(item.house.owners).toEqual(["p0"]);
    expect(item.house.cards).toEqual(
      expect.arrayContaining([
        card("4", "hearts"),
        card("9", "spades"),
        card("K", "diamonds"),
        card("6", "hearts"),
        card("7", "clubs"),
      ]),
    );
  });

  it("folds in a stray loose card matching the new value, cementing without adding an owner", () => {
    const state = fourPlayerState(
      [
        [card("4", "hearts"), card("9", "clubs")], // p0 builds a 9-house...
        [card("2", "clubs")],
        [card("2", "clubs")],
        [card("2", "clubs")],
      ],
      [
        { type: "card", card: card("5", "spades") }, // ...combined with this 5
        { type: "card", card: card("9", "diamonds") }, // a stray loose 9 folds in
      ],
    );

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.floor).toHaveLength(1);
    const item = result.floor[0];
    if (item.type !== "house") throw new Error("expected a house");
    expect(item.house.cemented).toBe(true);
    // No prior owner existed for the stray loose card, so it doesn't add one.
    expect(item.house.owners).toEqual(["p0"]);
    expect(item.house.cards).toEqual(
      expect.arrayContaining([
        card("4", "hearts"),
        card("5", "spades"),
        card("9", "diamonds"),
      ]),
    );
  });
});
