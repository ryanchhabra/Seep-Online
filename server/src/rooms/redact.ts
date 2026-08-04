import type {
  ClientGameState,
  ClientSeat,
  GameState,
  LobbyState,
} from "@seep/shared";
import type { Room } from "./types";

export function toLobbyState(room: Room): LobbyState {
  return {
    roomCode: room.roomCode,
    mode: room.mode,
    phase: room.phase,
    seats: room.seats.map((seat) => ({
      seat: seat.seat,
      displayName: seat.displayName,
      connected: seat.connected,
      isHost: seat.seat === room.hostSeat,
      isBot: seat.isBot,
    })),
  };
}

/**
 * Projects the authoritative engine GameState into what a single viewer is
 * allowed to see: their own hand in full, everyone else's hand as just a
 * count, and no raw deck or rngSeed (either would leak future draws).
 */
export function toClientGameState(
  state: GameState,
  viewerSeat: number | null,
): ClientGameState {
  return {
    playerCount: state.playerCount,
    seats: state.seats.map((seat, i): ClientSeat => ({
      playerId: seat.playerId,
      handCount: seat.hand.length,
      hand: i === viewerSeat ? seat.hand : null,
      reserveHandCount: seat.reserveHand.length,
      capturedCards: seat.capturedCards,
      sweepPoints: seat.sweepPoints,
    })),
    floor: state.floor,
    deckCount: state.deck.length,
    pendingBidValue: state.pendingBidValue,
    roundBidValue: state.roundBidValue,
    turn: state.turn,
    dealerSeat: state.dealerSeat,
    lastCapturerSeat: state.lastCapturerSeat,
    scores: state.scores,
    roundScores: state.roundScores,
    status: state.status,
    winner: state.winner,
  };
}
