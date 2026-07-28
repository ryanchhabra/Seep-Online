import { CAPTURE_VALUE, type Card } from "./cards";

/**
 * Bonus awarded to a partnership for capturing every card on the floor in a
 * single move (a "sweep"). The bonus is tiered: a sweep on the very first
 * play of a round is worth less (the floor only had its original 4 cards),
 * and a sweep on the very last play of a round is worth nothing at all
 * (nowhere left to lose points to). Kept separate from card point values so
 * it can be rebalanced without touching the fixed 100-point deck total.
 */
export const SWEEP_BONUS_POINTS = 50;
export const FIRST_PLAY_SWEEP_BONUS_POINTS = 25;
export const LAST_PLAY_SWEEP_BONUS_POINTS = 0;

/**
 * A team that captures fewer than this many points in a single deal
 * instantly loses the baazi, regardless of the running score difference.
 */
export const MINIMUM_ROUND_POINTS_TO_AVOID_INSTANT_LOSS = 9;

/**
 * The 10 of diamonds ("Dahla") is a special high-value card in Seep, worth
 * this many points on its own instead of the usual "non-spade, non-ace = 0"
 * rule.
 */
export const DAHLA_POINTS = 6;

/**
 * Every ace outside of spades is worth this many points when captured.
 * Spade aces are scored via the spade face-value rule instead (see
 * `cardScoreValue`).
 */
export const NON_SPADE_ACE_POINTS = 1;

/**
 * A partnership wins the "baazi" once its cumulative score leads the other
 * partnership's by at least this many points.
 */
export const BAAZI_LEAD_POINTS = 100;

/**
 * Point value of a single captured card.
 *
 * - Spades score their face value (A=1 ... K=13).
 * - The 10 of diamonds ("Dahla") is worth DAHLA_POINTS regardless of the
 *   ace/spade rules below.
 * - Aces of every other suit are worth NON_SPADE_ACE_POINTS.
 * - Every other card is worth 0.
 *
 * Summed across all 52 cards this totals exactly 100 points
 * (91 from spades + 3 from non-spade aces + 6 for the Dahla), which is the
 * fixed non-sweep point pool for a single deal — see scoring.test.ts in
 * /server for a check that this invariant holds.
 */
export function cardScoreValue(card: Card): number {
  if (card.suit === "spades") {
    return CAPTURE_VALUE[card.rank];
  }
  if (card.suit === "diamonds" && card.rank === "10") {
    return DAHLA_POINTS;
  }
  if (card.rank === "A") {
    return NON_SPADE_ACE_POINTS;
  }
  return 0;
}
