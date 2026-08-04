import { randomUUID } from "node:crypto";
import type { BotDifficulty, GameState, PlayAction } from "@seep/shared";
import {
  applyAction,
  createGame,
  dealNewRound,
  nextDealerSeat,
} from "../engine";
import { generateRoomCode } from "./room-code";
import type { Room, RoomSeat } from "./types";

const MAX_DISPLAY_NAME_LENGTH = 30;
const DEFAULT_EMPTY_ROOM_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 1000;

const BOT_LABEL: Record<BotDifficulty, string> = {
  easy: "Bot (Easy)",
  medium: "Bot (Medium)",
  hard: "Bot (Hard)",
  impossible: "Bot (Impossible)",
};

export interface RoomManagerOptions {
  /** How long a room may sit with zero connected sockets before it's garbage collected. */
  emptyRoomTimeoutMs?: number;
  /** How often the GC sweep runs. Pass 0 to disable the interval entirely (tests call sweepEmptyRooms manually instead). */
  sweepIntervalMs?: number;
  /** Injectable clock so GC behavior is testable without real waits. */
  now?: () => number;
}

export interface JoinResult {
  room: Room;
  seat: number;
  reconnectToken: string;
  reconnected: boolean;
}

/**
 * In-memory, per-process room registry. There is no persistence layer by
 * design (see root README) — restarting the server drops every room.
 */
export class RoomManager {
  private rooms = new Map<string, Room>();
  private socketIndex = new Map<string, { roomCode: string; seat: number }>();
  private readonly emptyRoomTimeoutMs: number;
  private readonly now: () => number;
  private sweepInterval: ReturnType<typeof setInterval> | null = null;

  constructor(options: RoomManagerOptions = {}) {
    this.emptyRoomTimeoutMs =
      options.emptyRoomTimeoutMs ?? DEFAULT_EMPTY_ROOM_TIMEOUT_MS;
    this.now = options.now ?? Date.now;

    const sweepIntervalMs =
      options.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    if (sweepIntervalMs > 0) {
      this.sweepInterval = setInterval(
        () => this.sweepEmptyRooms(),
        sweepIntervalMs,
      );
      this.sweepInterval.unref?.();
    }
  }

  /** Stops the GC interval. Call on server shutdown and in test teardown. */
  dispose(): void {
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
  }

  createRoom(
    hostSocketId: string,
    mode: 2 | 4,
  ): { roomCode: string; room: Room } {
    let roomCode = generateRoomCode();
    while (this.rooms.has(roomCode)) {
      roomCode = generateRoomCode();
    }

    const seats: RoomSeat[] = Array.from({ length: mode }, (_, seat) => ({
      seat,
      socketId: null,
      displayName: null,
      reconnectToken: null,
      connected: false,
      isBot: false,
      botDifficulty: null,
    }));

    // hostSocketId isn't stored anywhere: by convention seat 0 is the host
    // seat, and in the intended client flow (room:create immediately
    // followed by that same socket calling room:join) whoever creates the
    // room is also the first to join it, landing them in seat 0.

    const room: Room = {
      roomCode,
      mode,
      hostSeat: 0,
      seats,
      phase: "lobby",
      game: null,
      createdAt: this.now(),
      emptySince: this.now(),
    };

    this.rooms.set(roomCode, room);
    return { roomCode, room };
  }

  getRoom(roomCode: string): Room | undefined {
    return this.rooms.get(roomCode);
  }

  getSocketLocation(
    socketId: string,
  ): { roomCode: string; seat: number } | undefined {
    return this.socketIndex.get(socketId);
  }

