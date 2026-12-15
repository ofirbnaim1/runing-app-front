// The image of "cards from the screen" (athlete share). Owner 2026-12-15: every share carries one of the four club
// brandings, and the plain stack of cards on the page colour "did not look good enough". The cards are laid on the
// night background of the other share images, rounded and lifted, under the run's title in the same type, with the
// branding the sharer picked. The coach's attachment of the athlete's page stays the plain stack (screenCardsCapture).
import { BRAND_LILAC, BRAND_NIGHT, BRAND_PAPER, drawBrandDisc, drawBrandMark, drawClubName } from './brandMarks.ts';
import type { ShareSize } from './shareCardModel.ts';
import { drawBackground, text, W, type ShareBrand, type ShareImage } from './shareCardRender.ts';
import type { SummaryBrand } from './summaryCardRender.ts';

export type ScreenBrand = { kind: SummaryBrand; club: ShareBrand };
export type ScreenCard = { image: ShareImage; radius: number };

const PAD = 60;
const GAP = 32;
/** Never shorter than a 4:5 post; a short stack sits in the middle of it. */
export const SCREEN_MIN_HEIGHT = 1350;
/** Browsers refuse canvases much taller than this. */
export const SCREEN_MAX_HEIGHT = 16000;
const TITLE = 58;
const HEAD = 140;

/** What each branding takes above the title, and below the cards. */
const BRAND_TOP: Record<SummaryBrand, number> = { disc: 80, crest: 300, bib: 200, giant: 80 };
const BRAND_FOOT: Record<SummaryBrand, number> = { disc: 80, crest: 80, bib: 80, giant: 150 };
/** The title's width: the sticker and the giant seal sit in the top corner beside it. */
const TITLE_ROOM: Record<SummaryBrand, number> = { disc: W - PAD * 2 - 210, crest: W - PAD * 2, bib: W - PAD * 2, giant: W - PAD * 2 - 240 };

export type ScreenLayout = {
  height: number;
  /** Where the title block starts (the crest's disc rides with it). */
  top: number;
  items: Array<{ x: number; y: number; width: number; height: number }>;
};

/** Every card at the same width across the image, stacked under the title; the whole block centred in a short image. */
export function screenLayout(kind: SummaryBrand, sizes: ReadonlyArray<{ width: number; height: number }>): ScreenLayout {
  const inner = W - PAD * 2;
  const top = BRAND_TOP[kind];
  const foot = BRAND_FOOT[kind];
  const fixed = top + HEAD + foot + GAP * Math.max(0, sizes.length - 1);
  const natural = sizes.reduce((sum, size) => sum + size.height * (inner / Math.max(1, size.width)), 0);
  // A very tall stack (the whole page) shrinks to the tallest canvas a browser draws.
  const shrink = Math.min(1, (SCREEN_MAX_HEIGHT - fixed) / Math.max(1, natural));
  const height = Math.max(SCREEN_MIN_HEIGHT, Math.round(fixed + natural * shrink));
  const shift = Math.round((height - fixed - natural * shrink) / 2);
  let y = top + HEAD + shift;
  const items = sizes.map((size) => {
    const width = Math.round(inner * shrink);
    const h = Math.round(size.height * (inner / Math.max(1, size.width)) * shrink);
    const item = { x: Math.round((W - width) / 2), y, width, height: h };
    y += h + GAP;
    return item;
  });
  return { height, top: top + shift, items };
}

const titleDir = (value: string): 'ltr' | 'rtl' => (/[֐-׿]/.test(value) ? 'rtl' : 'ltr');

/** Draws the whole image: background, branding, title and date, the cards. */
export function drawScreenShare(ctx: CanvasRenderingContext2D, cards: ReadonlyArray<ScreenCard>, o: { title: string; dateText: string; brand: ScreenBrand }): void {
  const { kind, club } = o.brand;
  const layout = screenLayout(kind, cards.map((card) => ({ width: card.image.width, height: card.image.height })));
  const H = layout.height;
  ctx.save();
  drawBackground(ctx, { id: 'story', width: W, height: H } as ShareSize, { kind: 'night' });
  if (kind === 'giant') {
    drawBrandMark(ctx, club, -220, -220, 700, BRAND_LILAC, 0.3, false);
    drawClubName(ctx, club.name, W / 2, H - 62, { size: 30, weight: 700, gap: 10, color: '#ffffff', alpha: 0.88, maxWidth: W - PAD * 2 });
  } else if (kind === 'disc') {
    drawBrandDisc(ctx, club, PAD - 20, Math.max(40, layout.top - 40), 180, -0.14);
  } else if (kind === 'bib') {
    // The race bib's paper band: the club in dark ink, a pin hole at each end.
    const band = 140;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillStyle = BRAND_PAPER; ctx.fillRect(0, 0, W, band);
    ctx.restore();
    const mark = 88;
    const markW = drawBrandMark(ctx, club, PAD + 30, Math.round((band - mark) / 2), mark, BRAND_NIGHT);
    const nameLeft = PAD + 30 + markW + 24;
    drawClubName(ctx, club.name, (nameLeft + W - PAD - 30) / 2, Math.round(band / 2) + 13, { size: 38, weight: 800, gap: 6, color: BRAND_NIGHT, maxWidth: W - PAD - 30 - nameLeft });
    ctx.save(); ctx.fillStyle = 'rgba(23,20,30,0.8)';
    for (const hx of [PAD - 22, W - PAD + 22]) { ctx.beginPath(); ctx.arc(hx, band / 2, 11, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  } else {
    const disc = 160;
    drawBrandDisc(ctx, club, Math.round((W - disc) / 2), layout.top - 260, disc);
    drawClubName(ctx, club.name, W / 2, layout.top - 52, { size: 28, weight: 700, gap: 9, color: '#ffffff', alpha: 0.86, maxWidth: W - PAD * 2 });
  }
  // The title and date, right-aligned like the other share images, with a soft shadow for the night ground.
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
  if (o.title) text(ctx, o.title, W - PAD, layout.top + TITLE, { size: TITLE, weight: 800, align: 'right', dir: titleDir(o.title), maxWidth: TITLE_ROOM[kind] });
  if (o.dateText) text(ctx, o.dateText, W - PAD, layout.top + TITLE + 52, { size: 30, weight: 500, align: 'right', dir: titleDir(o.dateText), alpha: 0.72, maxWidth: TITLE_ROOM[kind] });
  // Each card rounded, on a soft shadow, with a hairline edge.
  cards.forEach((card, index) => {
    const item = layout.items[index];
    const radius = Math.min(48, Math.max(20, card.radius * (item.width / card.image.width)));
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#14111b';
    ctx.beginPath(); ctx.roundRect(item.x, item.y, item.width, item.height, radius); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(item.x, item.y, item.width, item.height, radius); ctx.clip();
    ctx.drawImage(card.image, item.x, item.y, item.width, item.height);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(item.x + 1, item.y + 1, item.width - 2, item.height - 2, radius); ctx.stroke();
    ctx.restore();
  });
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
