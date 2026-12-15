// The image of "cards from the screen" (athlete share). Owner 2026-12-15: the four summary brandings "do not suit
// the cards from the screen"; of the new directions he kept three for the athletes to pick from: the app sheet (A),
// the lilac tab, a little bigger (C), and the signed foot (D). The cards lie on the night background of the other
// share images under the run's title. The coach's attachment of the athlete's page stays the plain stack
// (screenCardsCapture).
import { BRAND_LILAC, BRAND_NIGHT, drawBrandDisc, drawBrandMark, drawClubName } from './brandMarks.ts';
import type { ShareSize } from './shareCardModel.ts';
import { drawBackground, text, W, type ShareBrand, type ShareImage } from './shareCardRender.ts';

export type ScreenBrandKind = 'sheet' | 'tab' | 'signature';
export const SCREEN_BRANDS: ReadonlyArray<ScreenBrandKind> = ['sheet', 'tab', 'signature'];
export const DEFAULT_SCREEN_BRAND: ScreenBrandKind = 'tab';

export type ScreenBrand = { kind: ScreenBrandKind; club: ShareBrand };
export type ScreenCard = { image: ShareImage; radius: number };

/** Never shorter than a 4:5 post; a short stack sits in the middle of it. */
export const SCREEN_MIN_HEIGHT = 1350;
/** Browsers refuse canvases much taller than this. */
export const SCREEN_MAX_HEIGHT = 16000;

/** The sheet's margin from the image edge, and the cards' inset inside it. */
const SHEET_PAD = 48;
const SHEET_INSET = 24;
const PAD = 60;
/** The tab on the first card: taller and wider than in the sketch (owner: "a little bigger"). */
export const TAB_HEIGHT = 104;
export const TAB_WIDTH = 600;

type Frame = {
  /** The cards' width before any shrinking. */
  inner: number;
  gap: number;
  /** Room from the block's top to the first card (title, the sheet's bar, the tab). */
  head: number;
  /** Room after the last card (the sheet's bottom edge, the signature). */
  foot: number;
  /** Night ground kept above and below the block, together. */
  outer: number;
};

const FRAME: Record<ScreenBrandKind, Frame> = {
  // The bar (128), the title and its date (to 232), then the first card.
  sheet: { inner: W - (SHEET_PAD + SHEET_INSET) * 2, gap: 24, head: 258, foot: SHEET_INSET, outer: SHEET_PAD * 2 },
  tab: { inner: W - PAD * 2, gap: 28, head: 200 + TAB_HEIGHT, foot: 0, outer: 160 },
  signature: { inner: W - PAD * 2, gap: 28, head: 170, foot: 250, outer: 80 },
};

export type ScreenLayout = {
  height: number;
  /** Where the block starts: the sheet's top edge, or the title. */
  top: number;
  /** Where the block ends: the sheet's bottom edge, or the signature's bottom. */
  bottom: number;
  items: Array<{ x: number; y: number; width: number; height: number }>;
};

/** Every card at the same width, stacked under the title; the whole block centred in a short image. */
export function screenLayout(kind: ScreenBrandKind, sizes: ReadonlyArray<{ width: number; height: number }>): ScreenLayout {
  const f = FRAME[kind];
  const fixed = f.head + f.foot + f.outer + f.gap * Math.max(0, sizes.length - 1);
  const natural = sizes.reduce((sum, size) => sum + size.height * (f.inner / Math.max(1, size.width)), 0);
  // A very tall stack (the whole page) shrinks to the tallest canvas a browser draws.
  const shrink = Math.min(1, (SCREEN_MAX_HEIGHT - fixed) / Math.max(1, natural));
  const height = Math.max(SCREEN_MIN_HEIGHT, Math.round(fixed + natural * shrink));
  const block = fixed - f.outer + natural * shrink;
  const top = Math.round((height - block) / 2);
  let y = top + f.head;
  const width = Math.round(f.inner * shrink);
  const items = sizes.map((size) => {
    const h = Math.round(size.height * (f.inner / Math.max(1, size.width)) * shrink);
    const item = { x: Math.round((W - width) / 2), y, width, height: h };
    y += h + f.gap;
    return item;
  });
  return { height, top, bottom: Math.round(top + block), items };
}

