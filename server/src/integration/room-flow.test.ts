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
import { CAPTURE_VALUE, RANKS, SUITS } from "@seep/shared";
import { RoomManager } from "../rooms/room-manager";
import { registerRoomHandlers } from "../socket-handlers";

function fullDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}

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

    // --- Bidding phase: only the bidder has any cards, and only they can see them ---
    expect(aliceState.status).toBe("bidding");
    const bidderSeat = aliceState.turn as number;
    const bidderSocket = bidderSeat === 0 ? alice : bob;
    const bidderState = bidderSeat === 0 ? aliceState : bobState;
    const otherState = bidderSeat === 0 ? bobState : aliceState;

    const bidderHand: Card[] = bidderState.seats[bidderSeat].hand;
    expect(bidderHand).toHaveLength(4);
    expect(otherState.seats[bidderSeat].hand).toBeNull();
    expect(otherState.seats[bidderSeat].handCount).toBe(4);
    const otherSeat = bidderSeat === 0 ? 1 : 0;
    expect(bidderState.seats[otherSeat].hand).toBeNull();
    expect(bidderState.seats[otherSeat].handCount).toBe(0);

    // --- Illegal action: a non-bid action is rejected while bidding ---
    const biddingErrorP = waitForEvent(bidderSocket, "game:error");
    bidderSocket.emit("game:action", {
      roomCode,
      action: { type: "drop", card: bidderHand[0] },
    });
    expect((await biddingErrorP).message).toMatch(/bid/i);

    // --- Illegal bid: playing a card the bidder doesn't actually hold ---
    const cardNotInHand = fullDeck().find(
      (c) => !bidderHand.some((h) => h.rank === c.rank && h.suit === c.suit),
    )!;
    const badBidValue = CAPTURE_VALUE[cardNotInHand.rank];
    const validBidValues = bidderHand
      .map((c) => CAPTURE_VALUE[c.rank])
      .filter((v) => v >= 9 && v <= 13);
    if (!validBidValues.includes(badBidValue)) {
      const badBidErrorP = waitForEvent(bidderSocket, "game:error");
      bidderSocket.emit("game:action", {
        roomCode,
        action: { type: "bid", value: badBidValue },
      });
      expect((await badBidErrorP).message).toBeTruthy();
    }

    // --- Legal bid: reveals the floor and hands the bidder their forced opening move ---
    const bidValue = validBidValues[0];
    const aliceAfterBidP = waitForEvent(alice, "game:state");
    const bobAfterBidP = waitForEvent(bob, "game:state");
    bidderSocket.emit("game:action", {
      roomCode,
      action: { type: "bid", value: bidValue },
    });
    const [aliceAfterBid, bobAfterBid] = await Promise.all([
      aliceAfterBidP,
      bobAfterBidP,
    ]);
    expect(aliceAfterBid.status).toBe("playing");
    expect(bobAfterBid.status).toBe("playing");
    expect(aliceAfterBid.pendingBidValue).toBe(bidValue);
    expect(aliceAfterBid.floor).toHaveLength(4);
    // Still the bidder's turn — they owe a forced opening move.
    expect(aliceAfterBid.turn).toBe(bidderSeat);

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
