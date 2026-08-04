import { describe, expect, it } from "vitest";
import { CAPTURE_VALUE } from "@seep/shared";
import { RoomManager } from "./room-manager";

function newManager(
  overrides: ConstructorParameters<typeof RoomManager>[0] = {},
) {
  return new RoomManager({ sweepIntervalMs: 0, ...overrides });
}

describe("createRoom", () => {
  it("generates a 4-character code from the unambiguous alphabet", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 4);
    expect(roomCode).toHaveLength(4);
    expect(roomCode).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  });

  it("creates a room with all seats open and nobody as host yet", () => {
    const manager = newManager();
    const { room } = manager.createRoom("host-socket", 4);
    expect(room.phase).toBe("lobby");
    expect(room.mode).toBe(4);
    expect(room.hostSeat).toBe(0);
    expect(room.seats).toHaveLength(4);
    room.seats.forEach((seat) => {
      expect(seat.displayName).toBeNull();
      expect(seat.connected).toBe(false);
    });
  });

  it("never collides with an existing room code", () => {
    const manager = newManager();
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      codes.add(manager.createRoom(`socket-${i}`, 2).roomCode);
    }
    expect(codes.size).toBe(50);
  });
});

describe("joinRoom", () => {
  it("assigns seats in order and lets the first joiner become host (seat 0)", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);

    const first = manager.joinRoom(roomCode, "socket-a", "Alice");
    if ("error" in first) throw new Error(first.error);
    expect(first.seat).toBe(0);

    const second = manager.joinRoom(roomCode, "socket-b", "Bob");
    if ("error" in second) throw new Error(second.error);
    expect(second.seat).toBe(1);
  });

  it("rejects joining once the room is full", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");

    const third = manager.joinRoom(roomCode, "socket-c", "Carol");
    expect(third).toEqual({ error: "Room is full" });
  });

  it("rejects a missing or overly long display name", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);

    expect(manager.joinRoom(roomCode, "socket-a", "   ")).toEqual({
      error: "Display name is required",
    });
    expect(manager.joinRoom(roomCode, "socket-a", "x".repeat(31))).toEqual({
      error: "Display name must be 30 characters or fewer",
    });
  });

  it("rejects joining a nonexistent room", () => {
    const manager = newManager();
    expect(manager.joinRoom("NOPE", "socket-a", "Alice")).toEqual({
      error: "Room not found",
    });
  });

  it("rejects a brand-new join once the game has started", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    const late = manager.joinRoom(roomCode, "socket-c", "Carol");
    expect(late).toEqual({ error: "This room's game has already started" });
  });
});

describe("reconnection", () => {
  it("rebinds a disconnected seat to a new socket via its reconnect token, even mid-game", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    const alice = manager.joinRoom(roomCode, "socket-a", "Alice");
    if ("error" in alice) throw new Error(alice.error);
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    const disconnected = manager.handleDisconnect("socket-a");
    expect(disconnected?.seat).toBe(0);
    expect(manager.getRoom(roomCode)?.seats[0].connected).toBe(false);
    // Seat identity survives the disconnect.
    expect(manager.getRoom(roomCode)?.seats[0].displayName).toBe("Alice");

    const rejoin = manager.joinRoom(
      roomCode,
      "socket-a2",
      "Alice",
      alice.reconnectToken,
    );
    if ("error" in rejoin) throw new Error(rejoin.error);
    expect(rejoin.seat).toBe(0);
    expect(rejoin.reconnected).toBe(true);
    expect(rejoin.reconnectToken).toBe(alice.reconnectToken);
    expect(manager.getRoom(roomCode)?.seats[0].connected).toBe(true);
    expect(manager.getRoom(roomCode)?.seats[0].socketId).toBe("socket-a2");
  });

  it("falls back to a normal join when the token doesn't match any seat", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);

    const result = manager.joinRoom(
      roomCode,
      "socket-a",
      "Alice",
      "bogus-token",
    );
    if ("error" in result) throw new Error(result.error);
    expect(result.seat).toBe(0);
    expect(result.reconnected).toBe(false);
  });
});

