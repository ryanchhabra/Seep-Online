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
  capturedCards: Card[];
  sweeps: number;
}

/**
 * The privacy-safe, per-viewer projection of the engine's GameState sent
 * over the wire. Never includes the raw deck (only its count) or the
 * rngSeed, since either would let a client predict future deals.
 */
export interface ClientGameState {
  playerCount: 2 | 4;
  seats: ClientSeat[];
  floor: FloorItem[];
  deckCount: number;
  turn: number;
  dealerSeat: number;
  lastCapturerSeat: number | null;
  scores: Record<PartnershipId, number>;
  roundScores: Record<PartnershipId, number> | null;
  status: GameStatus;
  winner: PartnershipId | null;
}
