// Canvas drawing of the summary images (owner 2026-12-11): the run summary, the main part, and the carousel pages
// (summary, reps chart, reps table). Everything is drawn in a 1080-wide design space, right to left.
import type { ShareSize } from './shareCardModel.ts';
import { drawBackground, drawBrandLockup, drawTrace, measure, STORY_MIN_HEIGHT, text, W, type ShareBackground, type ShareBrand, type ShareCardData } from './shareCardRender.ts';
import { BRAND_LILAC, BRAND_NIGHT, BRAND_PAPER, drawBrandDisc, drawBrandMark, drawClubName } from './brandMarks.ts';
import { structureParts, type MainRep, type MainSet, type RepTone, type StripBar, type StripPart, type StripTone } from './runSummaryModel.ts';

export type SummaryImageKind =
  | { kind: 'summary' }
  | { kind: 'main' }
  | { kind: 'chart'; page: number; pages: number }
  | { kind: 'table'; page: number; pages: number; reps: MainRep[]; firstNumber: number };

export interface SummaryLabels {
  km: string; time: string; pace: string; hr: string;
  warmup: string; cooldown: string; strides: string; mainPart: string; reps: string; avg: string; fastest: string;
  target: string; faster: string; slower: string; inRange: string; heightIsPace: string; length: string;
}

/** The numbers a sharer may pick (owner 2026-12-11: distance, time, avg pace, avg HR, main-part pace), up to four. */
export type SummaryStatKey = 'distance' | 'time' | 'pace' | 'hr' | 'mainPace';
export const SUMMARY_STAT_KEYS: ReadonlyArray<SummaryStatKey> = ['distance', 'time', 'pace', 'hr', 'mainPace'];
export const SUMMARY_STATS_MAX = 4;
export type SummaryStyle = 'card' | 'minimal' | 'row' | 'big';
export const SUMMARY_STYLES: ReadonlyArray<SummaryStyle> = ['card', 'minimal', 'row', 'big'];
/**
 * How the club is branded on the summary (owner 2026-12-15, the sharer picks): a solid sticker in a corner, a crest
 * on the card's top edge, a race bib whose header is the club, or a giant seal cut by the corner.
 */
export type SummaryBrand = 'disc' | 'crest' | 'bib' | 'giant';
export const SUMMARY_BRANDS: ReadonlyArray<SummaryBrand> = ['disc', 'crest', 'bib', 'giant'];
export const DEFAULT_SUMMARY_BRAND: SummaryBrand = 'disc';
export type SummaryLayer = 'map' | 'card' | 'strip' | 'title';
export const SUMMARY_LAYERS: ReadonlyArray<SummaryLayer> = ['map', 'card', 'strip', 'title'];

/** How the sharer laid out the summary image: which layers, which numbers, which style, light or dark text. */
export interface SummaryLook {
  style: SummaryStyle;
  layers: Record<SummaryLayer, boolean>;
  stats: SummaryStatKey[];
  ink: 'light' | 'dark';
  /** The club's branding. Missing = the sticker. */
  brand?: SummaryBrand;
  /**
   * Where the map goes: above the text, or across the whole image behind it with the photo or colour
   * still under the map (owner 2026-12-11). Missing = above.
   */
  mapPlace?: 'top' | 'behind';
  /** A transparent sticker cropped to its content (the caller crops; the drawing leaves out the bottom brand). */
  sticker?: boolean;
}

export const DEFAULT_SUMMARY_LOOK: SummaryLook = {
  style: 'card',
  layers: { map: true, card: true, strip: true, title: true },
  stats: ['distance', 'time', 'pace', 'hr'],
  ink: 'light',
};

export interface SummaryCardData {
  title: string;
  /** "Name · 11/12/2026 · 06:01" */
  subtitle: string;
  distance: string;
  /** Every number the run has, by key; a missing one (no main part, no HR) is null and is never drawn. */
  values: Record<SummaryStatKey, { label: string; value: string } | null>;
  strip: ReadonlyArray<StripBar>;
  main: MainSet | null;
  /** "26 km · 3:34 /km · 13 of 21 in range" */
  mainSub: string;
  trace: Pick<ShareCardData, 'routeSamples' | 'series'>;
  brand: ShareBrand;
  labels: SummaryLabels;
}

export interface SummaryRenderOptions { size: ShareSize; background: ShareBackground; image: SummaryImageKind; data: SummaryCardData; look?: SummaryLook }

