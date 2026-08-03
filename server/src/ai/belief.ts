import {
  type Card,
  type ClientGameState,
  type FloorItem,
  type GameState,
  type Seat,
} from "@seep/shared";
import { createDeck, shuffle } from "../engine";
import { cardValue, flattenFloor } from "../engine/utils";

const MAX_CONSTRAINED_DEAL_ATTEMPTS = 20;

function cardKey(c: Card): string {
  return `${c.rank}${c.suit}`;
}

interface HouseConstraint {
  ownerSeat: number;
  value: number;
}

/**
 * Everything inferable about the hidden portion of a game from one seat's
 * redacted view: which cards are still unseen, how many go into each hidden
 * slot, and which seats are under a house-retention obligation.
 */
export interface InfoSet {
  view: ClientGameState;
  seat: number;
  ownHand: Card[];
  unseenCards: Card[];
  /** Active-hand slot size to fill per seat; always 0 for `seat` itself (already known). */
  activeSlotSizes: number[];
  /** Reserve-hand slot size to fill per seat (2-player only; all zero in 4-player, including `seat`'s own — even the bot can't see its own reserve). */
  reserveSlotSizes: number[];
  houseConstraints: HouseConstraint[];
}

/**
 * Builds an information set from exactly the redacted `ClientGameState` a
 * real client would receive (`toClientGameState` in
 * server/src/rooms/redact.ts) — the same shape sent over the socket, so
 * fairness is structural rather than a matter of discipline. Requires a view
 * built with `viewerSeat === seat` (so `view.seats[seat].hand` is populated);
 * only usable while `status === "playing"` — the deck is fully dealt out by
 * then (see deal.ts's `completeDeal`), so the only hidden information left is
 * other seats' hands. Bidding is handled separately (Part 5), off the raw
 * 4-card hand before any of this applies.
 */
export function buildInfoSet(view: ClientGameState, seat: number): InfoSet {
  if (view.status !== "playing") {
    throw new Error(`buildInfoSet requires status "playing", got "${view.status}"`);
  }
  const ownHand = view.seats[seat].hand;
  if (!ownHand) {
    throw new Error(
      "buildInfoSet requires a ClientGameState built with this viewer's own seat (hand is null)",
    );
  }

  const known = new Set<string>();
  for (const c of ownHand) known.add(cardKey(c));
  for (const c of flattenFloor(view.floor)) known.add(cardKey(c));
  for (const s of view.seats) {
    for (const c of s.capturedCards) known.add(cardKey(c));
  }
  const unseenCards = createDeck().filter((c) => !known.has(cardKey(c)));

  const activeSlotSizes = view.seats.map((s, i) => (i === seat ? 0 : s.handCount));
  const reserveSlotSizes = view.seats.map((s) => s.reserveHandCount);

  // Owner-retention obligation: at the moment a house was built or cemented,
  // its owner(s) were required to hold a card matching its value in their
  // *active* hand (`mustRetainCard`, server/src/engine/build.ts). Nothing in
  // the engine re-checks this afterward, and this module has no move history
  // to know whether that specific card has since been spent elsewhere — so
  // this is a strong prior we bias sampling toward, not a rule we can prove
  // still holds. `sampleDeterminization` retries a few times before falling
  // back to an unconstrained deal if it can't be satisfied.
  const houseConstraints: HouseConstraint[] = [];
  for (const item of view.floor) {
    if (item.type !== "house") continue;
    for (const ownerId of item.house.owners) {
      const ownerSeat = view.seats.findIndex((s) => s.playerId === ownerId);
      if (ownerSeat === -1 || ownerSeat === seat) continue;
      houseConstraints.push({ ownerSeat, value: item.house.value });
    }
  }

  return { view, seat, ownHand, unseenCards, activeSlotSizes, reserveSlotSizes, houseConstraints };
}

function nextHouseIdAfter(floor: FloorItem[]): number {
  let max = 0;
  for (const item of floor) {
    if (item.type !== "house") continue;
    const match = /^house-(\d+)$/.exec(item.house.id);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  }
  return max + 1;
}

