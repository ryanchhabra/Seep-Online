import {
  partnershipOfSeat,
  type ClientGameState,
  type GameState,
  type PartnershipId,
  type PlayAction,
} from "@seep/shared";
import { applyAction } from "../engine";
import { nextRandom } from "../engine/rng";
import { buildInfoSet, sampleDeterminization, type InfoSet } from "./belief";
import { actionKey, enumerateActionsForSearch } from "./enumerate";
import { evaluate } from "./evaluate";
import { rolloutToRoundEnd } from "./policy";

/**
 * The classical UCT constant sqrt(2) is derived from a Hoeffding bound for
 * rewards in [0, 1]; `evaluate()` returns rewards in [-1, 1], twice that
 * range, so the equivalent bound doubles too. Using the un-scaled sqrt(2)
 * under-explores here — the tree converges on an early leader and extra
 * iterations mostly just add confidence rather than reconsidering it.
 */
const DEFAULT_EXPLORATION_CONSTANT = 2 * Math.SQRT2;
const DEFAULT_ITERATIONS_PER_CHUNK = 50;

interface TreeNode {
  visits: number;
  totalValue: number;
  /** How many times each action was *legal* when this node was visited — the UCB1 denominator SO-ISMCTS uses instead of raw parent visits, since different determinizations make different actions legal at the same node. */
  availability: Map<string, number>;
  actionsByKey: Map<string, PlayAction>;
  children: Map<string, TreeNode>;
}

function newNode(): TreeNode {
  return {
    visits: 0,
    totalValue: 0,
    availability: new Map(),
    actionsByKey: new Map(),
    children: new Map(),
  };
}

function pickRandom<T>(
  items: T[],
  seed: number,
): { item: T; nextSeed: number } {
  const { value, nextSeed } = nextRandom(seed);
  const index = Math.min(items.length - 1, Math.floor(value * items.length));
  return { item: items[index], nextSeed };
}

function ucb1(
  child: TreeNode,
  availabilityCount: number,
  explorationConstant: number,
): number {
  if (child.visits === 0) return Number.POSITIVE_INFINITY;
  const mean = child.totalValue / child.visits;
  return (
    mean +
    explorationConstant * Math.sqrt(Math.log(availabilityCount) / child.visits)
  );
}

function applyOrThrow(
  state: GameState,
  playerId: string,
  action: PlayAction,
): GameState {
  const result = applyAction(state, playerId, action);
  if ("error" in result) {
    throw new Error(
      `ismcts: enumerator produced an action the engine rejected: ${result.error}`,
    );
  }
  return result;
}

/**
 * One SO-ISMCTS iteration: sample a fresh determinization, select down the
 * shared tree by UCB1-over-availability (restricted at each node to
 * whatever's legal in *this* determinization), expand one new node,
 * roll out to round end with the heuristic policy, and back up the result.
 *
 * The tree is single-observer: every node — whether it represents the
 * root seat's decision or an opponent's — accumulates the *same* reward
 * signal (`evaluate` from the root's own partnership's perspective). This
 * is the standard SO-ISMCTS simplification (Cowling, Powley & Whitehouse
 * 2012): it doesn't model opponents as adversarially minimizing the root's
 * reward during selection, just as agents pulling toward whatever the tree
 * has learned is good for the root so far. Multi-observer ISMCTS fixes this
 * at the cost of a separate tree per player; out of scope here.
 */
function runIteration(
  root: TreeNode,
  infoSet: InfoSet,
  rootPartnership: PartnershipId,
  explorationConstant: number,
  rolloutTemperature: number,
  captureVariantCap: number | undefined,
  seed: number,
): number {
  const { state: detState, nextSeed } = sampleDeterminization(infoSet, seed);
  let state = detState;
  let seedCursor = nextSeed;
  let node = root;
  const path: TreeNode[] = [root];

  // SELECT + EXPAND
  while (state.status === "playing") {
    const seat = state.turn;
    const legalActions = enumerateActionsForSearch(state, seat, {
      captureVariantCap,
    });
    for (const action of legalActions) {
      const key = actionKey(action);
      node.availability.set(key, (node.availability.get(key) ?? 0) + 1);
      if (!node.actionsByKey.has(key)) node.actionsByKey.set(key, action);
    }

    const untried = legalActions.filter(
      (a) => !node.children.has(actionKey(a)),
    );
    if (untried.length > 0) {
      const picked = pickRandom(untried, seedCursor);
      seedCursor = picked.nextSeed;
      const key = actionKey(picked.item);
      const child = newNode();
      node.children.set(key, child);
      state = applyOrThrow(state, state.seats[seat].playerId, picked.item);
      path.push(child);
      node = child;
      break;
    }

    let bestKey: string | null = null;
    let bestScore = -Infinity;
    for (const action of legalActions) {
      const key = actionKey(action);
      const child = node.children.get(key);
      if (!child) continue; // unreachable here (untried is empty), but keeps TS happy
      const score = ucb1(
        child,
        node.availability.get(key) ?? 1,
        explorationConstant,
      );
      if (score > bestScore) {
        bestScore = score;
        bestKey = key;
      }
    }
    if (bestKey === null) break; // no legal actions at all (shouldn't happen; defensive)
    const chosenAction = node.actionsByKey.get(bestKey);
    if (!chosenAction) break;
    state = applyOrThrow(state, state.seats[seat].playerId, chosenAction);
    node = node.children.get(bestKey)!;
    path.push(node);
  }

  // ROLLOUT
  const rollout = rolloutToRoundEnd(
    state,
    seedCursor,
    rolloutTemperature,
    captureVariantCap,
  );
  state = rollout.state;
  seedCursor = rollout.nextSeed;

  const reward = evaluate(state, rootPartnership);
  for (const visited of path) {
    visited.visits += 1;
    visited.totalValue += reward;
  }

  return seedCursor;
}