describe("leaveRoom", () => {
  it("fully vacates the seat so someone else can claim it", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");

    const left = manager.leaveRoom("socket-a");
    if ("error" in left) throw new Error(left.error);
    expect(left.seat).toBe(0);
    expect(manager.getRoom(roomCode)?.seats[0].displayName).toBeNull();

    const rejoined = manager.joinRoom(roomCode, "socket-c", "Carol");
    if ("error" in rejoined) throw new Error(rejoined.error);
    expect(rejoined.seat).toBe(0);
  });

  it("errors when the socket isn't in any room", () => {
    const manager = newManager();
    expect(manager.leaveRoom("ghost-socket")).toEqual({
      error: "You are not currently in a room",
    });
  });

  it("promotes the next occupied seat to host when the host leaves", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice"); // seat 0, host
    manager.joinRoom(roomCode, "socket-b", "Bob"); // seat 1

    const left = manager.leaveRoom("socket-a");
    if ("error" in left) throw new Error(left.error);

    expect(manager.getRoom(roomCode)?.hostSeat).toBe(1);

    // Someone new takes the now-empty seat 0; Bob (the promoted host) is
    // the only one who can start the game.
    manager.joinRoom(roomCode, "socket-c", "Carol");
    expect(manager.startGame(roomCode, "socket-c")).toEqual({
      error: "Only the host can start the game",
    });
    const started = manager.startGame(roomCode, "socket-b");
    expect("error" in started).toBe(false);
  });

  it("leaves hostSeat unchanged when a non-host seat leaves", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice"); // seat 0, host
    manager.joinRoom(roomCode, "socket-b", "Bob"); // seat 1

    manager.leaveRoom("socket-b");

    expect(manager.getRoom(roomCode)?.hostSeat).toBe(0);
  });
});

describe("addBot", () => {
  it("fills an open seat with a bot, letting the host start once the room is full", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");

    const result = manager.addBot(roomCode, "host-socket", 1, "hard");
    if ("error" in result) throw new Error(result.error);
    const botSeat = result.room.seats[1];
    expect(botSeat.isBot).toBe(true);
    expect(botSeat.botDifficulty).toBe("hard");
    expect(botSeat.displayName).toBe("Bot (Hard)");
    expect(botSeat.connected).toBe(true);
    expect(botSeat.socketId).toBeNull();

    const started = manager.startGame(roomCode, "host-socket");
    if ("error" in started) throw new Error(started.error);
    expect(started.room.phase).toBe("playing");
  });

  it("rejects adding a bot from a non-host socket", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");

    expect(manager.addBot(roomCode, "socket-b", 1, "hard")).toEqual({
      error: "Only the host can add a bot",
    });
  });

  it("rejects adding a bot to a seat that's already taken", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");

    expect(manager.addBot(roomCode, "host-socket", 1, "hard")).toEqual({
      error: "That seat is already taken",
    });
  });

  it("rejects adding a bot once the game has started", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.addBot(roomCode, "host-socket", 1, "easy");
    manager.startGame(roomCode, "host-socket");

    expect(manager.addBot(roomCode, "host-socket", 1, "hard")).toEqual({
      error: "This room's game has already started",
    });
  });

  it("doesn't keep an otherwise-empty room alive by itself (GC excludes bots)", () => {
    let now = 0;
    const manager = newManager({ emptyRoomTimeoutMs: 1000, now: () => now });
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.addBot(roomCode, "host-socket", 1, "easy");
    manager.leaveRoom("host-socket");

    now += 1100;
    manager.sweepEmptyRooms();
    expect(manager.getRoom(roomCode)).toBeUndefined();
  });
});

