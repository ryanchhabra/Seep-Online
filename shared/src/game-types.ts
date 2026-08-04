import type { Card } from "./cards";

/**
 * There are always exactly two "sides" competing for the 100-point lead
 * (the "baazi"), regardless of table size: in 4-player mode a partnership
 * pairs seats 0+2 against 1+3, and in 2-player mode each seat is its own
 * side. Modeling both as `PartnershipId` lets scoring/win-condition logic
 * stay identical across the two variants.
 */
export type PartnershipId = 0 | 1;

export function partnershipOfSeat(
  seat: number,
  playerCount: 2 | 4,
): PartnershipId {
  return (playerCount === 4 ? seat % 2 : seat) as PartnershipId;
}

/**
 * A "house" (ghar) is a pile of cards on the floor with a declared capture
 * value (9-13). It starts **ordinary**: it can be captured by anyone
 * holding a matching card, broken by another player (raising its value and
 * seizing sole ownership — never your own house), or cemented (folding in
 * more matching value, which can create a second owner). Once **cemented**
 * it can never be broken, only added to. See /server/src/engine/build.ts
 * for the exact rules.
 */
export interface House {
  id: string;
  value: number;
  cards: Card[];
  cemented: boolean;
  /**
   * playerIds responsible for keeping a matching card in hand until this
   * house is captured. Usually one player (whoever created or last broke
   * it); a cemented house can have a second owner if it was cemented by
   * someone other than the existing owner(s) without breaking it first.
   */
  owners: string[];
}

export type FloorItem =
  | { type: "card"; card: Card }
  | { type: "house"; house: House };

export interface Seat {
  playerId: string;
  hand: Card[];
  /**
   * 2-player mode only: a second 12-card hand dealt face-down at the start
   * of the round, swapped in once both players' active hands are empty.
   * Always empty in 4-player mode.
   */
  reserveHand: Card[];
  /** Cards this seat has personally captured so far this round. */
  capturedCards: Card[];
  /** Accumulated sweep bonus points so far this round (varies per sweep — see scoring.ts). */
  sweepPoints: number;
}

export type GameStatus =
  | "not-started"
  | "bidding"
  | "playing"
  | "round-over"
  | "game-over";

export interface GameState {
  playerCount: 2 | 4;
  seats: Seat[];
  floor: FloorItem[];
  /** Cards not yet dealt into any hand or onto the floor this round. */
  deck: Card[];
  /**
   * The floor's 4 cards, drawn but held face-down while status is
   * "bidding" — the bidder chooses blind, without seeing the floor. Moved
   * into `floor` once the bid is submitted. Deliberately never exposed in
   * the client-safe projection (see /shared/src/client-game-state.ts).
   */
  pendingFloorCards: Card[];
  /**
   * Set once the bidder submits their bid; constrains their immediately
   * following capture/build/drop to a card of this value. Cleared after
   * that action resolves.
   */
  pendingBidValue: number | null;
  /**
   * The value bid at the start of this round, kept around for the whole
   * round (unlike `pendingBidValue`, which clears once the bidder's opening
   * move resolves) so every player can always see what was bid. Reset to
   * null by `dealNewRound`.
   */
  roundBidValue: number | null;
  /** Seat index whose turn it is to play. */
  turn: number;
  dealerSeat: number;
  /** Seat index of the last player to capture anything this round, or null if nobody has yet. */
  lastCapturerSeat: number | null;
  /** Cumulative score per partnership across the whole game (baazi). */
  scores: Record<PartnershipId, number>;
  /** Score delta from the most recently completed round, for display; null before any round ends. */
  roundScores: Record<PartnershipId, number> | null;
  status: GameStatus;
  winner: PartnershipId | null;
  /** Deterministic PRNG state, advanced on every shuffle. */
  rngSeed: number;
  /** Monotonic counter used to mint unique House ids. */
  nextHouseId: number;
}

export interface PlayCapture {
  type: "capture";
  card: Card;
  /** Houses being captured — each must match the played card's value exactly, never as part of a sum. */
  houseIds: string[];
  /**
   * Loose floor cards being captured. Together they must partition into
   * one or more disjoint groups that each sum to exactly the played card's
   * value (a single matching card is just a group of one) — see
   * partitionIntoGroups in /server/src/engine/utils.ts.
   */
  looseCards: Card[];
}

export interface PlayBuild {
  type: "build";
  card: Card;
  /** Loose floor cards combined with `card`. */
  floorCards: Card[];
  /**
   * When set, this build adds to / breaks / cements an existing house
   * rather than establishing a brand new one — see build.ts.
   */
  targetHouseId?: string;
  declaredValue: number;
}

export interface PlayDrop {
  type: "drop";
  card: Card;
}

export interface PlayBid {
  type: "bid";
  /** Must be 9-13 and match the capture value of a card in the bidder's hand. */
  value: number;
}

export type PlayAction = PlayCapture | PlayBuild | PlayDrop | PlayBid;