const AMBER = '#f2c98a';
const PEACH = '#ffc0a0';
const BLUE = '#a9c4ff';
const PAD = 60;

// The text colour of the image being drawn: white, or dark for a light photo (owner 2026-12-11). Set per drawing.
let dark = false;
const ink = () => (dark ? '#17141e' : '#ffffff');
const hair = (alpha: number) => (dark ? `rgba(23,20,30,${alpha})` : `rgba(255,255,255,${alpha})`);
type TxOpts = Parameters<typeof text>[4];
// A transparent image lands on a photo nobody chose: white text gets a wide dark glow under its shadow, and its
// captions go near-opaque (owner 2026-12-14: the numbers sank into a bright sky). Set per drawing.
let halo = false;
const captionAlpha = () => (halo ? 0.95 : 0.72);
const captionWeight = () => (halo ? 600 : 500);
const tx = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: TxOpts) => {
  if (halo) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 0;
    text(ctx, value, x, y, { color: ink(), ...o });
    ctx.restore();
  }
  text(ctx, value, x, y, { color: ink(), ...o });
};
/** The summary's own sizes in the 1080 design space (owner 2026-12-14: they must read on a story shrunk to 40%). */
export const SUMMARY_TITLE_SIZE = 58;
export const SUMMARY_LEGEND_SIZE = 38;
/** The solid club sticker's width (owner 2026-12-15: "a bigger seal, in a corner"). */
export const SUMMARY_DISC_SIZE = 230;

export const toneColor = (tone: RepTone): string => (tone === 'fast' ? PEACH : tone === 'slow' ? BLUE : dark ? 'rgba(23,20,30,0.5)' : 'rgba(255,255,255,0.62)');

export function paceText(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A Latin title ("FRTK · 5×2K › 8×(1.5K+500m)") is set left to right, or its last bracket jumps to the front. */
const titleDir = (value: string): 'ltr' | 'rtl' => (/[֐-׿]/.test(value) ? 'rtl' : 'ltr');

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, solid: boolean) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.72)' : solid ? 'rgba(20,17,27,0.78)' : 'rgba(255,255,255,0.075)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 44); ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(23,20,30,0.1)' : 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

// The app's StructureStrip colours (glass.css .g-ss-rep[data-tone]); the darker set is for dark ink on a light ground.
export const STRIP_TONE_COLOR: Record<StripTone, string> = { e: '#9fe0bb', m: '#a9cdf7', t: '#f7d184', k: '#f7bc94', i: '#f5a3b1', r: '#e7b8ff', x: '#cbc4d8' };
const STRIP_TONE_DARK: Record<StripTone, string> = { e: '#3f9c6b', m: '#3f7fc4', t: '#c9952a', k: '#cf7a3d', i: '#d0566b', r: '#9a55cf', x: '#77708a' };
const toneFill = (tone: StripTone) => (dark ? STRIP_TONE_DARK[tone] : STRIP_TONE_COLOR[tone]);

/**
 * The run in order, warm-up on the right, drawn like the app's StructureStrip (owner 2026-12-15): the warm-up and
 * the cool-down are thin side chapters, the main part takes the width; each rep is as tall and coloured as its target
 * pace, a rest is a faint low bar, Strides are thin ticks after the warm-up. A caption names each chapter.
 */
