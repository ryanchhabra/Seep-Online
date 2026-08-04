import { describe, expect, it } from "vitest";
import { applySubmitBid } from "./bid";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

describe("applySubmitBid", () => {
  it("sets both pendingBidValue and roundBidValue, and reveals the floor", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("J", "hearts")] }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      status: "bidding",
      pendingFloorCards: [card("2", "clubs")],
      turn: 0,
    });

    const result = applySubmitBid(state, 0, { type: "bid", value: 11 });

    if ("error" in result) throw new Error(result.error);
    expect(result.pendingBidValue).toBe(11);
    expect(result.roundBidValue).toBe(11);
    expect(result.floor).toEqual([{ type: "card", card: card("2", "clubs") }]);
    expect(result.pendingFloorCards).toEqual([]);
    expect(result.status).toBe("playing");
  });
});

describe("roundBidValue visibility across the round", () => {
  it("keeps roundBidValue set after the opening move resolves, unlike pendingBidValue which clears", () => {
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
      roundBidValue: 11,
      deck: [],
    });

    const result = applyAction(state, "p0", {
      type: "drop",
      card: card("J", "clubs"),
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.pendingBidValue).toBeNull();
    expect(result.roundBidValue).toBe(11);
  });
});
