"use client";

import type { LobbyState } from "@seep/shared";

interface LobbyViewProps {
  lobby: LobbyState;
  mySeat: number;
  onStart: () => void;
  starting: boolean;
  startError: string | null;
}

export default function LobbyView({
  lobby,
  mySeat,
  onStart,
  starting,
  startError,
}: LobbyViewProps) {
  const isHost = lobby.seats.find((s) => s.seat === mySeat)?.isHost ?? false;
  const allFilled = lobby.seats.every((s) => s.displayName !== null);

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <ul className="flex flex-col gap-2">
        {lobby.seats.map((seat) => (
          <li
            key={seat.seat}
            className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
              seat.seat === mySeat
                ? "border-black/30 dark:border-white/40"
                : "border-black/10 dark:border-white/15"
            }`}
          >
            <span className="flex items-center gap-2">
              {seat.displayName ?? (
                <span className="text-zinc-500">Waiting for player…</span>
              )}
              {seat.isHost && (
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                  Host
                </span>
              )}
              {seat.seat === mySeat && (
                <span className="text-xs text-zinc-500">(you)</span>
              )}
            </span>
            {seat.displayName && (
              <span
                className={`h-2 w-2 rounded-full ${
                  seat.connected ? "bg-emerald-500" : "bg-zinc-400"
                }`}
                title={seat.connected ? "Connected" : "Disconnected"}
              />
            )}
          </li>
        ))}
      </ul>

      {isHost ? (
        <button
          type="button"
          onClick={onStart}
          disabled={!allFilled || starting}
          className="rounded-lg bg-black px-4 py-2 font-medium text-white transition-opacity disabled:opacity-40 dark:bg-white dark:text-black"
        >
          {starting
            ? "Starting…"
            : allFilled
              ? "Start game"
              : "Waiting for all seats to fill…"}
        </button>
      ) : (
        <p className="text-center text-sm text-zinc-500">
          Waiting for the host to start the game…
        </p>
      )}
      {startError && (
        <p className="text-center text-sm text-red-500">{startError}</p>
      )}
    </div>
  );
}
