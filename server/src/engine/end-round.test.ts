import { describe, expect, it } from "vitest";
import { cardScoreValue, SWEEP_BONUS_POINTS } from "@seep/shared";
import { maybeEndRound } from "./end-round";
import { createDeck } from "./deck";
import { card, makeSeat, makeState } from "./test-helpers";

describe("cardScoreValue", () => {
  it("sums to exactly 100 points across the full 52-card deck", () => {
    const total = createDeck().reduce((sum, c) => sum + cardScoreValue(c), 0);
    expect(total).toBe(100);
  });

  it("scores spades at face value", () => {
    expect(cardScoreValue(card("A", "spades"))).toBe(1);
    expect(cardScoreValue(card("K", "spades"))).toBe(13);
  });

  it("scores non-spade aces at 1 point", () => {
    expect(cardScoreValue(card("A", "hearts"))).toBe(1);
    expect(cardScoreValue(card("A", "diamonds"))).toBe(1);
    expect(cardScoreValue(card("A", "clubs"))).toBe(1);
  });

  it("scores the 10 of diamonds (Dahla) at 6 points", () => {
    expect(cardScoreValue(card("10", "diamonds"))).toBe(6);
  });

  it("scores every other non-spade card at 0 points", () => {
    expect(cardScoreValue(card("10", "hearts"))).toBe(0);
    expect(cardScoreValue(card("K", "clubs"))).toBe(0);
  });
});

describe("maybeEndRound", () => {
  it("does nothing while hands still have cards or the deck isn't empty", () => {
    const state = makeState({
      seats: [makeSeat({ hand: [card("2", "clubs")] })],
      deck: [],
    });
    expect(maybeEndRound(state)).toEqual(state);

    const state2 = makeState({
      seats: [makeSeat({ hand: [] })],
      deck: [card("2", "clubs")],
    });
    expect(maybeEndRound(state2)).toEqual(state2);
  });

  it("awards leftover floor cards to the last capturer", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [],
          capturedCards: [card("A", "hearts")],
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [],
      floor: [{ type: "card", card: card("K", "clubs") }],
      lastCapturerSeat: 0,
    });

    const result = maybeEndRound(state);

    expect(result.floor).toHaveLength(0);
    expect(result.seats[0].capturedCards).toEqual([
      card("A", "hearts"),
      card("K", "clubs"),
    ]);
    // A(hearts)=1pt, K(clubs)=0pt (non-spade, non-ace) -> partnership 0 = 1
    expect(result.roundScores).toEqual({ 0: 1, 1: 0 });
    expect(result.scores).toEqual({ 0: 1, 1: 0 });
  });

  it("scores nothing for leftover floor cards when nobody ever captured", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [] }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [],
      floor: [{ type: "card", card: card("K", "spades") }],
      lastCapturerSeat: null,
    });

    const result = maybeEndRound(state);
    expect(result.floor).toHaveLength(0);
    expect(result.roundScores).toEqual({ 0: 0, 1: 0 });
  });

  it("adds a sweep bonus per sweep on top of card points", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [],
          capturedCards: [card("2", "spades")],
          sweeps: 2,
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [],
      floor: [],
    });

    const result = maybeEndRound(state);
    // 2 (spade face value) + 2 sweeps * SWEEP_BONUS_POINTS
    expect(result.roundScores).toEqual({ 0: 2 + 2 * SWEEP_BONUS_POINTS, 1: 0 });
  });

  it("accumulates cumulative scores across multiple rounds of the same baazi", () => {
    const roundOneEnd = maybeEndRound(
      makeState({
        playerCount: 2,
        seats: [
          makeSeat({
            playerId: "p0",
            hand: [],
            capturedCards: [card("K", "spades")],
          }),
          makeSeat({ playerId: "p1", hand: [] }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );
    expect(roundOneEnd.scores).toEqual({ 0: 13, 1: 0 });
    expect(roundOneEnd.status).toBe("round-over");

    const roundTwoEnd = maybeEndRound(
      makeState({
        playerCount: 2,
        seats: [
          makeSeat({ playerId: "p0", hand: [] }),
          makeSeat({
            playerId: "p1",
            hand: [],
            capturedCards: [card("Q", "spades")],
          }),
        ],
        deck: [],
        floor: [],
        // carry forward the running totals from round one, as the server
        // layer would when it calls dealNewRound between rounds
        scores: roundOneEnd.scores,
      }),
    );
    expect(roundTwoEnd.scores).toEqual({ 0: 13, 1: 12 });
    expect(roundTwoEnd.status).toBe("round-over");
  });

  it("declares game-over once a partnership's cumulative lead reaches the baazi threshold", () => {
    const result = maybeEndRound(
      makeState({
        playerCount: 2,
        seats: [
          makeSeat({
            playerId: "p0",
            hand: [],
            capturedCards: [card("K", "spades")],
            sweeps: 4,
          }),
          makeSeat({ playerId: "p1", hand: [] }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );

    // 13 + 4*25 = 113 >= 100 point lead
    expect(result.scores[0] - result.scores[1]).toBeGreaterThanOrEqual(100);
    expect(result.status).toBe("game-over");
    expect(result.winner).toBe(0);
  });

  it("stays in round-over status when no partnership has a 100+ point lead yet", () => {
    const result = maybeEndRound(
      makeState({
        playerCount: 2,
        seats: [
          makeSeat({
            playerId: "p0",
            hand: [],
            capturedCards: [card("K", "spades")],
          }),
          makeSeat({ playerId: "p1", hand: [] }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );

    expect(result.status).toBe("round-over");
    expect(result.winner).toBeNull();
  });
});
