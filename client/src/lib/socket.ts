import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@seep/shared";

const SERVER_URL =
  process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000";

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | undefined;

export function getSocket(): Socket<
  ServerToClientEvents,
  ClientToServerEvents
> {
  if (!socket) {
    // Long-polling only, no WebSocket upgrade attempt. Seep is turn-based,
    // not latency-sensitive, and some networks/tunnels accept the
    // WebSocket upgrade handshake (HTTP 101) but then silently fail to
    // relay frames afterward — Engine.io's heartbeat times out, the
    // connection drops, and it reconnects from scratch on a loop. Plain
    // HTTP long-polling doesn't have this failure mode.
    socket = io(SERVER_URL, { autoConnect: false, transports: ["polling"] });
  }
  return socket;
}
