// Coach side only: the VDOT each personal best is worth and the strongest of them. Kept out of utils/me.ts,
// which the athlete's screen reads (VDOT is a coach concept).
import { PERSONAL_BEST_KM, type PersonalBestKey, type PersonalBestTile } from './me.ts';
import { raceVdot } from './vdot.ts';

/** The VDOT of a best, one decimal; null without a time. */
export function bestVdot(tile: PersonalBestTile): number | null {
  if (!tile.paceSecondsPerKm) return null;
  const km = PERSONAL_BEST_KM[tile.key];
  return Math.round(raceVdot(km, tile.paceSecondsPerKm * km) * 10) / 10;
}

/** The strongest counted best (highest VDOT; a rejected one does not count). Null with fewer than two bests. */
export function strongestBestKey(tiles: readonly PersonalBestTile[]): PersonalBestKey | null {
  const counted = tiles
    .filter((tile) => tile.status !== 'rejected')
    .map((tile) => ({ key: tile.key, vdot: bestVdot(tile) }))
    .filter((entry): entry is { key: PersonalBestKey; vdot: number } => entry.vdot !== null);
  if (counted.length < 2) return null;
  return counted.reduce((best, entry) => (entry.vdot > best.vdot ? entry : best)).key;
}
