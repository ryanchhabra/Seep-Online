import "dotenv/config";
import { createServer } from "http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from "@seep/shared";
import { RoomManager } from "./rooms/room-manager";
import { registerRoomHandlers } from "./socket-handlers";

const PORT = Number(process.env.PORT) || 4000;
// Comma-separated so both a local origin and a LAN origin (for testing
// across devices on the same network) can be allowed at once.
const CLIENT_ORIGINS = (process.env.CLIENT_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

const app = express();
app.use(cors({ origin: CLIENT_ORIGINS }));
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

const httpServer = createServer(app);

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>(httpServer, {
  cors: { origin: CLIENT_ORIGINS },
});

const roomManager = new RoomManager();
registerRoomHandlers(io, roomManager);

httpServer.listen(PORT, () => {
  console.log(
    `[server] Seep Online server listening on http://localhost:${PORT}`,
  );
});
