// Canvas 2D drawing of the run share card. Everything is drawn in a 1080-wide design space.
import { drawSeal } from './sealDraw.ts';
import { buildStructureBars, coverRect, DEFAULT_FRAMING, projectRoute, projectSeries, type PhotoFraming, type ShareSize, type StructureBarInput, type ShareStat, type XY } from './shareCardModel.ts';

export type ShareImage = CanvasImageSource & { width: number; height: number };

export type ShareBackground =
  | { kind: 'photo'; image: ShareImage; framing: PhotoFraming }
  | { kind: 'gradient'; index: number }
  | { kind: 'structure'; index: number; bars: ReadonlyArray<StructureBarInput> }
  | { kind: 'transparent' }
  /** The app's own night (owner 2026-12-11): deep violet-black with a lilac and an amber glow. The default. */
  | { kind: 'night' };

export interface ShareGradient { id: string; stops: [string, string, string]; angle: number; glow: string }

export const SHARE_GRADIENTS: ReadonlyArray<ShareGradient> = [
  { id: 'dusk', stops: ['#2b1055', '#7b2d8e', '#f2709c'], angle: 160, glow: '#ffd1ec' },
  { id: 'ember', stops: ['#1a0f0a', '#8a2c0d', '#ff8a3d'], angle: 165, glow: '#ffe2b8' },
  { id: 'ocean', stops: ['#04122b', '#0b4f8a', '#2ad1c9'], angle: 155, glow: '#c8fff7' },
  { id: 'forest', stops: ['#06150f', '#14532d', '#9be15d'], angle: 170, glow: '#eaffc4' },
  { id: 'mono', stops: ['#0b0b0f', '#23232b', '#4a4a57'], angle: 160, glow: '#ffffff' },
];

export const SHARE_TEMPLATE_COUNT = 3;

export interface ShareLabels {
  distance: string; time: string; pace: string; hr: string; elevation: string;
  km: string; perKm: string; bpm: string; meters: string;
}

/** Who the card is branded with: the sharer's club (name + optional logo), or just the athlete's name without a club. */
export interface ShareBrand {
  name: string;
  /** Loaded with crossOrigin='anonymous'. Null when there is no logo or it could not be loaded safely. */
  logo: ShareImage | null;
}

export interface ShareCardData {
  stats: ShareStat[];
  title: string;
  dateText: string;
  /** e.g. "92% of plan"; empty when there is no plan. */
  badge: string;
  routeSamples: ReadonlyArray<{ lat: number; lon: number }>;
  /** Fallback trace values when there is no GPS (elevation or negated pace). */
  series: ReadonlyArray<number>;
  labels: ShareLabels;
  brand: ShareBrand;
}

export interface ShareRenderOptions {
  size: ShareSize;
  background: ShareBackground;
  template: number;
  data: ShareCardData;
}

const FONT = "'Geist','Heebo',system-ui,-apple-system,'Segoe UI',sans-serif";
export const W = 1080;
/** A story is 1920 tall; the 4:5 post (1350) keeps the shorter layout. */
export const STORY_MIN_HEIGHT = 1600;

export function font(weight: number, px: number) { return `${weight} ${px}px ${FONT}`; }

/** Resolves once the card fonts are ready, so the first export never falls back to a system face. */
export async function ensureShareFonts(): Promise<void> {
  try {
    if (typeof document === 'undefined' || !document.fonts) return;
    await Promise.all([
      document.fonts.load(font(700, 120)),
      document.fonts.load(font(500, 40)),
      document.fonts.load(`700 40px Heebo`, 'אבג'),
    ]);
    await document.fonts.ready;
  } catch { /* fall back to system fonts */ }
}

function gradientAt(index: number): ShareGradient {
  return SHARE_GRADIENTS[((index % SHARE_GRADIENTS.length) + SHARE_GRADIENTS.length) % SHARE_GRADIENTS.length];
}

/** The night background: the app's dark ground, lilac light from the top corner and amber from the bottom one. */
function paintNight(ctx: CanvasRenderingContext2D, size: ShareSize) {
  const { width, height } = size;
  ctx.fillStyle = '#14111b';
  ctx.fillRect(0, 0, width, height);
  const lilac = ctx.createRadialGradient(width * 0.95, 0, 0, width * 0.95, 0, height * 0.75);
  lilac.addColorStop(0, 'rgba(185,148,245,0.42)'); lilac.addColorStop(1, 'rgba(185,148,245,0)');
  ctx.fillStyle = lilac; ctx.fillRect(0, 0, width, height);
  const amber = ctx.createRadialGradient(0, height, 0, 0, height, height * 0.6);
  amber.addColorStop(0, 'rgba(242,201,138,0.26)'); amber.addColorStop(1, 'rgba(242,201,138,0)');
  ctx.fillStyle = amber; ctx.fillRect(0, 0, width, height);
}

