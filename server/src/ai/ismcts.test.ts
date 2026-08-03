import { describe, expect, it } from "vitest";
import type { Card, GameState, PartnershipId, PlayAction } from "@seep/shared";
import { applyAction, createGame, dealNewRound } from "../engine";
import { cardValue } from "../engine/utils";
import { toClientGameState } from "../rooms/redact";
import { greedyAction } from "./policy";
import { search, type SearchOptions } from "./ismcts";

function naiveBidValue(hand: Card[]): number {
  const values = hand.map(cardValue).filter((v) => v >= 9 && v <= 13);
  return Math.max(...values);
}

/**
 * Plays one full round (through round-over or game-over). `searchSeats`
 * decide every non-bidding move via `search`; everyone else uses
 * deterministic `greedyAction`. Both sides bid the same naive "highest
 * qualifying card" strategy, so the comparison isolates post-bid
 * decision-making (bidding strategy is Part 5, not tested here).
 */
async function playRound(
  seed: number,
  playerCount: 2 | 4,
  searchSeats: number[],
  searchOptions: SearchOptions,
): Promise<GameState> {
  let state: GameState = dealNewRound(createGame(playerCount, { seed }));
  let policySeed = seed + 1;

  while (state.status === "bidding" || state.status === "playing") {
    const seat = state.turn;
    const playerId = state.seats[seat].playerId;

    if (state.status === "bidding") {
      const value = naiveBidValue(state.seats[seat].hand);
      const next = applyAction(state, playerId, { type: "bid", value });
      if ("error" in next) throw new Error(next.error);
      state = next;
      continue;
    }

    let action: PlayAction;
    if (searchSeats.includes(seat)) {
      const view = toClientGameState(state, seat);
      action = await search(view, seat, {
        ...searchOptions,
        seed: seed * 31 + policySeed,
      });
    } else {
      const picked = greedyAction(state, seat, {
        temperature: 0,
        seed: policySeed,
      });
      action = picked.action;
    }
    policySeed += 1;

    const next = applyAction(state, playerId, action);
    if ("error" in next) throw new Error(next.error);
    state = next;
  }

  return state;
}

describe("search: correctness against the real engine", () => {
  it("produces only engine-accepted actions across several seeded rounds (4-player)", async () => {
    for (let seed = 0; seed < 4; seed++) {
      await playRound(seed * 7919 + 1, 4, [0, 2], { maxIterations: 25 });
    }
  }, 30_000);

  it("produces only engine-accepted actions across several seeded rounds (2-player)", async () => {
    for (let seed = 0; seed < 4; seed++) {
      await playRound(seed * 104729 + 1, 2, [0], { maxIterations: 25 });
    }
  }, 30_000);
});

describe("search: strength regression", () => {
  it("beats deterministic greedyAction by a clear margin over many seeded rounds (4-player)", async () => {
    const searchPartnership: PartnershipId = 0;
    let searchTotal = 0;
    let greedyTotal = 0;
    let searchRoundWins = 0;
    const rounds = 10;

    for (let seed = 0; seed < rounds; seed++) {
      const state = await playRound(seed * 7919 + 3, 4, [0, 2], {
        maxIterations: 150,
      });
      const roundScores = state.roundScores;
      if (!roundScores)
        throw new Error("expected roundScores after a round ended");
      searchTotal += roundScores[searchPartnership];
      greedyTotal += roundScores[searchPartnership === 0 ? 1 : 0];
      if (
        roundScores[searchPartnership] >
        roundScores[searchPartnership === 0 ? 1 : 0]
      ) {
        searchRoundWins++;
      }
    }

    expect(searchTotal).toBeGreaterThan(greedyTotal);
    expect(searchRoundWins).toBeGreaterThan(rounds / 2);
  }, 120_000);

  it("beats deterministic greedyAction by a clear margin over many seeded rounds (2-player)", async () => {
    const searchPartnership: PartnershipId = 0;
    let searchTotal = 0;
    let greedyTotal = 0;
    let searchRoundWins = 0;
    const rounds = 10;

    for (let seed = 0; seed < rounds; seed++) {
      const state = await playRound(seed * 104729 + 3, 2, [0], {
        maxIterations: 150,
      });
      const roundScores = state.roundScores;
      if (!roundScores)
        throw new Error("expected roundScores after a round ended");
      searchTotal += roundScores[searchPartnership];
      greedyTotal += roundScores[searchPartnership === 0 ? 1 : 0];
      if (
        roundScores[searchPartnership] >
        roundScores[searchPartnership === 0 ? 1 : 0]
      ) {
        searchRoundWins++;
      }
    }

    expect(searchTotal).toBeGreaterThan(greedyTotal);
    expect(searchRoundWins).toBeGreaterThan(rounds / 2);
  }, 120_000);
});
