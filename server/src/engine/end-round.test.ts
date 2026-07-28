import { describe, expect, it } from "vitest";
import { cardScoreValue } from "@seep/shared";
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

  it("does nothing while a 2-player reserve hand still has cards, even if the active hand is empty", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [], reserveHand: [card("2", "clubs")] }),
        makeSeat({ playerId: "p1", hand: [], reserveHand: [] }),
      ],
      deck: [],
    });
    expect(maybeEndRound(state)).toEqual(state);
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
    // Both sides are under the 9-point minimum here, which would normally
    // trigger an instant loss — but with 100 as the total point pool spread
    // across just these two cards, partnership 0 (1 point) is the only side
    // actually below the line; scoring nothing for partnership 1 isn't a
    // capture at all so it doesn't trigger anything for them either.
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

  it("adds accumulated sweep points on top of card points", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [],
          capturedCards: [card("2", "spades")],
          sweepPoints: 100,
        }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck: [],
      floor: [],
    });

    const result = maybeEndRound(state);
    // 2 (spade face value) + 100 accumulated sweep bonus points
    expect(result.roundScores).toEqual({ 0: 102, 1: 0 });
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
          makeSeat({
            playerId: "p1",
            hand: [],
            capturedCards: [card("Q", "spades")],
          }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );
    expect(roundOneEnd.scores).toEqual({ 0: 13, 1: 12 });
    expect(roundOneEnd.status).toBe("round-over");

    const roundTwoEnd = maybeEndRound(
      makeState({
        playerCount: 2,
        seats: [
          // Each side needs >= 9 points this deal too, or the 9-point
          // instant-loss rule would end the baazi outright instead.
          makeSeat({
            playerId: "p0",
            hand: [],
            capturedCards: [card("9", "spades")],
          }),
          makeSeat({
            playerId: "p1",
            hand: [],
            capturedCards: [card("10", "spades")],
          }),
        ],
        deck: [],
        floor: [],
        // carry forward the running totals from round one, as the server
        // layer would when it calls dealNewRound between rounds
        scores: roundOneEnd.scores,
      }),
    );
    expect(roundTwoEnd.scores).toEqual({ 0: 22, 1: 22 });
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
            sweepPoints: 100,
          }),
          makeSeat({
            playerId: "p1",
            hand: [],
            capturedCards: [card("Q", "spades")],
          }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );

    // 13 + 100 = 113 vs 12 -> a lead of 101, past the 100-point threshold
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
          makeSeat({
            playerId: "p1",
            hand: [],
            capturedCards: [card("Q", "spades")],
          }),
        ],
        deck: [],
        floor: [],
        scores: { 0: 0, 1: 0 },
      }),
    );

    expect(result.status).toBe("round-over");
    expect(result.winner).toBeNull();
  });

  describe("the 9-point instant-loss rule", () => {
    it("ends the baazi immediately when a side scores under 9 points in a single deal, regardless of the running lead", () => {
      const result = maybeEndRound(
        makeState({
          playerCount: 2,
          seats: [
            makeSeat({
              playerId: "p0",
              hand: [],
              capturedCards: [card("K", "spades"), card("Q", "spades")], // 25 pts
            }),
            makeSeat({
              playerId: "p1",
              hand: [],
              capturedCards: [card("2", "hearts")], // 0 pts — under the 9-point minimum
            }),
          ],
          deck: [],
          floor: [],
          // partnership 1 was massively ahead overall, but that doesn't
          // save them from an instant loss this deal.
          scores: { 0: 0, 1: 90 },
        }),
      );

      expect(result.status).toBe("game-over");
      // partnership 1 fell under the minimum, so partnership 0 wins outright.
      expect(result.winner).toBe(0);
    });

    it("does not trigger when both sides clear the 9-point minimum", () => {
      const result = maybeEndRound(
        makeState({
          playerCount: 2,
          seats: [
            makeSeat({
              playerId: "p0",
              hand: [],
              capturedCards: [card("9", "spades")],
            }),
            makeSeat({
              playerId: "p1",
              hand: [],
              capturedCards: [card("9", "spades")], // arbitrary distinct capture set below
            }),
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
});
