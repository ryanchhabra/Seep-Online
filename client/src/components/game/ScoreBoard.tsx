"use client";

import {
  partnershipOfSeat,
  type LobbyState,
  type PartnershipId,
} from "@seep/shared";

interface ScoreBoardProps {
  lobby: LobbyState;
  scores: Record<PartnershipId, number>;
  playerCount: 2 | 4;
}

export default function ScoreBoard({
  lobby,
  scores,
  playerCount,
}: ScoreBoardProps) {
  const groups: Record<PartnershipId, string[]> = { 0: [], 1: [] };
  lobby.seats.forEach((seat) => {
    const partnership = partnershipOfSeat(seat.seat, playerCount);
    groups[partnership].push(seat.displayName ?? `Seat ${seat.seat + 1}`);
  });

  return (
    <div className="flex gap-4 rounded-xl border border-black/10 px-4 py-2 text-sm dark:border-white/15">
      {([0, 1] as const).map((partnership) => (
        <div key={partnership} className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              partnership === 0 ? "bg-sky-500" : "bg-amber-500"
            }`}
          />
          <span className="text-zinc-500">
            {groups[partnership].join(" & ")}
          </span>
          <span className="font-semibold">{scores[partnership]}</span>
        </div>
      ))}
    </div>
  );
}