const titleDir = (value: string): 'ltr' | 'rtl' => (/[֐-׿]/.test(value) ? 'rtl' : 'ltr');

function drawTitle(ctx: CanvasRenderingContext2D, o: { title: string; dateText: string }, right: number, y: number, size: number, maxWidth: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
  if (o.title) text(ctx, o.title, right, y, { size, weight: 800, align: 'right', dir: titleDir(o.title), maxWidth });
  if (o.dateText) text(ctx, o.dateText, right, y + Math.round(size * 0.9), { size: Math.round(size * 0.52), weight: 500, align: 'right', dir: titleDir(o.dateText), alpha: 0.72, maxWidth });
  ctx.restore();
}

/** The card's corner as drawn: the screen's own corner, scaled to the image. */
const cardRadius = (card: ScreenCard, item: ScreenLayout['items'][number]) => Math.min(48, Math.max(20, card.radius * (item.width / card.image.width)));

function drawCard(ctx: CanvasRenderingContext2D, card: ScreenCard, item: ScreenLayout['items'][number], lifted: boolean): void {
  const radius = cardRadius(card, item);
  if (lifted) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#14111b';
    ctx.beginPath(); ctx.roundRect(item.x, item.y, item.width, item.height, radius); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.beginPath(); ctx.roundRect(item.x, item.y, item.width, item.height, radius); ctx.clip();
  ctx.drawImage(card.image, item.x, item.y, item.width, item.height);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(item.x + 1, item.y + 1, item.width - 2, item.height - 2, radius); ctx.stroke();
  ctx.restore();
}

/** A · The app sheet: one glass sheet around every card, headed like the app's own top bar. */
function drawSheet(ctx: CanvasRenderingContext2D, cards: ReadonlyArray<ScreenCard>, layout: ScreenLayout, o: { title: string; dateText: string; club: ShareBrand }): void {
  const x = SHEET_PAD; const w = W - SHEET_PAD * 2; const top = layout.top; const h = layout.bottom - layout.top;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 20;
  ctx.fillStyle = 'rgba(28,24,36,0.92)';
  ctx.beginPath(); ctx.roundRect(x, top, w, h, 56); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 1, top + 1, w - 2, h - 2, 56); ctx.stroke();
  ctx.restore();
  // The bar: the seal and the club on the left, like the app's own top bar; the run under it on the right.
  const markLeft = x + 36;
  const markW = drawBrandMark(ctx, o.club, markLeft, top + 34, 64, '#ffffff');
  text(ctx, o.club.name, markLeft + markW + 18, top + 78, { size: 30, weight: 700, align: 'left', dir: titleDir(o.club.name), alpha: 0.92, maxWidth: w - 72 - markW - 18 });
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x + SHEET_INSET, top + 128, w - SHEET_INSET * 2, 2); ctx.restore();
  drawTitle(ctx, o, x + w - 36, top + 186, 44, w - 72);
  cards.forEach((card, index) => drawCard(ctx, card, layout.items[index], false));
}

