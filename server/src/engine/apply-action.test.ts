import { describe, expect, it } from "vitest";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

describe("forced opening move (pendingBidValue)", () => {
  it("lets the opening build use a card other than the bid value, as long as the house is worth the bid", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("6", "hearts"), card("J", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      floor: [{ type: "card", card: card("5", "spades") }],
      turn: 0,
      pendingBidValue: 11,
      deck: [],
    });

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("6", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 11,
    });

    if ("error" in result) throw new Error(result.error);
    const item = result.floor.find((f) => f.type === "house");
    if (!item || item.type !== "house") throw new Error("expected a house");
    expect(item.house.value).toBe(11);
    expect(result.seats[0].hand).toEqual([card("J", "clubs")]);
    expect(result.pendingBidValue).toBeNull();
  });

  it("rejects an opening build whose resulting house doesn't match the bid value", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("4", "hearts"), card("9", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      floor: [{ type: "card", card: card("5", "spades") }],
      turn: 0,
      pendingBidValue: 11,
      deck: [],
    });

    const result = applyAction(state, "p0", {
      type: "build",
      card: card("4", "hearts"),
      floorCards: [card("5", "spades")],
      declaredValue: 9,
    });

    expect(result).toHaveProperty("error");
  });

  it("still requires the literal bid-value card for an opening capture", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("6", "hearts"), card("J", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      floor: [{ type: "card", card: card("6", "clubs") }],
      turn: 0,
      pendingBidValue: 11,
      deck: [],
    });

    const result = applyAction(state, "p0", {
      type: "capture",
      card: card("6", "hearts"),
      houseIds: [],
      looseCards: [card("6", "clubs")],
    });

    expect(result).toHaveProperty("error");
  });

  it("still requires the literal bid-value card for an opening drop", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("6", "hearts"), card("J", "clubs")],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      floor: [{ type: "card", card: card("2", "clubs") }],
      turn: 0,
      pendingBidValue: 11,
      deck: [],
    });

    const result = applyAction(state, "p0", {
      type: "drop",
      card: card("6", "hearts"),
    });

    expect(result).toHaveProperty("error");
  });
});
