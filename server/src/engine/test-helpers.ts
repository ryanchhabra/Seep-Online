import type { Card, GameState, Seat } from "@seep/shared";

export function card(rank: Card["rank"], suit: Card["suit"]): Card {
  return { rank, suit };
}

export function makeSeat(overrides: Partial<Seat> = {}): Seat {
  return {
    playerId: "p0",
    hand: [],
    reserveHand: [],
    capturedCards: [],
    sweepPoints: 0,
    ...overrides,
  };
}

export function makeState(overrides: Partial<GameState> = {}): GameState {
  const playerCount = overrides.playerCount ?? 4;
  const seats: Seat[] =
    overrides.seats ??
    Array.from({ length: playerCount }, (_, i) =>
      makeSeat({ playerId: `p${i}` }),
    );

  return {
    playerCount,
    seats,
    floor: [],
    deck: [],
    pendingFloorCards: [],
    pendingBidValue: null,
    roundBidValue: null,
    turn: 0,
    dealerSeat: playerCount - 1,
    lastCapturerSeat: null,
    scores: { 0: 0, 1: 0 },
    roundScores: null,
    status: "playing",
    winner: null,
    rngSeed: 1,
    nextHouseId: 1,
    ...overrides,
  };
}
