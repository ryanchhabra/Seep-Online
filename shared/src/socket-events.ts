/**
 * Typed Socket.io event contracts shared between /client and /server.
 */

import type { Card } from "./cards";
import type { PlayAction } from "./game-types";
import type { ClientGameState } from "./client-game-state";
import type { BotDifficulty, LobbyState } from "./room-types";

export interface RoomCreatePayload {
  mode: 2 | 4;
}
export type RoomCreateResponse = { roomCode: string } | { error: string };

export interface RoomJoinPayload {
  roomCode: string;
  displayName: string;
  /** Previously-issued token from localStorage, if rejoining an existing seat. Omit for a brand-new join. */
  reconnectToken?: string;
}
export type RoomJoinResponse =
  | {
      seat: number;
      roomCode: string;
      /** Persist this in localStorage keyed by roomCode; send it back on room:join to reclaim this seat later. */
      reconnectToken: string;
      reconnected: boolean;
    }
  | { error: string };

export interface RoomStartPayload {
  roomCode: string;
}
export type RoomStartResponse = { ok: true } | { error: string };

/** Host-only: fills an open seat with an AI opponent, lobby phase only. */
export interface RoomAddBotPayload {
  roomCode: string;
  seat: number;
  difficulty: BotDifficulty;
}
export type RoomAddBotResponse = { ok: true } | { error: string };

export interface GameActionPayload {
  roomCode: string;
  action: PlayAction;
}
export type GameActionResponse = { ok: true } | { error: string };

/**
 * Progresses a game past a round-over or game-over pause: deals the next
 * round (keeping cumulative scores) when the current round has ended, or
 * starts an entirely fresh baazi (scores reset to 0) once the previous one
 * is over. Which of the two happens is decided server-side from the
 * engine's current status — see RoomManager.continueGame.
 */
export interface RoomContinuePayload {
  roomCode: string;
}
export type RoomContinueResponse = { ok: true } | { error: string };

export interface RoomLeavePayload {
  roomCode: string;
}
export type RoomLeaveResponse = { ok: true } | { error: string };

export interface GameErrorPayload {
  message: string;
}

export interface PlayerConnectionPayload {
  seat: number;
}

/**
 * Server -> client: fired once, right when a capture/build/drop resolves,
 * so every player (not just the actor) briefly sees which physical card
 * was played and by whom — independent of `game:state`, since a capture
 * removes the card from the floor in the very same update, and it would
 * otherwise never be visible to anyone else. Not persisted/replayed on
 * reconnect; purely a one-shot animation cue.
 */
export interface GameMovePayload {
  seat: number;
  card: Card;
  type: "capture" | "build" | "drop";
}

/** Client -> server: send a chat message scoped to the room the sender is currently seated in. */
export interface ChatSendPayload {
  roomCode: string;
  text: string;
}

/** Server -> client: broadcast of a chat message to every socket in the room, including the sender (for consistent ordering). */
export interface ChatMessagePayload {
  seat: number;
  displayName: string;
  text: string;
  sentAt: number;
}

export interface ServerToClientEvents {
  "room:state": (payload: LobbyState) => void;
  "game:state": (payload: ClientGameState) => void;
  "game:move": (payload: GameMovePayload) => void;
  "game:error": (payload: GameErrorPayload) => void;
  "player:disconnected": (payload: PlayerConnectionPayload) => void;
  "player:reconnected": (payload: PlayerConnectionPayload) => void;
  "chat:message": (payload: ChatMessagePayload) => void;
}

export interface ClientToServerEvents {
  "room:create": (
    payload: RoomCreatePayload,
    ack: (response: RoomCreateResponse) => void,
  ) => void;
  "room:join": (
    payload: RoomJoinPayload,
    ack: (response: RoomJoinResponse) => void,
  ) => void;
  "room:start": (
    payload: RoomStartPayload,
    ack: (response: RoomStartResponse) => void,
  ) => void;
  "room:add-bot": (
    payload: RoomAddBotPayload,
    ack: (response: RoomAddBotResponse) => void,
  ) => void;
  "game:action": (
    payload: GameActionPayload,
    ack?: (response: GameActionResponse) => void,
  ) => void;
  "room:continue": (
    payload: RoomContinuePayload,
    ack: (response: RoomContinueResponse) => void,
  ) => void;
  "room:leave": (
    payload: RoomLeavePayload,
    ack: (response: RoomLeaveResponse) => void,
  ) => void;
  "chat:message": (payload: ChatSendPayload) => void;
}

export type InterServerEvents = Record<string, never>;

export type SocketData = Record<string, never>;
