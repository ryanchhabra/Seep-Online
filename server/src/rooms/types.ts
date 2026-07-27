import type { GameState } from "@seep/shared";

export interface RoomSeat {
  seat: number;
  /** null while this seat's socket is disconnected (seat is still reserved for reconnection). */
  socketId: string | null;
  /** null = seat not yet claimed by anyone. */
  displayName: string | null;
  /**
   * Opaque token returned to the client on first join, re-sent on room:join
   * to reclaim this seat after a refresh/disconnect. Also doubles as this
   * seat's stable engine playerId (see RoomManager.startGame) — it never
   * changes across reconnects the way socketId does, and it's only ever
   * revealed to the socket that owns it.
   */
  reconnectToken: string | null;
  connected: boolean;
}

export type RoomPhase = "lobby" | "playing";

export interface Room {
  roomCode: string;
  mode: 2 | 4;
  hostSeat: number;
  seats: RoomSeat[];
  phase: RoomPhase;
  game: GameState | null;
  createdAt: number;
  /** Timestamp when every seat became disconnected; null while at least one is connected. Drives GC. */
  emptySince: number | null;
}
