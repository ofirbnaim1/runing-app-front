// The club's mark on a shared summary (owner 2026-12-15: four brandings, the sharer picks one). A thin white
// outline seal had no presence on a photo, so every mark here is a solid object or a part of the card itself.
import { drawSeal } from './sealDraw.ts';
import { measure, text, type ShareBrand } from './shareCardRender.ts';

export const BRAND_PAPER = '#f4f0e8';
export const BRAND_NIGHT = '#17141e';
export const BRAND_LILAC = '#c9b0ff';

function noShadow(ctx: CanvasRenderingContext2D) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
const hasLogo = (brand: ShareBrand) => Boolean(brand.logo && brand.logo.height > 0 && brand.logo.width > 0);

/**
 * A solid paper disc with the club's logo, or the club seal when it has none: a sticker with its own ground, so it
 * reads on any photo without a shadow under thin lines. `rot` tilts the mark, not the disc.
 */
export function drawBrandDisc(ctx: CanvasRenderingContext2D, brand: ShareBrand, x: number, y: number, size: number, rot = 0): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.translate(x + size / 2, y + size / 2);
  ctx.shadowColor = 'rgba(0,0,0,0.42)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  ctx.fillStyle = BRAND_PAPER;
  ctx.beginPath(); ctx.arc(0, 0, size / 2, 0, Math.PI * 2); ctx.fill();
  noShadow(ctx);
  ctx.rotate(rot);
  const logo = brand.logo;
  if (logo && hasLogo(brand)) {
    const side = size * 0.64;
    const scale = side / Math.max(logo.width, logo.height);
    try { ctx.drawImage(logo, -(logo.width * scale) / 2, -(logo.height * scale) / 2, logo.width * scale, logo.height * scale); } catch { /* an undecodable logo is skipped */ }
  } else {
    const s = size * 0.9;
    drawSeal(ctx, -s / 2, -s / 2, s, BRAND_NIGHT);
  }
  ctx.restore();
}

/** The logo or the seal, flat and in one colour, `size` tall, its left edge at x. Returns the width it took. */
export function drawBrandMark(ctx: CanvasRenderingContext2D, brand: ShareBrand, x: number, y: number, size: number, color: string, alpha = 1, words = true): number {
  const logo = brand.logo;
  ctx.save();
  noShadow(ctx);
  ctx.globalAlpha = alpha;
  let width = size;
  if (logo && hasLogo(brand)) {
    width = Math.min(size * (logo.width / logo.height), size * 2.2);
    try { ctx.drawImage(logo, x, y, width, size); } catch { /* an undecodable logo is skipped */ }
  } else drawSeal(ctx, x, y, size, color, words);
  ctx.restore();
  return width;
}

/**
 * The club's name as a line of spaced capitals, centred on `cx`. A Hebrew name is drawn as plain text: spacing
 * letter by letter would lay it out left to right.
 */
export function drawClubName(ctx: CanvasRenderingContext2D, name: string, cx: number, y: number, o: { size: number; weight: number; gap: number; color: string; alpha?: number; maxWidth: number }): void {
  const value = name.trim();
  if (!value) return;
  if (/[֐-׿]/.test(value)) {
    text(ctx, value, cx, y, { size: o.size, weight: o.weight, align: 'center', dir: 'rtl', alpha: o.alpha ?? 1, color: o.color, maxWidth: o.maxWidth });
    return;
  }
  const chars = Array.from(value.toUpperCase());
  const natural = chars.reduce((sum, ch) => sum + measure(ctx, ch, o.weight, o.size), 0) + o.gap * (chars.length - 1);
  const fit = natural > o.maxWidth ? o.maxWidth / natural : 1;
  const size = Math.max(12, Math.floor(o.size * fit));
  const gap = o.gap * fit;
  const widths = chars.map((ch) => measure(ctx, ch, o.weight, size));
  let x = cx - (widths.reduce((sum, w) => sum + w, 0) + gap * (chars.length - 1)) / 2;
  chars.forEach((ch, i) => {
    text(ctx, ch, x, y, { size, weight: o.weight, align: 'left', dir: 'ltr', alpha: o.alpha ?? 1, color: o.color });
    x += widths[i] + gap;
  });
}