function drawStrip(ctx: CanvasRenderingContext2D, strip: ReadonlyArray<StripBar>, x: number, y: number, w: number, h: number, captions: Record<StripPart, string>, capSize: number) {
  const of = (part: StripPart) => strip.filter((bar) => bar.part === part);
  const chapters = (['warmup', 'main', 'cooldown'] as const).map((part) => ({ part, bars: of(part) })).filter((chapter) => chapter.bars.length > 0);
  if (chapters.length === 0) return;
  const chapterGap = 12;
  const room = w - chapterGap * (chapters.length - 1);
  const sides = chapters.filter((chapter) => chapter.part !== 'main').length;
  const hasMain = sides < chapters.length;
  const side = hasMain ? Math.round(room * (sides === 2 ? 0.17 : 0.2)) : room / sides;
  let right = x + w;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  const bar = (bx: number, bw: number, share: number, fill: string, alpha = 1) => {
    const bh = Math.max(5, share * h);
    ctx.globalAlpha = alpha; ctx.fillStyle = fill;
    ctx.beginPath(); ctx.roundRect(bx, y + h - bh, bw, bh, [Math.min(8, bw / 2), Math.min(8, bw / 2), 2, 2]); ctx.fill();
    ctx.globalAlpha = 1;
  };
  for (const chapter of chapters) {
    const cw = chapter.part === 'main' ? room - side * sides : side;
    const cx = right - cw;
    ctx.fillStyle = hair(0.2); ctx.fillRect(cx, y + h, cw, 2);
    const ticks = chapter.bars.filter((one) => one.kind === 'stride').slice(0, 10);
    const flowing = chapter.bars.filter((one) => one.kind !== 'stride');
    const tick = Math.max(4, Math.round(h * 0.055)); const tickGap = 5;
    const ticksW = ticks.length ? ticks.length * (tick + tickGap) + 4 : 0;
    const gap = flowing.length > 30 ? 2 : 5;
    const usable = Math.max(0, cw - ticksW - gap * Math.max(0, flowing.length - 1));
    const total = flowing.reduce((sum, one) => sum + one.weight, 0) || 1;
    let at = cx + cw;
    for (const one of flowing) {
      const bw = Math.max(2, (one.weight / total) * usable);
      if (one.kind === 'easy') bar(at - bw, bw, one.height, dark ? 'rgba(23,20,30,0.22)' : 'rgba(203,196,216,0.30)');
      else if (one.kind === 'recovery') bar(at - bw, bw, one.height, dark ? 'rgba(23,20,30,0.14)' : 'rgba(255,255,255,0.16)');
      else bar(at - bw, bw, one.height, toneFill(one.tone ?? 'x'), dark ? 1 : 0.82);
      at -= bw + gap;
    }
    // Strides: thin ticks after the warm-up's easy bar, as in the app.
    at = cx + ticksW - 2;
    for (const one of ticks) { at -= tick; bar(at, tick, one.height, toneFill('r'), dark ? 1 : 0.82); at -= tickGap; }
    right = cx - chapterGap;
  }
  ctx.restore();
  right = x + w;
  for (const chapter of chapters) {
    const cw = chapter.part === 'main' ? room - side * sides : side;
    const label = captions[chapter.part];
    if (label) tx(ctx, label, right - cw / 2, y + h + Math.round(capSize * 1.8), { size: capSize, weight: 500, align: 'center', dir: 'rtl', alpha: chapter.part === 'main' ? 0.9 : 0.72, maxWidth: cw });
    right -= cw + chapterGap;
  }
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
    tx(ctx, item.label, x, y, { size, weight: 500, align: 'right', dir: 'rtl', alpha: 0.78 });
    x -= measure(ctx, item.label, 500, size) + size * 1.4;
  }
}

/**
 * The summary's title is centred on one axis with the big number, the row and the brand: the workout code is
 * always Latin, so right-aligning it left it hanging off the right edge (owner 2026-12-11). The summary has no
 * date line (owner 2026-12-11). The main-part pages keep their right-aligned heading with its subtitle.
 */
function header(ctx: CanvasRenderingContext2D, data: SummaryCardData, x: number, y: number, maxWidth: number, k: number, align: 'center' | 'right' = 'right', titleSize = 46) {
  if (data.title) tx(ctx, data.title, x, y, { size: Math.round(titleSize * k), weight: 800, align, dir: titleDir(data.title), maxWidth });
  if (data.subtitle) tx(ctx, data.subtitle, x, y + (data.title ? Math.round(54 * k) : 0), { size: Math.round(30 * k), weight: 500, align, dir: titleDir(data.subtitle), alpha: 0.72, maxWidth });
}

function hasTrace(data: SummaryCardData) { return data.trace.routeSamples.length >= 2; }

// ---- summary ---------------------------------------------------------------------------------------------

/** The picked numbers that this run has, always in one order (distance, time, pace, HR, main-part pace). */
export function pickedStats(data: SummaryCardData, look: SummaryLook): Array<{ key: SummaryStatKey; label: string; value: string }> {
  return SUMMARY_STAT_KEYS
    .filter((key) => look.stats.includes(key))
    .flatMap((key) => { const v = data.values[key]; return v ? [{ key, ...v }] : []; })
    .slice(0, SUMMARY_STATS_MAX);
}