describe("applyBotAction", () => {
  it("applies a legal action for a bot seat directly, without a socket", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.addBot(roomCode, "host-socket", 1, "hard");
    const started = manager.startGame(roomCode, "host-socket");
    if ("error" in started) throw new Error(started.error);

    const bidderSeat = started.room.game!.turn;
    if (bidderSeat !== 1) return; // only exercise the bot-turn path
    const bidCard = started.room.game!.seats[1].hand.find(
      (c) => CAPTURE_VALUE[c.rank] >= 9,
    )!;
    const bidValue = CAPTURE_VALUE[bidCard.rank];

    const result = manager.applyBotAction(roomCode, 1, {
      type: "bid",
      value: bidValue,
    });
    if ("error" in result) throw new Error(result.error);
    expect(result.room.game?.pendingBidValue).toBe(bidValue);
  });

  it("rejects targeting a seat that isn't a bot", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "host-socket");

    const result = manager.applyBotAction(roomCode, 0, {
      type: "drop",
      card: { rank: "2", suit: "clubs" },
    });
    expect(result).toEqual({ error: "That seat is not a bot" });
  });

  it("rejects acting before the game has started", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "host-socket", "Alice");
    manager.addBot(roomCode, "host-socket", 1, "easy");

    const result = manager.applyBotAction(roomCode, 1, {
      type: "drop",
      card: { rank: "2", suit: "clubs" },
    });
    expect(result).toEqual({ error: "Game has not started" });
  });
});

describe("startGame", () => {
  it("deals a round once every seat is filled and the host starts it", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");

    const result = manager.startGame(roomCode, "socket-a");
    if ("error" in result) throw new Error(result.error);
    expect(result.room.phase).toBe("playing");
    expect(result.room.game?.status).toBe("bidding");
    const bidderSeat = result.room.game!.turn;
    result.room.game?.seats.forEach((seat, i) =>
      expect(seat.hand).toHaveLength(i === bidderSeat ? 4 : 0),
    );
  });

  it("rejects starting from a non-host socket", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");

    expect(manager.startGame(roomCode, "socket-b")).toEqual({
      error: "Only the host can start the game",
    });
  });

  it("rejects starting before every seat is filled", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");

    expect(manager.startGame(roomCode, "socket-a")).toEqual({
      error: "All seats must be filled before starting",
    });
  });

  it("rejects starting a room that's already playing", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    expect(manager.startGame(roomCode, "socket-a")).toEqual({
      error: "Game has already started",
    });
  });
});

describe("applyGameAction", () => {
  it("rejects actions before the game has started", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");

    const result = manager.applyGameAction(roomCode, "socket-a", {
      type: "drop",
      card: { rank: "2", suit: "clubs" },
    });
    expect(result).toEqual({ error: "Game has not started" });
  });

  it("rejects an action from a socket that isn't seated in the room", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    const result = manager.applyGameAction(roomCode, "socket-ghost", {
      type: "drop",
      card: { rank: "2", suit: "clubs" },
    });
    expect(result).toEqual({ error: "You are not seated in this room" });
  });

  it("forwards to the engine and surfaces its validation errors (e.g. wrong turn)", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    const started = manager.startGame(roomCode, "socket-a");
    if ("error" in started) throw new Error(started.error);

    const turnSeat = started.room.game!.turn;
    const notTurnSocket = turnSeat === 0 ? "socket-b" : "socket-a";

    const result = manager.applyGameAction(roomCode, notTurnSocket, {
      type: "drop",
      card: { rank: "2", suit: "clubs" },
    });
    expect(result).toEqual({ error: "It is not your turn" });
  });

  it("applies a legal bid and reveals the floor without changing whose turn it is", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    const started = manager.startGame(roomCode, "socket-a");
    if ("error" in started) throw new Error(started.error);

    const bidderSeat = started.room.game!.turn;
    const bidderSocket = bidderSeat === 0 ? "socket-a" : "socket-b";
    const bidCard = started.room.game!.seats[bidderSeat].hand.find(
      (c) => CAPTURE_VALUE[c.rank] >= 9,
    )!;
    const bidValue = CAPTURE_VALUE[bidCard.rank];

    const result = manager.applyGameAction(roomCode, bidderSocket, {
      type: "bid",
      value: bidValue,
    });
    if ("error" in result) throw new Error(result.error);
    expect(result.room.game?.status).toBe("playing");
    expect(result.room.game?.pendingBidValue).toBe(bidValue);
    expect(result.room.game?.floor).toHaveLength(4);
    expect(result.room.game?.turn).toBe(bidderSeat);
  });
});

