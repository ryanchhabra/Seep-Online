import type { GameState } from "@seep/shared";

export interface CreateGameOptions {
  /** Defaults to ["p0", "p1", ...]; real player identity is assigned by the room layer (see /server room manager, added later). */
  playerIds?: string[];
  /** Seed for the deterministic PRNG. Defaults to Date.now() for real play; tests should always pass an explicit seed. */
  seed?: number;
}

/**
 * Creates an empty "baazi" (game) shell with no cards dealt yet — call
 * `dealNewRound` to actually shuffle and deal the first round.
 */
export function createGame(
  playerCount: 2 | 4,
  options: CreateGameOptions = {},
): GameState {
  const playerIds =
    options.playerIds ?? Array.from({ length: playerCount }, (_, i) => `p${i}`);

  if (playerIds.length !== playerCount) {
    throw new Error(
      `Expected ${playerCount} playerIds, got ${playerIds.length}`,
    );
  }

  return {
    playerCount,
    seats: playerIds.map((playerId) => ({
      playerId,
      hand: [],
      reserveHand: [],
      capturedCards: [],
      sweepPoints: 0,
    })),
    floor: [],
    deck: [],
    pendingFloorCards: [],
    pendingBidValue: null,
    roundBidValue: null,
    turn: 0,
    // dealNewRound always deals to (dealerSeat + 1) % playerCount first, so
    // starting the "dealer" one seat before 0 makes seat 0 lead the first round.
    dealerSeat: playerCount - 1,
    lastCapturerSeat: null,
    scores: { 0: 0, 1: 0 },
    roundScores: null,
    status: "not-started",
    winner: null,
    rngSeed: options.seed ?? Date.now(),
    nextHouseId: 1,
  };
}
