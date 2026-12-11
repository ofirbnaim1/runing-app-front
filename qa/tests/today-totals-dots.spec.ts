import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// 2026-12-11: on the Today card the totals of a 35 km run ("35.00 km · 2:14:53 · 3:51 /km · 150 ♥") wrapped to two
// lines and the second line started with a stray dot. The dot of a number that wraps to the start of a line is
// clipped away. The app's own stylesheet is loaded; the markup is the card's Totals row in RTL.
const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, '../../src/styles/glass.css'), 'utf8');

const item = (text: string) => `<div><dd><bdi dir="ltr">${text}</bdi></dd></div>`;

for (const width of [180, 230, 400]) {
  test(`Today totals: no line starts with a dot (${width}px)`, async ({ page }) => {
    await page.setContent(`<html dir="rtl" lang="he"><head><style>${css}</style></head><body style="margin:0;font-family:sans-serif">
      <div style="width:${width}px"><div class="g-today-nums-clip"><dl class="g-today-nums">
        ${item('35.00 ק"מ')}${item('2:14:53')}${item('3:51 דק\'/ק"מ')}${item('150 ♥')}
      </dl></div></div></body></html>`);
    const facts = await page.evaluate(() => {
      const clip = document.querySelector('.g-today-nums-clip')!.getBoundingClientRect();
      const items = [...document.querySelectorAll('.g-today-nums > div')].map((el) => {
        const box = el.getBoundingClientRect();
        const dd = el.querySelector('dd')!.getBoundingClientRect();
        return { top: Math.round(box.top), ddRight: dd.right, boxRight: box.right };
      });
      return { clipLeft: clip.left, clipRight: clip.right, items };
    });
    const lines = new Set(facts.items.map((entry) => entry.top));
    if (width === 400) expect(lines.size, 'wide enough for one line').toBe(1);
    if (width === 180) expect(lines.size, 'narrow: it wraps').toBeGreaterThan(1);
    for (const top of lines) {
      // RTL: the first item of a line is its rightmost. Its dot sits right of its number, outside the clip.
      const first = facts.items.filter((entry) => entry.top === top).sort((a, b) => b.boxRight - a.boxRight)[0];
      expect(first.boxRight - facts.clipRight, 'the line-start dot is outside the clip').toBeGreaterThanOrEqual(20);
      expect(first.ddRight, 'the number itself is inside the clip').toBeLessThanOrEqual(facts.clipRight + 0.5);
    }
  });
}
