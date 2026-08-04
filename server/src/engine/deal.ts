import {
  partnershipOfSeat,
  type Card,
  type GameState,
  type PartnershipId,
} from "@seep/shared";
import { createDeck } from "./deck";
import { shuffle } from "./rng";
import { cardValue } from "./utils";

const FLOOR_SIZE = 4;
const BIDDER_INITIAL_SIZE = 4;
const ACTIVE_HAND_SIZE = 12;
const MIN_BID_VALUE = 9;
const MAX_REDEAL_ATTEMPTS = 500;

function partnerOfSeat(seat: number, playerCount: 2 | 4): number {
  return (seat + playerCount / 2) % playerCount;
}

/**
 * Who deals the next round. The member of the currently-losing team deals:
 * if the team that just dealt is still behind (or tied), the same dealer
 * deals again; if they're now ahead, the deal passes to the next seat to
 * the right (who's on the other team). If the round that just ended won
 * the baazi outright, the deal instead passes to *that* seat's partner —
 * in 2-player mode, where there's no partner, this simplifies to just the
 * other player.
 */
export function nextDealerSeat(prevState: GameState): number {
  const { playerCount, dealerSeat, scores } = prevState;
  const dealingTeam = partnershipOfSeat(dealerSeat, playerCount);
  const otherTeam: PartnershipId = dealingTeam === 0 ? 1 : 0;

  const normalNext =
    scores[dealingTeam] > scores[otherTeam]
      ? (dealerSeat + 1) % playerCount
      : dealerSeat;

  return prevState.status === "game-over"
    ? partnerOfSeat(normalNext, playerCount)
    : normalNext;
}

/**
 * Starts a brand-new round. Computes the next dealer via the losing-team
 * rotation rule above, shuffles a fresh deck, and deals the floor (4 cards,
 * held face-down in `pendingFloorCards` — the bidder chooses blind,
 * without seeing them) plus the bidder's first 4 cards. If none of those 4
 * has a capture value of 9 or higher, that whole hand is invalid per the
 * real rule and gets reshuffled from scratch (bounded retry loop — a
 * 4-card hand drawn from 52 has roughly 20 qualifying cards, so this
 * essentially never needs more than one attempt).
 *
 * The result lands in `"bidding"` status: only the bidder has any cards,
 * everyone else's hand is empty, and the rest of the deck sits untouched.
 * See `completeDeal`, which finishes dealing once the bidder submits a bid
 * and takes their forced first move.
 */
export function dealNewRound(state: GameState): GameState {
  const dealerSeat = nextDealerSeat(state);
  const bidderSeat = (dealerSeat + 1) % state.playerCount;

  let seed = state.rngSeed;
  let floorCards: Card[] = [];
  let bidderHand: Card[] = [];
  let restOfDeck: Card[] = [];

  for (let attempt = 0; attempt < MAX_REDEAL_ATTEMPTS; attempt++) {
    const { shuffled, nextSeed } = shuffle(createDeck(), seed);
    seed = nextSeed;
    floorCards = shuffled.slice(0, FLOOR_SIZE);
    bidderHand = shuffled.slice(FLOOR_SIZE, FLOOR_SIZE + BIDDER_INITIAL_SIZE);
    restOfDeck = shuffled.slice(FLOOR_SIZE + BIDDER_INITIAL_SIZE);

    if (bidderHand.some((c) => cardValue(c) >= MIN_BID_VALUE)) break;
  }

  const seats = state.seats.map((seat, i) => ({
    ...seat,
    hand: i === bidderSeat ? bidderHand : [],
    reserveHand: [],
    capturedCards: [],
    sweepPoints: 0,
  }));

  return {
    ...state,
    seats,
    floor: [],
    pendingFloorCards: floorCards,
    pendingBidValue: null,
    roundBidValue: null,
    deck: restOfDeck,
    turn: bidderSeat,
    dealerSeat,
    lastCapturerSeat: null,
    roundScores: null,
    status: "bidding",
    winner: null,
    rngSeed: seed,
    nextHouseId: 1,
  };
}

/**
 * Finishes dealing once the bidder has submitted a bid and taken their
 * forced first move. The bidder (identifiable as the only seat with any
 * cards in hand at this point — everyone else is still waiting on their
 * first card) tops up to a full 12-card active hand; everyone else gets
 * their full 12 in one go. In 2-player mode every seat also receives a
 * second, hidden 12-card `reserveHand`. Empties the deck completely and
 * flips status to `"playing"`.
 */
export function completeDeal(state: GameState): GameState {
  const bidderSeat = state.seats.findIndex((s) => s.hand.length > 0);
  const isTwoPlayer = state.playerCount === 2;
  let deck = state.deck.slice();

  const seats = state.seats.map((seat, i) => {
    const activeTopUp =
      i === bidderSeat ? ACTIVE_HAND_SIZE - BIDDER_INITIAL_SIZE : ACTIVE_HAND_SIZE;
    const activeCards = deck.slice(0, activeTopUp);
    deck = deck.slice(activeTopUp);

    let reserveHand: Card[] = [];
    if (isTwoPlayer) {
      reserveHand = deck.slice(0, ACTIVE_HAND_SIZE);
      deck = deck.slice(ACTIVE_HAND_SIZE);
    }

    return { ...seat, hand: [...seat.hand, ...activeCards], reserveHand };
  });

  return { ...state, seats, deck, status: "playing" };
}

/**
 * 2-player mode only. Once both active hands are empty and at least one
 * seat still has a hidden reserve hand, both players pick theirs up and
 * play continues instead of the round ending. Houses are guaranteed
 * resolved by this point — an owner can never let their hand empty out
 * while still holding an unresolved house's matching card, since the
 * mandatory-capture rule forces them to use it once it's their only
 * option — so no extra bookkeeping is needed here beyond the swap itself.
 */
export function maybeSwapReserveHands(state: GameState): GameState {
  if (state.playerCount !== 2) return state;

  const allActiveEmpty = state.seats.every((s) => s.hand.length === 0);
  const anyReserveLeft = state.seats.some((s) => s.reserveHand.length > 0);
  if (!allActiveEmpty || !anyReserveLeft) return state;

  const seats = state.seats.map((seat) => ({
    ...seat,
    hand: seat.reserveHand,
    reserveHand: [],
  }));

  return { ...state, seats };
}
