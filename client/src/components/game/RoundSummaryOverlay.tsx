"use client";

import {
  partnershipOfSeat,
  type ClientGameState,
  type LobbyState,
  type PartnershipId,
} from "@seep/shared";

interface RoundSummaryOverlayProps {
  lobby: LobbyState;
  game: ClientGameState;
  isHost: boolean;
  onContinue: () => void;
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

export default function RoundSummaryOverlay({
  lobby,
  game,
  isHost,
  onContinue,
}: RoundSummaryOverlayProps) {
  const roundScores = game.roundScores ?? { 0: 0, 1: 0 };

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-black/70 backdrop-blur-sm">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-white/15 bg-zinc-900 p-6 text-center text-white">
        <p className="text-lg font-semibold">Round complete</p>
        <div className="flex w-full flex-col gap-2">
          {([0, 1] as const).map((partnership) => (
            <div
              key={partnership}
              className="flex items-center justify-between text-sm"
            >
              <span>
                {partnershipLabel(lobby, game.playerCount, partnership)}
              </span>
              <span>
                +{roundScores[partnership]} (total {game.scores[partnership]})
              </span>
            </div>
          ))}
        </div>
        {isHost ? (
          <button
            type="button"
            onClick={onContinue}
            className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black"
          >
            Deal next round
          </button>
        ) : (
          <p className="text-sm text-zinc-400">
            Waiting for the host to deal the next round…
          </p>
        )}
      </div>
    </div>
  );
}
