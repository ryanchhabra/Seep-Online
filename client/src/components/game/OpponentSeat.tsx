"use client";

import PlayingCard from "./PlayingCard";

interface OpponentSeatProps {
  name: string;
  handCount: number;
  capturedCount: number;
  isTurn: boolean;
  connected: boolean;
  accentClass: string;
}

export default function OpponentSeat({
  name,
  handCount,
  capturedCount,
  isTurn,
  connected,
  accentClass,
}: OpponentSeatProps) {
  return (
    <div
      className={`flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-colors ${isTurn ? "border-emerald-500 bg-emerald-500/10" : `border-transparent ${accentClass}`} `}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`}
          title={connected ? "Connected" : "Reconnecting…"}
        />
        <span className="text-sm font-medium">{name}</span>
      </div>
      <div
        className={`flex -space-x-5 transition-opacity ${connected ? "opacity-100" : "opacity-40"}`}
      >
        {Array.from({ length: Math.min(handCount, 8) }).map((_, i) => (
          <PlayingCard key={i} size="sm" />
        ))}
      </div>
      {connected ? (
        <p className="text-xs text-zinc-500">
          {handCount} card{handCount === 1 ? "" : "s"} · {capturedCount}{" "}
          captured
        </p>
      ) : (
        <p className="text-xs font-medium text-amber-500">Reconnecting…</p>
      )}
    </div>
  );
}
