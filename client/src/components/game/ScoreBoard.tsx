"use client";

import {
  partnershipOfSeat,
  type ClientGameState,
  type LobbyState,
} from "@seep/shared";
import { liveRoundPoints } from "@/lib/game-rules";

interface ScoreBoardProps {
  lobby: LobbyState;
  game: ClientGameState;
}

export default function ScoreBoard({ lobby, game }: ScoreBoardProps) {
  const groups: Record<0 | 1, string[]> = { 0: [], 1: [] };
  lobby.seats.forEach((seat) => {
    const partnership = partnershipOfSeat(seat.seat, game.playerCount);
    groups[partnership].push(seat.displayName ?? `Seat ${seat.seat + 1}`);
  });

  const roundPoints = liveRoundPoints(game);
  const showLivePoints = game.status === "bidding" || game.status === "playing";

  return (
    <div className="flex gap-4 rounded-xl border-2 border-gold/40 bg-felt-2/50 px-4 py-2 text-sm">
      {([0, 1] as const).map((partnership) => (
        <div key={partnership} className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              partnership === 0 ? "bg-marigold" : "bg-teal"
            }`}
          />
          <span className="text-cream-dim">
            {groups[partnership].join(" & ")}
          </span>
          <span className="font-semibold text-cream">
            {game.scores[partnership]}
          </span>
          {showLivePoints && (
            <span
              className="text-xs text-cream-dim/70"
              title="Points captured so far this round"
            >
              (+{roundPoints[partnership]})
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
