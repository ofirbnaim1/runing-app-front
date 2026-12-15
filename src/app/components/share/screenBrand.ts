// The club's branding on an image captured from the screen (owner 2026-12-15: everything shared from the app
// carries one of the four brandings, the sharer picks). The capture is a stack of the page's own cards, so the
// branding is a band above it, drawn in the same 1080-wide design space as the summary images.
import { BRAND_LILAC, BRAND_NIGHT, drawBrandDisc, drawBrandMark, drawClubName } from './brandMarks.ts';
import { loadShareImage, W, type ShareBrand, type ShareImage } from './shareCardRender.ts';
import type { SummaryBrand } from './summaryCardRender.ts';

/** The band's height in the 1080 design space. */
export const SCREEN_BRAND_BAND: Record<SummaryBrand, number> = { disc: 200, crest: 250, bib: 130, giant: 170 };

export type ScreenBrand = { kind: SummaryBrand; club: ShareBrand };

/** The pixel size of a branded capture: the band above, the capture untouched below. */
export function brandedSize(kind: SummaryBrand, width: number, height: number): { width: number; height: number; band: number } {
  const band = Math.round(SCREEN_BRAND_BAND[kind] * (width / W));
  return { width, height: height + band, band };
}

/** "rgb(r, g, b)" → is it a light ground (dark ink on it)? Unknown colours count as dark, like the app. */
export function isLightGround(color: string): boolean {
  const parts = color.match(/\d+(\.\d+)?/g);
  if (!parts || parts.length < 3) return false;
  const [r, g, b] = parts.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
}

/** Draws the band and the capture under it. `ground` is the capture's own background colour. */
export function drawScreenBrand(ctx: CanvasRenderingContext2D, capture: ShareImage, brand: ScreenBrand, ground: string): void {
  const { kind, club } = brand;
  const size = brandedSize(kind, capture.width, capture.height);
  const k = capture.width / W;
  const band = SCREEN_BRAND_BAND[kind];
  const light = isLightGround(ground);
  const ink = light ? BRAND_NIGHT : '#ffffff';
  ctx.save();
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(capture, 0, size.band, capture.width, capture.height);
  ctx.scale(k, k);
  if (kind === 'disc') {
    drawBrandDisc(ctx, club, 36, 24, 160, -0.14);
  } else if (kind === 'crest') {
    drawBrandDisc(ctx, club, Math.round((W - 140) / 2), 28, 140);
    drawClubName(ctx, club.name, W / 2, 222, { size: 28, weight: 700, gap: 8, color: ink, alpha: 0.86, maxWidth: W - 160 });
  } else if (kind === 'bib') {
    ctx.fillStyle = BRAND_NIGHT;
    ctx.fillRect(0, 0, W, band);
    if (!light) { ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(0, band - 2, W, 2); }
    const mark = 84;
    const markW = drawBrandMark(ctx, club, 44, Math.round((band - mark) / 2), mark, '#ffffff');
    const nameLeft = 44 + markW + 24;
    drawClubName(ctx, club.name, (nameLeft + W - 44) / 2, Math.round(band / 2) + 13, { size: 36, weight: 800, gap: 6, color: '#ffffff', maxWidth: W - 44 - nameLeft });
  } else {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, band); ctx.clip();
    drawBrandMark(ctx, club, -150, -190, 520, light ? '#7048bc' : BRAND_LILAC, 0.4, false);
    ctx.restore();
    drawClubName(ctx, club.name, W / 2 + 90, Math.round(band / 2) + 12, { size: 32, weight: 700, gap: 10, color: ink, alpha: 0.9, maxWidth: W - 420 });
  }
  ctx.restore();
}

/** The capture with the picked branding above it, as a PNG. */
export async function brandScreenBlob(capture: Blob, brand: ScreenBrand): Promise<Blob> {
  const image = await loadShareImage(capture);
  const size = brandedSize(brand.kind, image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  // The capture's own ground: its top-left pixel is the page background the cards were stacked on.
  ctx.drawImage(image, 0, 0);
  const [r, g, b] = ctx.getImageData(1, 1, 1, 1).data;
  ctx.clearRect(0, 0, size.width, size.height);
  drawScreenBrand(ctx, image, brand, `rgb(${r}, ${g}, ${b})`);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the image');
  return blob;
}
