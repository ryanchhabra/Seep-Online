"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  CAPTURE_VALUE,
  partnershipOfSeat,
  type Card,
  type ClientGameState,
  type ClientToServerEvents,
  type FloorItem,
  type LobbyState,
  type ServerToClientEvents,
} from "@seep/shared";
import HandArea from "./HandArea";
import FloorArea from "./FloorArea";
import OpponentSeat from "./OpponentSeat";
import ScoreBoard from "./ScoreBoard";
import RoundSummaryOverlay from "./RoundSummaryOverlay";
import GameOverOverlay from "./GameOverOverlay";
import { computeSeatLayout } from "@/lib/table-layout";
import {
  isSoundMuted,
  playCaptureSound,
  playCardSound,
  setSoundMuted,
} from "@/lib/sound";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface GameTableProps {
  socket: AppSocket;
  roomCode: string;
  lobby: LobbyState;
  game: ClientGameState;
  mySeat: number;
}

type Phase = "idle" | "choosing" | "capturing" | "building";

const MAX_CAPTURE_VALUE = 13;

function cardValue(card: Card): number {
  return CAPTURE_VALUE[card.rank];
}

function floorItemValue(item: FloorItem): number {
  return item.type === "card" ? cardValue(item.card) : item.house.value;
}

function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

function floorItemsEqual(a: FloorItem, b: FloorItem): boolean {
  if (a.type === "house" && b.type === "house")
    return a.house.id === b.house.id;
  if (a.type === "card" && b.type === "card") return sameCard(a.card, b.card);
  return false;
}

