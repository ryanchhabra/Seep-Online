"use client";

import { useState } from "react";
import type { Socket } from "socket.io-client";
import type {
  BotDifficulty,
  ClientToServerEvents,
  LobbyState,
  ServerToClientEvents,
} from "@seep/shared";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const BOT_DIFFICULTIES: BotDifficulty[] = [
  "easy",
  "medium",
  "hard",
  "impossible",
];

interface LobbyViewProps {
  socket: AppSocket;
  roomCode: string;
  lobby: LobbyState;
  mySeat: number;
  onStart: () => void;
  starting: boolean;
  startError: string | null;
}

export default function LobbyView({
  socket,
  roomCode,
  lobby,
  mySeat,
  onStart,
  starting,
  startError,
}: LobbyViewProps) {
  const isHost = lobby.seats.find((s) => s.seat === mySeat)?.isHost ?? false;
  const allFilled = lobby.seats.every((s) => s.displayName !== null);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [addingBotToSeat, setAddingBotToSeat] = useState<number | null>(null);
  const [botError, setBotError] = useState<string | null>(null);

  function handleAddBot(seat: number) {
    setAddingBotToSeat(seat);
    setBotError(null);
    socket.emit(
      "room:add-bot",
      { roomCode, seat, difficulty },
      (response) => {
        setAddingBotToSeat(null);
        if ("error" in response) {
          setBotError(response.error);
        }
      },
    );
  }

  return (
    <div className="table-frame flex w-full max-w-md flex-col gap-4 rounded-2xl p-2 shadow-lg shadow-black/40">
      <div className="flex flex-col gap-4 rounded-xl border-2 border-gold/50 bg-felt p-4">
        {isHost && !allFilled && (
          <div className="flex items-center gap-2 rounded-lg border border-gold/20 bg-felt-2/50 px-3 py-2">
            <label className="text-xs text-cream-dim">
              New bot&apos;s difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) =>
                setDifficulty(e.target.value as BotDifficulty)
              }
              className="ml-auto rounded-md border border-gold/30 bg-felt px-2 py-1 text-sm capitalize text-cream"
            >
              {BOT_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
        <ul className="flex flex-col gap-2">
          {lobby.seats.map((seat) => (
            <li
              key={seat.seat}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
                seat.seat === mySeat
                  ? "border-marigold/60 bg-marigold/10"
                  : "border-gold/20 bg-felt-2/50"
              }`}
            >
              <span className="flex items-center gap-2 text-cream">
                {seat.displayName ?? (
                  <span className="text-cream-dim">Waiting for player…</span>
                )}
                {seat.isBot && (
                  <span className="rounded-full border border-teal/40 bg-teal/15 px-2 py-0.5 text-xs font-medium text-teal">
                    🤖 Bot
                  </span>
                )}
                {seat.isHost && (
                  <span className="rounded-full border border-gold/40 bg-marigold/15 px-2 py-0.5 text-xs font-medium text-marigold">
                    Host
                  </span>
                )}
                {seat.seat === mySeat && (
                  <span className="text-xs text-cream-dim">(you)</span>
                )}
              </span>
              {seat.displayName ? (
                <span
                  className={`h-2 w-2 rounded-full ${
                    seat.connected ? "bg-teal" : "bg-cream-dim/40"
                  }`}
                  title={seat.connected ? "Connected" : "Disconnected"}
                />
              ) : (
                isHost && (
                  <button
                    type="button"
                    onClick={() => handleAddBot(seat.seat)}
                    disabled={addingBotToSeat !== null}
                    className="rounded-full border border-gold/40 px-3 py-1 text-xs text-cream hover:bg-felt disabled:opacity-40"
                  >
                    {addingBotToSeat === seat.seat ? "Adding…" : "Add bot"}
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
        {botError && (
          <p className="text-center text-sm text-red-400">{botError}</p>
        )}

        {isHost ? (
          <button
            type="button"
            onClick={onStart}
            disabled={!allFilled || starting}
            className="rounded-lg bg-marigold px-4 py-2 font-medium text-card-ink transition-opacity disabled:opacity-40"
          >
            {starting
              ? "Starting…"
              : allFilled
                ? "Start game"
                : "Waiting for all seats to fill…"}
          </button>
        ) : (
          <p className="text-center text-sm text-cream-dim">
            Waiting for the host to start the game…
          </p>
        )}
        {startError && (
          <p className="text-center text-sm text-red-400">{startError}</p>
        )}
      </div>
    </div>
  );
}
