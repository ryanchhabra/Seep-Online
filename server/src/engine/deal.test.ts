import { describe, expect, it } from "vitest";
import { createGame } from "./create-game";
import { dealNewRound, maybeRedealHands } from "./deal";
import { applyAction } from "./apply-action";
import { card, makeSeat, makeState } from "./test-helpers";

describe("dealNewRound", () => {
  it("deals 4 floor cards and 4 cards per seat, leaving the rest in the deck", () => {
    const state = dealNewRound(createGame(4, { seed: 42 }));

    expect(state.floor).toHaveLength(4);
    state.seats.forEach((seat) => expect(seat.hand).toHaveLength(4));
    expect(state.deck).toHaveLength(52 - 4 - 4 * 4);
    expect(state.status).toBe("playing");
  });

  it("deals every card exactly once with no duplicates", () => {
    const state = dealNewRound(createGame(4, { seed: 7 }));
    const allCards = [
      ...state.floor.map((f) => (f.type === "card" ? f.card : null)),
      ...state.seats.flatMap((s) => s.hand),
      ...state.deck,
    ];
    const keys = allCards.map((c) => `${c!.rank}-${c!.suit}`);
    expect(new Set(keys).size).toBe(52);
  });

  it("is deterministic for a given seed", () => {
    const a = dealNewRound(createGame(4, { seed: 123 }));
    const b = dealNewRound(createGame(4, { seed: 123 }));
    expect(a.floor).toEqual(b.floor);
    expect(a.seats.map((s) => s.hand)).toEqual(b.seats.map((s) => s.hand));
    expect(a.deck).toEqual(b.deck);
  });

  it("gives the first turn to the seat left of the dealer, and rotates the dealer each round", () => {
    let state = createGame(4, { seed: 5 });
    expect(state.dealerSeat).toBe(3);

    state = dealNewRound(state);
    expect(state.dealerSeat).toBe(0);
    expect(state.turn).toBe(1);

    // Simulate the round ending, then deal again — dealer should rotate to seat 1.
    state = { ...state, status: "round-over" as const };
    state = dealNewRound(state);
    expect(state.dealerSeat).toBe(1);
    expect(state.turn).toBe(2);
  });
});

describe("maybeRedealHands", () => {
  it("deals another 4-per-seat batch once all hands are empty and cards remain", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({ playerId: "p0", hand: [] }),
        makeSeat({ playerId: "p1", hand: [] }),
        makeSeat({ playerId: "p2", hand: [] }),
        makeSeat({ playerId: "p3", hand: [] }),
      ],
      deck: Array.from({ length: 16 }, () => card("2", "clubs")),
    });

    const result = maybeRedealHands(state);
    result.seats.forEach((seat) => expect(seat.hand).toHaveLength(4));
    expect(result.deck).toHaveLength(0);
  });

  it("does nothing if hands aren't all empty", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [card("3", "clubs"), card("4", "clubs")],
    });

    expect(maybeRedealHands(state)).toEqual(state);
  });

  it("does nothing if the deck is empty", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [] }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [],
    });

    expect(maybeRedealHands(state)).toEqual(state);
  });
});

describe("full round completion (integration)", () => {
  it("plays an entire round to completion by always dropping, ending 0-0 since nobody ever captured", () => {
    let state = dealNewRound(createGame(4, { seed: 99 }));
    let safetyCounter = 0;

    while (state.status === "playing") {
      safetyCounter++;
      if (safetyCounter > 500) {
        throw new Error("Round never completed — possible infinite loop");
      }

      const seat = state.turn;
      const playerId = state.seats[seat].playerId;
      const cardToPlay = state.seats[seat].hand[0];

      const result = applyAction(state, playerId, {
        type: "drop",
        card: cardToPlay,
      });
      if ("error" in result) throw new Error(result.error);
      state = result;
    }

    expect(state.status).toBe("round-over");
    expect(state.deck).toHaveLength(0);
    state.seats.forEach((seat) => expect(seat.hand).toHaveLength(0));
    // Nobody ever captured, so the entire floor (all 52 cards) is an
    // unclaimed leftover and scores nothing for either side.
    expect(state.lastCapturerSeat).toBeNull();
    expect(state.roundScores).toEqual({ 0: 0, 1: 0 });
    expect(state.scores).toEqual({ 0: 0, 1: 0 });
  });
});
