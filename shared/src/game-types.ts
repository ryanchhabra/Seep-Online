import type { Card } from "./cards";

/**
 * There are always exactly two "sides" competing for the 100-point lead
 * (the "baazi"), regardless of table size: in 4-player mode a partnership
 * pairs seats 0+2 against 1+3, and in 2-player mode each seat is its own
 * side. Modeling both as `PartnershipId` lets scoring/win-condition logic
 * stay identical across the two variants.
 */
export type PartnershipId = 0 | 1;

export function partnershipOfSeat(
  seat: number,
  playerCount: 2 | 4,
): PartnershipId {
  return (playerCount === 4 ? seat % 2 : seat) as PartnershipId;
}

/**
 * A "house" is a pile of cards built on the floor with a declared capture
 * value, left for a later capture by anyone (not just its builder) holding
 * a card matching that value. See /server/src/engine/build.ts for the
 * exact build/eligibility rules.
 */
export interface House {
  id: string;
  value: number;
  cards: Card[];
  /** Informational only — the builder has no special/exclusive claim to capture it. */
  builtBy: string;
}

export type FloorItem =
  { type: "card"; card: Card } | { type: "house"; house: House };

export interface Seat {
  playerId: string;
  hand: Card[];
  /** Cards this seat has personally captured so far this round. */
  capturedCards: Card[];
  /** Sweeps made by this seat so far this round. */
  sweeps: number;
}

export type GameStatus = "not-started" | "playing" | "round-over" | "game-over";

export interface GameState {
  playerCount: 2 | 4;
  seats: Seat[];
  floor: FloorItem[];
  /** Cards not yet dealt into any hand or onto the floor this round. */
  deck: Card[];
  /** Seat index whose turn it is to play. */
  turn: number;
  dealerSeat: number;
  /** Seat index of the last player to capture anything this round, or null if nobody has yet. */
  lastCapturerSeat: number | null;
  /** Cumulative score per partnership across the whole game (baazi). */
  scores: Record<PartnershipId, number>;
  /** Score delta from the most recently completed round, for display; null before any round ends. */
  roundScores: Record<PartnershipId, number> | null;
  status: GameStatus;
  winner: PartnershipId | null;
  /** Deterministic PRNG state, advanced on every shuffle. */
  rngSeed: number;
  /** Monotonic counter used to mint unique House ids. */
  nextHouseId: number;
}

export type CaptureTarget =
  { type: "card"; card: Card } | { type: "house"; houseId: string };

export interface PlayCapture {
  type: "capture";
  card: Card;
  targets: CaptureTarget[];
}

export interface PlayBuild {
  type: "build";
  card: Card;
  /** Loose floor cards combined with `card` into the new house. Building on top of an existing house is not supported (see build.ts). */
  floorCards: Card[];
  declaredValue: number;
}

export interface PlayDrop {
  type: "drop";
  card: Card;
}

export type PlayAction = PlayCapture | PlayBuild | PlayDrop;
