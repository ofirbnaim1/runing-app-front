import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// 2026-12-02: in the 90/90 Hip Switch figure the feet travelled across the mat on every switch.
// The feet stay planted; only the knees fall from side to side. No app or backend needed.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

test('90/90 Hip Switch: the feet stay on the floor in place, the knees switch sides', async ({ page }) => {
  await page.setContent('<body><div id="m" style="width:300px;height:300px"></div></body>');
  await page.addScriptTag({ path: path.resolve(here, '../../public/strength/kit.js') });
  const frames = await page.evaluate(async () => {
    const w = window as unknown as { Strength: { create(): Promise<any> } };
    const S = await w.Strength.create();
    S.mount(document.getElementById('m'));
    const out: { la: number[]; ra: number[]; lk: number[]; rk: number[] }[] = [];
    for (let i = 0; i <= 20; i++) {
      S.still('mob9090', 300, 300, i / 20);
      const q = S.probe(), f = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z];
      out.push({ la: f(q.LeftFoot), ra: f(q.RightFoot), lk: f(q.LeftLeg), rk: f(q.RightLeg) });
    }
    return out;
  });
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const f of frames) {
    expect(dist(f.la, frames[0].la)).toBeLessThan(0.03);
    expect(dist(f.ra, frames[0].ra)).toBeLessThan(0.03);
  }
  // the knees do switch sides: both on +x at the start, both on -x halfway
  const half = frames[8];
  expect(frames[0].lk[0] + frames[0].rk[0]).toBeGreaterThan(0.3);
  expect(half.lk[0] + half.rk[0]).toBeLessThan(-0.3);
});