describe("continueGame", () => {
  it("rejects continuing before the game has started", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");

    expect(manager.continueGame(roomCode, "socket-a")).toEqual({
      error: "Game has not started",
    });
  });

  it("rejects continuing from a non-host socket", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    expect(manager.continueGame(roomCode, "socket-b")).toEqual({
      error: "Only the host can continue the game",
    });
  });

  it("rejects continuing while the current round is still in progress", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    expect(manager.continueGame(roomCode, "socket-a")).toEqual({
      error: "The current round is still in progress",
    });
  });

  it("deals the next round and keeps cumulative scores when the round is over", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    const room = manager.getRoom(roomCode)!;
    room.game = {
      ...room.game!,
      status: "round-over",
      scores: { 0: 40, 1: 20 },
    };

    const result = manager.continueGame(roomCode, "socket-a");
    if ("error" in result) throw new Error(result.error);
    expect(result.room.game?.status).toBe("bidding");
    expect(result.room.game?.scores).toEqual({ 0: 40, 1: 20 });
    const bidderSeat = result.room.game!.turn;
    result.room.game?.seats.forEach((seat, i) =>
      expect(seat.hand).toHaveLength(i === bidderSeat ? 4 : 0),
    );
  });

  it("starts a fresh baazi with reset scores once the previous one is over", () => {
    const manager = newManager();
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.joinRoom(roomCode, "socket-b", "Bob");
    manager.startGame(roomCode, "socket-a");

    const room = manager.getRoom(roomCode)!;
    const finishedDealerSeat = room.game!.dealerSeat;
    room.game = {
      ...room.game!,
      status: "game-over",
      scores: { 0: 105, 1: 20 },
      winner: 0,
    };

    const result = manager.continueGame(roomCode, "socket-a");
    if ("error" in result) throw new Error(result.error);
    expect(result.room.game?.status).toBe("bidding");
    expect(result.room.game?.scores).toEqual({ 0: 0, 1: 0 });
    expect(result.room.game?.winner).toBeNull();
    // The next baazi's dealer follows the partner-shift rule off the
    // just-finished game's dealer, not a reset sentinel — in 2-player mode
    // that means it always passes to the other seat.
    expect(result.room.game?.dealerSeat).toBe((finishedDealerSeat + 1) % 2);
  });
});

describe("sweepEmptyRooms (garbage collection)", () => {
  it("deletes a room once it's been empty longer than the configured timeout", () => {
    let now = 0;
    const manager = newManager({
      emptyRoomTimeoutMs: 1000,
      now: () => now,
    });
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");
    manager.handleDisconnect("socket-a");

    now += 500;
    manager.sweepEmptyRooms();
    expect(manager.getRoom(roomCode)).toBeDefined();

    now += 600; // total 1100ms since disconnect, past the 1000ms timeout
    manager.sweepEmptyRooms();
    expect(manager.getRoom(roomCode)).toBeUndefined();
  });

  it("does not delete a room that reconnected before the timeout elapsed", () => {
    let now = 0;
    const manager = newManager({
      emptyRoomTimeoutMs: 1000,
      now: () => now,
    });
    const { roomCode } = manager.createRoom("host-socket", 2);
    const alice = manager.joinRoom(roomCode, "socket-a", "Alice");
    if ("error" in alice) throw new Error(alice.error);
    manager.handleDisconnect("socket-a");

    now += 500;
    manager.joinRoom(roomCode, "socket-a2", "Alice", alice.reconnectToken);

    now += 600;
    manager.sweepEmptyRooms();
    expect(manager.getRoom(roomCode)).toBeDefined();
  });

  it("leaves rooms with at least one connected seat alone", () => {
    let now = 0;
    const manager = newManager({ emptyRoomTimeoutMs: 1000, now: () => now });
    const { roomCode } = manager.createRoom("host-socket", 2);
    manager.joinRoom(roomCode, "socket-a", "Alice");

    now += 10_000;
    manager.sweepEmptyRooms();
    expect(manager.getRoom(roomCode)).toBeDefined();
  });
});
