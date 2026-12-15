// The club seal on a canvas: the same shapes as ClubMark (components/brand), on its 512 grid, in one colour.
import { SEAL_OFIR_PATH, SEAL_RUNNING_CLUB_PATH } from '../brand/sealOutlines.ts';

/** Draws the seal with its top-left corner at (x, y), `size` pixels wide and tall. The caller's shadow applies. */
export function drawSeal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color = '#fff', words = true): void {
  if (typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 512, size / 512);
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(256, 256, 238, 0, Math.PI * 2); ctx.stroke();
  // Blown up behind the numbers the two small words turn into noise: the giant seal is the ring and the letters.
  if (words) { ctx.fill(new Path2D(SEAL_OFIR_PATH)); ctx.fill(new Path2D(SEAL_RUNNING_CLUB_PATH)); }
  ctx.fillRect(199, 180, 6, 132);
  ctx.fillRect(307, 180, 6, 132);
  ctx.lineWidth = 31;
  ctx.beginPath(); ctx.roundRect(122.5, 195.5, 51, 101, 25.5); ctx.stroke();
  ctx.stroke(new Path2D('M230.5 180 V312'));
  ctx.stroke(new Path2D('M230.5 195.5 H259.4 A22.1 22.1 0 0 1 259.4 239.7 H230.5'));
  ctx.stroke(new Path2D('M389.5 232.8 V221 A25.5 25.5 0 0 0 338.5 221 V271 A25.5 25.5 0 0 0 389.5 271 V259.2'));
  ctx.fill(new Path2D('M246.2 251.2 H278.4 L297 312 H262.9 Z'));
  ctx.restore();
}