/** C · The tab: a lilac folder tab on the first card's top edge carries the seal and the club; the run above it. */
function drawTab(ctx: CanvasRenderingContext2D, cards: ReadonlyArray<ScreenCard>, layout: ScreenLayout, o: { title: string; dateText: string; club: ShareBrand }): void {
  const first = layout.items[0];
  const left = first ? first.x : PAD;
  const inner = first ? first.width : W - PAD * 2;
  drawTitle(ctx, o, left + inner, layout.top + 70, 58, inner);
  const ty = layout.top + FRAME.tab.head - TAB_HEIGHT;
  const tw = Math.min(TAB_WIDTH, inner - 40);
  // Rounded top corners only, the slanted end running under the card.
  ctx.save(); ctx.fillStyle = BRAND_LILAC;
  ctx.beginPath();
  ctx.moveTo(left, ty + TAB_HEIGHT + 30); ctx.lineTo(left, ty + 32); ctx.quadraticCurveTo(left, ty, left + 32, ty);
  ctx.lineTo(left + tw - 46, ty); ctx.quadraticCurveTo(left + tw - 16, ty, left + tw - 4, ty + 30); ctx.lineTo(left + tw + 26, ty + TAB_HEIGHT + 30);
  ctx.closePath(); ctx.fill(); ctx.restore();
  const mark = 76;
  const markW = drawBrandMark(ctx, o.club, left + 26, ty + Math.round((TAB_HEIGHT - mark) / 2) - 4, mark, BRAND_NIGHT);
  const nameLeft = left + 26 + markW + 18;
  text(ctx, o.club.name.toUpperCase(), nameLeft, ty + 66, { size: 32, weight: 800, align: 'left', dir: titleDir(o.club.name), color: BRAND_NIGHT, spacing: 3, maxWidth: left + tw - 30 - nameLeft });
  cards.forEach((card, index) => {
    const item = layout.items[index];
    if (index === 0) {
      ctx.save(); ctx.strokeStyle = BRAND_LILAC; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.roundRect(item.x - 3, item.y - 3, item.width + 6, item.height + 6, cardRadius(card, item) + 3); ctx.stroke(); ctx.restore();
    }
    drawCard(ctx, card, item, true);
  });
}

/** D · The signature: the cards and the run as they are, and a quiet signed foot: two lines, the seal, the club. */
function drawSignature(ctx: CanvasRenderingContext2D, cards: ReadonlyArray<ScreenCard>, layout: ScreenLayout, o: { title: string; dateText: string; club: ShareBrand }): void {
  const first = layout.items[0];
  const left = first ? first.x : PAD;
  const inner = first ? first.width : W - PAD * 2;
  drawTitle(ctx, o, left + inner, layout.top + 70, 58, inner);
  cards.forEach((card, index) => drawCard(ctx, card, layout.items[index], true));
  const fy = layout.bottom - FRAME.signature.foot + 12;
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(PAD, fy + 50, 300, 2); ctx.fillRect(W - PAD - 300, fy + 50, 300, 2);
  ctx.restore();
  drawBrandDisc(ctx, o.club, W / 2 - 60, fy - 10, 120);
  drawClubName(ctx, o.club.name, W / 2, fy + 160, { size: 26, weight: 700, gap: 10, color: '#ffffff', alpha: 0.86, maxWidth: W - 200 });
}

const DRAW: Record<ScreenBrandKind, typeof drawSheet> = { sheet: drawSheet, tab: drawTab, signature: drawSignature };

/** Draws the whole image: background, the picked branding, title and date, the cards. */
export function drawScreenShare(ctx: CanvasRenderingContext2D, cards: ReadonlyArray<ScreenCard>, o: { title: string; dateText: string; brand: ScreenBrand }): void {
  const { kind, club } = o.brand;
  const layout = screenLayout(kind, cards.map((card) => ({ width: card.image.width, height: card.image.height })));
  ctx.save();
  drawBackground(ctx, { id: 'story', width: W, height: layout.height } as ShareSize, { kind: 'night' });
  DRAW[kind](ctx, cards, layout, { title: o.title, dateText: o.dateText, club });
  ctx.restore();
}

/** The framed image as a PNG. */
export async function renderScreenShare(cards: ReadonlyArray<ScreenCard>, o: { title: string; dateText: string; brand: ScreenBrand }): Promise<Blob> {
  const layout = screenLayout(o.brand.kind, cards.map((card) => ({ width: card.image.width, height: card.image.height })));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  drawScreenShare(ctx, cards, o);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the image');
  return blob;
}
