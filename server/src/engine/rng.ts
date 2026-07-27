/**
 * Deterministic PRNG (mulberry32) so shuffles are reproducible from a plain
 * numeric seed. The engine never calls Math.random() directly — every
 * GameState carries its own rngSeed, and every function that consumes
 * randomness returns the advanced seed alongside its result, keeping the
 * whole engine pure and JSON-serializable (no closures/generators in state).
 */
export function nextRandom(seed: number): { value: number; nextSeed: number } {
  const nextSeed = (seed + 0x6d2b79f5) | 0;
  let t = nextSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextSeed };
}

export function shuffle<T>(
  items: T[],
  seed: number,
): { shuffled: T[]; nextSeed: number } {
  const arr = items.slice();
  let currentSeed = seed;
  for (let i = arr.length - 1; i > 0; i--) {
    const { value, nextSeed } = nextRandom(currentSeed);
    currentSeed = nextSeed;
    const j = Math.floor(value * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return { shuffled: arr, nextSeed: currentSeed };
}
