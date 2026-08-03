import { describe, expect, it } from "vitest";
import type { GameState } from "@seep/shared";
import { applyAction, createGame, dealNewRound } from "../engine";
import { cardValue } from "../engine/utils";
import { toClientGameState } from "../rooms/redact";
import { chooseAction, type Difficulty } from "./index";

/** Real, engine-produced "bidding" and "playing" fixtures for a given seed/playerCount, not hand-fabricated. */
function biddingFixture(seed: number, playerCount: 2 | 4): GameState {
  return dealNewRound(createGame(playerCount, { seed }));
}

function playingFixture(seed: number, playerCount: 2 | 4): GameState {
  const state = biddingFixture(seed, playerCount);
  const bidderSeat = state.turn;
  const value = Math.max(
    ...state.seats[bidderSeat].hand.map(cardValue).filter((v) => v >= 9),
  );
  // Resolve the bid so the forced-opening decision's status is "playing"
  // with pendingBidValue set — the trickiest case (deck not fully dealt).
  const bidResult = applyAction(state, state.seats[bidderSeat].playerId, {
    type: "bid",
    value,
  });
  if ("error" in bidResult) throw new Error(bidResult.error);
  return bidResult;
}

describe("chooseAction: every tier produces a legal action for one decision", () => {
  const tiers: Difficulty[] = ["easy", "medium", "hard", "impossible"];

  for (const playerCount of [2, 4] as const) {
    for (const difficulty of tiers) {
      it(`bidding decision (${difficulty}, ${playerCount}-player)`, async () => {
        const state = biddingFixture(7, playerCount);
        const seat = state.turn;
        const view = toClientGameState(state, seat);

        const action = await chooseAction(view, seat, difficulty, 99);
        expect(action.type).toBe("bid");

        const result = applyAction(state, state.seats[seat].playerId, action);
        expect(result).not.toHaveProperty("error");
      }, 10_000);

      it(`forced-opening playing decision (${difficulty}, ${playerCount}-player)`, async () => {
        const state = playingFixture(7, playerCount);
        const seat = state.turn;
        const view = toClientGameState(state, seat);

        const action = await chooseAction(view, seat, difficulty, 99);

        const result = applyAction(state, state.seats[seat].playerId, action);
        expect(result).not.toHaveProperty("error");
      }, 10_000);
    }
  }

  it("throws when it isn't the given seat's turn", async () => {
    const state = biddingFixture(7, 4);
    const notTheBidder = (state.turn + 1) % 4;
    const view = toClientGameState(state, notTheBidder);
    await expect(chooseAction(view, notTheBidder, "easy")).rejects.toThrow();
  });
});

describe("chooseAction: full round end-to-end (cheap tiers)", () => {
  it("plays a complete 4-player round using only chooseAction (easy vs medium)", async () => {
    let state: GameState = dealNewRound(createGame(4, { seed: 55 }));
    let rngSeed = 1;
    let moves = 0;

    while (state.status === "bidding" || state.status === "playing") {
      if (moves++ > 80)
        throw new Error("round didn't terminate within a sane number of moves");
      const seat = state.turn;
      const difficulty: Difficulty = seat % 2 === 0 ? "easy" : "medium";
      const view = toClientGameState(state, seat);

      const action = await chooseAction(view, seat, difficulty, rngSeed);
      rngSeed++;
      const result = applyAction(state, state.seats[seat].playerId, action);
      if ("error" in result) throw new Error(result.error);
      state = result;
    }

    expect(["round-over", "game-over"]).toContain(state.status);
  }, 30_000);

  it("plays a complete 2-player round using only chooseAction (easy vs medium)", async () => {
    let state: GameState = dealNewRound(createGame(2, { seed: 56 }));
    let rngSeed = 1;
    let moves = 0;

    while (state.status === "bidding" || state.status === "playing") {
      if (moves++ > 80)
        throw new Error("round didn't terminate within a sane number of moves");
      const seat = state.turn;
      const difficulty: Difficulty = seat === 0 ? "easy" : "medium";
      const view = toClientGameState(state, seat);

      const action = await chooseAction(view, seat, difficulty, rngSeed);
      rngSeed++;
      const result = applyAction(state, state.seats[seat].playerId, action);
      if ("error" in result) throw new Error(result.error);
      state = result;
    }

    expect(["round-over", "game-over"]).toContain(state.status);
  }, 30_000);
});