export default function GameTable({
  socket,
  roomCode,
  lobby,
  game,
  mySeat,
}: GameTableProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [selectedTargets, setSelectedTargets] = useState<FloorItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [muted, setMuted] = useState(() => isSoundMuted());

  // Every new authoritative game:state (a new object every broadcast) means
  // our last action, if any, has been applied — clear the in-progress
  // selection so the player starts fresh. This resets state during render
  // (React's documented pattern for "reset state when a prop changes")
  // rather than in an effect, avoiding an extra post-commit render pass.
  const [lastSeenGame, setLastSeenGame] = useState(game);
  if (lastSeenGame !== game) {
    setLastSeenGame(game);
    setPhase("idle");
    setSelectedCard(null);
    setSelectedTargets([]);
    setSubmitting(false);
  }

  const mySeatState = game.seats[mySeat];
  const isMyTurn = game.turn === mySeat && game.status === "playing";

  useEffect(() => {
    function onError(payload: { message: string }) {
      setActionError(payload.message);
      setSubmitting(false);
    }
    socket.on("game:error", onError);
    return () => {
      socket.off("game:error", onError);
    };
  }, [socket]);

  // Plays a sound whenever a new authoritative state arrives, distinguishing
  // a capture (total captured cards across all seats went up) from any
  // other action. Skipped on the very first state so joining/dealing stays
  // silent.
  const prevCapturedTotalRef = useRef<number | null>(null);
  useEffect(() => {
    const total = game.seats.reduce(
      (sum, seat) => sum + seat.capturedCards.length,
      0,
    );
    if (prevCapturedTotalRef.current !== null) {
      if (total > prevCapturedTotalRef.current) {
        playCaptureSound();
      } else {
        playCardSound();
      }
    }
    prevCapturedTotalRef.current = total;
  }, [game]);

  const legalCaptureTargets = useMemo(() => {
    if (!selectedCard) return [];
    const value = cardValue(selectedCard);
    return game.floor.filter((item) => floorItemValue(item) === value);
  }, [selectedCard, game.floor]);

  const looseFloorCards = useMemo(
    () => game.floor.filter((item) => item.type === "card"),
    [game.floor],
  );

  const buildTotal = useMemo(() => {
    const base = selectedCard ? cardValue(selectedCard) : 0;
    const extra = selectedTargets.reduce(
      (sum, item) => sum + (item.type === "card" ? cardValue(item.card) : 0),
      0,
    );
    return base + extra;
  }, [selectedCard, selectedTargets]);

  function resetSelection() {
    setPhase("idle");
    setSelectedCard(null);
    setSelectedTargets([]);
  }

  function handleSelectCard(card: Card) {
    if (!isMyTurn || submitting) return;
    setActionError(null);
    setSelectedCard(card);
    setSelectedTargets([]);
    setPhase("choosing");
  }

  function handleToggleTarget(item: FloorItem) {
    setSelectedTargets((current) => {
      const exists = current.some((t) => floorItemsEqual(t, item));
      if (exists) return current.filter((t) => !floorItemsEqual(t, item));
      return [...current, item];
    });
  }

  function submitDrop() {
    if (!selectedCard) return;
    setSubmitting(true);
    socket.emit("game:action", {
      roomCode,
      action: { type: "drop", card: selectedCard },
    });
  }

  function submitCapture() {
    if (!selectedCard || selectedTargets.length === 0) return;
    setSubmitting(true);
    socket.emit("game:action", {
      roomCode,
      action: {
        type: "capture",
        card: selectedCard,
        targets: selectedTargets.map((item) =>
          item.type === "card"
            ? { type: "card" as const, card: item.card }
            : { type: "house" as const, houseId: item.house.id },
        ),
      },
    });
  }

  function submitBuild() {
    if (!selectedCard || selectedTargets.length === 0) return;
    const floorCards = selectedTargets
      .filter((item) => item.type === "card")
      .map((item) => item.card);
    setSubmitting(true);
    socket.emit("game:action", {
      roomCode,
      action: {
        type: "build",
        card: selectedCard,
        floorCards,
        declaredValue: buildTotal,
      },
    });
  }

  const seatLayout = computeSeatLayout(mySeat, game.playerCount);

  function seatInfo(seat: number) {
    const lobbySeat = lobby.seats.find((s) => s.seat === seat);
    const gameSeat = game.seats[seat];
    return {
      name: lobbySeat?.displayName ?? `Seat ${seat + 1}`,
      connected: lobbySeat?.connected ?? false,
      handCount: gameSeat.handCount,
      capturedCount: gameSeat.capturedCards.length,
      isTurn: game.turn === seat,
    };
  }

  function accentClass(seat: number): string {
    if (game.playerCount !== 4) return "";
    const partnership = partnershipOfSeat(seat, game.playerCount);
    return partnership === 0
      ? "ring-2 ring-sky-500/30"
      : "ring-2 ring-amber-500/30";
  }

  function isEligibleTarget(item: FloorItem): boolean {
    if (phase === "capturing") {
      return legalCaptureTargets.some((t) => floorItemsEqual(t, item));
    }
    if (phase === "building") {
      return item.type === "card";
    }
    return false;
  }

  function isSelectedTarget(item: FloorItem): boolean {
    return selectedTargets.some((t) => floorItemsEqual(t, item));
  }

  const currentTurnName = seatInfo(game.turn).name;
  const isHost = lobby.seats.find((s) => s.seat === mySeat)?.isHost ?? false;

  return (
    <div className="relative flex w-full max-w-4xl flex-col gap-4 rounded-2xl border border-black/10 p-4 dark:border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ScoreBoard
          lobby={lobby}
          scores={game.scores}
          playerCount={game.playerCount}
        />
        <div className="flex items-center gap-3">
          <p className="text-sm text-zinc-500">
            {isMyTurn ? "Your turn" : `${currentTurnName}'s turn`}
          </p>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              setSoundMuted(next);
            }}
            title={muted ? "Unmute sound" : "Mute sound"}
            className="rounded-full border border-black/10 p-1.5 text-sm hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 items-center gap-4">
        <div className="flex justify-center">
          {seatLayout.left !== null && (
            <OpponentSeat
              {...seatInfo(seatLayout.left)}
              accentClass={accentClass(seatLayout.left)}
            />
          )}
        </div>
        <div className="flex justify-center">
          {seatLayout.top !== null && (
            <OpponentSeat
              {...seatInfo(seatLayout.top)}
              accentClass={accentClass(seatLayout.top)}
            />
          )}
        </div>
        <div className="flex justify-center">
          {seatLayout.right !== null && (
            <OpponentSeat
              {...seatInfo(seatLayout.right)}
              accentClass={accentClass(seatLayout.right)}
            />
          )}
        </div>
      </div>

      <FloorArea
        floor={game.floor}
        deckCount={game.deckCount}
        isEligible={isEligibleTarget}
        isSelected={isSelectedTarget}
        onToggle={handleToggleTarget}
        selectionActive={
          (phase === "capturing" || phase === "building") && !submitting
        }
      />

      <div className="flex min-h-[3rem] flex-col items-center justify-center gap-2">
        {actionError && <p className="text-sm text-red-500">{actionError}</p>}
        {phase === "choosing" && selectedCard && (
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={legalCaptureTargets.length === 0 || submitting}
              onClick={() => {
                setPhase("capturing");
                setSelectedTargets([]);
              }}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-30"
            >
              Capture
            </button>
            <button
              type="button"
              disabled={looseFloorCards.length === 0 || submitting}
              onClick={() => {
                setPhase("building");
                setSelectedTargets([]);
              }}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-30"
            >
              Build
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={submitDrop}
              className="rounded-lg bg-zinc-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-30"
            >
              Drop
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={resetSelection}
              className="rounded-lg border border-black/10 px-4 py-2 text-sm disabled:opacity-30 dark:border-white/15"
            >
              Cancel
            </button>
          </div>
        )}
        {phase === "capturing" && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <p className="text-sm text-zinc-500">
              Select matching cards/builds ({selectedTargets.length} selected)
            </p>
            <button
              type="button"
              disabled={selectedTargets.length === 0 || submitting}
              onClick={submitCapture}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-30"
            >
              Confirm capture
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPhase("choosing")}
              className="rounded-lg border border-black/10 px-4 py-2 text-sm disabled:opacity-30 dark:border-white/15"
            >
              Back
            </button>
          </div>
        )}
        {phase === "building" && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <p className="text-sm text-zinc-500">
              Build total: {buildTotal}
              {buildTotal > MAX_CAPTURE_VALUE
                ? " (too high — remove a card)"
                : ""}
            </p>
            <button
              type="button"
              disabled={
                selectedTargets.length === 0 ||
                buildTotal > MAX_CAPTURE_VALUE ||
                submitting
              }
              onClick={submitBuild}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-30"
            >
              Confirm build ({buildTotal})
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPhase("choosing")}
              className="rounded-lg border border-black/10 px-4 py-2 text-sm disabled:opacity-30 dark:border-white/15"
            >
              Back
            </button>
          </div>
        )}
        {phase === "idle" && (
          <p className="text-sm text-zinc-500">
            {isMyTurn ? "Select a card to play" : "Waiting for your turn…"}
          </p>
        )}
      </div>

      <HandArea
        hand={mySeatState.hand ?? []}
        selectedCard={selectedCard}
        interactive={isMyTurn && !submitting}
        onSelect={handleSelectCard}
      />

      {game.status === "round-over" && (
        <RoundSummaryOverlay
          lobby={lobby}
          game={game}
          isHost={isHost}
          onContinue={() =>
            socket.emit("room:continue", { roomCode }, () => {})
          }
        />
      )}
      {game.status === "game-over" && (
        <GameOverOverlay
          lobby={lobby}
          game={game}
          isHost={isHost}
          onRematch={() => socket.emit("room:continue", { roomCode }, () => {})}
        />
      )}
    </div>
  );
}
