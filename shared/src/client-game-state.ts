import type { Card } from "./cards";
import type { FloorItem, GameStatus, PartnershipId } from "./game-types";

export interface ClientSeat {
  playerId: string;
  handCount: number;
  /**
   * The actual cards in this seat's hand — populated only when this
   * ClientGameState was built for the socket sitting in this seat; null for
   * every other seat. See /server/src/rooms/redact.ts.
   */
  hand: Card[] | null;
  /** 2-player mode only: size of the hidden second hand, always 0 in 4-player mode. */
  reserveHandCount: number;
  capturedCards: Card[];
  /** Accumulated sweep bonus points so far this round. */
  sweepPoints: number;
}

/**
 * The privacy-safe, per-viewer projection of the engine's GameState sent
 * over the wire. Never includes the raw deck (only its count), the
 * rngSeed, or the hidden pendingFloorCards (during the "bidding" status) —
 * any of those would leak information the real game keeps secret.
 */
export interface ClientGameState {
  playerCount: 2 | 4;
  seats: ClientSeat[];
  floor: FloorItem[];
  deckCount: number;
  /** Set once the bidder has chosen it; constrains their next move to a card of this value. */
  pendingBidValue: number | null;
  /** What was bid at the start of this round — persists for the whole round, unlike pendingBidValue. */
  roundBidValue: number | null;
  turn: number;
  dealerSeat: number;
  lastCapturerSeat: number | null;
  scores: Record<PartnershipId, number>;
  roundScores: Record<PartnershipId, number> | null;
  status: GameStatus;
  winner: PartnershipId | null;
}
