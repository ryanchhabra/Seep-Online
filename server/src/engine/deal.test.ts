import { describe, expect, it } from "vitest";
import { CAPTURE_VALUE } from "@seep/shared";
import { createGame } from "./create-game";
import {
  completeDeal,
  dealNewRound,
  maybeSwapReserveHands,
  nextDealerSeat,
} from "./deal";
import { card, makeSeat, makeState } from "./test-helpers";

describe("nextDealerSeat", () => {
  it("keeps the same dealer when their team is still behind or tied", () => {
    const state = makeState({
      playerCount: 4,
      dealerSeat: 0,
      scores: { 0: 10, 1: 10 },
      status: "round-over",
    });
    expect(nextDealerSeat(state)).toBe(0);

    const behind = makeState({
      playerCount: 4,
      dealerSeat: 0,
      scores: { 0: 5, 1: 20 },
      status: "round-over",
    });
    expect(nextDealerSeat(behind)).toBe(0);
  });

  it("passes the deal to the next seat once the dealing team is ahead", () => {
    const state = makeState({
      playerCount: 4,
      dealerSeat: 0,
      scores: { 0: 30, 1: 10 },
      status: "round-over",
    });
    expect(nextDealerSeat(state)).toBe(1);
  });

  it("passes the deal to the partner of whoever would have dealt without the baazi", () => {
    // Per pagat's own worked example: dealer's team takes the lead, so the
    // deal would normally pass to the next seat right (here, seat 1) — but
    // because that lead won the baazi outright, it goes one step further,
    // to seat 1's partner (seat 3) instead of seat 1 itself.
    const state = makeState({
      playerCount: 4,
      dealerSeat: 0,
      scores: { 0: 110, 1: 10 },
      status: "game-over",
    });
    expect(nextDealerSeat(state)).toBe(3);
  });

  it("in 2-player mode, the same partner-shift rule is applied with 'partner' standing in for 'the other player'", () => {
    // Normally the deal passes to seat 1 (dealing team is ahead). The
    // partner-shift then maps seat 1 to *its* "partner" — the only other
    // seat in a 2-player game is seat 0 — landing back on the original
    // dealer. This is the same rule as the 4-player case, mechanically
    // applied to a 2-seat table; it isn't a special case.
    const state = makeState({
      playerCount: 2,
      dealerSeat: 0,
      scores: { 0: 110, 1: 10 },
      status: "game-over",
    });
    expect(nextDealerSeat(state)).toBe(0);
  });
});

describe("dealNewRound", () => {
  it("deals the floor and only the bidder's hand, leaving the rest hidden and undealt", () => {
    const state = dealNewRound(createGame(4, { seed: 42 }));

    expect(state.status).toBe("bidding");
    expect(state.floor).toHaveLength(0);
    expect(state.pendingFloorCards).toHaveLength(4);

    const bidderSeat = state.turn;
    expect(bidderSeat).toBe((state.dealerSeat + 1) % 4);
    state.seats.forEach((seat, i) => {
      expect(seat.hand).toHaveLength(i === bidderSeat ? 4 : 0);
      expect(seat.reserveHand).toHaveLength(0);
    });
    expect(state.deck).toHaveLength(52 - 4 - 4);
  });

  it("deals every card exactly once with no duplicates", () => {
    const state = dealNewRound(createGame(4, { seed: 7 }));
    const allCards = [
      ...state.pendingFloorCards,
      ...state.seats.flatMap((s) => s.hand),
      ...state.deck,
    ];
    const keys = allCards.map((c) => `${c.rank}-${c.suit}`);
    expect(new Set(keys).size).toBe(52);
  });

  it("is deterministic for a given seed", () => {
    const a = dealNewRound(createGame(4, { seed: 123 }));
    const b = dealNewRound(createGame(4, { seed: 123 }));
    expect(a.pendingFloorCards).toEqual(b.pendingFloorCards);
    expect(a.seats.map((s) => s.hand)).toEqual(b.seats.map((s) => s.hand));
    expect(a.deck).toEqual(b.deck);
  });

  it("always deals the bidder a hand with at least one card worth 9 or more", () => {
    // A random 4-card hand has roughly a 13% chance of having nothing >= 9,
    // so sampling many seeds gives strong confidence the reshuffle-on-no-
    // valid-bid loop actually works, not just that it happened not to fire.
    for (let seed = 0; seed < 200; seed++) {
      const state = dealNewRound(createGame(4, { seed }));
      const bidderSeat = state.turn;
      const hasBiddableCard = state.seats[bidderSeat].hand.some(
        (c) => CAPTURE_VALUE[c.rank] >= 9,
      );
      expect(hasBiddableCard).toBe(true);
    }
  });

  it("rotates the dealer each round per the losing-team rule", () => {
    let state = createGame(4, { seed: 5 });
    expect(state.dealerSeat).toBe(3);

    state = dealNewRound(state);
    const firstDealer = state.dealerSeat;
    expect(state.turn).toBe((firstDealer + 1) % 4);

    state = { ...state, status: "round-over" as const };
    state = dealNewRound(state);
    // Tied 0-0, so the same dealer deals again.
    expect(state.dealerSeat).toBe(firstDealer);
  });
});

