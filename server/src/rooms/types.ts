import type { BotDifficulty, GameState } from "@seep/shared";

export interface RoomSeat {
  seat: number;
  /** null while this seat's socket is disconnected (seat is still reserved for reconnection). Always null for a bot seat — it has no socket. */
  socketId: string | null;
  /** null = seat not yet claimed by anyone. */
  displayName: string | null;
  /**
   * Opaque token returned to the client on first join, re-sent on room:join
   * to reclaim this seat after a refresh/disconnect. Also doubles as this
   * seat's stable engine playerId (see RoomManager.startGame) — it never
   * changes across reconnects the way socketId does, and it's only ever
   * revealed to the socket that owns it. Bot seats get one too (minted on
   * addBot), purely to serve as their engine playerId.
   */
  reconnectToken: string | null;
  /** True once a real player's socket has ever bound this seat, or always for a bot (see updateEmptySince, which excludes bots so an all-bot room can still be garbage collected). */
  connected: boolean;
  isBot: boolean;
  /** Set only when isBot is true — which tier drives this seat's moves. */
  botDifficulty: BotDifficulty | null;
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
