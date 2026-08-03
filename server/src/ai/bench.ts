/**
 * Self-play benchmark harness for the Seep AI. Not a test — a dev tool for
 * measuring what the automated tests only assert a lower bound on: actual
 * win rates between tiers, mean round points, and raw search throughput
 * (playouts/sec), so "Hard is stronger than Medium" and "the search is fast
 * enough to matter" are measured numbers, not guesses.
 *
 * Usage:
 *   tsx src/ai/bench.ts                                   # default tier ladder + throughput report
 *   tsx src/ai/bench.ts <tierA> <tierB> [rounds] [players] # head-to-head, e.g.:
 *   tsx src/ai/bench.ts hard medium 20 4
 *   tsx src/ai/bench.ts impossible random 10 2
 *
 * tierA/tierB may be "easy" | "medium" | "hard" | "impossible" | "random"
 * (uniform-random legal move, the weakest possible baseline).
 */
import type { GameState, PlayAction } from "@seep/shared";
import { applyAction, createGame, dealNewRound, nextRandom } from "../engine";
import { cardValue } from "../engine/utils";
import { toClientGameState } from "../rooms/redact";
import { enumerateActions } from "./enumerate";
import { chooseAction, TIER_CONFIG, type Difficulty } from "./index";
import { searchWithStats } from "./ismcts";

type BenchPlayer = Difficulty | "random";
const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard", "impossible"];

function isDifficulty(x: string): x is Difficulty {
  return (DIFFICULTIES as string[]).includes(x);
}

function pickRandom<T>(
  items: T[],
  seed: number,
): { item: T; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  const index = Math.min(items.length - 1, Math.floor(value * items.length));
  return { item: items[index], nextSeed };
}

async function playerAction(
  state: GameState,
  seat: number,
  player: BenchPlayer,
  seed: number,
): Promise<{ action: PlayAction; nextSeed: number }> {
  if (player === "random") {
    const { item, nextSeed } = pickRandom(enumerateActions(state, seat), seed);
    return { action: item, nextSeed };
  }
  const view = toClientGameState(state, seat);
  const action = await chooseAction(view, seat, player, seed);
  return { action, nextSeed: seed + 1 };
}

interface RoundResult {
  scoreA: number;
  scoreB: number;
}

/**
 * Plays one full round. Partnership 0 (seats 0/2 in 4-player, seat 0 in
 * 2-player) always plays as `playerA`; partnership 1 as `playerB` — matches
 * how `createGame`/`partnershipOfSeat` assign seats.
 */
async function playRound(
  seed: number,
  playerCount: 2 | 4,
  playerA: BenchPlayer,
  playerB: BenchPlayer,
): Promise<RoundResult> {
  let state: GameState = dealNewRound(createGame(playerCount, { seed }));
  let rngSeed = seed + 1;

  while (state.status === "bidding" || state.status === "playing") {
    const seat = state.turn;
    const isPartnershipA = playerCount === 4 ? seat % 2 === 0 : seat === 0;
    const player = isPartnershipA ? playerA : playerB;
    const { action, nextSeed } = await playerAction(
      state,
      seat,
      player,
      rngSeed,
    );
    rngSeed = nextSeed;
    const result = applyAction(state, state.seats[seat].playerId, action);
    if ("error" in result) {
      throw new Error(
        `bench: engine rejected an action from ${player}: ${result.error}`,
      );
    }
    state = result;
  }

  const roundScores = state.roundScores;
  if (!roundScores) throw new Error("bench: round ended without roundScores");
  return { scoreA: roundScores[0], scoreB: roundScores[1] };
}

interface MatchResult {
  rounds: number;
  winsA: number;
  winsB: number;
  ties: number;
  totalScoreA: number;
  totalScoreB: number;
}

async function playMatch(
  seedBase: number,
  playerCount: 2 | 4,
  playerA: BenchPlayer,
  playerB: BenchPlayer,
  rounds: number,
): Promise<MatchResult> {
  const result: MatchResult = {
    rounds,
    winsA: 0,
    winsB: 0,
    ties: 0,
    totalScoreA: 0,
    totalScoreB: 0,
  };
  for (let i = 0; i < rounds; i++) {
    const { scoreA, scoreB } = await playRound(
      seedBase + i * 104729,
      playerCount,
      playerA,
      playerB,
    );
    result.totalScoreA += scoreA;
    result.totalScoreB += scoreB;
    if (scoreA > scoreB) result.winsA++;
    else if (scoreB > scoreA) result.winsB++;
    else result.ties++;
  }
  return result;
}