/** One font size for every value of a row, so no number is larger than its neighbour and none spills its column. */
function rowSize(ctx: CanvasRenderingContext2D, values: string[], base: number, room: number, weight: number): number {
  const widest = Math.max(1, ...values.map((value) => measure(ctx, value, weight, base)));
  return Math.max(24, Math.floor(Math.min(base, base * (room / widest))));
}

/**
 * Equal columns, each value centred over its label, a hairline between columns: three numbers of different
 * widths ("2:14:53", "3:51", "150") read as one tidy row (owner 2026-12-11: "the numbers should not climb on each other").
 */
function statRow(ctx: CanvasRenderingContext2D, stats: Array<{ label: string; value: string }>, x0: number, x1: number, y: number, k: number): number {
  if (stats.length === 0) return 0;
  const n = stats.length;
  const col = (x1 - x0) / n;
  const base = Math.round((n <= 2 ? 92 : n === 3 ? 76 : 64) * k);
  const valueSize = rowSize(ctx, stats.map((s) => s.value), base, col - 36, 700);
  const labelSize = Math.min(Math.round(28 * k), rowSize(ctx, stats.map((s) => s.label), Math.round(28 * k), col - 36, 500));
  const valueY = y + valueSize * 0.8;
  const labelY = valueY + Math.round(labelSize * 1.6);
  stats.forEach((stat, i) => {
    const cx = x1 - col * i - col / 2;
    tx(ctx, stat.value, cx, valueY, { size: valueSize, weight: 700, align: 'center', dir: 'ltr' });
    tx(ctx, stat.label, cx, labelY, { size: labelSize, weight: captionWeight(), align: 'center', dir: 'rtl', alpha: captionAlpha() });
  });
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = dark ? 'rgba(23,20,30,0.14)' : 'rgba(255,255,255,0.16)';
  for (let i = 1; i < n; i += 1) ctx.fillRect(Math.round(x1 - col * i) - 1, y + 6, 2, labelY - y - 4);
  ctx.restore();
  return labelY - y + Math.round(12 * k);
}

