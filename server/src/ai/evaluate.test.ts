import { describe, expect, it } from "vitest";
import { makeState } from "../engine/test-helpers";
import { evaluate } from "./evaluate";

describe("evaluate", () => {
  it("returns +1/-1 for a decided game", () => {
    const state = makeState({
      status: "game-over",
      winner: 0,
      scores: { 0: 100, 1: 20 },
    });
    expect(evaluate(state, 0)).toBe(1);
    expect(evaluate(state, 1)).toBe(-1);
  });

  it("throws for a game-over state missing a winner", () => {
    const state = makeState({ status: "game-over", winner: null });
    expect(() => evaluate(state, 0)).toThrow();
  });

  it("is exactly symmetric across partnerships for a round-over state", () => {
    const state = makeState({
      status: "round-over",
      roundScores: { 0: 65, 1: 35 },
      scores: { 0: 165, 1: 35 },
    });
    expect(evaluate(state, 0)).toBeCloseTo(-evaluate(state, 1), 10);
  });

  it("scores a bigger favorable margin higher than a narrow one", () => {
    const narrow = makeState({
      status: "round-over",
      roundScores: { 0: 55, 1: 45 },
      scores: { 0: 55, 1: 45 },
    });
    const blowout = makeState({
      status: "round-over",
      roundScores: { 0: 95, 1: 5 },
      scores: { 0: 95, 1: 5 },
    });
    expect(evaluate(blowout, 0)).toBeGreaterThan(evaluate(narrow, 0));
  });

  it("weighs baazi-lead progress in addition to the round margin", () => {
    // Same round margin, but one side is already close to the 100-point lead.
    const earlyGame = makeState({
      status: "round-over",
      roundScores: { 0: 60, 1: 40 },
      scores: { 0: 60, 1: 40 },
    });
    const nearWinning = makeState({
      status: "round-over",
      roundScores: { 0: 60, 1: 40 },
      scores: { 0: 190, 1: 40 },
    });
    expect(evaluate(nearWinning, 0)).toBeGreaterThan(evaluate(earlyGame, 0));
  });

  it("stays within [-1, 1] even for an outsized round (large sweep bonuses)", () => {
    const state = makeState({
      status: "round-over",
      roundScores: { 0: 140, 1: -40 },
      scores: { 0: 240, 1: -40 },
    });
    const value = evaluate(state, 0);
    expect(value).toBeLessThanOrEqual(1);
    expect(value).toBeGreaterThanOrEqual(-1);
  });

  it("throws for a round-over state missing roundScores", () => {
    const state = makeState({ status: "round-over", roundScores: null });
    expect(() => evaluate(state, 0)).toThrow();
  });

  it("throws for a non-terminal status", () => {
    const state = makeState({ status: "playing" });
    expect(() => evaluate(state, 0)).toThrow();
  });
});
