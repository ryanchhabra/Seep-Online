import type { GameState } from "@seep/shared";
import { createDeck } from "./deck";
import { shuffle } from "./rng";

const HAND_SIZE = 4;
const FLOOR_SIZE = 4;

/**
 * Starts a brand-new round: rotates the dealer, shuffles a fresh 52-card
 * deck, deals FLOOR_SIZE cards face-up to the floor and HAND_SIZE cards to
 * each seat, then hands the first turn to the seat left of the dealer.
 *
 * Chosen ruleset note: this implementation does NOT include the common
 * house rule that forces a redeal if a player's opening hand contains no
 * card of rank 9 or higher. That rule is a table-specific variant rather
 * than a universal Seep rule, and omitting it keeps dealing fully
 * deterministic from a single seed (a forced-redeal rule would need its own
 * unbounded reshuffle loop to guarantee termination). If a caller wants it,
 * it can be layered on top by checking seat hands after this call and
 * calling dealNewRound again with a new seed.
 *
 * Remaining deck cards are NOT all handed out here — see maybeRedealHands,
 * which deals further HAND_SIZE-per-seat batches from this same shuffled
 * deck as hands run out, continuing the round instead of ending it.
 */
export function dealNewRound(state: GameState): GameState {
  const dealerSeat = (state.dealerSeat + 1) % state.playerCount;
  const { shuffled, nextSeed } = shuffle(createDeck(), state.rngSeed);

  let deck = shuffled;
  const floorCards = deck.slice(0, FLOOR_SIZE);
  deck = deck.slice(FLOOR_SIZE);

  const seats = state.seats.map((seat) => {
    const hand = deck.slice(0, HAND_SIZE);
    deck = deck.slice(HAND_SIZE);
    return { ...seat, hand, capturedCards: [], sweeps: 0 };
  });

  return {
    ...state,
    seats,
    floor: floorCards.map((card) => ({ type: "card" as const, card })),
    deck,
    turn: (dealerSeat + 1) % state.playerCount,
    dealerSeat,
    lastCapturerSeat: null,
    roundScores: null,
    status: "playing",
    winner: null,
    rngSeed: nextSeed,
    nextHouseId: 1,
  };
}

/**
 * Seep deals progressively: only the first HAND_SIZE cards per seat + the
 * floor are dealt by dealNewRound. Whenever every seat's hand empties out
 * and the deck still has cards left, another HAND_SIZE-per-seat batch is
 * dealt from that SAME deck (no reshuffle) so the round continues. This is
 * distinct from dealNewRound, which starts an entirely new round with a
 * fresh shuffle and dealer rotation.
 */
export function maybeRedealHands(state: GameState): GameState {
  const allHandsEmpty = state.seats.every((seat) => seat.hand.length === 0);
  if (!allHandsEmpty || state.deck.length === 0) {
    return state;
  }

  let deck = state.deck.slice();
  const seats = state.seats.map((seat) => {
    const hand = deck.slice(0, HAND_SIZE);
    deck = deck.slice(HAND_SIZE);
    return { ...seat, hand };
  });

  return { ...state, seats, deck };
}
