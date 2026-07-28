"use client";

import {
  partnershipOfSeat,
  type ClientGameState,
  type LobbyState,
  type PartnershipId,
} from "@seep/shared";

interface GameOverOverlayProps {
  lobby: LobbyState;
  game: ClientGameState;
  isHost: boolean;
  onRematch: () => void;
}

function partnershipLabel(
  lobby: LobbyState,
  playerCount: 2 | 4,
  partnership: PartnershipId,
): string {
  return lobby.seats
    .filter((s) => partnershipOfSeat(s.seat, playerCount) === partnership)
    .map((s) => s.displayName ?? `Seat ${s.seat + 1}`)
    .join(" & ");
}

export default function GameOverOverlay({
  lobby,
  game,
  isHost,
  onRematch,
}: GameOverOverlayProps) {
  const winner = game.winner;

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-oxblood/85 backdrop-blur-sm">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border-2 border-gold/50 bg-mat p-6 text-center text-cream">
        <p className="text-2xl">🏆</p>
        <p className="font-display text-lg font-bold">
          {winner !== null
            ? `${partnershipLabel(lobby, game.playerCount, winner)} win the baazi!`
            : "Game over"}
        </p>
        <div className="flex w-full flex-col gap-2">
          {([0, 1] as const).map((partnership) => (
            <div
              key={partnership}
              className="flex items-center justify-between text-sm"
            >
              <span>
                {partnershipLabel(lobby, game.playerCount, partnership)}
              </span>
              <span className="font-semibold">{game.scores[partnership]}</span>
            </div>
          ))}
        </div>
        {isHost ? (
          <button
            type="button"
            onClick={onRematch}
            className="rounded-lg bg-marigold px-4 py-2 text-sm font-medium text-card-ink"
          >
            Rematch
          </button>
        ) : (
          <p className="text-sm text-cream-dim">
            Waiting for the host to start a rematch…
          </p>
        )}
      </div>
    </div>
  );
}
