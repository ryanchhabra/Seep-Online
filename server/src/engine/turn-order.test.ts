import { describe, expect, it } from "vitest";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

describe("turn order enforcement", () => {
  it("rejects an action from an unknown player", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("7", "hearts")] }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
      ],
      turn: 0,
    });

    const result = applyAction(state, "ghost", {
      type: "drop",
      card: card("7", "hearts"),
    });

    expect(result).toEqual({ error: "Unknown player" });
  });

  it("rejects an action when it isn't that player's turn", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("7", "hearts")] }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
      ],
      turn: 0,
    });

    const result = applyAction(state, "p1", {
      type: "drop",
      card: card("2", "clubs"),
    });

    expect(result).toEqual({ error: "It is not your turn" });
  });

  it("rejects any action when no round is in progress", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("7", "hearts")] }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
      ],
      turn: 0,
      status: "round-over",
    });

    const result = applyAction(state, "p0", {
      type: "drop",
      card: card("7", "hearts"),
    });

    expect(result).toEqual({ error: "No round is currently in progress" });
  });

  it("advances turn to the next seat, wrapping around at the end", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p1", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p2", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p3", hand: [card("7", "hearts")] }),
      ],
      turn: 3,
    });

    const result = applyAction(state, "p3", {
      type: "drop",
      card: card("7", "hearts"),
    });

    if ("error" in result) throw new Error(result.error);
    expect(result.turn).toBe(0);
  });
});
