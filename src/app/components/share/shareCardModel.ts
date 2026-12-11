// Pure helpers for the run share card (no DOM, no React): size presets, text formatting, route projection.
import type { RouteSample } from '../../utils/streamOverlay.ts';

/** Story 9:16, and a 4:5 feed post (owner 2026-12-11: it replaced the 1:1 square, it fills more of the feed). */
export type ShareSizeId = 'story' | 'post';
export interface ShareSize { id: ShareSizeId; width: number; height: number }

export const SHARE_SIZES: Readonly<Record<ShareSizeId, ShareSize>> = {
  story: { id: 'story', width: 1080, height: 1920 },
  post: { id: 'post', width: 1080, height: 1350 },
};

export function resolveShareSize(id: string | null | undefined): ShareSize {
  return id === 'post' || id === 'square' ? SHARE_SIZES.post : SHARE_SIZES.story;
}

/** On-screen preview size that fits a box while keeping the card's aspect ratio. */
export function fitPreview(size: ShareSize, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const scale = Math.min(maxWidth / size.width, maxHeight / size.height);
  const safe = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return { width: Math.round(size.width * safe), height: Math.round(size.height * safe) };
}

export function formatShareDistance(km: number | null | undefined): string {
  return typeof km === 'number' && Number.isFinite(km) && km > 0 ? km.toFixed(2) : '';
}

/** "1:05:09" from one hour, "45:00" below. Empty for missing values. */
export function formatShareDuration(totalSeconds: number | null | undefined): string {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds <= 0) return '';
  const total = Math.round(totalSeconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Pulls "m:ss" out of a backend pace string such as "5:30 /km" or "5:30". */
export function formatSharePace(avgPace: string | null | undefined): string {
  const match = /(\d{1,2}):(\d{2})/.exec(avgPace ?? '');
  return match ? `${Number(match[1])}:${match[2]}` : '';
}

export function formatShareHr(avgHr: number | null | undefined): string {
  return typeof avgHr === 'number' && Number.isFinite(avgHr) && avgHr > 0 ? String(Math.round(avgHr)) : '';
}

/** Total positive altitude change in meters, ignoring GPS noise under `threshold` meters. */
export function elevationGain(altitudes: ReadonlyArray<number | null | undefined>, threshold = 1): number {
  let gain = 0;
  let ref: number | null = null;
  for (const alt of altitudes) {
    if (typeof alt !== 'number' || !Number.isFinite(alt)) continue;
    if (ref === null) { ref = alt; continue; }
    const diff = alt - ref;
    if (diff >= threshold) { gain += diff; ref = alt; } else if (diff <= -threshold) { ref = alt; }
  }
  return Math.round(gain);
}

export interface ShareStat { id: 'distance' | 'time' | 'pace' | 'hr' | 'elevation'; value: string; unit: string }

export interface ShareStatsInput {
  distanceKm?: number | null;
  timeSeconds?: number | null;
  avgPace?: string | null;
  avgHr?: number | null;
  elevationM?: number | null;
}

/** Stats that have a value, in display order. Units are filled by the renderer (localised). */
export function buildShareStats(input: ShareStatsInput): ShareStat[] {
  const stats: ShareStat[] = [];
  const distance = formatShareDistance(input.distanceKm);
  const time = formatShareDuration(input.timeSeconds);
  const pace = formatSharePace(input.avgPace);
  const hr = formatShareHr(input.avgHr);
  if (distance) stats.push({ id: 'distance', value: distance, unit: 'km' });
  if (time) stats.push({ id: 'time', value: time, unit: '' });
  if (pace) stats.push({ id: 'pace', value: pace, unit: '/km' });
  if (hr) stats.push({ id: 'hr', value: hr, unit: 'bpm' });
  if (typeof input.elevationM === 'number' && input.elevationM > 0) stats.push({ id: 'elevation', value: String(Math.round(input.elevationM)), unit: 'm' });
  return stats;
}

export interface XY { x: number; y: number }

/**
 * Projects lat/lon to a box (equirectangular, longitude scaled by cos(lat)), preserving aspect ratio,
 * centred, with `padding` on every side. Returns [] for fewer than two samples.
 */
export function projectRoute(samples: ReadonlyArray<Pick<RouteSample, 'lat' | 'lon'>>, width: number, height: number, padding = 0): XY[] {
  if (samples.length < 2) return [];
  let minLat = Infinity; let maxLat = -Infinity; let minLon = Infinity; let maxLon = -Infinity;
  for (const s of samples) {
    minLat = Math.min(minLat, s.lat); maxLat = Math.max(maxLat, s.lat);
    minLon = Math.min(minLon, s.lon); maxLon = Math.max(maxLon, s.lon);
  }
  const midLat = (minLat + maxLat) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max((maxLon - minLon) * k, 1e-9);
  const spanY = Math.max(maxLat - minLat, 1e-9);
  const availW = Math.max(width - padding * 2, 1);
  const availH = Math.max(height - padding * 2, 1);
  const scale = Math.min(availW / spanX, availH / spanY);
  const offX = padding + (availW - spanX * scale) / 2;
  const offY = padding + (availH - spanY * scale) / 2;
  return samples.map((s) => ({
    x: offX + (s.lon - minLon) * k * scale,
    y: offY + (maxLat - s.lat) * scale,
  }));
}

/** A series scaled into a box (for the no-GPS sparkline); higher value is higher on screen. */
export function projectSeries(values: ReadonlyArray<number>, width: number, height: number, padding = 0): XY[] {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) return [];
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const w = width - padding * 2;
  const h = height - padding * 2;
  return clean.map((v, i) => ({ x: padding + (i / (clean.length - 1)) * w, y: padding + h - ((v - min) / span) * h }));
}

