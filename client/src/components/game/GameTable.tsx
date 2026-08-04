"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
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
import CapturePile from "./CapturePile";
import ScoreBoard from "./ScoreBoard";
import RoundSummaryOverlay from "./RoundSummaryOverlay";
import GameOverOverlay from "./GameOverOverlay";
import MoveHistoryPanel, { type MoveHistoryEntry } from "./MoveHistoryPanel";
import { computeSeatLayout } from "@/lib/table-layout";
import {
  canCaptureValue,
  canPartitionIntoGroups,
  cardValue,
  findMaximalLooseCapture,
  floorItemsEqual,
  hasLeftoverCapture,
  inferNewHouseDeclaredValue,
  sortHandCards,
} from "@/lib/game-rules";
import {
  isSoundMuted,
  playCaptureSound,
  playCardSound,
  setSoundMuted,
} from "@/lib/sound";
import { useMoveAnimation } from "@/hooks/useMoveAnimation";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface GameTableProps {
  socket: AppSocket;
  roomCode: string;
  lobby: LobbyState;
  game: ClientGameState;
  mySeat: number;
}

type Phase = "idle" | "choosing" | "capturing" | "building";

const MAX_HOUSE_VALUE = 13;
const BID_VALUES = [9, 10, 11, 12, 13];

