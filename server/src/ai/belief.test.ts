import { describe, expect, it } from "vitest";
import type { Card, FloorItem, GameState } from "@seep/shared";
import {
  applyAction,
  createDeck,
  createGame,
  dealNewRound,
  nextRandom,
} from "../engine";
import { cardValue } from "../engine/utils";
import { toClientGameState } from "../rooms/redact";
import { enumerateActions } from "./enumerate";
import { buildInfoSet, sampleDeterminization } from "./belief";

function pickRandom<T>(
  items: T[],
  seed: number,
): { item: T; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  const index = Math.min(items.length - 1, Math.floor(value * items.length));
  return { item: items[index], nextSeed };
}

function cardKey(c: Card): string {
  return `${c.rank}${c.suit}`;
}

/**
 * Plays random legal moves (using the already-verified enumerator from Part
 * 1) until reaching a "playing" state where at least one house on the floor
 * is owned by someone other than `viewerSeat` — exercising the
 * house-retention constraint — or gives up after `maxMoves`.
 */
function reachStateWithOwnedHouse(
  seed: number,
  playerCount: 2 | 4,
  viewerSeat: number,
  maxMoves: number,
): GameState | null {
  let state: GameState = dealNewRound(createGame(playerCount, { seed }));
  let rngSeed = seed + 1;

  for (let move = 0; move < maxMoves; move++) {
    if (state.status === "round-over") {
      state = dealNewRound(state);
      continue;
    }
    if (state.status === "game-over") return null;

    if (
      state.status === "playing" &&
      state.floor.some(
        (f) =>
          f.type === "house" &&
          f.house.owners.some(
            (id) =>
              state.seats.findIndex((s) => s.playerId === id) !== viewerSeat,
          ),
      )
    ) {
      return state;
    }

    const seat = state.turn;
    const playerId = state.seats[seat].playerId;
    const actions = enumerateActions(state, seat);
    const picked = pickRandom(actions, rngSeed);
    rngSeed = picked.nextSeed;
    const next = applyAction(state, playerId, picked.item);
    if ("error" in next) throw new Error(next.error);
    state = next;
  }
  return null;
}

function findStateWithOwnedHouse(
  playerCount: 2 | 4,
  viewerSeat: number,
): GameState {
  for (let seed = 0; seed < 300; seed++) {
    const state = reachStateWithOwnedHouse(
      seed * 104729 + 1,
      playerCount,
      viewerSeat,
      150,
    );
    if (state) return state;
  }
  throw new Error(
    "could not reach a state with an opponent-owned house across 300 seeded games",
  );
}

