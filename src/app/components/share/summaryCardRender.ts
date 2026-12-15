// Canvas drawing of the summary images (owner 2026-12-11): the run summary, the main part, and the carousel pages
// (summary, then the main part with every rep). Everything is drawn in a 1080-wide design space, right to left.
import type { ShareSize } from './shareCardModel.ts';
import { drawBackground, drawTrace, measure, STORY_MIN_HEIGHT, text, W, type ShareBackground, type ShareBrand, type ShareCardData } from './shareCardRender.ts';
import { BRAND_LILAC, BRAND_NIGHT, BRAND_PAPER, drawBrandDisc, drawBrandMark, drawClubName } from './brandMarks.ts';
import { foldedStructureLabel, structureParts, type MainRep, type MainSet, type RepTone, type StripBar, type StripPart, type StripTone } from './runSummaryModel.ts';

export type SummaryImageKind =
  | { kind: 'summary' }
  | { kind: 'main' }
  | { kind: 'reps'; page: number; pages: number };

export interface SummaryLabels {
  km: string; time: string; pace: string; hr: string;
  warmup: string; cooldown: string; strides: string; mainPart: string; reps: string; avg: string; fastest: string;
  target: string; faster: string; slower: string; inRange: string; length: string;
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

// On a light ground (dark ink, the bib's paper) the milky peach and blue fade out: a deeper pair takes their place.
const PEACH_DEEP = '#cf6a2c';
const BLUE_DEEP = '#3d68c9';
export const toneColor = (tone: RepTone): string => (tone === 'fast' ? (dark ? PEACH_DEEP : PEACH) : tone === 'slow' ? (dark ? BLUE_DEEP : BLUE) : dark ? 'rgba(23,20,30,0.5)' : 'rgba(255,255,255,0.62)');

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
    if (label) tx(ctx, label, right - cw / 2, y + h + Math.round(capSize * 1.8), { size: capSize, weight: 500, align: 'center', dir: titleDir(label), alpha: chapter.part === 'main' ? 0.9 : 0.72, maxWidth: cw });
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

// ---- pages that fill the image: the main part, and every rep ------------------------------------------------

const brandOf = (o: SummaryRenderOptions): SummaryBrand => o.look?.brand ?? DEFAULT_SUMMARY_BRAND;
/** Room under the panel: the giant seal writes the club's name there, the sticker's page keeps its page number there. */
const footRoom = (brand: SummaryBrand) => (brand === 'giant' ? 120 : brand === 'disc' ? 76 : 60);
/** What a branding takes from the top of the panel: a crest's disc and name, a bib's header band. */
const brandHead = (brand: SummaryBrand) => (brand === 'crest' ? 180 : brand === 'bib' ? 120 : 0);
/** The heading's width: the sticker sits in the top corner beside it. */
const headRoom = (brand: SummaryBrand) => W - PAD * 2 - (brand === 'disc' ? 220 : 0);

/**
 * The panel of a page that fills the image, with the branding the sharer picked (owner 2026-12-15: every shared
 * image carries one of the four). `head` draws the page's heading above the panel. Returns where the content starts.
 */
function pageFrame(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, top: number, bottom: number, head: () => void): { top: number; bottom: number } {
  const brand = brandOf(o);
  const club = o.data.brand;
  const x0 = PAD; const x1 = W - PAD; const pw = x1 - x0;
  if (brand === 'giant') drawBrandMark(ctx, club, -250, -230, 760, dark ? '#7048bc' : BRAND_LILAC, 0.3, false);
  head();
  if (brand === 'bib') {
    const band = brandHead(brand);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 12; ctx.fillStyle = BRAND_PAPER;
    ctx.beginPath(); ctx.roundRect(x0, top, pw, bottom - top, 36); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, top, pw, bottom - top, 36); ctx.clip();
    ctx.fillStyle = BRAND_NIGHT; ctx.fillRect(x0, top, pw, band);
    ctx.restore();
    const mark = 84;
    const markW = drawBrandMark(ctx, club, x0 + 34, top + Math.round((band - mark) / 2), mark, '#ffffff');
    const nameLeft = x0 + 34 + markW + 22;
    drawClubName(ctx, club.name, (nameLeft + x1 - 34) / 2, top + Math.round(band / 2) + 13, { size: 36, weight: 800, gap: 6, color: '#ffffff', maxWidth: x1 - 34 - nameLeft });
    ctx.save(); ctx.fillStyle = 'rgba(23,20,30,0.82)';
    for (const [hx, hy] of [[x0 + 34, top + band + 34], [x1 - 34, top + band + 34], [x0 + 34, bottom - 34], [x1 - 34, bottom - 34]]) { ctx.beginPath(); ctx.arc(hx, hy, 12, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // Paper: dark ink and no shadow for everything the page draws on it.
    dark = true; halo = false;
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    return { top: top + band, bottom };
  }
  const panelTop = brand === 'crest' ? top + 70 : top;
  panel(ctx, x0, panelTop, pw, bottom - panelTop, solid);
  if (brand === 'crest') {
    drawBrandDisc(ctx, club, Math.round((W - 150) / 2), panelTop - 75, 150);
    drawClubName(ctx, club.name, W / 2, panelTop + 122, { size: 26, weight: 700, gap: 8, color: ink(), alpha: 0.82, maxWidth: pw - 96 });
    return { top: panelTop + 110, bottom };
  }
  if (brand === 'disc') drawBrandDisc(ctx, club, PAD - 14, 34, 190, -0.14);
  if (brand === 'giant') drawClubName(ctx, club.name, W / 2, o.size.height - 58, { size: 30, weight: 700, gap: 10, color: ink(), alpha: 0.88, maxWidth: W - PAD * 2 });
  return { top: panelTop, bottom };
}

/**
 * The main part as the app's strip (owner 2026-12-15: the bar chart of paces read "very strange"): its chapter of the
 * run's strip, each rep as tall and coloured as its target pace, the set's structure written under it.
 */
function drawMainStrip(ctx: CanvasRenderingContext2D, data: SummaryCardData, x: number, y: number, w: number, h: number, capSize: number) {
  const main = data.main;
  const label = !main ? '' : main.label.length > 34 ? foldedStructureLabel(main.reps.map((rep) => rep.length)) : main.label;
  drawStrip(ctx, data.strip.filter((bar) => bar.part === 'main'), x, y, w, h, { warmup: '', main: label, cooldown: '' }, capSize);
}

/** What the colour of a rep's pace says, centred on `cx`. */
function toneLegend(ctx: CanvasRenderingContext2D, data: SummaryCardData, cx: number, y: number, size: number) {
  const items = [
    { color: toneColor('fast'), label: data.labels.faster, round: true },
    { color: toneColor('slow'), label: data.labels.slower, round: true },
    { color: toneColor('good' as RepTone), label: data.labels.inRange, round: true },
  ];
  const width = items.reduce((sum, item) => sum + size * 0.8 + 12 + measure(ctx, item.label, 500, size) + size * 1.4, 0) - size * 1.4;
  legend(ctx, items, Math.round(cx + width / 2), y, size);
}

function drawGroupTable(ctx: CanvasRenderingContext2D, data: SummaryCardData, main: MainSet, x0: number, x1: number, y: number, rowH: number, k: number) {
  const w = x1 - x0;
  const cols = [x1, x1 - w * 0.42, x1 - w * 0.64, x1 - w * 0.84];
  const heads = [data.labels.reps, data.labels.avg, data.labels.fastest, data.labels.hr];
  const size = Math.min(Math.round(40 * k), Math.round(rowH * 0.36));
  heads.forEach((head, i) => tx(ctx, head, cols[i], y, { size: Math.round(26 * k), weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.18); ctx.fillRect(x0, y + 18, w, 2); ctx.restore();
  main.groups.slice(0, 6).forEach((group, i) => {
    const ry = y + 18 + rowH * (i + 1) - rowH * 0.42;
    tx(ctx, `${group.reps.length}×${group.length}`, cols[0], ry, { size, weight: 800, align: 'right', dir: 'ltr', maxWidth: w * 0.4 });
    tx(ctx, paceText(group.avgPaceSeconds), cols[1], ry, { size, weight: 700, align: 'right', dir: 'ltr' });
    tx(ctx, paceText(group.bestPaceSeconds), cols[2], ry, { size, weight: 700, align: 'right', dir: 'ltr' });
    tx(ctx, group.avgHr != null ? String(group.avgHr) : '—', cols[3], ry, { size, weight: 700, align: 'right', dir: 'ltr' });
    // One dot per rep, in run order from the right.
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)';
    const dot = Math.max(4, Math.round(rowH * 0.075));
    group.reps.forEach((rep, j) => {
      ctx.fillStyle = toneColor(rep.tone);
      ctx.beginPath(); ctx.arc(cols[0] - dot - j * (dot * 2 + 7), ry + Math.round(rowH * 0.25), dot, 0, Math.PI * 2); ctx.fill();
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
  const px = (value: number) => Math.round(value * k);
  const brand = brandOf(o);
  const inner = 52;
  const x0 = PAD; const x1 = W - PAD; const left = x0 + inner; const right = x1 - inner;
  // The panel is as tall as what it holds and sits in the middle of the image, its heading right above it.
  const rows = Math.min(6, main.groups.length);
  const headH = px(190);
  const cap = px(32);
  const fixed = px(130) + px(200) + Math.round(cap * 2.4) + px(96) + 40;
  const pageTop = story ? 150 : 80;
  const room = size.height - footRoom(brand) - pageTop - headH - brandHead(brand) - inner * 2 - fixed;
  const rowH = Math.max(44, Math.min(px(118), Math.floor(room / Math.max(1, rows))));
  const panelH = brandHead(brand) + inner * 2 + fixed + rowH * rows;
  const top = Math.max(pageTop, Math.round((size.height - footRoom(brand) - headH - panelH) / 2)) + headH;
  const frame = pageFrame(ctx, o, solid, top, top + panelH, () => header(ctx, data, x1, top - headH + px(80), headRoom(brand), k));
  let y = frame.top + inner;
  tx(ctx, data.labels.mainPart, right, y + px(40), { size: px(50), weight: 800, align: 'right', dir: 'rtl' });
  tx(ctx, data.mainSub, right, y + px(92), { size: px(30), weight: 500, align: 'right', dir: 'rtl', alpha: 0.72, maxWidth: right - left });
  y += px(130);
  drawMainStrip(ctx, data, left, y, right - left, px(200), cap);
  y += px(200) + Math.round(cap * 2.4);
  toneLegend(ctx, data, (left + right) / 2, y + px(34), px(24));
  y += px(96);
  drawGroupTable(ctx, data, main, left, right, y + 26, rowH, k);
}

// ---- carousel: every rep of the main part on one page ---------------------------------------------------------

function pageNumber(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, page: number, pages: number) {
  // The sticker and the giant seal take the top corner: their page keeps the number at the foot.
  const brand = brandOf(o);
  tx(ctx, `${page}/${pages}`, PAD, brand === 'disc' ? o.size.height - 26 : brand === 'giant' ? o.size.height - 58 : 90, { size: 30, weight: 700, align: 'left', dir: 'ltr', alpha: 0.6 });
}

/** More reps than this go in two columns, so the page still holds them all. */
export const REPS_ONE_COLUMN_MAX = 12;

/**
 * Every rep in one table (owner 2026-12-15: more than eight reps were split over two pages): one column up to
 * twelve reps, two columns beyond, the rows as tall as the room allows.
 */
function drawRepsTable(ctx: CanvasRenderingContext2D, data: SummaryCardData, reps: ReadonlyArray<MainRep>, x0: number, x1: number, top: number, bottom: number) {
  const two = reps.length > REPS_ONE_COLUMN_MAX;
  const perColumn = two ? Math.ceil(reps.length / 2) : reps.length;
  const between = 48;
  const cw = two ? (x1 - x0 - between) / 2 : x1 - x0;
  const headH = 56;
  const rowH = Math.min(96, (bottom - top - headH) / Math.max(1, perColumn));
  const size = Math.max(18, Math.min(42, Math.round(rowH * 0.48)));
  const headSize = Math.max(18, Math.min(28, Math.round(size * 0.8)));
  // Two columns leave out the target: the colour of the pace already says how the rep went against it.
  const shares = two ? [0, 0.17, 0.52, 0.8] : [0, 0.12, 0.4, 0.62, 0.84];
  const heads = two ? ['#', data.labels.length, data.labels.pace, data.labels.hr] : ['#', data.labels.length, data.labels.pace, data.labels.target, data.labels.hr];
  for (let column = 0; column < (two ? 2 : 1); column += 1) {
    const cx1 = x1 - column * (cw + between);
    const cols = shares.map((share) => cx1 - cw * share);
    heads.forEach((head, i) => tx(ctx, head, cols[i], top + 30, { size: headSize, weight: 500, align: 'right', dir: 'rtl', alpha: 0.62 }));
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.18); ctx.fillRect(cx1 - cw, top + headH - 8, cw, 2); ctx.restore();
    reps.slice(column * perColumn, (column + 1) * perColumn).forEach((rep, i) => {
      const ry = top + headH + rowH * (i + 1) - rowH * 0.32;
      const cells = [
        { value: String(column * perColumn + i + 1), weight: 700, alpha: 0.6, color: ink() },
        { value: rep.length, weight: 800, alpha: 1, color: ink() },
        { value: paceText(rep.paceSeconds), weight: 800, alpha: 1, color: rep.tone ? toneColor(rep.tone) : ink() },
        ...(two ? [] : [{ value: rep.targetSeconds != null ? paceText(rep.targetSeconds) : '—', weight: 600, alpha: 0.66, color: ink() }]),
        { value: rep.avgHr != null ? String(Math.round(rep.avgHr)) : '—', weight: 600, alpha: 0.85, color: ink() },
      ];
      cells.forEach((cell, c) => tx(ctx, cell.value, cols[c], ry, { size, weight: cell.weight, align: 'right', dir: 'ltr', alpha: cell.alpha, color: cell.color }));
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.fillStyle = hair(0.08); ctx.fillRect(cx1 - cw, top + headH + rowH * (i + 1), cw, 2); ctx.restore();
    });
  }
}

function drawRepsPage(ctx: CanvasRenderingContext2D, o: SummaryRenderOptions, solid: boolean, page: number, pages: number) {
  const { size, data } = o;
  const main = data.main;
  if (!main) return;
  const brand = brandOf(o);
  const frame = pageFrame(ctx, o, solid, 230, size.height - footRoom(brand), () => {
    pageNumber(ctx, o, page, pages);
    header(ctx, { ...data, title: data.labels.mainPart, subtitle: data.mainSub }, W - PAD, 110, headRoom(brand) - (brand === 'disc' ? 0 : 90), 0.95);
  });
  const x1 = W - PAD - 52; const x0 = PAD + 52;
  const stripH = 130; const cap = 30;
  drawMainStrip(ctx, data, x0, frame.top + 52, x1 - x0, stripH, cap);
  const legendY = frame.bottom - 40;
  drawRepsTable(ctx, data, main.reps, x0, x1, frame.top + 52 + stripH + Math.round(cap * 2.4) + 24, legendY - 56);
  toneLegend(ctx, data, W / 2, legendY, 24);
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
  // Every image carries the branding the sharer picked, as a part of its own layout (owner 2026-12-15).
  if (image.kind === 'summary') drawSummary(ctx, o, solid);
  else if (image.kind === 'main') drawMain(ctx, o, solid);
  else drawRepsPage(ctx, o, solid, image.page, image.pages);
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

/**
 * The carousel: the summary, then one page with the main part and every rep (owner 2026-12-15: the reps are never
 * split over pages, however many there are).
 */
export function carouselImages(main: MainSet | null): SummaryImageKind[] {
  if (!main || main.reps.length < 2) return [{ kind: 'summary' }];
  return [{ kind: 'summary' }, { kind: 'reps', page: 2, pages: 2 }];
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