export default function GameTable({
  socket,
  roomCode,
  lobby,
  game,
  mySeat,
}: GameTableProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [selectedLooseCards, setSelectedLooseCards] = useState<Card[]>([]);
  const [selectedHouseIds, setSelectedHouseIds] = useState<string[]>([]);
  const [buildTargetHouseId, setBuildTargetHouseId] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [handSorted, setHandSorted] = useState(false);

  const tableRef = useRef<HTMLDivElement>(null);
  const { displayFloor, hiddenFloorKeys } = useMoveAnimation(
    socket,
    mySeat,
    game,
    tableRef,
  );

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
    setSelectedLooseCards([]);
    setSelectedHouseIds([]);
    setBuildTargetHouseId(null);
    setSubmitting(false);
  }

  const mySeatState = game.seats[mySeat];
  const displayedHand = useMemo(
    () =>
      handSorted
        ? sortHandCards(mySeatState.hand ?? [])
        : (mySeatState.hand ?? []),
    [handSorted, mySeatState.hand],
  );
  const isMyTurn = game.turn === mySeat && game.status === "playing";
  const isForcedOpeningMove = isMyTurn && game.pendingBidValue !== null;
  // The bid only constrains a *capture* or *drop* to the literal bid-value
  // card — a build just needs its resulting house to be worth the bid, so
  // any hand card can be the one played (see apply-action.ts). This tracks
  // whether the currently selected card happens to be that literal card,
  // for gating the Capture/Drop options specifically.
  const isBidValueCard =
    selectedCard !== null && cardValue(selectedCard) === game.pendingBidValue;
  const isBidding = game.status === "bidding";
  const isMyBid = isBidding && game.turn === mySeat;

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

  // Records every capture/build/drop into a running history, driven by the
  // one-shot game:move event rather than game:state — a capture removes
  // the card from the floor in the same update that reports it, so
  // without this nobody but the actor would ever see what was actually
  // played. Capped so a long baazi doesn't grow this unbounded.
  const MAX_HISTORY = 50;
  const [moveHistory, setMoveHistory] = useState<MoveHistoryEntry[]>([]);
  useEffect(() => {
    function onMove(payload: {
      seat: number;
      card: Card;
      type: "capture" | "build" | "drop";
    }) {
      const name =
        lobby.seats.find((s) => s.seat === payload.seat)?.displayName ??
        `Seat ${payload.seat + 1}`;
      setMoveHistory((current) =>
        [
          {
            id: Date.now(),
            playerName: name,
            card: payload.card,
            type: payload.type,
          },
          ...current,
        ].slice(0, MAX_HISTORY),
      );
    }

    socket.on("game:move", onMove);
    return () => {
      socket.off("game:move", onMove);
    };
  }, [socket, lobby.seats]);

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

  const playerIdToName = useMemo(() => {
    const map = new Map<string, string>();
    game.seats.forEach((seat, i) => {
      const lobbySeat = lobby.seats.find((s) => s.seat === i);
      map.set(seat.playerId, lobbySeat?.displayName ?? `Seat ${i + 1}`);
    });
    return map;
  }, [game.seats, lobby.seats]);

  function ownerName(playerId: string): string {
    return playerIdToName.get(playerId) ?? "Unknown";
  }

  const legalHouseTargets = useMemo(() => {
    if (!selectedCard) return [];
    const value = cardValue(selectedCard);
    return game.floor.filter(
      (item) => item.type === "house" && item.house.value === value,
    );
  }, [selectedCard, game.floor]);

  const captureIsPossible = useMemo(() => {
    if (!selectedCard) return false;
    if (isForcedOpeningMove && !isBidValueCard) return false;
    return canCaptureValue(game.floor, cardValue(selectedCard));
  }, [selectedCard, game.floor, isForcedOpeningMove, isBidValueCard]);

  const captureSelectionValid = useMemo(() => {
    if (!selectedCard) return false;
    if (selectedHouseIds.length === 0 && selectedLooseCards.length === 0)
      return false;
    if (
      selectedLooseCards.length > 0 &&
      !canPartitionIntoGroups(
        selectedLooseCards.map(cardValue),
        cardValue(selectedCard),
      )
    ) {
      return false;
    }
    // Real Seep's mandatory capture is stronger than "a legal selection":
    // nothing capturable may be left on the floor once you've played a
    // matching card (see hasLeftoverCapture) — the server enforces this
    // too, but checking it here keeps the button state honest.
    return !hasLeftoverCapture(
      game.floor,
      cardValue(selectedCard),
      selectedHouseIds,
      selectedLooseCards,
    );
  }, [selectedCard, selectedHouseIds, selectedLooseCards, game.floor]);

  const buildTargetHouse = useMemo(() => {
    if (!buildTargetHouseId) return null;
    const item = game.floor.find(
      (f) => f.type === "house" && f.house.id === buildTargetHouseId,
    );
    return item && item.type === "house" ? item.house : null;
  }, [buildTargetHouseId, game.floor]);

  const buildAddedValue = useMemo(() => {
    const base = selectedCard ? cardValue(selectedCard) : 0;
    const extra = selectedLooseCards.reduce((sum, c) => sum + cardValue(c), 0);
    return base + extra;
  }, [selectedCard, selectedLooseCards]);

  // Breaking uses a single hand card and no floor cards — the raised value
  // is the house's old value plus that card's own value, which is always
  // higher than the house's value for any card. The one exception is a
  // card whose own value already equals the house's value: that's the
  // single-card cementing case (adding a "second copy" of the value), not
  // a break.
  const isBreakAttempt =
    buildTargetHouse !== null &&
    selectedLooseCards.length === 0 &&
    buildAddedValue !== buildTargetHouse.value;

  // A brand-new house doesn't have to be one group summing to its value —
  // playing a card onto a floor card/set of the *same* value combines them
  // as separate copies instead (e.g. a jack onto a loose jack makes an
  // 11-house, cemented from creation), mirroring applyBuild's server-side
  // logic. null while the current selection doesn't form any valid house.
  const newHouseDeclaredValue = useMemo(() => {
    if (!selectedCard || buildTargetHouse) return null;
    return inferNewHouseDeclaredValue([selectedCard, ...selectedLooseCards]);
  }, [selectedCard, buildTargetHouse, selectedLooseCards]);

  const buildDeclaredValue = buildTargetHouse
    ? isBreakAttempt
      ? buildTargetHouse.value + buildAddedValue
      : buildTargetHouse.value
    : (newHouseDeclaredValue ?? buildAddedValue);

  const buildSelectionValid = useMemo(() => {
    if (!selectedCard) return false;
    // The bid only constrains the resulting house's value, not which card
    // is played to reach it — see apply-action.ts.
    if (isForcedOpeningMove && buildDeclaredValue !== game.pendingBidValue) {
      return false;
    }
    if (!buildTargetHouse) {
      return selectedLooseCards.length > 0 && newHouseDeclaredValue !== null;
    }
    if (isBreakAttempt) {
      return buildDeclaredValue <= MAX_HOUSE_VALUE;
    }
    return buildAddedValue === buildTargetHouse.value;
  }, [
    selectedCard,
    buildTargetHouse,
    isBreakAttempt,
    buildAddedValue,
    buildDeclaredValue,
    selectedLooseCards,
    newHouseDeclaredValue,
    isForcedOpeningMove,
    game.pendingBidValue,
  ]);

  function resetSelection() {
    setPhase("idle");
    setSelectedCard(null);
    setSelectedLooseCards([]);
    setSelectedHouseIds([]);
    setBuildTargetHouseId(null);
  }

  function handleSelectCard(card: Card) {
    if (!isMyTurn || submitting) return;
    // Any hand card is selectable on the forced opening move — a build can
    // use one that doesn't itself match the bid (see isBidValueCard); the
    // Capture/Drop options below are what actually enforce the literal
    // bid-value requirement for those two actions.
    setActionError(null);
    setSelectedCard(card);
    setSelectedLooseCards([]);
    setSelectedHouseIds([]);
    setBuildTargetHouseId(null);
    setPhase("choosing");
  }

  function handleToggleCaptureTarget(item: FloorItem) {
    if (item.type === "house") {
      setSelectedHouseIds((current) =>
        current.includes(item.house.id)
          ? current.filter((id) => id !== item.house.id)
          : [...current, item.house.id],
      );
    } else {
      setSelectedLooseCards((current) =>
        current.some(
          (c) => c.rank === item.card.rank && c.suit === item.card.suit,
        )
          ? current.filter(
              (c) => !(c.rank === item.card.rank && c.suit === item.card.suit),
            )
          : [...current, item.card],
      );
    }
  }

  function handleToggleBuildTarget(item: FloorItem) {
    if (item.type === "house") {
      setBuildTargetHouseId((current) =>
        current === item.house.id ? null : item.house.id,
      );
    } else {
      setSelectedLooseCards((current) =>
        current.some(
          (c) => c.rank === item.card.rank && c.suit === item.card.suit,
        )
          ? current.filter(
              (c) => !(c.rank === item.card.rank && c.suit === item.card.suit),
            )
          : [...current, item.card],
      );
    }
  }

  function submitBid(value: number) {
    setSubmitting(true);
    socket.emit("game:action", { roomCode, action: { type: "bid", value } });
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
    if (!selectedCard || !captureSelectionValid) return;
    setSubmitting(true);
    socket.emit("game:action", {
      roomCode,
      action: {
        type: "capture",
        card: selectedCard,
        houseIds: selectedHouseIds,
        looseCards: selectedLooseCards,
      },
    });
  }

  function submitBuild() {
    if (!selectedCard || !buildSelectionValid) return;
    setSubmitting(true);
    socket.emit("game:action", {
      roomCode,
      action: {
        type: "build",
        card: selectedCard,
        floorCards: selectedLooseCards,
        targetHouseId: buildTargetHouseId ?? undefined,
        declaredValue: buildDeclaredValue,
      },
    });
  }

  const seatLayout = computeSeatLayout(mySeat, game.playerCount);

  function seatInfo(seat: number) {
    const lobbySeat = lobby.seats.find((s) => s.seat === seat);
    const gameSeat = game.seats[seat];
    return {
      seat,
      name: lobbySeat?.displayName ?? `Seat ${seat + 1}`,
      connected: lobbySeat?.connected ?? false,
      isBot: lobbySeat?.isBot ?? false,
      handCount: gameSeat.handCount,
      capturedCount: gameSeat.capturedCards.length,
      isTurn: game.turn === seat,
    };
  }

  function accentClass(seat: number): string {
    if (game.playerCount !== 4) return "";
    const partnership = partnershipOfSeat(seat, game.playerCount);
    return partnership === 0
      ? "ring-2 ring-marigold/30"
      : "ring-2 ring-teal/30";
  }

  function isCaptureEligible(item: FloorItem): boolean {
    if (item.type === "house") {
      return legalHouseTargets.some((t) => floorItemsEqual(t, item));
    }
    return true;
  }

  function isCaptureSelected(item: FloorItem): boolean {
    if (item.type === "house") return selectedHouseIds.includes(item.house.id);
    return selectedLooseCards.some(
      (c) => c.rank === item.card.rank && c.suit === item.card.suit,
    );
  }

  function isBuildSelected(item: FloorItem): boolean {
    if (item.type === "house") return item.house.id === buildTargetHouseId;
    return selectedLooseCards.some(
      (c) => c.rank === item.card.rank && c.suit === item.card.suit,
    );
  }

  const currentTurnName = seatInfo(game.turn).name;
  const isHost = lobby.seats.find((s) => s.seat === mySeat)?.isHost ?? false;

  return (
    <div
      ref={tableRef}
      className="flex w-full max-w-6xl flex-col items-start gap-4 lg:flex-row"
    >
      <div className="table-frame relative w-full flex-1 rounded-2xl p-1.5 shadow-lg shadow-black/40 sm:rounded-3xl sm:p-2">
        <div className="relative flex w-full flex-1 flex-col gap-3 rounded-xl border-2 border-gold/50 bg-felt p-3 sm:gap-4 sm:rounded-2xl sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ScoreBoard lobby={lobby} game={game} />
            <div className="flex items-center gap-3">
              {game.roundBidValue !== null && (
                <span
                  className="rounded-full border border-gold/40 px-2 py-0.5 text-xs text-cream-dim"
                  title="What was bid at the start of this round"
                >
                  Bid: {game.roundBidValue}
                </span>
              )}
              <p className="text-sm text-cream-dim">
                {isBidding
                  ? isMyBid
                    ? "Your bid"
                    : `${currentTurnName} is bidding…`
                  : isMyTurn
                    ? "Your turn"
                    : `${currentTurnName}'s turn`}
              </p>
              <button
                type="button"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  setSoundMuted(next);
                }}
                title={muted ? "Unmute sound" : "Mute sound"}
                className="rounded-full border border-gold/40 p-2.5 text-sm text-cream hover:bg-felt-2"
              >
                {muted ? "🔇" : "🔊"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 items-center gap-1 sm:gap-4">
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
            floor={displayFloor}
            deckCount={game.deckCount}
            isEligible={phase === "building" ? () => true : isCaptureEligible}
            isSelected={
              phase === "building" ? isBuildSelected : isCaptureSelected
            }
            onToggle={
              phase === "building"
                ? handleToggleBuildTarget
                : handleToggleCaptureTarget
            }
            selectionActive={
              (phase === "capturing" || phase === "building") && !submitting
            }
            ownerName={ownerName}
            hiddenKeys={hiddenFloorKeys}
          />

          <div className="flex min-h-[3rem] flex-col items-center justify-center gap-2">
            {actionError && (
              <p className="text-sm text-red-400">{actionError}</p>
            )}

            {isBidding && isMyBid && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="text-sm text-cream-dim">
                  Bid a house value from your hand:
                </p>
                {BID_VALUES.filter((value) =>
                  (mySeatState.hand ?? []).some((c) => cardValue(c) === value),
                ).map((value) => (
                  <button
                    key={value}
                    type="button"
                    disabled={submitting}
                    onClick={() => submitBid(value)}
                    className="rounded-lg bg-marigold px-4 py-2 text-sm font-medium text-card-ink disabled:opacity-30"
                  >
                    Bid {value}
                  </button>
                ))}
              </div>
            )}
            {isBidding && !isMyBid && (
              <p className="text-sm text-cream-dim">
                Waiting for {currentTurnName} to bid…
              </p>
            )}

            {!isBidding && phase === "choosing" && selectedCard && (
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={!captureIsPossible || submitting}
                  onClick={() => {
                    setPhase("capturing");
                    // Pre-fill with the mandatory maximal capture (every
                    // matching house plus a maximal, non-overlapping set of
                    // loose-card groups) so the common case — duplicate
                    // values, disjoint sums — needs no manual re-selection.
                    const value = cardValue(selectedCard);
                    setSelectedHouseIds(
                      game.floor
                        .filter(
                          (item): item is Extract<FloorItem, { type: "house" }> =>
                            item.type === "house" && item.house.value === value,
                        )
                        .map((item) => item.house.id),
                    );
                    setSelectedLooseCards(
                      findMaximalLooseCapture(game.floor, value),
                    );
                  }}
                  className="rounded-lg bg-marigold px-4 py-2 text-sm font-medium text-card-ink disabled:opacity-30"
                >
                  Capture
                </button>
                <button
                  type="button"
                  disabled={game.floor.length === 0 || submitting}
                  onClick={() => {
                    setPhase("building");
                    setSelectedLooseCards([]);
                    setBuildTargetHouseId(null);
                  }}
                  className="rounded-lg bg-teal px-4 py-2 text-sm font-medium text-card-ink disabled:opacity-30"
                >
                  Build
                </button>
                <button
                  type="button"
                  disabled={
                    captureIsPossible ||
                    (isForcedOpeningMove && !isBidValueCard) ||
                    submitting
                  }
                  onClick={submitDrop}
                  title={
                    captureIsPossible
                      ? "A capture is available, so you must take it"
                      : isForcedOpeningMove && !isBidValueCard
                        ? `Your opening move can only capture or drop a card worth ${game.pendingBidValue} — build with this card instead`
                        : undefined
                  }
                  className="rounded-lg bg-felt-2 px-4 py-2 text-sm font-medium text-cream disabled:opacity-30"
                >
                  Drop
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={resetSelection}
                  className="rounded-lg border border-gold/40 px-4 py-2 text-sm text-cream disabled:opacity-30"
                >
                  Cancel
                </button>
              </div>
            )}
            {!isBidding && phase === "capturing" && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="text-sm text-cream-dim">
                  Everything matching {selectedCard ? cardValue(selectedCard) : ""}{" "}
                  is pre-selected — adjust only if there&apos;s a choice between
                  overlapping groups
                </p>
                <button
                  type="button"
                  disabled={!captureSelectionValid || submitting}
                  onClick={submitCapture}
                  className="rounded-lg bg-marigold px-4 py-2 text-sm font-medium text-card-ink disabled:opacity-30"
                >
                  Confirm capture
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setPhase("choosing")}
                  className="rounded-lg border border-gold/40 px-4 py-2 text-sm text-cream disabled:opacity-30"
                >
                  Back
                </button>
              </div>
            )}
            {!isBidding && phase === "building" && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="text-sm text-cream-dim">
                  {buildTargetHouse
                    ? isBreakAttempt
                      ? `Break the ${buildTargetHouse.value}-house into a ${buildDeclaredValue}-house`
                      : `Cement the ${buildTargetHouse.value}-house (${buildAddedValue}/${buildTargetHouse.value})`
                    : newHouseDeclaredValue !== null
                      ? newHouseDeclaredValue < buildAddedValue
                        ? `New ${newHouseDeclaredValue}-house, cemented (multiple copies combined)`
                        : `New house worth ${newHouseDeclaredValue}`
                      : `New house total: ${buildAddedValue} (must split into groups worth 9-13)`}
                </p>
                <button
                  type="button"
                  disabled={!buildSelectionValid || submitting}
                  onClick={submitBuild}
                  className="rounded-lg bg-teal px-4 py-2 text-sm font-medium text-card-ink disabled:opacity-30"
                >
                  Confirm build
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setPhase("choosing")}
                  className="rounded-lg border border-gold/40 px-4 py-2 text-sm text-cream disabled:opacity-30"
                >
                  Back
                </button>
              </div>
            )}
            {!isBidding && phase === "idle" && (
              <p className="text-sm text-cream-dim">
                {isMyTurn
                  ? isForcedOpeningMove
                    ? `Play a card worth ${game.pendingBidValue}, or any card to build a house worth ${game.pendingBidValue}`
                    : "Select a card to play"
                  : game.pendingBidValue !== null
                    ? `Waiting for ${currentTurnName}'s opening move (bid: ${game.pendingBidValue})…`
                    : "Waiting for your turn…"}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between px-2">
            <CapturePile
              seat={mySeat}
              count={mySeatState.capturedCards.length}
              size="md"
            />
            <button
              type="button"
              onClick={() => setHandSorted((s) => !s)}
              className="rounded-full border border-gold/40 px-3 py-2 text-xs text-cream-dim hover:bg-felt-2 hover:text-cream"
            >
              {handSorted ? "Unsort hand" : "Sort hand"}
            </button>
          </div>

          <HandArea
            hand={displayedHand}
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
              onRematch={() =>
                socket.emit("room:continue", { roomCode }, () => {})
              }
            />
          )}
        </div>
      </div>
      <MoveHistoryPanel moves={moveHistory} />
    </div>
  );
}