export interface PhotoFraming { zoom: number; /** -1..1 horizontal pan within the overflow */ panX: number; /** -1..1 vertical pan */ panY: number }
export const DEFAULT_FRAMING: PhotoFraming = { zoom: 1, panX: 0, panY: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Destination rect that cover-fits an image into the card, with zoom (>=1) and pan. */
export function coverRect(imgW: number, imgH: number, cardW: number, cardH: number, framing: PhotoFraming = DEFAULT_FRAMING) {
  const zoom = clamp(framing.zoom, 1, 4);
  const scale = Math.max(cardW / imgW, cardH / imgH) * zoom;
  const w = imgW * scale;
  const h = imgH * scale;
  const extraX = Math.max(w - cardW, 0);
  const extraY = Math.max(h - cardH, 0);
  return {
    x: -extraX / 2 + (clamp(framing.panX, -1, 1) * extraX) / 2,
    y: -extraY / 2 + (clamp(framing.panY, -1, 1) * extraY) / 2,
    w,
    h,
  };
}

export type StructureKind = 'easy' | 'work' | 'recovery';
export interface StructureBarInput { kind: StructureKind; weight: number }
export interface StructureBar { kind: StructureKind; /** 0..1 of the chart width */ x: number; w: number; /** 0..1 of the chart height */ h: number }

/** Keeps the main set: drops warm-up and cool-down (easy bars before the first and after the last work bar). Without work, everything stays. */
export function mainSetOf<T extends { kind: StructureKind }>(segments: ReadonlyArray<T>): T[] {
  const first = segments.findIndex((s) => s.kind === 'work');
  if (first < 0) return [...segments];
  let last = first;
  segments.forEach((s, i) => { if (s.kind === 'work') last = i; });
  return segments.slice(first, last + 1);
}

const BAR_HEIGHT: Record<StructureKind, number> = { work: 1, easy: 0.55, recovery: 0.32 };

/** Lays bars left to right across 0..width with a gap between them; widths follow `weight`. */
export function buildStructureBars(segments: ReadonlyArray<StructureBarInput>, width = 1, gap = 0.012): StructureBar[] {
  const valid = segments.filter((s) => Number.isFinite(s.weight) && s.weight > 0);
  if (valid.length === 0) return [];
  const totalWeight = valid.reduce((sum, s) => sum + s.weight, 0);
  const usable = Math.max(0, width - gap * (valid.length - 1));
  let x = 0;
  return valid.map((s) => {
    const w = (s.weight / totalWeight) * usable;
    const bar = { kind: s.kind, x, w, h: BAR_HEIGHT[s.kind] };
    x += w + gap;
    return bar;
  });
}
