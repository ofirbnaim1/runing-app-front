// Canvas drawing of the summary images (owner 2026-12-11): the run summary, the main part, and the carousel pages
// (summary, reps chart, reps table). Everything is drawn in a 1080-wide design space, right to left.
import type { ShareSize } from './shareCardModel.ts';
import { drawBackground, drawBrand, drawTrace, measure, STORY_MIN_HEIGHT, text, W, type ShareBackground, type ShareBrand, type ShareCardData } from './shareCardRender.ts';
import { structureParts, type MainRep, type MainSet, type RepTone, type StripBar } from './runSummaryModel.ts';

export type SummaryImageKind =
  | { kind: 'summary' }
  | { kind: 'main' }
  | { kind: 'chart'; page: number; pages: number }
  | { kind: 'table'; page: number; pages: number; reps: MainRep[]; firstNumber: number };

export interface SummaryLabels {
  km: string; time: string; pace: string; hr: string; score: string;
  warmCool: string; mainPart: string; reps: string; avg: string; fastest: string;
  target: string; faster: string; slower: string; inRange: string; heightIsPace: string; length: string;
}

export interface SummaryCardData {
  title: string;
  /** "Name · 11/12/2026 · 06:01" */
  subtitle: string;
  distance: string;
  stats: Array<{ label: string; value: string }>;
  score: number | null;
  strip: ReadonlyArray<StripBar>;
  main: MainSet | null;
  /** "26 km · 3:34 /km · 13 of 21 in range" */
  mainSub: string;
  trace: Pick<ShareCardData, 'routeSamples' | 'series'>;
  brand: ShareBrand;
  labels: SummaryLabels;
}

export interface SummaryRenderOptions { size: ShareSize; background: ShareBackground; image: SummaryImageKind; data: SummaryCardData }

const AMBER = '#f2c98a';
const LILAC = '#cdb4ff';
const PEACH = '#ffc0a0';
const BLUE = '#a9c4ff';
const GOOD = 'rgba(255,255,255,0.62)';
const PAD = 60;

export const toneColor = (tone: RepTone): string => (tone === 'fast' ? PEACH : tone === 'slow' ? BLUE : GOOD);

export function paceText(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, solid: boolean) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.fillStyle = solid ? 'rgba(20,17,27,0.78)' : 'rgba(255,255,255,0.075)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 44); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, value: number, caption: string) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.lineWidth = r * 0.17; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = value >= 85 ? '#9fe3c4' : value >= 65 ? AMBER : '#ff9fb6';
  ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.max(0, Math.min(100, value)) / 100) * Math.PI * 2); ctx.stroke();
  ctx.restore();
  text(ctx, String(Math.round(value)), cx, cy + r * 0.2, { size: Math.round(r * 0.62), weight: 800, align: 'center' });
  text(ctx, caption, cx, cy + r * 0.62, { size: Math.round(r * 0.24), weight: 500, align: 'center', dir: 'rtl', alpha: 0.7, maxWidth: r * 1.5 });
}

/** Bars of the run in order, warm-up on the right. */
function drawStrip(ctx: CanvasRenderingContext2D, strip: ReadonlyArray<StripBar>, x: number, y: number, w: number, h: number) {
  const total = strip.reduce((sum, bar) => sum + bar.weight, 0);
  if (total <= 0) return;
  const gap = strip.length > 30 ? 2 : 4;
  const usable = w - gap * (strip.length - 1);
  let right = x + w;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  for (const bar of strip) {
    const bw = Math.max(2, (bar.weight / total) * usable);
    const bh = Math.max(6, bar.height * h);
    ctx.fillStyle = bar.kind === 'easy' ? 'rgba(205,180,255,0.62)' : bar.kind === 'recovery' ? 'rgba(255,255,255,0.16)' : AMBER;
    ctx.beginPath(); ctx.roundRect(right - bw, y + h - bh, bw, bh, Math.min(8, bw / 2)); ctx.fill();
    right -= bw + gap;
  }
  ctx.restore();
}

