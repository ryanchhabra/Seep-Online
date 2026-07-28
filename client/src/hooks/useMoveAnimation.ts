"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import type {
  Card,
  ClientGameState,
  ClientToServerEvents,
  FloorItem,
  ServerToClientEvents,
} from "@seep/shared";
import { cardImageSrc } from "@/lib/game-rules";
import { floorItemKey } from "@/components/game/FloorArea";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type MoveType = "capture" | "build" | "drop";

interface PendingMove {
  seat: number;
  card: Card;
  type: MoveType;
  originRect: DOMRect;
}

const FLIGHT_MS = 380;
const MERGE_PAUSE_MS = 120;
const PILE_FLIGHT_MS = 340;
const SETTLE_MS = 380;
const FADE_MS = 200;
// Only a backstop for if something above goes wrong (container/element not
// found mid-sequence) — every normal path releases the freeze itself as
// soon as its own animation finishes, not on a fixed clock.
const SAFETY_RELEASE_MS = 2500;

function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}

function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Resolves after the browser has committed and painted a pending React
 * state update, so a just-added (but still invisible) DOM node can be
 * measured accurately. */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/**
 * Flies `el` from wherever it currently sits to `targetRect`, then bakes the
 * resulting visual position back into its layout box (left/top/width/height)
 * and clears the transform. Without that re-baseline step, a second call
 * would animate `translate(0,0) -> translate(dx,dy)` from an identity
 * transform, snapping the element back to its pre-flight position before
 * flying again — this makes consecutive legs (flight -> pile) compose
 * smoothly instead of jumping.
 */
async function animateLeg(
  el: HTMLElement,
  targetRect: DOMRect,
  opts: { durationMs: number; shrinkTo?: number },
): Promise<void> {
  const from = el.getBoundingClientRect();
  const dx =
    targetRect.left + targetRect.width / 2 - (from.left + from.width / 2);
  const dy =
    targetRect.top + targetRect.height / 2 - (from.top + from.height / 2);
  const scale = opts.shrinkTo ?? 1;

  const anim = el.animate(
    [
      { transform: "translate(0px, 0px) scale(1)" },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
    ],
    {
      duration: opts.durationMs,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards",
    },
  );
  await anim.finished.catch(() => {});

  const settled = el.getBoundingClientRect();
  el.style.left = `${settled.left}px`;
  el.style.top = `${settled.top}px`;
  el.style.width = `${settled.width}px`;
  el.style.height = `${settled.height}px`;
  anim.cancel();
  el.style.transform = "";
}

async function fadeOut(el: HTMLElement): Promise<void> {
  const anim = el.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: FADE_MS,
    easing: "ease-in",
    fill: "forwards",
  });
  await anim.finished.catch(() => {});
}

