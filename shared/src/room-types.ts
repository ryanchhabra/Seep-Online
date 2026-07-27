export type RoomPhase = "lobby" | "playing";

export interface LobbySeatInfo {
  seat: number;
  /** null = seat not yet claimed by anyone. */
  displayName: string | null;
  connected: boolean;
  isHost: boolean;
}

/** Public lobby view of a room — safe to broadcast to every socket in it. */
export interface LobbyState {
  roomCode: string;
  mode: 2 | 4;
  phase: RoomPhase;
  seats: LobbySeatInfo[];
}