  joinRoom(
    roomCode: string,
    socketId: string,
    displayName: string,
    reconnectToken?: string,
  ): JoinResult | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }

    const trimmedName = displayName.trim();
    if (trimmedName.length === 0) {
      return { error: "Display name is required" };
    }
    if (trimmedName.length > MAX_DISPLAY_NAME_LENGTH) {
      return {
        error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer`,
      };
    }

    // Reconnection: a seat with a matching token gets rebound to this
    // (possibly new) socket regardless of the room's current phase — this
    // is what lets a player rejoin mid-game after a refresh or dropped
    // connection.
    if (reconnectToken) {
      const existingSeat = room.seats.find(
        (s) => s.reconnectToken === reconnectToken,
      );
      if (existingSeat) {
        existingSeat.displayName = trimmedName;
        this.bindSeatToSocket(room, existingSeat, socketId);
        return {
          room,
          seat: existingSeat.seat,
          reconnectToken: existingSeat.reconnectToken!,
          reconnected: true,
        };
      }
    }

    if (room.phase !== "lobby") {
      return { error: "This room's game has already started" };
    }

    const openSeat = room.seats.find((s) => s.displayName === null);
    if (!openSeat) {
      return { error: "Room is full" };
    }

    const token = randomUUID();
    openSeat.displayName = trimmedName;
    openSeat.reconnectToken = token;
    this.bindSeatToSocket(room, openSeat, socketId);

    return {
      room,
      seat: openSeat.seat,
      reconnectToken: token,
      reconnected: false,
    };
  }

  /** Explicit "leave" (unlike a disconnect) fully vacates the seat so someone else can claim it. */
  leaveRoom(
    socketId: string,
  ): { room: Room; seat: number } | { error: string } {
    const location = this.socketIndex.get(socketId);
    if (!location) {
      return { error: "You are not currently in a room" };
    }
    const room = this.rooms.get(location.roomCode);
    if (!room) {
      this.socketIndex.delete(socketId);
      return { error: "Room not found" };
    }

    const seat = room.seats[location.seat];
    seat.socketId = null;
    seat.connected = false;
    seat.displayName = null;
    seat.reconnectToken = null;
    this.socketIndex.delete(socketId);
    this.updateEmptySince(room);

    // If the host just left for good, hand the role to the next occupied
    // seat so the room isn't stuck with a host who can never start/continue
    // the game again. A mere disconnect (handleDisconnect) does NOT do
    // this — the original host keeps their role through a reconnect.
    if (location.seat === room.hostSeat) {
      const nextHost = room.seats.find((s) => s.displayName !== null);
      if (nextHost) {
        room.hostSeat = nextHost.seat;
      }
    }

    return { room, seat: location.seat };
  }

  /** Network drop (unlike leaveRoom) keeps the seat reserved so a matching reconnectToken can rebind it later. */
  handleDisconnect(socketId: string): { room: Room; seat: number } | null {
    const location = this.socketIndex.get(socketId);
    if (!location) {
      return null;
    }
    const room = this.rooms.get(location.roomCode);
    this.socketIndex.delete(socketId);
    if (!room) {
      return null;
    }

    const seat = room.seats[location.seat];
    if (seat.socketId === socketId) {
      seat.socketId = null;
      seat.connected = false;
    }
    this.updateEmptySince(room);

    return { room, seat: location.seat };
  }

  /** Host-only: fills an open seat with an AI opponent. Lobby phase only — same shape as a human joining, minus a socket. */
  addBot(
    roomCode: string,
    hostSocketId: string,
    seat: number,
    difficulty: BotDifficulty,
  ): { room: Room } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }
    if (room.phase !== "lobby") {
      return { error: "This room's game has already started" };
    }

    const host = room.seats[room.hostSeat];
    if (host.socketId !== hostSocketId) {
      return { error: "Only the host can add a bot" };
    }

    const targetSeat = room.seats[seat];
    if (!targetSeat) {
      return { error: "No such seat" };
    }
    if (targetSeat.displayName !== null) {
      return { error: "That seat is already taken" };
    }

    targetSeat.displayName = BOT_LABEL[difficulty];
    targetSeat.reconnectToken = randomUUID();
    targetSeat.isBot = true;
    targetSeat.botDifficulty = difficulty;
    // A bot has no socket to disconnect, so it's "connected" for as long as
    // it occupies the seat — updateEmptySince excludes bots from the
    // all-disconnected check, so this alone can't keep an otherwise-empty
    // room alive forever.
    targetSeat.connected = true;

    return { room };
  }

  startGame(
    roomCode: string,
    socketId: string,
  ): { room: Room } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }
    if (room.phase !== "lobby") {
      return { error: "Game has already started" };
    }

    const host = room.seats[room.hostSeat];
    if (host.socketId !== socketId) {
      return { error: "Only the host can start the game" };
    }

    if (room.seats.some((s) => s.displayName === null)) {
      return { error: "All seats must be filled before starting" };
    }

    const playerIds = room.seats.map((s) => s.reconnectToken!);
    let game: GameState = createGame(room.mode, { playerIds });
    game = dealNewRound(game);

    room.phase = "playing";
    room.game = game;

    return { room };
  }

  applyGameAction(
    roomCode: string,
    socketId: string,
    action: PlayAction,
  ): { room: Room } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }
    if (room.phase !== "playing" || !room.game) {
      return { error: "Game has not started" };
    }

    const seat = room.seats.find((s) => s.socketId === socketId);
    if (!seat) {
      return { error: "You are not seated in this room" };
    }

    const result = applyAction(room.game, seat.reconnectToken!, action);
    if ("error" in result) {
      return { error: result.error };
    }

    room.game = result;
    return { room };
  }

  /**
   * Same as `applyGameAction`, but for a bot seat — which has no socket to
   * look up by. Callers (see socket-handlers.ts's bot-turn driver) are
   * expected to have already confirmed `room.game.turn` is this seat and
   * that it `isBot` before calling.
   */
  applyBotAction(
    roomCode: string,
    seat: number,
    action: PlayAction,
  ): { room: Room } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }
    if (room.phase !== "playing" || !room.game) {
      return { error: "Game has not started" };
    }

    const seatState = room.seats[seat];
    if (!seatState || !seatState.isBot) {
      return { error: "That seat is not a bot" };
    }

    const result = applyAction(room.game, seatState.reconnectToken!, action);
    if ("error" in result) {
      return { error: result.error };
    }

    room.game = result;
    return { room };
  }

  /**
   * Progresses a game past a pause point: deals the next round of the same
   * baazi (cumulative scores carry over) when the current round has ended,
   * or starts a brand-new baazi (scores reset to 0, same seats) once the
   * previous one is fully over. Host-only, matching startGame.
   */
  continueGame(
    roomCode: string,
    socketId: string,
  ): { room: Room } | { error: string } {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { error: "Room not found" };
    }
    if (room.phase !== "playing" || !room.game) {
      return { error: "Game has not started" };
    }

    const host = room.seats[room.hostSeat];
    if (host.socketId !== socketId) {
      return { error: "Only the host can continue the game" };
    }

    if (room.game.status === "round-over") {
      room.game = dealNewRound(room.game);
      return { room };
    }

    if (room.game.status === "game-over") {
      // The next baazi's opening dealer follows the partner-shift rule off
      // the *just-finished* game's final dealer/scores, not the fresh
      // game's reset state (which would always land on the sentinel seat
      // createGame starts every game at). dealNewRound's own internal
      // nextDealerSeat call sees the fresh game's tied 0-0 scores and takes
      // the "same dealer stays" branch, so seeding dealerSeat here
      // propagates unchanged into the new baazi.
      const startingDealerSeat = nextDealerSeat(room.game);
      const playerIds = room.seats.map((s) => s.reconnectToken!);
      let game: GameState = createGame(room.mode, { playerIds });
      game = { ...game, dealerSeat: startingDealerSeat };
      game = dealNewRound(game);
      room.game = game;
      return { room };
    }

    return { error: "The current round is still in progress" };
  }

  /** Deletes any room that's had zero connected sockets for longer than emptyRoomTimeoutMs. */
  sweepEmptyRooms(): void {
    const now = this.now();
    for (const [code, room] of this.rooms) {
      if (
        room.emptySince !== null &&
        now - room.emptySince > this.emptyRoomTimeoutMs
      ) {
        this.rooms.delete(code);
        for (const seat of room.seats) {
          if (seat.socketId) this.socketIndex.delete(seat.socketId);
        }
      }
    }
  }

  private bindSeatToSocket(room: Room, seat: RoomSeat, socketId: string): void {
    // A stale previous socket for this seat (e.g. a tab that never fired
    // "disconnect") loses its index entry so it can't shadow the new one.
    if (seat.socketId && seat.socketId !== socketId) {
      this.socketIndex.delete(seat.socketId);
    }
    seat.socketId = socketId;
    seat.connected = true;
    room.emptySince = null;
    this.socketIndex.set(socketId, {
      roomCode: room.roomCode,
      seat: seat.seat,
    });
  }

  private updateEmptySince(room: Room): void {
    // Bots are always "connected" (see addBot) but never keep a room
    // alive by themselves — only a real socket counts.
    const anyConnected = room.seats.some((s) => s.connected && !s.isBot);
    room.emptySince = anyConnected ? null : this.now();
  }
}