export function drawBackground(ctx: CanvasRenderingContext2D, size: ShareSize, bg: ShareBackground) {
  const { width, height } = size;
  if (bg.kind === 'transparent') return;
  if (bg.kind === 'night') { paintNight(ctx, size); return; }
  if (bg.kind === 'photo') {
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, width, height);
    const r = coverRect(bg.image.width, bg.image.height, width, height, bg.framing ?? DEFAULT_FRAMING);
    ctx.drawImage(bg.image, r.x, r.y, r.w, r.h);
    // Legibility scrims, top and bottom.
    const top = ctx.createLinearGradient(0, 0, 0, height * 0.35);
    top.addColorStop(0, 'rgba(0,0,0,0.55)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, width, height * 0.35);
    const bottom = ctx.createLinearGradient(0, height * 0.5, 0, height);
    bottom.addColorStop(0, 'rgba(0,0,0,0)'); bottom.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = bottom; ctx.fillRect(0, height * 0.5, width, height * 0.5);
    return;
  }
  const g = gradientAt(bg.index);
  paintGradient(ctx, size, g);
  if (bg.kind === 'structure') drawStructureChart(ctx, size, bg.bars, g.glow);
}

function paintGradient(ctx: CanvasRenderingContext2D, size: ShareSize, g: ShareGradient) {
  const { width, height } = size;
  const rad = (g.angle * Math.PI) / 180;
  const dx = Math.sin(rad); const dy = -Math.cos(rad);
  const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  const cx = width / 2; const cy = height / 2;
  const lin = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
  lin.addColorStop(0, g.stops[0]); lin.addColorStop(0.55, g.stops[1]); lin.addColorStop(1, g.stops[2]);
  ctx.fillStyle = lin; ctx.fillRect(0, 0, width, height);
  // Soft light bloom + a faint diagonal texture.
  const bloom = ctx.createRadialGradient(width * 0.8, height * 0.12, 0, width * 0.8, height * 0.12, width * 0.9);
  bloom.addColorStop(0, `${g.glow}55`); bloom.addColorStop(1, `${g.glow}00`);
  ctx.fillStyle = bloom; ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = 0.05; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  for (let x = -height; x < width; x += 36) { ctx.beginPath(); ctx.moveTo(x, height); ctx.lineTo(x + height, 0); ctx.stroke(); }
  ctx.restore();
}