export interface SearchOptions {
  /** Wall-clock budget; the search yields to the event loop between chunks so other work keeps flowing. */
  timeBudgetMs?: number;
  /** Hard cap on iterations, independent of wall clock — lets tests and benchmarks pin search strength to a fixed budget regardless of machine speed. At least one of `timeBudgetMs`/`maxIterations` must be given. */
  maxIterations?: number;
  iterationsPerChunk?: number;
  explorationConstant?: number;
  /** Softmax temperature for the rollout policy (`greedyAction`); 0 makes rollouts deterministic. */
  rolloutTemperature?: number;
  /** Forwarded to `enumerateActionsForSearch` throughout the tree and rollouts — widening it broadens the capture candidates considered (the Impossible tier's "wider enumeration cap"). */
  captureVariantCap?: number;
  seed?: number;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export interface SearchStats {
  action: PlayAction;
  iterations: number;
  elapsedMs: number;
}

/**
 * Runs SO-ISMCTS from `seat`'s point of view for the current decision in
 * `view`, and returns the most-visited root action (the "robust child" —
 * more resistant to reward noise than picking by highest mean), plus
 * iteration count and elapsed time for throughput measurement (Part 7's
 * `bench.ts`). `view` must be the redacted state as seen by `seat` (see
 * belief.ts's `buildInfoSet`) with `status === "playing"` and
 * `view.turn === seat`.
 */
export async function searchWithStats(
  view: ClientGameState,
  seat: number,
  options: SearchOptions,
): Promise<SearchStats> {
  if (view.turn !== seat) {
    throw new Error(`ismcts.search: it isn't seat ${seat}'s turn`);
  }
  if (
    options.timeBudgetMs === undefined &&
    options.maxIterations === undefined
  ) {
    throw new Error(
      "ismcts.search: at least one of timeBudgetMs or maxIterations is required",
    );
  }

  const infoSet = buildInfoSet(view, seat);
  const rootPartnership = partnershipOfSeat(seat, view.playerCount);
  const explorationConstant =
    options.explorationConstant ?? DEFAULT_EXPLORATION_CONSTANT;
  const rolloutTemperature = options.rolloutTemperature ?? 0;
  const chunkSize = options.iterationsPerChunk ?? DEFAULT_ITERATIONS_PER_CHUNK;
  const deadline =
    options.timeBudgetMs !== undefined
      ? Date.now() + options.timeBudgetMs
      : Number.POSITIVE_INFINITY;
  const maxIterations = options.maxIterations ?? Number.POSITIVE_INFINITY;

  const root = newNode();
  let seedCursor = options.seed ?? Date.now();
  let iterations = 0;
  const startedAt = Date.now();

  // Always run at least one iteration so the root has a robust child to
  // return, even under a near-zero budget.
  do {
    const chunkEnd = Math.min(maxIterations, iterations + chunkSize);
    while (iterations < chunkEnd) {
      seedCursor = runIteration(
        root,
        infoSet,
        rootPartnership,
        explorationConstant,
        rolloutTemperature,
        options.captureVariantCap,
        seedCursor,
      );
      iterations++;
    }
    if (iterations < maxIterations && Date.now() < deadline) {
      await yieldToEventLoop();
    }
  } while (iterations < maxIterations && Date.now() < deadline);

  const elapsedMs = Date.now() - startedAt;

  let bestKey: string | null = null;
  let bestVisits = -1;
  for (const [key, child] of root.children) {
    if (child.visits > bestVisits) {
      bestVisits = child.visits;
      bestKey = key;
    }
  }
  if (bestKey === null) {
    throw new Error(
      "ismcts.search: root has no children after search — no legal action found",
    );
  }
  return { action: root.actionsByKey.get(bestKey)!, iterations, elapsedMs };
}

/** Thin wrapper over `searchWithStats` for callers that just want the chosen action (index.ts's `chooseAction`). */
export async function search(
  view: ClientGameState,
  seat: number,
  options: SearchOptions,
): Promise<PlayAction> {
  const { action } = await searchWithStats(view, seat, options);
  return action;
}