function formatMatch(
  label: string,
  playerCount: 2 | 4,
  result: MatchResult,
): string {
  const meanA = (result.totalScoreA / result.rounds).toFixed(1);
  const meanB = (result.totalScoreB / result.rounds).toFixed(1);
  return (
    `${label.padEnd(22)} (${playerCount}p, ${result.rounds} rounds): ` +
    `${result.winsA}-${result.winsB}-${result.ties} (W-L-T), ` +
    `mean round points ${meanA} vs ${meanB}`
  );
}

/**
 * Measures raw search throughput on one representative decision (the
 * bidder's forced opening move, the trickiest state belief.ts handles) at a
 * search-based tier's real configured budget. Easy never searches, so it
 * has no throughput to report.
 */
async function measurePlayoutsPerSecond(
  difficulty: Difficulty,
  playerCount: 2 | 4,
): Promise<number | null> {
  const config = TIER_CONFIG[difficulty];
  if (config.playTimeBudgetMs === undefined) return null;

  let state: GameState = dealNewRound(
    createGame(playerCount, { seed: 424242 }),
  );
  const bidderSeat = state.turn;
  const bidValue = Math.max(
    ...state.seats[bidderSeat].hand.map(cardValue).filter((v) => v >= 9),
  );
  const bidResult = applyAction(state, state.seats[bidderSeat].playerId, {
    type: "bid",
    value: bidValue,
  });
  if ("error" in bidResult) throw new Error(bidResult.error);
  state = bidResult;

  const view = toClientGameState(state, state.turn);
  const { iterations, elapsedMs } = await searchWithStats(view, state.turn, {
    timeBudgetMs: config.playTimeBudgetMs,
    rolloutTemperature: config.temperature,
    captureVariantCap: config.captureVariantCap,
    seed: 1,
  });
  return elapsedMs > 0 ? iterations / (elapsedMs / 1000) : null;
}

async function runLadder(): Promise<void> {
  console.log(
    "No tier arguments given — running the default ladder + throughput report.",
  );
  console.log(
    "Usage: tsx src/ai/bench.ts <tierA> <tierB> [rounds] [players]\n",
  );

  const ladder: [BenchPlayer, BenchPlayer][] = [
    ["easy", "random"],
    ["medium", "easy"],
    ["hard", "medium"],
    ["impossible", "hard"],
  ];
  for (const [a, b] of ladder) {
    for (const playerCount of [4, 2] as const) {
      const result = await playMatch(1, playerCount, a, b, 6);
      console.log(formatMatch(`${a} vs ${b}`, playerCount, result));
    }
  }

  console.log("\nSearch throughput (measured on the forced-opening decision):");
  for (const tier of ["medium", "hard", "impossible"] as Difficulty[]) {
    for (const playerCount of [4, 2] as const) {
      const pps = await measurePlayoutsPerSecond(tier, playerCount);
      console.log(
        `  ${tier.padEnd(11)} (${playerCount}p): ${pps === null ? "n/a" : `${pps.toFixed(0)} playouts/sec`}`,
      );
    }
  }
}

async function runHeadToHead(
  playerA: BenchPlayer,
  playerB: BenchPlayer,
  rounds: number,
  playerCount: 2 | 4,
) {
  const result = await playMatch(1, playerCount, playerA, playerB, rounds);
  console.log(formatMatch(`${playerA} vs ${playerB}`, playerCount, result));

  if (isDifficulty(playerA)) {
    const pps = await measurePlayoutsPerSecond(playerA, playerCount);
    if (pps !== null)
      console.log(`${playerA} throughput: ${pps.toFixed(0)} playouts/sec`);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    await runLadder();
    return;
  }

  const [rawA, rawB, roundsArg, playersArg] = args;
  const isBenchPlayer = (x: string | undefined): x is BenchPlayer =>
    x !== undefined && (x === "random" || isDifficulty(x));
  if (!isBenchPlayer(rawA) || !isBenchPlayer(rawB)) {
    throw new Error(
      `bench: tierA/tierB must be one of ${[...DIFFICULTIES, "random"].join(", ")} (got "${rawA}", "${rawB}")`,
    );
  }
  const rounds = Number(roundsArg ?? 10) || 10;
  const playerCount = (Number(playersArg) === 2 ? 2 : 4) as 2 | 4;

  await runHeadToHead(rawA, rawB, rounds, playerCount);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
