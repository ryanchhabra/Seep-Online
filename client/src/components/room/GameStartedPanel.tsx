"use client";

import type { ClientGameState, LobbyState } from "@seep/shared";

interface GameStartedPanelProps {
  lobby: LobbyState;
  game: ClientGameState | null;
  mySeat: number;
}

/**
 * Minimal placeholder for the live game screen — confirms game:state is
 * syncing correctly end to end. The full interactive table (hand, floor,
 * captures/builds) is built in the next step.
 */
export default function GameStartedPanel({
  lobby,
  game,
  mySeat,
}: GameStartedPanelProps) {
  if (!game) {
    return (
      <p className="text-center text-zinc-500">Game started — loading state…</p>
    );
  }

  const turnSeatInfo = lobby.seats.find((s) => s.seat === game.turn);

  return (
    <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-black/10 p-6 text-center dark:border-white/15">
      <p className="text-lg font-semibold">Game in progress</p>
      <p className="text-sm text-zinc-500">
        {game.turn === mySeat
          ? "It's your turn"
          : `Waiting on ${turnSeatInfo?.displayName ?? `seat ${game.turn + 1}`}`}
      </p>
      <div className="flex gap-6 text-sm text-zinc-500">
        <span>Floor: {game.floor.length} item(s)</span>
        <span>Deck: {game.deckCount} left</span>
      </div>
      <p className="text-xs text-zinc-400">
        The full game table is coming in the next step — this confirms the live
        game state is syncing correctly.
      </p>
    </div>
  );
}
