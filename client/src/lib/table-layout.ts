export interface SeatLayout {
  top: number | null;
  left: number | null;
  right: number | null;
}

/**
 * Positions every other seat relative to the viewer, who is always
 * anchored at the bottom of the screen. Turn order runs clockwise around
 * the table: right = next seat, top = partner (4p) / the lone opponent
 * (2p), left = previous seat.
 */
export function computeSeatLayout(
  mySeat: number,
  playerCount: 2 | 4,
): SeatLayout {
  if (playerCount === 2) {
    return { top: (mySeat + 1) % 2, left: null, right: null };
  }
  return {
    right: (mySeat + 1) % 4,
    top: (mySeat + 2) % 4,
    left: (mySeat + 3) % 4,
  };
}