/** The main set drawn large and faint behind the stats: bar width = time, bar height = intensity. */
function drawStructureChart(ctx: CanvasRenderingContext2D, size: ShareSize, input: ReadonlyArray<StructureBarInput>, glow: string) {
  const area = { x: 48, w: size.width - 96, h: Math.round(size.height * 0.34), y: Math.round(size.height * (size.height > STORY_MIN_HEIGHT ? 0.2 : 0.17)) };
  const bars = buildStructureBars(input, 1, 0.016);
  if (bars.length === 0) return;
  ctx.save();
  const radius = Math.min(18, (area.w * 0.016));
  for (const bar of bars) {
    const h = Math.max(10, bar.h * area.h);
    const x = area.x + bar.x * area.w;
    const w = Math.max(3, bar.w * area.w);
    const y = area.y + area.h - h;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    const alpha = bar.kind === 'work' ? 0.42 : bar.kind === 'recovery' ? 0.2 : 0.26;
    grad.addColorStop(0, bar.kind === 'work' ? `${glow}` : '#ffffff');
    grad.addColorStop(1, 'rgba(255,255,255,0.05)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(radius, w / 2)); ctx.fill();
  }
  ctx.globalAlpha = 0.25; ctx.fillStyle = '#fff';
  ctx.fillRect(area.x, area.y + area.h + 10, area.w, 2);
  ctx.restore();
}

interface TextOpts { size: number; weight: number; align: CanvasTextAlign; dir?: 'ltr' | 'rtl'; alpha?: number; spacing?: number; maxWidth?: number }

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: TextOpts & { color?: string }) {
  ctx.save();
  ctx.font = font(o.weight, o.size);
  ctx.textAlign = o.align;
  ctx.textBaseline = 'alphabetic';
  ctx.direction = o.dir ?? 'ltr';
  ctx.fillStyle = o.color ?? '#fff';
  ctx.globalAlpha = o.alpha ?? 1;
  try { (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${o.spacing ?? 0}px`; } catch { /* unsupported */ }
  const natural = ctx.measureText(value).width;
  if (o.maxWidth && natural > o.maxWidth) ctx.font = font(o.weight, Math.floor(o.size * (o.maxWidth / natural)));
  ctx.fillText(value, x, y);
  ctx.restore();
}

export function measure(ctx: CanvasRenderingContext2D, value: string, weight: number, px: number) {
  ctx.save(); ctx.font = font(weight, px); const w = ctx.measureText(value).width; ctx.restore(); return w;
}

function labelOf(data: ShareCardData, id: ShareStat['id']) { return data.labels[id]; }
function unitOf(data: ShareCardData, s: ShareStat) {
  switch (s.unit) { case 'km': return data.labels.km; case '/km': return data.labels.perKm; case 'bpm': return data.labels.bpm; case 'm': return data.labels.meters; default: return ''; }
}

function hasTrace(data: ShareCardData) { return data.routeSamples.length >= 2 || data.series.length >= 2; }

/** `fade` (0..1) dims every pass, for a map laid behind the text of a summary image. */
export function drawTrace(ctx: CanvasRenderingContext2D, data: ShareCardData, x: number, y: number, w: number, h: number, glow: string, strong: boolean, fade = 1): boolean {
  const gps = data.routeSamples.length >= 2;
  const pts: XY[] = gps ? projectRoute(data.routeSamples, w, h, 24) : projectSeries(data.series, w, h, 24);
  if (pts.length < 2) return false;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))); };
  if (!gps) {
    const area = ctx.createLinearGradient(0, 0, 0, h);
    area.addColorStop(0, 'rgba(255,255,255,0.28)'); area.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = fade; path(); ctx.lineTo(pts[pts.length - 1].x, h); ctx.lineTo(pts[0].x, h); ctx.closePath(); ctx.fillStyle = area; ctx.fill();
  }
  // Glow pass, optional dark under-stroke (sticker legibility on unknown backgrounds), then the crisp line.
  ctx.shadowColor = glow; ctx.shadowBlur = 36; ctx.strokeStyle = glow; ctx.globalAlpha = 0.55 * fade; ctx.lineWidth = gps ? 16 : 10; path(); ctx.stroke();
  ctx.shadowBlur = 0;
  if (strong) { ctx.globalAlpha = 0.5 * fade; ctx.strokeStyle = '#000'; ctx.lineWidth = gps ? 14 : 9; path(); ctx.stroke(); }
  ctx.globalAlpha = fade; ctx.strokeStyle = '#fff'; ctx.lineWidth = gps ? 9 : 6; path(); ctx.stroke();
  if (gps) {
    const dot = (p: XY, fill: string) => { ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.stroke(); };
    dot(pts[0], '#3ddc84'); dot(pts[pts.length - 1], '#ff5a5f');
  }
  ctx.restore();
  return true;
}

function drawHeader(ctx: CanvasRenderingContext2D, data: ShareCardData, top: number, pad: number, align: 'center' | 'right') {
  const x = align === 'center' ? W / 2 : W - pad;
  const a: CanvasTextAlign = align === 'center' ? 'center' : 'right';
  if (data.title) text(ctx, data.title, x, top + 44, { size: 44, weight: 700, align: a, dir: 'rtl', maxWidth: W - pad * 2 });
  if (data.dateText) text(ctx, data.dateText, x, top + 92, { size: 32, weight: 500, align: a, dir: 'rtl', alpha: 0.82, maxWidth: W - pad * 2 });
}

function drawBadge(ctx: CanvasRenderingContext2D, data: ShareCardData, cx: number, y: number) {
  if (!data.badge) return;
  const hgt = 60;
  const w = measure(ctx, data.badge, 600, 30) + 56;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, hgt, hgt / 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  text(ctx, data.badge, cx, y + 41, { size: 30, weight: 600, align: 'center', dir: 'rtl' });
}

/** Club logo + name (or just the athlete's name) centred at the bottom edge. */
export function drawBrand(ctx: CanvasRenderingContext2D, data: ShareCardData, size: ShareSize, pad: number, color = '#fff') {
  const { name, logo } = data.brand;
  const baseline = size.height - pad + 16;
  const logoH = 56; const gap = 16; const nameSize = 28;
  const logoW = logo && logo.height > 0 ? Math.min(logoH * (logo.width / logo.height), 160) : 0;
  const nameW = name ? measure(ctx, name, 600, nameSize) : 0;
  const total = logoW + (logoW && nameW ? gap : 0) + nameW;
  if (total <= 0) return;
  const scale = total > W - pad * 2 ? (W - pad * 2) / total : 1;
  let x = (W - total * scale) / 2;
  if (logo && logoW > 0) {
    ctx.save();
    ctx.globalAlpha = 0.95;
    try { ctx.drawImage(logo, x, baseline - logoH + 14, logoW * scale, logoH * scale); } catch { /* an undecodable logo is skipped */ }
    ctx.restore();
    x += (logoW + gap) * scale;
  }
  if (name) text(ctx, name, x, baseline, { size: nameSize, weight: 600, align: 'left', dir: 'rtl', alpha: 0.78, maxWidth: (W - pad * 2) * 0.8, color });
}

/**
 * The brand of a summary image (owner 2026-12-14): the club's logo, or the club seal when it has none, with the
 * name beside it, as one group centred on the image with its top at `top`. `mark` is the logo's height; the name
 * follows it. `halo` adds the wide dark glow a transparent image needs over a bright photo.
 */
export function drawBrandLockup(ctx: CanvasRenderingContext2D, brand: ShareBrand, top: number, mark: number, color = '#fff', halo = false) {
  const { name, logo } = brand;
  const nameSize = Math.max(30, Math.round(mark * 0.42));
  const gap = Math.round(mark * 0.18);
  const markW = logo && logo.height > 0 ? Math.min(mark * (logo.width / logo.height), mark * 2.6) : mark;
  const nameW = name ? measure(ctx, name, 700, nameSize) : 0;
  const total = markW + (nameW ? gap + nameW : 0);
  const room = W - 128;
  const scale = total > room ? room / total : 1;
  const x = (W - total * scale) / 2;
  const h = mark * scale;
  const paint = () => {
    if (logo && logo.height > 0) {
      try { ctx.drawImage(logo, x, top, markW * scale, h); } catch { /* an undecodable logo is skipped */ }
    } else drawSeal(ctx, x, top, h, color);
    if (name) text(ctx, name, x + (markW + gap) * scale, top + h / 2 + nameSize * scale * 0.36, { size: Math.round(nameSize * scale), weight: 700, align: 'left', dir: 'rtl', alpha: 0.97, color });
  };
  if (halo) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 0; paint(); ctx.restore(); }
  paint();
}

function statBlock(ctx: CanvasRenderingContext2D, data: ShareCardData, s: ShareStat, cx: number, y: number, o: { value: number; align?: CanvasTextAlign; labelSize?: number }) {
  const align = o.align ?? 'center';
  text(ctx, labelOf(data, s.id), cx, y, { size: o.labelSize ?? 30, weight: 600, align, dir: 'rtl', alpha: 0.78, spacing: 1 });
  const u = unitOf(data, s);
  const baseline = y + o.value * 0.98;
  if (!u) { text(ctx, s.value, cx, baseline, { size: o.value, weight: 700, align, dir: 'ltr' }); return; }
  // Value + unit as one group (centred or flush right); the number stays LTR, the unit follows the UI language.
  const uSize = Math.round(o.value * 0.36);
  const vw = measure(ctx, s.value, 700, o.value); const uw = measure(ctx, u, 600, uSize); const gap = 12;
  const total = vw + gap + uw;
  const start = align === 'center' ? cx - total / 2 : align === 'right' ? cx - total : cx;
  text(ctx, s.value, start, baseline, { size: o.value, weight: 700, align: 'left', dir: 'ltr' });
  text(ctx, u, start + vw + gap, baseline, { size: uSize, weight: 600, align: 'left', dir: 'rtl', alpha: 0.85 });
}

function find(data: ShareCardData, id: ShareStat['id']) { return data.stats.find((s) => s.id === id); }

function templateHero(ctx: CanvasRenderingContext2D, o: ShareRenderOptions, strong: boolean, glow: string) {
  const { size, data } = o; const pad = 72; const story = size.height > STORY_MIN_HEIGHT;
  drawHeader(ctx, data, pad + (story ? 40 : 0), pad, 'center');
  if (hasTrace(data)) drawTrace(ctx, data, pad, story ? 300 : 190, W - pad * 2, story ? 640 : 300, glow, strong);
  const base = story ? 1130 : 640;
  const dist = find(data, 'distance');
  if (dist) statBlock(ctx, data, dist, W / 2, base, { value: story ? 250 : 190 });
  const rest = data.stats.filter((s) => s.id !== 'distance').slice(0, 3);
  const rowY = base + (story ? 360 : 280);
  rest.forEach((s, i) => statBlock(ctx, data, s, (W / (rest.length * 2)) * (2 * i + 1), rowY, { value: story ? 76 : 64, labelSize: 28 }));
  drawBadge(ctx, data, W / 2, rowY + (story ? 170 : 130));
  drawBrand(ctx, data, size, pad);
}

function templateRoute(ctx: CanvasRenderingContext2D, o: ShareRenderOptions, strong: boolean, glow: string) {
  const { size, data } = o; const pad = 72; const H = size.height; const story = H > STORY_MIN_HEIGHT;
  drawHeader(ctx, data, pad + (story ? 40 : 0), pad, 'center');
  const top = story ? 260 : 170; const traceH = H - top - (story ? 560 : 330);
  const drawn = hasTrace(data) && drawTrace(ctx, data, pad, top, W - pad * 2, traceH, glow, strong);
  if (!drawn) { const d = find(data, 'distance'); if (d) statBlock(ctx, data, d, W / 2, top + traceH / 2 - 100, { value: 220 }); }
  const row = data.stats.filter((s) => drawn || s.id !== 'distance').slice(0, 3);
  const y = H - (story ? 440 : 250);
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad, y - 50); ctx.lineTo(W - pad, y - 50); ctx.stroke(); ctx.restore();
  row.forEach((s, i) => statBlock(ctx, data, s, (W / (row.length * 2)) * (2 * i + 1), y, { value: story ? 92 : 80, labelSize: 28 }));
  drawBadge(ctx, data, W / 2, y + (story ? 170 : 150));
  drawBrand(ctx, data, size, pad);
}

function templateStack(ctx: CanvasRenderingContext2D, o: ShareRenderOptions, strong: boolean, glow: string) {
  const { size, data } = o; const pad = 84; const H = size.height; const story = H > STORY_MIN_HEIGHT;
  drawHeader(ctx, data, pad + (story ? 20 : -20), pad, 'right');
  const stats = data.stats.slice(0, story ? 4 : 3);
  const step = story ? 250 : 215;
  const startY = story ? H - 160 - step * stats.length : 300;
  stats.forEach((s, i) => statBlock(ctx, data, s, W - pad, startY + i * step, { value: story ? 150 : 120, align: 'right', labelSize: 32 }));
  if (hasTrace(data)) { const sz = story ? 380 : 300; drawTrace(ctx, data, pad - 20, story ? startY - 20 : startY, sz, sz, glow, strong); }
  drawBadge(ctx, data, pad + 150, story ? startY - 110 : H - 150);
  drawBrand(ctx, data, size, 72);
}

/** Draws the whole card into a 1080-wide design space (caller sets the transform for other pixel ratios). */
export function drawShareCard(ctx: CanvasRenderingContext2D, o: ShareRenderOptions): void {
  const { size } = o;
  ctx.save();
  ctx.clearRect(0, 0, size.width, size.height);
  drawBackground(ctx, size, o.background);
  const strong = o.background.kind === 'transparent';
  const glow = o.background.kind === 'gradient' || o.background.kind === 'structure' ? gradientAt(o.background.index).glow : o.background.kind === 'night' ? '#d9b8ff' : '#ffffff';
  ctx.shadowColor = strong ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.32)';
  ctx.shadowBlur = strong ? 18 : 10;
  ctx.shadowOffsetY = 2;
  const t = ((o.template % SHARE_TEMPLATE_COUNT) + SHARE_TEMPLATE_COUNT) % SHARE_TEMPLATE_COUNT;
  if (t === 0) templateHero(ctx, o, strong, glow); else if (t === 1) templateRoute(ctx, o, strong, glow); else templateStack(ctx, o, strong, glow);
  ctx.restore();
}

/** Renders the card at its full export size and returns a PNG blob (alpha preserved for the sticker). */
export async function renderShareBlob(o: ShareRenderOptions): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = o.size.width; canvas.height = o.size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  drawShareCard(ctx, o);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob-failed'))), 'image/png'));
}

/** Decodes a picked photo honouring EXIF orientation where the browser supports it. */
export async function loadShareImage(file: Blob): Promise<ShareImage> {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions); } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // <img> applies EXIF orientation by default in modern browsers
    // Copy into a canvas (capped) so width/height are the natural size and the blob URL can be revoked.
    const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