function makeGhost(card: Card, originRect: DOMRect): HTMLDivElement {
  const ghost = document.createElement("div");
  ghost.style.position = "fixed";
  ghost.style.zIndex = "200";
  ghost.style.pointerEvents = "none";
  ghost.style.borderRadius = "6px";
  ghost.style.boxShadow = "0 10px 24px rgba(0,0,0,0.5)";
  ghost.style.backgroundImage = `url(${cardImageSrc(card)})`;
  ghost.style.backgroundSize = "contain";
  ghost.style.backgroundRepeat = "no-repeat";
  ghost.style.left = `${originRect.left}px`;
  ghost.style.top = `${originRect.top}px`;
  ghost.style.width = `${originRect.width}px`;
  ghost.style.height = `${originRect.height}px`;
  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Drives the "hand/opponent -> floor -> capture pile" flight for every
 * capture/build/drop move, for every player at the table (not just the
 * acting one) — see the plan at
 * /Users/ryanchhabra/.claude/plans/vast-sparking-candy.md, Part 6.
 *
 * The server emits `game:move` (seat/card/type) before the following
 * `game:state` broadcast, so at the moment `game:move` arrives, `game` (the
 * prop) is still the pre-move state. That ordering is what lets this hook
 * work without any protocol change: it freezes the floor as of `game:move`,
 * then once the real `game:state` update lands, diffs the frozen floor
 * against the new one to discover what actually disappeared (captured) or
 * appeared (built/dropped) — rather than the server having to say so
 * explicitly.
 *
 * Build/drop landings use a "phantom measure" technique: the real new floor
 * item (or updated house) is added to the frozen floor invisibly, before
 * the ghost's flight even starts, so its actual laid-out position can be
 * measured and flown to exactly — then the ghost is swapped for the real
 * (already-in-place) item with a quick cross-fade instead of a fixed-delay
 * pop-in. That's what makes the hand-off seamless: the ghost always lands
 * where the real card already is, with no gap in between.
 */
export function useMoveAnimation(
  socket: AppSocket,
  mySeat: number,
  game: ClientGameState,
  containerRef: RefObject<HTMLElement | null>,
) {
  const [frozenFloor, setFrozenFloor] = useState<FloorItem[] | null>(null);
  const [hiddenFloorKeys, setHiddenFloorKeys] = useState<Set<string>>(
    () => new Set(),
  );

  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const pendingRef = useRef<PendingMove | null>(null);

  // Capture the origin rect and freeze the floor the instant a move is
  // announced — before this player's own hand or anyone's game:state
  // update can change what's on screen.
  useEffect(() => {
    function onMove(payload: { seat: number; card: Card; type: MoveType }) {
      const container = containerRef.current;
      if (!container) return;

      const originEl =
        payload.seat === mySeat
          ? container.querySelector(
              `[data-hand-card="${cardKey(payload.card)}"]`,
            )
          : container.querySelector(`[data-seat-fan="${payload.seat}"]`);
      if (!originEl) return;

      pendingRef.current = {
        ...payload,
        originRect: originEl.getBoundingClientRect(),
      };
      setFrozenFloor(gameRef.current.floor);
    }

    socket.on("game:move", onMove);
    return () => {
      socket.off("game:move", onMove);
    };
  }, [socket, mySeat, containerRef]);

  // Once the authoritative post-move state lands, diff it against the
  // frozen floor and run the actual choreography.
  useEffect(() => {
    if (!pendingRef.current || frozenFloor === null) return;
    const pending: PendingMove = pendingRef.current;
    pendingRef.current = null;

    const container = containerRef.current;
    if (!container) {
      setFrozenFloor(null);
      return;
    }

    const baseFloor = frozenFloor;
    const oldKeys = new Set(baseFloor.map(floorItemKey));
    const ghost = makeGhost(pending.card, pending.originRect);
    let cancelled = false;

    function release() {
      if (cancelled) return;
      setFrozenFloor(null);
      setHiddenFloorKeys(new Set());
    }

    /** Adds `item` to the frozen floor invisibly, waits for it to be
     * measurable, and returns its real on-screen rect (falling back to the
     * table container if it somehow didn't mount). */
    async function measurePhantom(item: FloorItem): Promise<DOMRect> {
      const key = floorItemKey(item);
      setFrozenFloor([...baseFloor, item]);
      setHiddenFloorKeys(new Set([key]));
      await nextPaint();
      const el = container!.querySelector(`[data-floor-key="${key}"]`);
      return (el ?? container!).getBoundingClientRect();
    }

    async function run() {
      try {
        if (pending.type === "capture") {
          const newKeys = new Set(game.floor.map(floorItemKey));
          const capturedKeys = baseFloor
            .map(floorItemKey)
            .filter((k) => !newKeys.has(k));
          const firstTarget = capturedKeys
            .map((k) => container!.querySelector(`[data-floor-key="${k}"]`))
            .find((el): el is Element => el !== null);
          const landingRect = (
            firstTarget ?? container!
          ).getBoundingClientRect();

          await animateLeg(ghost, landingRect, { durationMs: FLIGHT_MS });
          if (cancelled) return;
          if (capturedKeys.length > 0) {
            setHiddenFloorKeys(new Set(capturedKeys));
          }
          await wait(MERGE_PAUSE_MS);
          if (cancelled) return;

          const pileEl = container!.querySelector(
            `[data-capture-pile-seat="${pending.seat}"]`,
          );
          if (pileEl) {
            await animateLeg(ghost, pileEl.getBoundingClientRect(), {
              durationMs: PILE_FLIGHT_MS,
              shrinkTo: 0.55,
            });
            if (cancelled) return;
          }
          await fadeOut(ghost);
          if (cancelled) return;
          release();
          return;
        }

        if (pending.type === "build") {
          const houseWithCard = game.floor.find(
            (item) =>
              item.type === "house" &&
              item.house.cards.some((c) => sameCard(c, pending.card)),
          );

          if (houseWithCard && houseWithCard.type === "house") {
            const house = houseWithCard;
            const key = `house-${house.house.id}`;

            if (oldKeys.has(key)) {
              // Cementing/breaking an existing house: it's already on
              // screen throughout, so fly straight to its real position —
              // no phantom measurement needed.
              const el = container!.querySelector(`[data-floor-key="${key}"]`);
              const landingRect = (el ?? container!).getBoundingClientRect();
              await animateLeg(ghost, landingRect, { durationMs: FLIGHT_MS });
              if (cancelled) return;
              // Swap in the updated house (new card merged into its fan)
              // at the exact moment the ghost lands on top of it, then
              // fade the ghost to reveal the merge underneath.
              setFrozenFloor((prev) =>
                (prev ?? baseFloor).map((item) =>
                  item.type === "house" && item.house.id === house.house.id
                    ? house
                    : item,
                ),
              );
              await fadeOut(ghost);
              if (cancelled) return;
              release();
              return;
            }

            // A brand-new house — not on screen yet.
            const landingRect = await measurePhantom(house);
            if (cancelled) return;
            await animateLeg(ghost, landingRect, { durationMs: SETTLE_MS });
            if (cancelled) return;
            setHiddenFloorKeys(new Set());
            await fadeOut(ghost);
            if (cancelled) return;
            release();
            return;
          }
        }

        // Drop (or a build whose resulting house we couldn't resolve above)
        // — same phantom technique as a brand-new house.
        const droppedItem = game.floor.find(
          (item) => item.type === "card" && sameCard(item.card, pending.card),
        );
        if (droppedItem && !oldKeys.has(floorItemKey(droppedItem))) {
          const landingRect = await measurePhantom(droppedItem);
          if (cancelled) return;
          await animateLeg(ghost, landingRect, { durationMs: SETTLE_MS });
          if (cancelled) return;
          setHiddenFloorKeys(new Set());
          await fadeOut(ghost);
          if (cancelled) return;
          release();
          return;
        }

        // Fallback (shouldn't normally happen): fade the ghost out in
        // place rather than leaving it stuck mid-flight.
        await fadeOut(ghost);
        release();
      } finally {
        ghost.remove();
      }
    }

    run();

    const safety = setTimeout(() => {
      release();
    }, SAFETY_RELEASE_MS);

    return () => {
      cancelled = true;
      ghost.remove();
      clearTimeout(safety);
    };
    // Only re-run when a new game state arrives — frozenFloor and
    // containerRef are read, not depended on, for the pending-move check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  return {
    displayFloor: frozenFloor ?? game.floor,
    hiddenFloorKeys,
  };
}
