import type {
  Card,
  ClientGameState,
  GameState,
  PlayAction,
  Seat,
} from "@seep/shared";
import { cardValue } from "../engine/utils";
import { nextHouseIdAfter } from "./belief";
import { chooseBid } from "./bid";
import { search } from "./ismcts";
import { greedyAction } from "./policy";

export type Difficulty = "easy" | "medium" | "hard" | "impossible";

const MIN_BID_VALUE = 9;
const MAX_BID_VALUE = 13;

export interface TierConfig {
  /** Wall-clock search budget; undefined for Easy, which never searches. */
  playTimeBudgetMs?: number;
  /** Softmax temperature applied inside the search's rollouts (Medium/Hard/Impossible) or directly to Easy's single greedy pick. */
  temperature: number;
  /** Forwarded to enumerateActionsForSearch; only Impossible widens it beyond the default. */
  captureVariantCap?: number;
  /** Monte Carlo samples per candidate bid value (unused by Easy, which bids off a static heuristic instead). */
  bidSamples: number;
}

/**
 * Exported so Part 7's bench.ts measures the exact same tier configurations
 * `chooseAction` uses, instead of a copy that could drift out of sync.
 *
 * `captureVariantCap` widens with every search tier, not just Impossible:
 * bench.ts showed Hard and Medium landing close to even in self-play despite
 * Hard's 4x iteration budget, because both were searching the same
 * default-width (3) candidate set at every node — Hard's extra iterations
 * were mostly re-confirming an already-converged choice rather than
 * considering options Medium never saw at all. Widening the candidate set
 * at higher tiers gives the extra budget something genuinely new to spend
 * itself on.
 */
export const TIER_CONFIG: Record<Difficulty, TierConfig> = {
  easy: { temperature: 1.5, bidSamples: 0 },
  medium: { playTimeBudgetMs: 250, temperature: 0.3, bidSamples: 20 },
  hard: {
    playTimeBudgetMs: 1000,
    temperature: 0,
    captureVariantCap: 5,
    bidSamples: 50,
  },
  impossible: {
    playTimeBudgetMs: 2500,
    temperature: 0,
    captureVariantCap: 10,
    bidSamples: 100,
  },
};

/** Easy's bidding is a static heuristic, not a search — "no search, instant" per the tier table. */
function easyBidValue(hand: Card[]): number {
  const values = hand
    .map(cardValue)
    .filter((v) => v >= MIN_BID_VALUE && v <= MAX_BID_VALUE);
  return Math.max(...values);
}

/**
 * Reconstructs a `GameState`-shaped object directly from a redacted view,
 * for the Easy tier's direct `greedyAction` call — the only tier that
 * doesn't go through belief.ts's proper determinization. Other seats' hands
 * are left empty; this is safe *only* because `greedyAction` (policy.ts)
 * never reads another seat's hand contents — just the acting seat's own
 * hand, the floor, and other seats' `playerId` (for partnership checks). If
 * that ever changes, this stops being a safe shortcut and needs
 * belief.ts's determinization instead.
 */
function minimalStateFromView(view: ClientGameState, seat: number): GameState {
  const ownHand = view.seats[seat].hand;
  if (!ownHand) {
    throw new Error(
      "chooseAction requires a ClientGameState built with this viewer's own seat (hand is null)",
    );
  }
  const seats: Seat[] = view.seats.map((s, i) => ({
    playerId: s.playerId,
    hand: i === seat ? ownHand : [],
    reserveHand: [],
    capturedCards: s.capturedCards,
    sweepPoints: s.sweepPoints,
  }));
  return {
    playerCount: view.playerCount,
    seats,
    floor: view.floor,
    deck: [],
    pendingFloorCards: [],
    pendingBidValue: view.pendingBidValue,
    roundBidValue: view.roundBidValue,
    turn: view.turn,
    dealerSeat: view.dealerSeat,
    lastCapturerSeat: view.lastCapturerSeat,
    scores: view.scores,
    roundScores: view.roundScores,
    status: view.status,
    winner: view.winner,
    rngSeed: 0,
    nextHouseId: nextHouseIdAfter(view.floor),
  };
}

/**
 * Chooses the bot's action for the current decision in `view` at a given
 * `difficulty`. Taking the redacted `ClientGameState` — the exact
 * projection `toClientGameState` (server/src/rooms/redact.ts) sends over
 * the socket — is what structurally guarantees the bot can't cheat at any
 * tier: every tier, including Impossible, reasons only from what a human
 * sitting in `seat` could see. Difficulty only changes how hard it thinks
 * (search budget, capture-enumeration breadth, bid sample count, and
 * rollout noise) — never what it's allowed to see.
 */
export async function chooseAction(
  view: ClientGameState,
  seat: number,
  difficulty: Difficulty,
  seed?: number,
): Promise<PlayAction> {
  if (view.turn !== seat) {
    throw new Error(`chooseAction: it isn't seat ${seat}'s turn`);
  }
  const config = TIER_CONFIG[difficulty];
  const effectiveSeed = seed ?? Date.now();

  if (view.status === "bidding") {
    if (difficulty === "easy") {
      const hand = view.seats[seat].hand;
      if (!hand) {
        throw new Error(
          "chooseAction requires a ClientGameState built with this viewer's own seat (hand is null)",
        );
      }
      return { type: "bid", value: easyBidValue(hand) };
    }
    const value = chooseBid(view, seat, {
      samplesPerValue: config.bidSamples,
      seed: effectiveSeed,
      captureVariantCap: config.captureVariantCap,
    });
    return { type: "bid", value };
  }

  if (view.status !== "playing") {
    throw new Error(
      `chooseAction: expected status "playing" or "bidding", got "${view.status}"`,
    );
  }

  if (difficulty === "easy") {
    const state = minimalStateFromView(view, seat);
    const { action } = greedyAction(state, seat, {
      temperature: config.temperature,
      seed: effectiveSeed,
      captureVariantCap: config.captureVariantCap,
    });
    return action;
  }

  return search(view, seat, {
    timeBudgetMs: config.playTimeBudgetMs,
    rolloutTemperature: config.temperature,
    captureVariantCap: config.captureVariantCap,
    seed: effectiveSeed,
  });
}
