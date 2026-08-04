"use client";

import PlayingCard from "./PlayingCard";
import CapturePile from "./CapturePile";

interface OpponentSeatProps {
  seat: number;
  name: string;
  handCount: number;
  capturedCount: number;
  isTurn: boolean;
  connected: boolean;
  isBot: boolean;
  accentClass: string;
}

export default function OpponentSeat({
  seat,
  name,
  handCount,
  capturedCount,
  isTurn,
  connected,
  isBot,
  accentClass,
}: OpponentSeatProps) {
  return (
    <div
      data-seat={seat}
      className={`flex flex-col items-center gap-2 rounded-xl border-2 bg-felt-2/40 p-3 transition-colors ${isTurn ? "turn-glow border-marigold bg-marigold/10" : `border-gold/25 ${accentClass}`} `}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={`h-2 w-2 rounded-full ${connected ? "bg-teal" : "animate-pulse bg-marigold"}`}
          title={connected ? "Connected" : "Reconnecting…"}
        />
        <span className="text-sm font-medium text-cream">
          {isBot && "🤖 "}
          {name}
        </span>
      </div>
      <div
        data-seat-fan={seat}
        className={`flex -space-x-5 transition-opacity ${connected ? "opacity-100" : "opacity-40"}`}
      >
        {Array.from({ length: Math.min(handCount, 8) }).map((_, i) => (
          <PlayingCard key={i} size="sm" />
        ))}
      </div>
      {connected ? (
        <div className="flex flex-col items-center gap-1">
          <p className="text-xs text-cream-dim">
            {handCount} card{handCount === 1 ? "" : "s"}
          </p>
          <CapturePile seat={seat} count={capturedCount} />
          {isTurn && (
            <p className="text-[0.65rem] font-medium uppercase tracking-wide text-marigold">
              thinking…
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs font-medium text-marigold">Reconnecting…</p>
      )}
    </div>
  );
}