interface DealResult {
  activeHands: Card[][];
  reserveHands: Card[][];
}

function tryDeal(infoSet: InfoSet, shuffledUnseen: Card[], enforceConstraints: boolean): DealResult | null {
  const seatCount = infoSet.view.seats.length;
  const remaining = shuffledUnseen.slice();
  const activeHands: Card[][] = Array.from({ length: seatCount }, () => []);
  const reserveHands: Card[][] = Array.from({ length: seatCount }, () => []);
  const activeCapacity = [...infoSet.activeSlotSizes];

  if (enforceConstraints) {
    for (const { ownerSeat, value } of infoSet.houseConstraints) {
      if (activeCapacity[ownerSeat] <= 0) return null;
      const idx = remaining.findIndex((c) => cardValue(c) === value);
      if (idx === -1) return null;
      const [c] = remaining.splice(idx, 1);
      activeHands[ownerSeat].push(c);
      activeCapacity[ownerSeat]--;
    }
  }

  for (let i = 0; i < seatCount; i++) {
    const need = activeCapacity[i];
    if (need > remaining.length) return null;
    activeHands[i].push(...remaining.splice(0, need));
  }
  for (let i = 0; i < seatCount; i++) {
    const need = infoSet.reserveSlotSizes[i];
    if (need > remaining.length) return null;
    reserveHands[i].push(...remaining.splice(0, need));
  }

  if (remaining.length !== 0) return null;
  return { activeHands, reserveHands };
}

/**
 * Deals `infoSet`'s unseen cards into every hidden slot (other seats' hands,
 * and — in 2-player — every reserve hand including the bot's own), then
 * assembles a complete `GameState` the search can run against directly.
 * Retries a bounded number of times to satisfy house-retention obligations
 * before falling back to an unconstrained deal (see `buildInfoSet`'s doc
 * comment on why that constraint isn't absolute). Reuses the engine's own
 * seeded `shuffle`, so callers stay fully reproducible from a numeric seed.
 */
export function sampleDeterminization(
  infoSet: InfoSet,
  seed: number,
): { state: GameState; nextSeed: number } {
  let currentSeed = seed;
  let dealt: DealResult | null = null;

  for (let attempt = 0; attempt < MAX_CONSTRAINED_DEAL_ATTEMPTS && !dealt; attempt++) {
    const shuffledResult = shuffle(infoSet.unseenCards, currentSeed);
    currentSeed = shuffledResult.nextSeed;
    dealt = tryDeal(infoSet, shuffledResult.shuffled, true);
  }
  if (!dealt) {
    const shuffledResult = shuffle(infoSet.unseenCards, currentSeed);
    currentSeed = shuffledResult.nextSeed;
    dealt = tryDeal(infoSet, shuffledResult.shuffled, false);
  }
  if (!dealt) {
    throw new Error("sampleDeterminization: unable to deal unseen cards into known slot sizes");
  }
  const { activeHands, reserveHands } = dealt;

  const seats: Seat[] = infoSet.view.seats.map((s, i) => ({
    playerId: s.playerId,
    hand: i === infoSet.seat ? infoSet.ownHand : activeHands[i],
    reserveHand: reserveHands[i],
    capturedCards: s.capturedCards,
    sweepPoints: s.sweepPoints,
  }));

  const state: GameState = {
    playerCount: infoSet.view.playerCount,
    seats,
    floor: infoSet.view.floor,
    deck: [],
    pendingFloorCards: [],
    pendingBidValue: infoSet.view.pendingBidValue,
    turn: infoSet.view.turn,
    dealerSeat: infoSet.view.dealerSeat,
    lastCapturerSeat: infoSet.view.lastCapturerSeat,
    scores: infoSet.view.scores,
    roundScores: infoSet.view.roundScores,
    status: infoSet.view.status,
    winner: infoSet.view.winner,
    rngSeed: currentSeed,
    nextHouseId: nextHouseIdAfter(infoSet.view.floor),
  };

  return { state, nextSeed: currentSeed };
}