/** Legend chips laid right to left: a swatch, then its word. */
function legend(ctx: CanvasRenderingContext2D, items: Array<{ color: string; label: string; round?: boolean }>, right: number, y: number, size: number) {
  let x = right;
  for (const item of items) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = item.color;
    ctx.beginPath();
    if (item.round) ctx.arc(x - size * 0.4, y - size * 0.35, size * 0.36, 0, Math.PI * 2); else ctx.roundRect(x - size * 0.8, y - size * 0.75, size * 0.8, size * 0.8, 5);
    ctx.fill(); ctx.restore();
    x -= size * 0.8 + 12;
    text(ctx, item.label, x, y, { size, weight: 500, align: 'right', dir: 'rtl', alpha: 0.78 });
    x -= measure(ctx, item.label, 500, size) + size * 1.4;
  }
}

function header(ctx: CanvasRenderingContext2D, data: SummaryCardData, x: number, y: number, maxWidth: number, k: number) {
  text(ctx, data.title, x, y, { size: Math.round(46 * k), weight: 800, align: 'right', dir: 'rtl', maxWidth });
  if (data.subtitle) text(ctx, data.subtitle, x, y + Math.round(54 * k), { size: Math.round(30 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.72, maxWidth });
}

function hasTrace(data: SummaryCardData) { return data.trace.routeSamples.length >= 2; }

// ---- summary ---------------------------------------------------------------------------------------------

function drawSummary(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, withTrace = true) {
  const { size, data } = o;
  const story = size.height > STORY_MIN_HEIGHT;
  const k = story ? 1 : 0.86;
  const inner = 56;
  const x0 = PAD; const x1 = W - PAD; const pw = x1 - x0;
  const stripH = data.strip.length > 0 ? Math.round(150 * k) : 0;
  const contentH = Math.round((150 + 250 + 150) * k) + (stripH ? stripH + Math.round(90 * k) : 0);
  let bottom = size.height - (story ? 150 : 120);
  let top = bottom - contentH - inner * 2;
  const traced = withTrace && hasTrace(data) && top - 120 > 220
    && drawTrace(ctx, { ...data.trace } as ShareCardData, PAD, story ? 110 : 70, W - PAD * 2, top - (story ? 150 : 100), '#d9b8ff', solid);
  if (!traced) {
    // No route (a treadmill run): the card sits in the middle, not under an empty sky.
    const height = bottom - top;
    top = Math.round((size.height - height) / 2) - 30;
    bottom = top + height;
  }
  panel(ctx, x0, top, pw, bottom - top, solid);
  const right = x1 - inner;
  const ringR = data.score != null ? Math.round(78 * k) : 0;
  header(ctx, data, right, top + inner + Math.round(44 * k), pw - inner * 2 - (ringR ? ringR * 2 + 30 : 0), k);
  if (data.score != null) ring(ctx, x0 + inner + ringR, top + inner + ringR, ringR, data.score, data.labels.score);
  // Distance: the number on the right, its unit to its left (read right to left).
  const distY = top + inner + Math.round(370 * k);
  const distSize = Math.round(210 * k);
  text(ctx, data.distance, right, distY, { size: distSize, weight: 800, align: 'right', dir: 'ltr' });
  text(ctx, data.labels.km, right - measure(ctx, data.distance, 800, distSize) - 18, distY, { size: Math.round(54 * k), weight: 600, align: 'right', dir: 'rtl', alpha: 0.75 });
  // Time, pace, HR: three columns, the first on the right.
  const statsY = distY + Math.round(130 * k);
  const col = (pw - inner * 2) / Math.max(1, data.stats.length);
  data.stats.forEach((stat, i) => {
    const cx = right - col * i;
    text(ctx, stat.value, cx, statsY, { size: Math.round(70 * k), weight: 700, align: 'right', dir: 'ltr', maxWidth: col - 16 });
    text(ctx, stat.label, cx, statsY + Math.round(46 * k), { size: Math.round(28 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.7 });
  });
  if (stripH) {
    const sy = statsY + Math.round(90 * k);
    drawStrip(ctx, data.strip, x0 + inner, sy, pw - inner * 2, stripH);
    const items = [{ color: 'rgba(205,180,255,0.62)', label: data.labels.warmCool }];
    if (data.strip.some((bar) => bar.kind === 'work')) items.push({ color: AMBER, label: data.main ? `${data.labels.mainPart} · ${data.main.distanceKm.toFixed(1).replace(/\.0$/, '')} ${data.labels.km}` : data.labels.mainPart });
    legend(ctx, items, right, sy + stripH + Math.round(52 * k), Math.round(28 * k));
  }
}

// ---- reps chart and grouped table -------------------------------------------------------------------------

function drawRepsChart(ctx: CanvasRenderingContext2D, main: MainSet, x: number, y: number, w: number, h: number, labelSize: number) {
  const reps = main.reps;
  const values = reps.flatMap((rep) => (rep.targetSeconds != null ? [rep.paceSeconds, rep.targetSeconds] : [rep.paceSeconds]));
  const fast = Math.min(...values) - 4;
  const slow = Math.max(...values) + 4;
  const share = (pace: number) => 0.2 + ((slow - pace) / (slow - fast)) * 0.72;
  const n = reps.length;
  const gap = Math.min(14, (w / n) * 0.28);
  const bw = (w - gap * (n - 1)) / n;
  const xOf = (i: number) => x + w - (i + 1) * bw - i * gap;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  reps.forEach((rep, i) => {
    const bx = xOf(i);
    const bh = share(rep.paceSeconds) * h;
    const grad = ctx.createLinearGradient(0, y + h - bh, 0, y + h);
    grad.addColorStop(0, 'rgba(242,201,138,0.98)'); grad.addColorStop(1, 'rgba(242,201,138,0.42)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(bx, y + h - bh, bw, bh, Math.min(8, bw / 2)); ctx.fill();
    if (rep.targetSeconds != null) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx - 3, y + h - share(rep.targetSeconds) * h - 2, bw + 6, 4);
    }
    if (rep.tone) {
      ctx.fillStyle = toneColor(rep.tone);
      ctx.beginPath(); ctx.arc(bx + bw / 2, y + h - bh - Math.max(10, bw * 0.35), Math.max(5, Math.min(11, bw * 0.28)), 0, Math.PI * 2); ctx.fill();
    }
  });
  // Brackets under the chart: one per unit of the structure ("5×2K", "8×(1.5K+500m)").
  const parts = structureParts(reps.map((rep) => rep.length));
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
  for (const part of parts) {
    const r = xOf(part.start) + bw; const l = xOf(part.start + part.count - 1);
    ctx.beginPath(); ctx.moveTo(l, y + h + 16); ctx.lineTo(r, y + h + 16); ctx.stroke();
  }
  ctx.restore();
  for (const part of parts) {
    const r = xOf(part.start) + bw; const l = xOf(part.start + part.count - 1);
    text(ctx, part.label, (l + r) / 2, y + h + 16 + labelSize * 1.35, { size: labelSize, weight: 700, align: 'center', dir: 'ltr', alpha: 0.8, maxWidth: Math.max(40, r - l) });
  }
}

function chartLegend(ctx: CanvasRenderingContext2D, data: SummaryCardData, right: number, y: number, size: number) {
  legend(ctx, [
    { color: AMBER, label: data.labels.heightIsPace },
    { color: '#ffffff', label: data.labels.target },
    { color: PEACH, label: data.labels.faster, round: true },
    { color: BLUE, label: data.labels.slower, round: true },
    { color: GOOD, label: data.labels.inRange, round: true },
  ], right, y, size);
}

function drawGroupTable(ctx: CanvasRenderingContext2D, data: SummaryCardData, main: MainSet, x0: number, x1: number, y: number, rowH: number, k: number) {
  const w = x1 - x0;
  const cols = [x1, x1 - w * 0.42, x1 - w * 0.64, x1 - w * 0.84];
  const heads = [data.labels.reps, data.labels.avg, data.labels.fastest, data.labels.hr];
  heads.forEach((head, i) => text(ctx, head, cols[i], y, { size: Math.round(26 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x0, y + 18, w, 2); ctx.restore();
  main.groups.slice(0, 6).forEach((group, i) => {
    const ry = y + 18 + rowH * (i + 1) - rowH * 0.42;
    text(ctx, `${group.reps.length}×${group.length}`, cols[0], ry, { size: Math.round(40 * k), weight: 800, align: 'right', dir: 'ltr', maxWidth: w * 0.4 });
    text(ctx, paceText(group.avgPaceSeconds), cols[1], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    text(ctx, paceText(group.bestPaceSeconds), cols[2], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    text(ctx, group.avgHr != null ? String(group.avgHr) : '—', cols[3], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    // One dot per rep, in run order from the right.
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)';
    const dot = Math.round(9 * k);
    group.reps.forEach((rep, j) => {
      ctx.fillStyle = toneColor(rep.tone);
      ctx.beginPath(); ctx.arc(cols[0] - dot - j * (dot * 2 + 7), ry + Math.round(30 * k), dot, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, y + 18 + rowH * (i + 1), w, 2);
    ctx.restore();
  });
}

function drawMain(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean) {
  const { size, data } = o;
  const main = data.main;
  if (!main) { drawSummary(ctx, o, solid); return; }
  const story = size.height > STORY_MIN_HEIGHT;
  const k = story ? 1 : 0.84;
  const inner = 52;
  const x0 = PAD; const x1 = W - PAD; const right = x1 - inner;
  header(ctx, data, x1, story ? 150 : 100, W - PAD * 2, k);
  const top = story ? 300 : 210;
  const bottom = size.height - (story ? 150 : 110);
  panel(ctx, x0, top, x1 - x0, bottom - top, solid);
  text(ctx, data.labels.mainPart, right, top + inner + Math.round(40 * k), { size: Math.round(50 * k), weight: 800, align: 'right', dir: 'rtl' });
  text(ctx, data.mainSub, right, top + inner + Math.round(92 * k), { size: Math.round(30 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.72, maxWidth: x1 - x0 - inner * 2 });
  const rows = Math.min(6, main.groups.length);
  const rowH = Math.round(118 * k);
  const tableH = 40 + rowH * rows;
  const chartTop = top + inner + Math.round(150 * k);
  const chartH = Math.max(180, bottom - inner - tableH - Math.round(170 * k) - chartTop);
  drawRepsChart(ctx, main, x0 + inner, chartTop, x1 - x0 - inner * 2, chartH, Math.round(28 * k));
  chartLegend(ctx, data, right, chartTop + chartH + Math.round(110 * k), Math.round(24 * k));
  drawGroupTable(ctx, data, main, x0 + inner, right, bottom - inner - tableH + 26, rowH, k);
}

// ---- carousel pages -------------------------------------------------------------------------------------

function pageNumber(ctx: CanvasRenderingContext2D, page: number, pages: number) {
  text(ctx, `${page}/${pages}`, PAD, 90, { size: 30, weight: 700, align: 'left', dir: 'ltr', alpha: 0.6 });
}

function drawChartPage(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, page: number, pages: number) {
  const { size, data } = o;
  const main = data.main;
  if (!main) return;
  pageNumber(ctx, page, pages);
  header(ctx, { ...data, title: data.labels.mainPart, subtitle: data.mainSub }, W - PAD, 110, W - PAD * 2 - 90, 0.95);
  const top = 230; const bottom = size.height - 120;
  panel(ctx, PAD, top, W - PAD * 2, bottom - top, solid);
  drawRepsChart(ctx, main, PAD + 48, top + 90, W - PAD * 2 - 96, bottom - top - 290, 30);
  chartLegend(ctx, data, W - PAD - 48, bottom - 60, 24);
}

function drawTablePage(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, image: Extract<SummaryImageKind, { kind: 'table' }>) {
  const { size, data } = o;
  pageNumber(ctx, image.page, image.pages);
  header(ctx, { ...data, title: data.labels.mainPart, subtitle: data.title }, W - PAD, 110, W - PAD * 2 - 90, 0.95);
  const top = 230; const bottom = size.height - 120;
  panel(ctx, PAD, top, W - PAD * 2, bottom - top, solid);
  const x1 = W - PAD - 52; const x0 = PAD + 52; const w = x1 - x0;
  const cols = [x1, x1 - w * 0.12, x1 - w * 0.4, x1 - w * 0.62, x1 - w * 0.84];
  const heads = ['#', data.labels.length, data.labels.pace, data.labels.target, data.labels.hr];
  const headY = top + 80;
  heads.forEach((head, i) => text(ctx, head, cols[i], headY, { size: 28, weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x0, headY + 22, w, 2); ctx.restore();
  const rowH = Math.min(104, (bottom - headY - 60) / 8);
  image.reps.forEach((rep, i) => {
    const ry = headY + 22 + rowH * (i + 1) - rowH * 0.34;
    text(ctx, String(image.firstNumber + i), cols[0], ry, { size: 38, weight: 700, align: 'right', dir: 'ltr', alpha: 0.6 });
    text(ctx, rep.length, cols[1], ry, { size: 40, weight: 800, align: 'right', dir: 'ltr' });
    text(ctx, paceText(rep.paceSeconds), cols[2], ry, { size: 44, weight: 800, align: 'right', dir: 'ltr', color: rep.tone ? toneColor(rep.tone) : '#fff' });
    text(ctx, rep.targetSeconds != null ? paceText(rep.targetSeconds) : '—', cols[3], ry, { size: 38, weight: 600, align: 'right', dir: 'ltr', alpha: 0.66 });
    text(ctx, rep.avgHr != null ? String(Math.round(rep.avgHr)) : '—', cols[4], ry, { size: 38, weight: 600, align: 'right', dir: 'ltr', alpha: 0.85 });
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, headY + 22 + rowH * (i + 1), w, 2); ctx.restore();
  });
}

/** Draws one summary image into a 1080-wide design space (the caller sets the transform for other pixel ratios). */
export function drawSummaryImage(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions): void {
  ctx.save();
  ctx.clearRect(0, 0, o.size.width, o.size.height);
  drawBackground(ctx, o.size, o.background);
  const solid = o.background.kind === 'transparent' || o.background.kind === 'photo';
  ctx.shadowColor = solid ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = solid ? 12 : 6;
  ctx.shadowOffsetY = 2;
  const image = o.image;
  if (image.kind === 'summary') drawSummary(ctx, o, solid);
  else if (image.kind === 'main') drawMain(ctx, o, solid);
  else if (image.kind === 'chart') drawChartPage(ctx, o, solid, image.page, image.pages);
  else drawTablePage(ctx, o, solid, image);
  drawBrand(ctx, { brand: o.data.brand } as ShareCardData, o.size, 64);
  ctx.restore();
}

/** The first carousel page is the summary without the route (a post has no room for both). */
export function carouselImages(main: MainSet | null, perPage = 8): SummaryImageKind[] {
  if (!main || main.reps.length < 2) return [{ kind: 'summary' }];
  const tables: MainRep[][] = [];
  for (let i = 0; i < main.reps.length; i += perPage) tables.push(main.reps.slice(i, i + perPage));
  const pages = 2 + tables.length;
  return [
    { kind: 'summary' },
    { kind: 'chart', page: 2, pages },
    ...tables.map((reps, i) => ({ kind: 'table' as const, page: 3 + i, pages, reps, firstNumber: i * perPage + 1 })),
  ];
}

export async function renderSummaryBlob(o: SummaryRenderOptions): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = o.size.width; canvas.height = o.size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  drawSummaryImage(ctx, o);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob-failed'))), 'image/png'));
}
