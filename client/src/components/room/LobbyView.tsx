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
    <div className="table-frame flex w-full max-w-md flex-col gap-4 rounded-2xl p-2 shadow-lg shadow-black/40">
      <div className="flex flex-col gap-4 rounded-xl border-2 border-gold/50 bg-felt p-4">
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
                {seat.isHost && (
                  <span className="rounded-full border border-gold/40 bg-marigold/15 px-2 py-0.5 text-xs font-medium text-marigold">
                    Host
                  </span>
                )}
                {seat.seat === mySeat && (
                  <span className="text-xs text-cream-dim">(you)</span>
                )}
              </span>
              {seat.displayName && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    seat.connected ? "bg-teal" : "bg-cream-dim/40"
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
