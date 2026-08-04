export type RoomPhase = "lobby" | "playing";

/** How hard the AI opponent thinks — see /server/src/ai/index.ts's TIER_CONFIG for what each tier actually does. */
export type BotDifficulty = "easy" | "medium" | "hard" | "impossible";

export interface LobbySeatInfo {
  seat: number;
  /** null = seat not yet claimed by anyone. */
  displayName: string | null;
  connected: boolean;
  isHost: boolean;
  isBot: boolean;
}

/** Public lobby view of a room — safe to broadcast to every socket in it. */
export interface LobbyState {
  roomCode: string;
  mode: 2 | 4;
  phase: RoomPhase;
  seats: LobbySeatInfo[];
}
