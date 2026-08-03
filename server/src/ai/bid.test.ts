import { describe, expect, it } from "vitest";
import { applyAction, createGame, dealNewRound } from "../engine";
import { card, makeSeat, makeState } from "../engine/test-helpers";
import { toClientGameState } from "../rooms/redact";
import { chooseBid } from "./bid";

describe("chooseBid: correctness against the real engine", () => {
  it("always returns a value the engine accepts, across many seeded deals (4-player)", () => {
    for (let seed = 0; seed < 20; seed++) {
      const state = dealNewRound(createGame(4, { seed: seed * 7919 + 1 }));
      const bidderSeat = state.turn;
      const view = toClientGameState(state, bidderSeat);

      const value = chooseBid(view, bidderSeat, {
        samplesPerValue: 4,
        seed: seed * 13 + 1,
      });

      const result = applyAction(state, state.seats[bidderSeat].playerId, {
        type: "bid",
        value,
      });
      expect(result).not.toHaveProperty("error");
    }
  });

  it("always returns a value the engine accepts, across many seeded deals (2-player)", () => {
    for (let seed = 0; seed < 20; seed++) {
      const state = dealNewRound(createGame(2, { seed: seed * 104729 + 1 }));
      const bidderSeat = state.turn;
      const view = toClientGameState(state, bidderSeat);

      const value = chooseBid(view, bidderSeat, {
        samplesPerValue: 4,
        seed: seed * 13 + 1,
      });

      const result = applyAction(state, state.seats[bidderSeat].playerId, {
        type: "bid",
        value,
      });
      expect(result).not.toHaveProperty("error");
    }
  });
});

describe("chooseBid: EV-driven preference", () => {
  it("prefers a bid value it holds a spare of over one that fully depletes that value", () => {
    // Bidding 9 leaves a spare 9 behind after the forced opening move;
    // bidding 11 (the J) leaves none. All else equal, keeping a spare of
    // the committed value should sample as the better expected outcome.
    const state = makeState({
      playerCount: 4,
      status: "bidding",
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [
            card("9", "spades"),
            card("9", "hearts"),
            card("4", "clubs"),
            card("J", "diamonds"),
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
    const view = toClientGameState(state, 0);

    const value = chooseBid(view, 0, { samplesPerValue: 200, seed: 12345 });

    expect(value).toBe(9);
  });
});