describe("completeDeal", () => {
  it("gives the bidder 8 more cards and everyone else a full 12, splitting the rest evenly", () => {
    const ranks = [
      "A",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "J",
      "Q",
      "K",
    ] as const;
    const suits = ["hearts", "diamonds", "clubs", "spades"] as const;
    let cursor = 0;
    const nextCard = () => {
      const c = card(ranks[cursor % 13], suits[Math.floor(cursor / 13) % 4]);
      cursor++;
      return c;
    };

    const bidderCards = [nextCard(), nextCard(), nextCard(), nextCard()];
    const deck = Array.from({ length: 44 }, () => nextCard());

    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({ playerId: "p0", hand: bidderCards }),
        makeSeat({ playerId: "p1", hand: [] }),
        makeSeat({ playerId: "p2", hand: [] }),
        makeSeat({ playerId: "p3", hand: [] }),
      ],
      deck,
      status: "bidding",
    });

    const result = completeDeal(state);
    expect(result.seats[0].hand).toHaveLength(4 + 8);
    expect(result.seats[1].hand).toHaveLength(12);
    expect(result.seats[2].hand).toHaveLength(12);
    expect(result.seats[3].hand).toHaveLength(12);
    expect(result.deck).toHaveLength(0);
    expect(result.status).toBe("playing");
    result.seats.forEach((seat) => expect(seat.reserveHand).toHaveLength(0));
  });

  it("in 2-player mode, also deals a hidden 12-card reserve hand to each seat", () => {
    const ranks = [
      "A",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "10",
      "J",
      "Q",
      "K",
    ] as const;
    const suits = ["hearts", "diamonds", "clubs", "spades"] as const;
    let cursor = 0;
    const nextCard = () => {
      const c = card(ranks[cursor % 13], suits[Math.floor(cursor / 13) % 4]);
      cursor++;
      return c;
    };

    const bidderCards = [nextCard(), nextCard(), nextCard(), nextCard()];
    const deck = Array.from({ length: 44 }, () => nextCard());

    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: bidderCards }),
        makeSeat({ playerId: "p1", hand: [] }),
      ],
      deck,
      status: "bidding",
    });

    const result = completeDeal(state);
    expect(result.seats[0].hand).toHaveLength(4 + 8);
    expect(result.seats[0].reserveHand).toHaveLength(12);
    expect(result.seats[1].hand).toHaveLength(12);
    expect(result.seats[1].reserveHand).toHaveLength(12);
    expect(result.deck).toHaveLength(0);
  });
});

describe("maybeSwapReserveHands", () => {
  it("swaps the reserve hand into play once both active hands are empty (2-player only)", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [],
          reserveHand: [card("K", "spades")],
        }),
        makeSeat({
          playerId: "p1",
          hand: [],
          reserveHand: [card("Q", "spades")],
        }),
      ],
    });

    const result = maybeSwapReserveHands(state);
    expect(result.seats[0].hand).toEqual([card("K", "spades")]);
    expect(result.seats[0].reserveHand).toHaveLength(0);
    expect(result.seats[1].hand).toEqual([card("Q", "spades")]);
    expect(result.seats[1].reserveHand).toHaveLength(0);
  });

  it("does nothing while any active hand still has cards", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({
          playerId: "p0",
          hand: [card("2", "clubs")],
          reserveHand: [card("K", "spades")],
        }),
        makeSeat({
          playerId: "p1",
          hand: [],
          reserveHand: [card("Q", "spades")],
        }),
      ],
    });

    expect(maybeSwapReserveHands(state)).toEqual(state);
  });

  it("does nothing once reserve hands are also empty", () => {
    const state = makeState({
      playerCount: 2,
      seats: [
        makeSeat({ playerId: "p0", hand: [], reserveHand: [] }),
        makeSeat({ playerId: "p1", hand: [], reserveHand: [] }),
      ],
    });

    expect(maybeSwapReserveHands(state)).toEqual(state);
  });

  it("is a no-op in 4-player mode", () => {
    const state = makeState({
      playerCount: 4,
      seats: [
        makeSeat({ playerId: "p0", hand: [], reserveHand: [] }),
        makeSeat({ playerId: "p1", hand: [], reserveHand: [] }),
        makeSeat({ playerId: "p2", hand: [], reserveHand: [] }),
        makeSeat({ playerId: "p3", hand: [], reserveHand: [] }),
      ],
    });

    expect(maybeSwapReserveHands(state)).toEqual(state);
  });
});
