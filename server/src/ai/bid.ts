import {
  partnershipOfSeat,
  type Card,
  type ClientGameState,
  type GameState,
  type Seat,
} from "@seep/shared";
import { applyAction, createDeck, shuffle } from "../engine";
import { cardValue } from "../engine/utils";
import { evaluate } from "./evaluate";
import { rolloutToRoundEnd } from "./policy";

const MIN_BID_VALUE = 9;
const MAX_BID_VALUE = 13;
const FLOOR_SIZE = 4;

function cardKey(c: Card): string {
  return `${c.rank}${c.suit}`;
}

/**
 * Samples a plausible pre-bid world: the floor and everyone's future hands
 * are all still hidden at bid time (`dealNewRound` holds the floor in
 * `pendingFloorCards`, and nobody but the bidder has been dealt anything
 * yet), so the only known cards are the bidder's own 4. Draws the floor and
 * the rest of the deck randomly from everything else, mirroring the real
 * shape `dealNewRound`/`completeDeal` would produce.
 */
function sampleOpeningWorld(
  view: ClientGameState,
  seat: number,
  ownHand: Card[],
  seed: number,
): { state: GameState; nextSeed: number } {
  const known = new Set(ownHand.map(cardKey));
  const unseen = createDeck().filter((c) => !known.has(cardKey(c)));
  const { shuffled, nextSeed } = shuffle(unseen, seed);
  const pendingFloorCards = shuffled.slice(0, FLOOR_SIZE);
  const deck = shuffled.slice(FLOOR_SIZE);

  const seats: Seat[] = view.seats.map((s, i) => ({
    playerId: s.playerId,
    hand: i === seat ? ownHand : [],
    reserveHand: [],
    capturedCards: s.capturedCards,
    sweepPoints: s.sweepPoints,
  }));

  const state: GameState = {
    playerCount: view.playerCount,
    seats,
    floor: [],
    deck,
    pendingFloorCards,
    pendingBidValue: null,
    roundBidValue: null,
    turn: seat,
    dealerSeat: view.dealerSeat,
    lastCapturerSeat: view.lastCapturerSeat,
    scores: view.scores,
    roundScores: view.roundScores,
    status: "bidding",
    winner: view.winner,
    rngSeed: nextSeed,
    nextHouseId: 1,
  };
  return { state, nextSeed };
}

export interface ChooseBidOptions {
  /** How many random worlds to average per candidate bid value. */
  samplesPerValue: number;
  seed?: number;
  /** Forwarded to the post-bid rollout's `enumerateActionsForSearch` calls — see policy.ts's `GreedyActionOptions`. */
  captureVariantCap?: number;
}

/**
 * Picks the bid value (backed by a card in hand) with the best expected
 * outcome: for each value the hand can back, sample many plausible floors
 * and opposing deals, submit that bid, play the resulting forced opening
 * move and the rest of the round with the heuristic policy (`greedyAction`,
 * via `rolloutToRoundEnd`), and average `evaluate()` over the samples. This
 * correctly prices *spare* cards of the bid value (a bid backed by a
 * card you can afford to lose to the forced opening move, while keeping
 * others in reserve, samples better than one that empties your hand of
 * that value) and the risk of a bad forced opening, which a static
 * "bid your highest" rule can't see.
 *
 * `view` must be `status === "bidding"` with `view.seats[seat].hand`
 * populated (the same redacted shape a real client gets) — the bid is
 * chosen blind, off the raw 4-card hand alone.
 */
export function chooseBid(
  view: ClientGameState,
  seat: number,
  options: ChooseBidOptions,
): number {
  if (view.status !== "bidding") {
    throw new Error(
      `chooseBid requires status "bidding", got "${view.status}"`,
    );
  }
  const ownHand = view.seats[seat].hand;
  if (!ownHand) {
    throw new Error(
      "chooseBid requires a ClientGameState built with this viewer's own seat (hand is null)",
    );
  }

  const candidateValues = [
    ...new Set(
      ownHand
        .map(cardValue)
        .filter((v) => v >= MIN_BID_VALUE && v <= MAX_BID_VALUE),
    ),
  ].sort((a, b) => a - b);
  if (candidateValues.length === 0) {
    throw new Error("chooseBid: no card in hand can back a legal bid (9-13)");
  }

  const partnership = partnershipOfSeat(seat, view.playerCount);
  const playerId = view.seats[seat].playerId;
  let seedCursor = options.seed ?? Date.now();

  let bestValue = candidateValues[0];
  let bestAverage = Number.NEGATIVE_INFINITY;

  for (const value of candidateValues) {
    let total = 0;
    for (let sample = 0; sample < options.samplesPerValue; sample++) {
      const world = sampleOpeningWorld(view, seat, ownHand, seedCursor);
      seedCursor = world.nextSeed;

      const bidResult = applyAction(world.state, playerId, {
        type: "bid",
        value,
      });
      if ("error" in bidResult) {
        throw new Error(
          `chooseBid: sampled bid rejected by the engine: ${bidResult.error}`,
        );
      }

      const rollout = rolloutToRoundEnd(
        bidResult,
        seedCursor,
        0,
        options.captureVariantCap,
      );
      seedCursor = rollout.nextSeed;
      total += evaluate(rollout.state, partnership);
    }

    const average = total / options.samplesPerValue;
    if (average > bestAverage) {
      bestAverage = average;
      bestValue = value;
    }
  }

  return bestValue;
}
