import {
  cardScoreValue,
  partnershipOfSeat,
  type Card,
  type GameState,
  type House,
  type PlayAction,
  type PlayBuild,
} from "@seep/shared";
import { applyAction } from "../engine";
import { nextRandom } from "../engine/rng";
import { cardValue } from "../engine/utils";
import {
  capturedPoints,
  enumerateActionsForSearch,
  isSweepCapture,
} from "./enumerate";

/** Safety net matching the real maximum plies in a round (12 cards x 4 seats, or 12 x 2 active + 12 x 2 reserve in 2-player) — hand sizes always stay synchronized across seats, so a real game never actually reaches this. */
const MAX_ROLLOUT_PLIES = 48;

const CAPTURE_TIER = 1_000_000;
const BUILD_TIER = 500_000;
const DROP_TIER = 0;
const SWEEP_BONUS = 5_000;

/** New-house builds always qualify (mustRetainCard already guarantees a spare); this just needs to rank below a break, which denies an opponent outright. */
const NEW_HOUSE_QUALITY = 100;
const BREAK_QUALITY = 200;
const CEMENT_OWN_QUALITY = 150;
const CEMENT_OPPONENT_QUALITY = 20;

function findHouse(state: GameState, houseId: string): House | null {
  const item = state.floor.find(
    (f) => f.type === "house" && f.house.id === houseId,
  );
  return item && item.type === "house" ? item.house : null;
}

function seatOfPlayer(state: GameState, playerId: string): number {
  return state.seats.findIndex((s) => s.playerId === playerId);
}

/**
 * How desirable a build is, or `null` if it should never be voluntarily
 * chosen. The only hard exclusion is breaking a partner's house — it's
 * legal (the engine only forbids breaking your *own* house) but never
 * something a cooperating partner would do, since it only raises the value
 * your team needs to hold to recapture it. Everything else is ranked:
 * breaking an opponent's house denies them outright; cementing a house your
 * side already owns is safe reinforcement; a brand-new house is a fine
 * default (the required spare card is already guaranteed by
 * `mustRetainCard`); cementing a purely opponent-owned house ranks lowest
 * since it grows a pile that mostly benefits them if it's cemented but
 * still gives you no better claim on it if you're not already an owner.
 */
function buildQuality(
  state: GameState,
  seat: number,
  action: PlayBuild,
): number | null {
  if (!action.targetHouseId) return NEW_HOUSE_QUALITY;

  const target = findHouse(state, action.targetHouseId);
  if (!target) return null;

  const ownerSeats = target.owners.map((id) => seatOfPlayer(state, id));
  const myPartnership = partnershipOfSeat(seat, state.playerCount);
  const teamOwns = ownerSeats.some(
    (s) => partnershipOfSeat(s, state.playerCount) === myPartnership,
  );
  const isBreak = action.declaredValue > target.value;

  if (isBreak) {
    return teamOwns ? null : BREAK_QUALITY;
  }
  return teamOwns ? CEMENT_OWN_QUALITY : CEMENT_OPPONENT_QUALITY;
}

/** Prefer dropping a card that's cheap to lose if it's later captured (low `cardScoreValue`) and awkward for an opponent to combine with other loose cards (low `cardValue`). */
function dropSafety(card: Card): number {
  return -(cardValue(card) + cardScoreValue(card) * 3);
}

function desirability(
  state: GameState,
  seat: number,
  action: PlayAction,
): number | null {
  switch (action.type) {
    case "capture": {
      const sweep = isSweepCapture(state, action) ? SWEEP_BONUS : 0;
      return CAPTURE_TIER + capturedPoints(state, action) * 10 + sweep;
    }
    case "build": {
      const quality = buildQuality(state, seat, action);
      return quality === null ? null : BUILD_TIER + quality;
    }
    case "drop":
      return DROP_TIER + dropSafety(action.card);
    case "bid":
      return null;
  }
}

