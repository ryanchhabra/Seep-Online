/**
 * Typed Socket.io event contracts shared between /client and /server.
 *
 * This file only defines the connection-check event needed for the initial
 * scaffold. Room/game events (room:create, room:join, game:action, etc.) are
 * added in a later step once the room manager and game engine exist.
 */

export interface ServerToClientEvents {
  "server:hello": (payload: { message: string }) => void;
}

export type ClientToServerEvents = Record<string, never>;

export type InterServerEvents = Record<string, never>;

export type SocketData = Record<string, never>;