function drawSummary(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, withTrace = true): void {
  const { size, data } = o;
  const look = o.look ?? DEFAULT_SUMMARY_LOOK;
  const L = look.layers;
  const story = size.height > STORY_MIN_HEIGHT;
  const k = story ? 1 : 0.86;
  const px = (value: number) => Math.round(value * k);
  const transparent = Boolean(look.sticker) || o.background.kind === 'transparent';
  const stats = pickedStats(data, look);
  const title = L.title ? data.title : '';
  // A bib carries no structure strip (owner 2026-12-15): the big number and the row are the bib.
  const stripOn = L.strip && look.style !== 'big' && data.strip.length > 0 && look.brand !== 'bib';
  const cardOn = L.card && (Boolean(title) || stats.length > 0 || stripOn);

  // The branding the sharer picked. A crest and a bib are parts of the card, and a giant seal on a transparent
  // image needs the card's plate: with the card off the sticker stands in for them.
  const picked = look.brand ?? DEFAULT_SUMMARY_BRAND;
  const brand: SummaryBrand = cardOn || (picked === 'giant' && !transparent) ? picked : 'disc';
  const bib = brand === 'bib';
  const giantPlate = brand === 'giant' && transparent;
  const plate = brand === 'crest' || bib || giantPlate;
  const boxed = look.style === 'card' || plate;
  const inner = boxed ? 56 : 8;
  const x0 = PAD; const x1 = W - PAD; const pw = x1 - x0;
  const left = x0 + inner; const right = x1 - inner;
  const gap = px(56);

  // What the card holds, top to bottom: the workout name, the big number, the row of numbers, the structure strip.
  // A bib always carries its big number, as a race bib does.
  const titleH = title ? px(SUMMARY_TITLE_SIZE) : 0;
  const heroStat = look.style === 'row' && !bib ? null : stats.find((s) => s.key === 'distance') ?? (look.style === 'big' || bib ? stats[0] ?? null : null);
  const heroBase = px(look.style === 'big' ? 300 : 210);
  const heroSize = heroStat ? rowSize(ctx, [heroStat.value], heroBase, pw - inner * 2 - px(170), 800) : 0;
  const heroH = heroStat ? Math.round(heroSize * 0.74) : 0;
  const rowStats = look.style === 'big' ? [] : heroStat ? stats.filter((s) => s !== heroStat) : stats.map((s) => (s.key === 'distance' ? { ...s, label: data.labels.km } : s));
  const n = rowStats.length;
  const rowValue = px(n <= 2 ? 92 : n === 3 ? 76 : 64);
  const rowH = n ? Math.round(rowValue * 0.8 + 28 * k * 1.6 + 12 * k) : 0;
  const stripH = stripOn ? px(130) : 0;
  const ls = px(SUMMARY_LEGEND_SIZE);
  const legendH = stripOn ? Math.round(ls * 2.25) : 0;
  const contentHeight = (headH: number) => {
    const blocks = [headH, heroH, rowH, stripH ? stripH + legendH : 0].filter((h) => h > 0);
    return blocks.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, blocks.length - 1);
  };

  // The card's own padding: a crest leaves room for the disc on its top edge and the club's name under it, a bib
  // for its header band, a giant seal's plate for the club's name at its foot.
  const disc = px(SUMMARY_DISC_SIZE);
  const bandH = px(150);
  const topPad = brand === 'crest' ? px(216) : bib ? bandH + px(44) : inner;
  const bottomPad = giantPlate ? px(74) + 40 : inner;
  let bottom = size.height - px(brand === 'giant' && !giantPlate ? 150 : 100);
  let headH = titleH;
  let top = cardOn ? bottom - contentHeight(headH) - topPad - bottomPad : bottom;
  const behind = look.mapPlace === 'behind' && cardOn;
  const mapWanted = withTrace && L.map && hasTrace(data);
  const mapGap = brand === 'crest' ? px(98) + 50 : story ? 70 : 50;
  // Behind the text the map spans the whole image, faded so the numbers stay on top of it.
  const mapBottomOf = (cardTop: number) => (behind ? bottom - 20 : cardOn ? cardTop - mapGap : bottom - 40);
  let mapTop = story ? 110 : 70;

  // The sticker: in the image's corner above the map when the map is on top, else on the corner of the numbers.
  const cornerTop = story ? 150 : 90;
  let discAt: 'image' | 'block' | null = null;
  if (brand === 'disc') {
    const underDisc = cornerTop + disc + 10;
    if (!cardOn || (mapWanted && !behind && mapBottomOf(top) - underDisc > 220)) { discAt = 'image'; mapTop = underDisc; }
    else { discAt = 'block'; headH = px(150); top = bottom - contentHeight(headH) - topPad - bottomPad; }
  }
  const mapBottom = mapBottomOf(top);
  const lilac = dark ? '#7048bc' : BRAND_LILAC;
  if (brand === 'giant' && !giantPlate) drawBrandMark(ctx, data.brand, W - px(560), -px(250), px(820), lilac, 0.3, false);
  const traced = mapWanted && mapBottom - mapTop > 220
    && drawTrace(ctx, { ...data.trace } as ShareCardData, PAD, mapTop, W - PAD * 2, mapBottom - mapTop, '#d9b8ff', solid || dark, behind ? 0.32 : 1);
  if (discAt === 'image') drawBrandDisc(ctx, data.brand, W - PAD - disc, cornerTop, disc, 0.14);
  if (brand === 'giant' && !giantPlate) drawClubName(ctx, data.brand.name, W / 2, size.height - px(62), { size: px(30), weight: 700, gap: 10, color: ink(), alpha: 0.88, maxWidth: W - PAD * 2 });
  if (!cardOn) return;
  if (!traced || behind) {
    // No map (turned off, or a treadmill run), or the map behind it: the card sits in the middle, not under an empty sky.
    const height = bottom - top;
    top = Math.round((size.height - height) / 2) - (look.sticker ? 0 : 30);
    bottom = top + height;
  }

  // A plate carries its own ground, so the text on it needs no glow; a bib is paper, with dark ink and no shadow.
  if (plate) {
    halo = false;
    if (bib) { dark = true; ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
    else if (!dark) { ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; }
  }
  if (bib) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12; ctx.fillStyle = BRAND_PAPER;
    ctx.beginPath(); ctx.roundRect(x0, top, pw, bottom - top, 36); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, top, pw, bottom - top, 36); ctx.clip();
    ctx.fillStyle = BRAND_NIGHT; ctx.fillRect(x0, top, pw, bandH);
    ctx.restore();
    const mark = px(108);
    const markW = drawBrandMark(ctx, data.brand, x0 + 34, top + Math.round((bandH - mark) / 2), mark, '#ffffff');
    const nameLeft = x0 + 34 + markW + 22;
    drawClubName(ctx, data.brand.name, (nameLeft + x1 - 34) / 2, top + Math.round(bandH / 2) + px(15), { size: px(42), weight: 800, gap: 7, color: '#ffffff', maxWidth: x1 - 34 - nameLeft });
    // The four pin holes of a race bib.
    ctx.save(); ctx.fillStyle = 'rgba(23,20,30,0.82)';
    for (const [hx, hy] of [[x0 + 38, top + bandH + 38], [x1 - 38, top + bandH + 38], [x0 + 38, bottom - 38], [x1 - 38, bottom - 38]]) { ctx.beginPath(); ctx.arc(hx, hy, 13, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  } else if (giantPlate) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.beginPath(); ctx.roundRect(x0, top, pw, bottom - top, 44);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.72)' : 'rgba(18,15,24,0.66)'; ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(23,20,30,0.1)' : 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.clip();
    drawBrandMark(ctx, data.brand, x0 - px(210), top - px(250), px(640), lilac, 0.3, false);
    ctx.restore();
    drawClubName(ctx, data.brand.name, W / 2, bottom - 54, { size: px(28), weight: 700, gap: 9, color: ink(), alpha: 0.85, maxWidth: pw - 96 });
  } else if (boxed) {
    // Minimal, row and big draw no box: the shadow the caller sets keeps the text legible on any ground.
    panel(ctx, x0, top, pw, bottom - top, solid);
  }
  if (brand === 'crest') {
    const crest = px(196);
    drawBrandDisc(ctx, data.brand, Math.round((W - crest) / 2), top - Math.round(crest / 2), crest);
    drawClubName(ctx, data.brand.name, W / 2, top + px(166), { size: px(28), weight: 700, gap: 9, color: ink(), alpha: 0.82, maxWidth: pw - 96 });
  }

  let y = top + topPad;
  if (discAt === 'block') {
    // The sticker on the corner of the numbers; the workout name is centred in what is left of that band.
    const dx = boxed ? x0 - 18 : left - 14;
    drawBrandDisc(ctx, data.brand, dx, y - px(boxed ? 116 : 78), disc, -0.14);
    const nameLeft = dx + disc + 20;
    if (title) header(ctx, { ...data, title, subtitle: '' }, (nameLeft + right) / 2, y + px(96), right - nameLeft, k, 'center', SUMMARY_TITLE_SIZE);
    y += headH + gap;
  } else if (headH) {
    header(ctx, { ...data, title, subtitle: '' }, (left + right) / 2, y + Math.round(SUMMARY_TITLE_SIZE * 0.87 * k), pw - inner * 2 - (bib ? 60 : 0), k, 'center', SUMMARY_TITLE_SIZE);
    y += headH + gap;
  }
  if (heroStat) {
    // The number and its unit are one group, centred: in "big" the number was pinned right while the brand sat in the middle.
    const unit = heroStat.key === 'distance' ? data.labels.km : heroStat.label;
    const unitSize = Math.round(Math.min(54, heroSize * 0.26) * k);
    const unitGap = Math.round(18 * k);
    const numW = measure(ctx, heroStat.value, 800, heroSize);
    const groupW = numW + unitGap + measure(ctx, unit, 600, unitSize);
    const numRight = Math.round((left + right) / 2 + groupW / 2);
    tx(ctx, heroStat.value, numRight, y + heroH, { size: heroSize, weight: 800, align: 'right', dir: 'ltr' });
    tx(ctx, unit, numRight - numW - unitGap, y + heroH, { size: unitSize, weight: 600, align: 'right', dir: 'rtl', alpha: 0.75 });
    y += heroH + gap;
  }
  if (n) {
    if (look.style === 'row' || bib) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = dark ? 'rgba(23,20,30,0.25)' : 'rgba(255,255,255,0.35)'; ctx.fillRect(left, y - Math.round(gap / 2), right - left, 2); ctx.restore();
    }
    statRow(ctx, rowStats, left, right, y, k);
    y += rowH + gap;
  }
  if (stripOn) {
    // A caption under each chapter, as in the app's strip, instead of a colour legend.
    const onlyStrides = data.strip.some((bar) => bar.kind === 'stride') && !data.strip.some((bar) => bar.part === 'warmup' && bar.kind === 'easy');
    drawStrip(ctx, data.strip, left, y, right - left, stripH, {
      warmup: onlyStrides ? data.labels.strides : data.labels.warmup,
      main: data.main ? `${data.labels.mainPart} · ${data.main.distanceKm.toFixed(1).replace(/\.0$/, '')} ${data.labels.km}` : data.labels.mainPart,
      cooldown: data.labels.cooldown,
    }, ls);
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
      ctx.fillStyle = ink();
      ctx.fillRect(bx - 3, y + h - share(rep.targetSeconds) * h - 2, bw + 6, 4);
    }
    if (rep.tone) {
      ctx.fillStyle = toneColor(rep.tone);
      ctx.beginPath(); ctx.arc(bx + bw / 2, y + h - bh - Math.max(10, bw * 0.35), Math.max(5, Math.min(11, bw * 0.28)), 0, Math.PI * 2); ctx.fill();
    }
  });
  // Brackets under the chart: one per unit of the structure ("5×2K", "8×(1.5K+500m)").
  const parts = structureParts(reps.map((rep) => rep.length));
  ctx.strokeStyle = hair(0.4); ctx.lineWidth = 2;
  for (const part of parts) {
    const r = xOf(part.start) + bw; const l = xOf(part.start + part.count - 1);
    ctx.beginPath(); ctx.moveTo(l, y + h + 16); ctx.lineTo(r, y + h + 16); ctx.stroke();
  }
  ctx.restore();
  for (const part of parts) {
    const r = xOf(part.start) + bw; const l = xOf(part.start + part.count - 1);
    tx(ctx, part.label, (l + r) / 2, y + h + 16 + labelSize * 1.35, { size: labelSize, weight: 700, align: 'center', dir: 'ltr', alpha: 0.8, maxWidth: Math.max(40, r - l) });
  }
}