describe("buildInfoSet + sampleDeterminization", () => {
  for (const playerCount of [2, 4] as const) {
    it(`never invents, drops, or duplicates a card, and honors known constraints (${playerCount}-player)`, () => {
      const viewerSeat = 0;
      const state = findStateWithOwnedHouse(playerCount, viewerSeat);
      const view = toClientGameState(state, viewerSeat);
      const infoSet = buildInfoSet(view, viewerSeat);
      const fullDeck = new Set(createDeck().map(cardKey));

      expect(infoSet.houseConstraints.length).toBeGreaterThan(0);

      for (let trial = 0; trial < 20; trial++) {
        const { state: determinized } = sampleDeterminization(
          infoSet,
          1000 + trial,
        );

        const seen = new Map<string, number>();
        for (const seat of determinized.seats) {
          for (const c of [
            ...seat.hand,
            ...seat.reserveHand,
            ...seat.capturedCards,
          ]) {
            seen.set(cardKey(c), (seen.get(cardKey(c)) ?? 0) + 1);
          }
        }
        for (const item of determinized.floor) {
          const cards = item.type === "card" ? [item.card] : item.house.cards;
          for (const c of cards)
            seen.set(cardKey(c), (seen.get(cardKey(c)) ?? 0) + 1);
        }

        // Every card in the deck appears exactly once across the whole state.
        expect(seen.size).toBe(fullDeck.size);
        for (const key of fullDeck) expect(seen.get(key)).toBe(1);

        // Hand sizes match the observed counts exactly.
        determinized.seats.forEach((seat, i) => {
          expect(seat.hand.length).toBe(view.seats[i].handCount);
          expect(seat.reserveHand.length).toBe(view.seats[i].reserveHandCount);
        });

        // The bot's own hand is untouched.
        expect(determinized.seats[viewerSeat].hand).toEqual(infoSet.ownHand);

        // House-owner constraints hold (the fixture guarantees at least one).
        for (const item of determinized.floor) {
          if (item.type !== "house") continue;
          for (const ownerId of item.house.owners) {
            const ownerSeat = determinized.seats.findIndex(
              (s) => s.playerId === ownerId,
            );
            if (ownerSeat === viewerSeat) continue;
            expect(
              determinized.seats[ownerSeat].hand.some(
                (c) => cardValue(c) === item.house.value,
              ),
            ).toBe(true);
          }
        }

        // nextHouseId never collides with an id already on the floor.
        const existingIds = new Set(
          determinized.floor
            .filter(
              (f): f is Extract<FloorItem, { type: "house" }> =>
                f.type === "house",
            )
            .map((f) => f.house.id),
        );
        expect(existingIds.has(`house-${determinized.nextHouseId}`)).toBe(
          false,
        );
      }
    });
  }

  for (const playerCount of [2, 4] as const) {
    it(`handles the bidder's forced opening move, where the deck isn't fully dealt yet (${playerCount}-player)`, () => {
      // Right after a bid resolves, status is "playing" but pendingBidValue
      // is still set — completeDeal only runs once the forced move
      // resolves, so at this exact moment every other seat's hand is still
      // empty and most of the deck is unseen. buildInfoSet/sampleDetermin-
      // ization must handle this specially (see `deckNotYetDealt`).
      let state: GameState = dealNewRound(
        createGame(playerCount, { seed: 999 }),
      );
      const bidderSeat = state.turn;
      const bidValue = cardValue(
        state.seats[bidderSeat].hand.find(
          (c) => cardValue(c) >= 9 && cardValue(c) <= 13,
        )!,
      );
      const bidResult = applyAction(state, state.seats[bidderSeat].playerId, {
        type: "bid",
        value: bidValue,
      });
      if ("error" in bidResult) throw new Error(bidResult.error);
      state = bidResult;

      expect(state.status).toBe("playing");
      expect(state.pendingBidValue).not.toBeNull();

      const view = toClientGameState(state, bidderSeat);
      const infoSet = buildInfoSet(view, bidderSeat);
      expect(infoSet.deckNotYetDealt).toBe(true);

      const { state: determinized } = sampleDeterminization(infoSet, 42);
      // The bidder's own hand is untouched; nobody else has been dealt
      // anything yet — everything unseen sits in the determinized deck.
      expect(determinized.seats[bidderSeat].hand).toEqual(infoSet.ownHand);
      determinized.seats.forEach((seat, i) => {
        if (i !== bidderSeat) expect(seat.hand).toEqual([]);
        expect(seat.reserveHand).toEqual([]);
      });
      expect(determinized.deck.length).toBe(infoSet.unseenCards.length);

      // Playing the forced move through the real engine should trigger a
      // real completeDeal, dealing everyone their full hand correctly.
      const legal = enumerateActions(determinized, bidderSeat);
      expect(legal.length).toBeGreaterThan(0);
      const played = applyAction(
        determinized,
        determinized.seats[bidderSeat].playerId,
        legal[0],
      );
      if ("error" in played) throw new Error(played.error);

      expect(played.deck.length).toBe(0);
      played.seats.forEach((seat) => {
        expect(seat.hand.length + seat.capturedCards.length).toBeGreaterThan(0);
        expect(seat.reserveHand.length).toBe(playerCount === 2 ? 12 : 0);
      });
      const totalActive = played.seats.reduce(
        (sum, s) => sum + s.hand.length,
        0,
      );
      const totalCaptured = played.seats.reduce(
        (sum, s) => sum + s.capturedCards.length,
        0,
      );
      const totalReserve = played.seats.reduce(
        (sum, s) => sum + s.reserveHand.length,
        0,
      );
      const floorCount = played.floor.reduce(
        (sum, f) => sum + (f.type === "card" ? 1 : f.house.cards.length),
        0,
      );
      expect(totalActive + totalCaptured + totalReserve + floorCount).toBe(52);
    });
  }

  it("falls back to an unconstrained deal rather than looping forever when a constraint is impossible", () => {
    // Craft a view where an opponent-owned house needs a value-9 card, but
    // every card of value 9 is already visible elsewhere (all captured) —
    // making the constraint unsatisfiable by construction.
    const deck = createDeck();
    const nines = deck.filter((c) => cardValue(c) === 9);
    const others = deck.filter((c) => cardValue(c) !== 9);

    const view = {
      playerCount: 4 as const,
      seats: [
        {
          playerId: "p0",
          handCount: 2,
          hand: others.slice(0, 2),
          reserveHandCount: 0,
          capturedCards: nines, // all four 9s already visible here
          sweepPoints: 0,
        },
        {
          playerId: "p1",
          handCount: 3,
          hand: null,
          reserveHandCount: 0,
          capturedCards: [],
          sweepPoints: 0,
        },
        {
          playerId: "p2",
          handCount: 3,
          hand: null,
          reserveHandCount: 0,
          capturedCards: [],
          sweepPoints: 0,
        },
        {
          playerId: "p3",
          handCount: 3,
          hand: null,
          reserveHandCount: 0,
          capturedCards: [],
          sweepPoints: 0,
        },
      ],
      floor: [
        {
          type: "house" as const,
          house: {
            id: "house-1",
            value: 9,
            cards: others.slice(2, 4),
            cemented: false,
            owners: ["p1"],
          },
        },
      ],
      deckCount: 0,
      pendingBidValue: null,
      roundBidValue: null,
      turn: 0,
      dealerSeat: 3,
      lastCapturerSeat: 0,
      scores: { 0: 0, 1: 0 },
      roundScores: null,
      status: "playing" as const,
      winner: null,
    };
    const infoSet = buildInfoSet(view, 0);
    // infoSet.unseenCards already excludes all four 9s (they're in p0's
    // capturedCards); active slot sizes are [0, 3, 3, 3] from handCount.
    // Trim unseen cards down to exactly the 9 needed to fill those slots so
    // the deal is otherwise fully consistent — only the 9-value constraint
    // itself is unsatisfiable.
    const trimmed = {
      ...infoSet,
      unseenCards: infoSet.unseenCards.slice(0, 9),
    };

    expect(() => sampleDeterminization(trimmed, 42)).not.toThrow();
    const { state } = sampleDeterminization(trimmed, 42);
    const ownerHand = state.seats[1].hand;
    // The constraint can't be satisfied (no 9s left unseen), so the fallback
    // deal is allowed to leave the owner without a matching card.
    expect(ownerHand.some((c) => cardValue(c) === 9)).toBe(false);
  });
});
