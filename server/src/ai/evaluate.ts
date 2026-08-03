import {
  BAAZI_LEAD_POINTS,
  type GameState,
  type PartnershipId,
} from "@seep/shared";

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function otherPartnership(partnership: PartnershipId): PartnershipId {
  return partnership === 0 ? 1 : 0;
}

/**
 * Scores a terminal (round-over or game-over) state from `partnership`'s
 * perspective, in [-1, 1]. Targets *winning the baazi*, not maximizing round
 * points — a bot optimizing round points alone would misplay when it's
 * already losing a round badly, instead of correctly bailing out for the
 * 9-point floor.
 *
 * A round-over state can never itself be an under-9 instant loss:
 * `maybeEndRound` (server/src/engine/end-round.ts) routes any instant-loss
 * round straight to "game-over" instead, so that case is already fully
 * covered by the ±1 branch below — no separate instant-loss term is needed
 * here.
 */
export function evaluate(state: GameState, partnership: PartnershipId): number {
  if (state.status === "game-over") {
    if (state.winner === null) {
      throw new Error("evaluate: a game-over state must have a winner");
    }
    return state.winner === partnership ? 1 : -1;
  }

  if (state.status === "round-over") {
    if (!state.roundScores) {
      throw new Error("evaluate: a round-over state must have roundScores");
    }
    const other = otherPartnership(partnership);

    // Round point pool is ~100 (plus sweep bonuses), so this stays well
    // within [-1, 1] in practice; clamp guards the rare extra-sweep case.
    const roundDiff = state.roundScores[partnership] - state.roundScores[other];
    const diffTerm = clamp(roundDiff / 100, -1, 1);

    // Progress toward the baazi lead, using the cumulative score *after*
    // this round (`state.scores` already includes it — see end-round.ts).
    const leadDiff = state.scores[partnership] - state.scores[other];
    const leadTerm = clamp(leadDiff / BAAZI_LEAD_POINTS, -1, 1);

    return clamp(0.5 * diffTerm + 0.5 * leadTerm, -1, 1);
  }

  throw new Error(
    `evaluate: expected a round-over or game-over state, got "${state.status}"`,
  );
}