function softmaxPick(
  candidates: { action: PlayAction; score: number }[],
  temperature: number,
  seed: number,
): { action: PlayAction; nextSeed: number } {
  const maxScore = Math.max(...candidates.map((c) => c.score));
  const weights = candidates.map((c) =>
    Math.exp((c.score - maxScore) / temperature),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const { value, nextSeed } = nextRandom(seed);
  let threshold = value * total;
  for (let i = 0; i < candidates.length; i++) {
    threshold -= weights[i];
    if (threshold <= 0) return { action: candidates[i].action, nextSeed };
  }
  return { action: candidates[candidates.length - 1].action, nextSeed };
}

export interface GreedyActionOptions {
  /** 0 (default) picks the top-ranked action deterministically; higher values sample more broadly via softmax — the knob the difficulty tiers turn. */
  temperature?: number;
  seed?: number;
  /** Forwarded to `enumerateActionsForSearch` — widening it broadens the capture candidates considered (the Impossible tier's "wider enumeration cap"). */
  captureVariantCap?: number;
}

/**
 * A fast, decent standalone player: rank every legal action (via the capped,
 * search-facing enumerator — this runs inside rollouts, so it needs to be
 * cheap) by capture points won, then by build quality, then by how safe a
 * card is to drop, and pick the best one (or sample softly among them at
 * `temperature > 0`). Used three ways: as the Easy tier, as the rollout
 * policy inside the search (Part 4), and as the benchmark baseline (Part 7).
 * Only handles `"playing"` states — bidding has its own EV search (Part 5).
 */
export function greedyAction(
  state: GameState,
  seat: number,
  options: GreedyActionOptions = {},
): { action: PlayAction; nextSeed: number } {
  if (state.status !== "playing") {
    throw new Error(
      `greedyAction requires status "playing", got "${state.status}"`,
    );
  }

  const temperature = options.temperature ?? 0;
  const seed = options.seed ?? 1;

  const scored = enumerateActionsForSearch(state, seat, {
    captureVariantCap: options.captureVariantCap,
  })
    .map((action) => ({ action, score: desirability(state, seat, action) }))
    .filter(
      (x): x is { action: PlayAction; score: number } => x.score !== null,
    );

  if (scored.length === 0) {
    throw new Error(
      "greedyAction: no legal action available (empty hand or a bug in enumerate.ts)",
    );
  }

  if (temperature <= 0) {
    const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
    return { action: best.action, nextSeed: seed };
  }

  return softmaxPick(scored, temperature, seed);
}

/**
 * Plays a `"playing"`-status state forward with `greedyAction` for every
 * seat until the round ends (round-over or game-over), for use as an MCTS
 * rollout (Part 4) or a bidding EV sample (Part 5). Always terminates: a
 * round is at most 48 plies (see `MAX_ROLLOUT_PLIES`), and every "playing"
 * state is guaranteed to have a legal action for whoever's turn it is.
 */
export function rolloutToRoundEnd(
  state: GameState,
  seed: number,
  temperature = 0,
  captureVariantCap?: number,
): { state: GameState; nextSeed: number } {
  let current = state;
  let seedCursor = seed;

  for (let ply = 0; current.status === "playing"; ply++) {
    if (ply >= MAX_ROLLOUT_PLIES) {
      throw new Error(
        "rolloutToRoundEnd: exceeded the maximum possible plies in a round — this indicates a bug (hand sizes should always stay synchronized across seats)",
      );
    }
    const seat = current.turn;
    const { action, nextSeed } = greedyAction(current, seat, {
      temperature,
      seed: seedCursor,
      captureVariantCap,
    });
    seedCursor = nextSeed;
    const applied = applyAction(current, current.seats[seat].playerId, action);
    if ("error" in applied) {
      throw new Error(
        `rolloutToRoundEnd: greedyAction produced an action the engine rejected: ${applied.error}`,
      );
    }
    current = applied;
  }

  return { state: current, nextSeed: seedCursor };
}
