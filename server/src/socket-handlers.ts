import type { Server, Socket } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  PlayAction,
  ServerToClientEvents,
  SocketData,
} from "@seep/shared";
import { RoomManager } from "./rooms/room-manager";
import { toClientGameState, toLobbyState } from "./rooms/redact";
import type { Room } from "./rooms/types";
import { chooseAction } from "./ai";

const MAX_CHAT_MESSAGE_LENGTH = 500;

type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/**
 * Wires every client<->server event to the RoomManager and game engine.
 * Every incoming action is re-validated server-side (via RoomManager, which
 * itself defers game-legality checks to the engine's applyAction) — the
 * server never trusts what a client claims is true.
 */
export function registerRoomHandlers(
  io: AppServer,
  roomManager: RoomManager,
): void {
  io.on("connection", (socket: AppSocket) => {
    console.log(`[server] client connected: ${socket.id}`);

    socket.on("room:create", (payload, ack) => {
      if (payload.mode !== 2 && payload.mode !== 4) {
        ack?.({ error: "mode must be 2 or 4" });
        return;
      }
      const { roomCode } = roomManager.createRoom(socket.id, payload.mode);
      ack?.({ roomCode });
    });

    socket.on("room:join", (payload, ack) => {
      const result = roomManager.joinRoom(
        payload.roomCode,
        socket.id,
        payload.displayName,
        payload.reconnectToken,
      );
      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }

      socket.join(result.room.roomCode);
      broadcastRoomState(io, result.room);
      if (result.reconnected) {
        socket
          .to(result.room.roomCode)
          .emit("player:reconnected", { seat: result.seat });
      }
      emitGameStateToSeat(io, result.room, result.seat);

      ack?.({
        seat: result.seat,
        roomCode: result.room.roomCode,
        reconnectToken: result.reconnectToken,
        reconnected: result.reconnected,
      });
    });

    socket.on("room:add-bot", (payload, ack) => {
      const result = roomManager.addBot(
        payload.roomCode,
        socket.id,
        payload.seat,
        payload.difficulty,
      );
      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }
      broadcastRoomState(io, result.room);
      ack?.({ ok: true });
    });

    socket.on("room:start", (payload, ack) => {
      const result = roomManager.startGame(payload.roomCode, socket.id);
      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }
      broadcastRoomState(io, result.room);
      broadcastGameState(io, result.room);
      ack?.({ ok: true });
      void driveBotTurns(io, roomManager, payload.roomCode);
    });

    socket.on("game:action", (payload, ack) => {
      const result = roomManager.applyGameAction(
        payload.roomCode,
        socket.id,
        payload.action,
      );
      if ("error" in result) {
        socket.emit("game:error", { message: result.error });
        ack?.({ error: result.error });
        return;
      }
      if (payload.action.type !== "bid") {
        const location = roomManager.getSocketLocation(socket.id);
        if (location) {
          io.to(payload.roomCode).emit("game:move", {
            seat: location.seat,
            card: payload.action.card,
            type: payload.action.type,
          });
        }
      }
      broadcastGameState(io, result.room);
      ack?.({ ok: true });
      void driveBotTurns(io, roomManager, payload.roomCode);
    });

    socket.on("room:continue", (payload, ack) => {
      const result = roomManager.continueGame(payload.roomCode, socket.id);
      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }
      broadcastGameState(io, result.room);
      ack?.({ ok: true });
      void driveBotTurns(io, roomManager, payload.roomCode);
    });

    socket.on("room:leave", (payload, ack) => {
      const location = roomManager.getSocketLocation(socket.id);
      if (!location || location.roomCode !== payload.roomCode) {
        ack?.({ error: "You are not in that room" });
        return;
      }

      const result = roomManager.leaveRoom(socket.id);
      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }
      socket.leave(payload.roomCode);
      broadcastRoomState(io, result.room);
      ack?.({ ok: true });
    });

    socket.on("chat:message", (payload) => {
      const location = roomManager.getSocketLocation(socket.id);
      if (!location || location.roomCode !== payload.roomCode) return;

      const room = roomManager.getRoom(location.roomCode);
      if (!room) return;

      const text = payload.text.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
      if (!text) return;

      const seat = room.seats[location.seat];
      io.to(room.roomCode).emit("chat:message", {
        seat: location.seat,
        displayName: seat.displayName ?? `Seat ${location.seat + 1}`,
        text,
        sentAt: Date.now(),
      });
    });

    socket.on("disconnect", () => {
      console.log(`[server] client disconnected: ${socket.id}`);
      const result = roomManager.handleDisconnect(socket.id);
      if (!result) return;
      io.to(result.room.roomCode).emit("player:disconnected", {
        seat: result.seat,
      });
      broadcastRoomState(io, result.room);
    });
  });
}

function broadcastRoomState(io: AppServer, room: Room): void {
  io.to(room.roomCode).emit("room:state", toLobbyState(room));
}

/**
 * Plays every consecutive bot turn forward — a bid, the forced opening
 * move right after it, or an ordinary turn — stopping as soon as it's a
 * human's turn or the round pauses (round-over/game-over, waiting on the
 * host to continue). Fire-and-forget from each handler above rather than
 * awaited: a search-backed tier can take up to ~2.5s (see TIER_CONFIG),
 * and that shouldn't hold up the ack for the human move that triggered it.
 * `search`'s own time-slicing (yielding via setImmediate) is what keeps
 * this from blocking other rooms' socket traffic while it runs.
 */
async function driveBotTurns(
  io: AppServer,
  roomManager: RoomManager,
  roomCode: string,
): Promise<void> {
  for (;;) {
    const room = roomManager.getRoom(roomCode);
    if (!room || !room.game) return;
    if (room.game.status !== "playing" && room.game.status !== "bidding") {
      return;
    }

    const turnSeat = room.game.turn;
    const seatState = room.seats[turnSeat];
    if (!seatState?.isBot || !seatState.botDifficulty) return;

    const view = toClientGameState(room.game, turnSeat);
    let action: PlayAction;
    try {
      action = await chooseAction(view, turnSeat, seatState.botDifficulty);
    } catch (err) {
      console.error(`[server] bot decision failed in room ${roomCode}:`, err);
      return;
    }

    const result = roomManager.applyBotAction(roomCode, turnSeat, action);
    if ("error" in result) {
      console.error(
        `[server] bot action rejected in room ${roomCode}: ${result.error}`,
      );
      return;
    }

    if (action.type !== "bid") {
      io.to(roomCode).emit("game:move", {
        seat: turnSeat,
        card: action.card,
        type: action.type,
      });
    }
    broadcastGameState(io, result.room);
  }
}

/** game:state differs per recipient (each sees only their own hand), so it's always sent socket-by-socket rather than broadcast to the room. */
function broadcastGameState(io: AppServer, room: Room): void {
  if (!room.game) return;
  for (const seat of room.seats) {
    if (!seat.socketId) continue;
    io.to(seat.socketId).emit(
      "game:state",
      toClientGameState(room.game, seat.seat),
    );
  }
}

function emitGameStateToSeat(
  io: AppServer,
  room: Room,
  seatIndex: number,
): void {
  if (!room.game) return;
  const seat = room.seats[seatIndex];
  if (!seat.socketId) return;
  io.to(seat.socketId).emit(
    "game:state",
    toClientGameState(room.game, seatIndex),
  );
}