function chartLegend(ctx: CanvasRenderingContext2D, data: SummaryCardData, right: number, y: number, size: number) {
  legend(ctx, [
    { color: AMBER, label: data.labels.heightIsPace },
    { color: ink(), label: data.labels.target },
    { color: PEACH, label: data.labels.faster, round: true },
    { color: BLUE, label: data.labels.slower, round: true },
    { color: toneColor('good' as RepTone), label: data.labels.inRange, round: true },
  ], right, y, size);
}

function drawGroupTable(ctx: CanvasRenderingContext2D, data: SummaryCardData, main: MainSet, x0: number, x1: number, y: number, rowH: number, k: number) {
  const w = x1 - x0;
  const cols = [x1, x1 - w * 0.42, x1 - w * 0.64, x1 - w * 0.84];
  const heads = [data.labels.reps, data.labels.avg, data.labels.fastest, data.labels.hr];
  heads.forEach((head, i) => tx(ctx, head, cols[i], y, { size: Math.round(26 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.18); ctx.fillRect(x0, y + 18, w, 2); ctx.restore();
  main.groups.slice(0, 6).forEach((group, i) => {
    const ry = y + 18 + rowH * (i + 1) - rowH * 0.42;
    tx(ctx, `${group.reps.length}×${group.length}`, cols[0], ry, { size: Math.round(40 * k), weight: 800, align: 'right', dir: 'ltr', maxWidth: w * 0.4 });
    tx(ctx, paceText(group.avgPaceSeconds), cols[1], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    tx(ctx, paceText(group.bestPaceSeconds), cols[2], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    tx(ctx, group.avgHr != null ? String(group.avgHr) : '—', cols[3], ry, { size: Math.round(40 * k), weight: 700, align: 'right', dir: 'ltr' });
    // One dot per rep, in run order from the right.
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)';
    const dot = Math.round(9 * k);
    group.reps.forEach((rep, j) => {
      ctx.fillStyle = toneColor(rep.tone);
      ctx.beginPath(); ctx.arc(cols[0] - dot - j * (dot * 2 + 7), ry + Math.round(30 * k), dot, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = hair(0.08); ctx.fillRect(x0, y + 18 + rowH * (i + 1), w, 2);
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
  tx(ctx, data.labels.mainPart, right, top + inner + Math.round(40 * k), { size: Math.round(50 * k), weight: 800, align: 'right', dir: 'rtl' });
  tx(ctx, data.mainSub, right, top + inner + Math.round(92 * k), { size: Math.round(30 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.72, maxWidth: x1 - x0 - inner * 2 });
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
  tx(ctx, `${page}/${pages}`, PAD, 90, { size: 30, weight: 700, align: 'left', dir: 'ltr', alpha: 0.6 });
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
  heads.forEach((head, i) => tx(ctx, head, cols[i], headY, { size: 28, weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.18); ctx.fillRect(x0, headY + 22, w, 2); ctx.restore();
  const rowH = Math.min(104, (bottom - headY - 60) / 8);
  image.reps.forEach((rep, i) => {
    const ry = headY + 22 + rowH * (i + 1) - rowH * 0.34;
    tx(ctx, String(image.firstNumber + i), cols[0], ry, { size: 38, weight: 700, align: 'right', dir: 'ltr', alpha: 0.6 });
    tx(ctx, rep.length, cols[1], ry, { size: 40, weight: 800, align: 'right', dir: 'ltr' });
    tx(ctx, paceText(rep.paceSeconds), cols[2], ry, { size: 44, weight: 800, align: 'right', dir: 'ltr', color: rep.tone ? toneColor(rep.tone) : ink() });
    tx(ctx, rep.targetSeconds != null ? paceText(rep.targetSeconds) : '—', cols[3], ry, { size: 38, weight: 600, align: 'right', dir: 'ltr', alpha: 0.66 });
    tx(ctx, rep.avgHr != null ? String(Math.round(rep.avgHr)) : '—', cols[4], ry, { size: 38, weight: 600, align: 'right', dir: 'ltr', alpha: 0.85 });
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.08); ctx.fillRect(x0, headY + 22 + rowH * (i + 1), w, 2); ctx.restore();
  });
}

/** Draws one summary image into a 1080-wide design space (the caller sets the transform for other pixel ratios). */
export function drawSummaryImage(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions): void {
  ctx.save();
  ctx.clearRect(0, 0, o.size.width, o.size.height);
  const sticker = Boolean(o.look?.sticker);
  dark = o.look?.ink === 'dark';
  drawBackground(ctx, o.size, sticker ? { kind: 'transparent' } : o.background);
  const solid = sticker || o.background.kind === 'transparent' || o.background.kind === 'photo';
  // Dark text sits on a light photo: a soft light halo instead of a dark shadow.
  halo = !dark && (sticker || o.background.kind === 'transparent');
  ctx.shadowColor = dark ? 'rgba(255,255,255,0.35)' : halo ? 'rgba(0,0,0,0.75)' : solid ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = halo ? 8 : solid ? 12 : 6;
  ctx.shadowOffsetY = dark ? 0 : 2;
  const image = o.image;
  // The summary carries the branding the sharer picked, as a part of its own layout (owner 2026-12-15). The other
  // pages fill the image, so theirs stays a small mark at the foot.
  if (image.kind === 'summary') drawSummary(ctx, o, solid);
  else {
    if (image.kind === 'main') drawMain(ctx, o, solid);
    else if (image.kind === 'chart') drawChartPage(ctx, o, solid, image.page, image.pages);
    else drawTablePage(ctx, o, solid, image);
    drawBrandLockup(ctx, o.data.brand, o.size.height - 100, 64, ink(), halo);
  }
  ctx.restore();
  dark = false;
  halo = false;
}

/** The box of everything drawn (alpha above a whisper), padded; the whole canvas when nothing was drawn. */
export function contentBox(ctx: CanvasRenderingContext2D, width: number, height: number, pad = 36): { x: number; y: number; w: number; h: number } {
  const { data } = ctx.getImageData(0, 0, width, height);
  let minX = width; let minY = height; let maxX = -1; let maxY = -1;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (data[(y * width + x) * 4 + 3] > 12) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: width, h: height };
  const x = Math.max(0, minX - pad); const y = Math.max(0, minY - pad);
  return { x, y, w: Math.min(width, maxX + pad) - x, h: Math.min(height, maxY + pad) - y };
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
  let out = canvas;
  if (o.look?.sticker) {
    // A sticker is only its content on a transparent ground, to be placed over a photo in the story.
    const box = contentBox(ctx, canvas.width, canvas.height);
    out = document.createElement('canvas');
    out.width = box.w; out.height = box.h;
    out.getContext('2d')?.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  }
  return new Promise<Blob>((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob-failed'))), 'image/png'));
}
