export const LOWEST_TARGET = 30;
export const HIGHEST_TARGET = 300;

const STORAGE_KEY = "targetBpm";
/** Longer than a beat at the lowest target, which is 2 s. */
const LONGEST_TAP_GAP_MS = 3000;
const TAPS_AVERAGED = 6;

/** The nearest target there can be: a whole number from 30 to 300. */
export function nearestTarget(bpm: number): number {
  return Math.min(HIGHEST_TARGET, Math.max(LOWEST_TARGET, Math.round(bpm)));
}

/** The last target on this device, or null if there was none. */
export function rememberedTarget(): number | null {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === null) return null;
  const bpm = parseInt(stored, 10);
  return bpm >= LOWEST_TARGET && bpm <= HIGHEST_TARGET ? bpm : null;
}

export function rememberTarget(bpm: number | null) {
  if (bpm === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, String(bpm));
}

/** The taps that count after one more at `now`. A long pause starts again. */
export function addTap(taps: number[], now: number): number[] {
  const last = taps.at(-1);
  if (last === undefined || now - last > LONGEST_TAP_GAP_MS) return [now];
  return [...taps, now].slice(-TAPS_AVERAGED);
}

/** The tempo tapped, or null until there are two taps. */
export function tappedBpm(taps: number[]): number | null {
  if (taps.length < 2) return null;
  return (60_000 * (taps.length - 1)) / (taps.at(-1)! - taps[0]!);
}
