/**
 * This file bridges to generically-named Socket.io events at runtime (event
 * names are only known as strings here), which the precise per-event
 * ClientToServerEvents/ServerToClientEvents typings can't express — hence
 * the blanket `any` allowance for just these two test helpers below.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  Card,
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from "@seep/shared";
import { RoomManager } from "../rooms/room-manager";
import { registerRoomHandlers } from "../socket-handlers";

type TestSocket = ClientSocket<ServerToClientEvents, ClientToServerEvents>;

function emitWithAck(
  socket: TestSocket,
  event: string,
  payload: unknown,
): Promise<any> {
  return new Promise((resolve) => {
    (socket as any).emit(event, payload, (response: unknown) =>
      resolve(response),
    );
  });
}

function waitForEvent(socket: TestSocket, event: string): Promise<any> {
  return new Promise((resolve) => {
    socket.once(event as any, (payload: unknown) => resolve(payload));
  });
}

describe("room + game socket flow (integration)", () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server<
    ClientToServerEvents,
    ServerToClientEvents,
    InterServerEvents,
    SocketData
  >;
  let roomManager: RoomManager;
  let url: string;

  beforeAll(async () => {
    httpServer = createServer();
    io = new Server(httpServer, { cors: { origin: "*" } });
    roomManager = new RoomManager({ sweepIntervalMs: 0 });
    registerRoomHandlers(io, roomManager);

    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const { port } = httpServer.address() as AddressInfo;
    url = `http://localhost:${port}`;
  });

  afterAll(async () => {
    roomManager.dispose();
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  function connect(): TestSocket {
    return ioClient(url, { forceNew: true, transports: ["websocket"] });
  }

  it("lets two players create a room, join, start a game, keeps hands private, and rejects illegal moves", async () => {
    const alice = connect();
    const bob = connect();

    await Promise.all([
      waitForEvent(alice, "connect"),
      waitForEvent(bob, "connect"),
    ]);

    const created = await emitWithAck(alice, "room:create", { mode: 2 });
    expect(created.error).toBeUndefined();
    const roomCode = created.roomCode as string;
    expect(roomCode).toHaveLength(4);

    const aliceJoin = await emitWithAck(alice, "room:join", {
      roomCode,
      displayName: "Alice",
    });
    expect(aliceJoin.error).toBeUndefined();
    expect(aliceJoin.seat).toBe(0);

    const bobJoin = await emitWithAck(bob, "room:join", {
      roomCode,
      displayName: "Bob",
    });
    expect(bobJoin.error).toBeUndefined();
    expect(bobJoin.seat).toBe(1);

    const aliceStateP = waitForEvent(alice, "game:state");
    const bobStateP = waitForEvent(bob, "game:state");

    const started = await emitWithAck(alice, "room:start", { roomCode });
    expect(started.error).toBeUndefined();

    const [aliceState, bobState] = await Promise.all([aliceStateP, bobStateP]);

    // --- Privacy: each player sees only their own hand ---
    expect(aliceState.seats[0].hand).toHaveLength(4);
    expect(aliceState.seats[1].hand).toBeNull();
    expect(aliceState.seats[1].handCount).toBe(4);

    expect(bobState.seats[1].hand).toHaveLength(4);
    expect(bobState.seats[0].hand).toBeNull();
    expect(bobState.seats[0].handCount).toBe(4);

    // --- Illegal move: whoever's turn it is tries to play a card they don't hold ---
    const turnSeat = aliceState.turn as number;
    const turnSocket = turnSeat === 0 ? alice : bob;
    const turnHand: Card[] =
      turnSeat === 0 ? aliceState.seats[0].hand : bobState.seats[1].hand;
    const otherHand: Card[] =
      turnSeat === 0 ? bobState.seats[1].hand : aliceState.seats[0].hand;
    const otherSeat = turnSeat === 0 ? 1 : 0;

    const cardNotInHand = otherHand[0];
    const errorP = waitForEvent(turnSocket, "game:error");
    turnSocket.emit("game:action", {
      roomCode,
      action: { type: "drop", card: cardNotInHand },
    });
    const errorPayload = await errorP;
    expect(errorPayload.message).toMatch(/not in your hand/i);

    // --- Legal move: drop the actual first card in hand ---
    const otherSocket = turnSeat === 0 ? bob : alice;
    const nextStateP = waitForEvent(otherSocket, "game:state");
    turnSocket.emit("game:action", {
      roomCode,
      action: { type: "drop", card: turnHand[0] },
    });
    const nextState = await nextStateP;
    expect(nextState.turn).toBe(otherSeat);

    alice.close();
    bob.close();
  });

  it("broadcasts chat messages to everyone in the room, including the sender", async () => {
    const alice = connect();
    const bob = connect();

    await Promise.all([
      waitForEvent(alice, "connect"),
      waitForEvent(bob, "connect"),
    ]);

    const created = await emitWithAck(alice, "room:create", { mode: 2 });
    const roomCode = created.roomCode as string;
    await emitWithAck(alice, "room:join", { roomCode, displayName: "Alice" });
    await emitWithAck(bob, "room:join", { roomCode, displayName: "Bob" });

    const aliceReceivesP = waitForEvent(alice, "chat:message");
    const bobReceivesP = waitForEvent(bob, "chat:message");

    alice.emit("chat:message", { roomCode, text: "  hi bob  " });

    const [aliceReceived, bobReceived] = await Promise.all([
      aliceReceivesP,
      bobReceivesP,
    ]);

    // Trimmed, and broadcast back to the sender too (for consistent ordering).
    expect(aliceReceived).toEqual({
      seat: 0,
      displayName: "Alice",
      text: "hi bob",
      sentAt: expect.any(Number),
    });
    expect(bobReceived).toEqual(aliceReceived);

    alice.close();
    bob.close();
  });
});
