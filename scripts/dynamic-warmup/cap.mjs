// Stills (and the frames of the fallback clips) straight from the same engine the app runs.
// OUT=<frames folder> node cap.mjs, then: python pack.py <frames folder>
import { chromium } from '../../qa/node_modules/@playwright/test/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
const OUT = process.env.OUT;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.setContent('<body></body>');
await p.addScriptTag({ path: path.resolve(import.meta.dirname, '../../public/dyn/v1/kit.js') });
await p.evaluate(async () => { window.E = await DrillEngine.create(); });
const FPS = { head: 9, hip: 12, ankle: 16, armf: 20, armb: 20, swing: 16, swingSide: 16, lunge: 16, knees: 24, butt: 24, askip: 24, bskip: 24 };
for (const id of Object.keys(FPS)) {
  const T = await p.evaluate((i) => E.still(i, 360, 440, 0), id);
  const n = Math.max(10, Math.round(T * FPS[id]));
  for (let i = 0; i < n; i++) {
    const u = await p.evaluate(([d, x]) => { E.still(d, 360, 440, x); return E.canvas.toDataURL('image/png'); }, [id, i / n]);
    fs.writeFileSync(`${OUT}/${id}-${String(i).padStart(3, '0')}.png`, Buffer.from(u.split(',')[1], 'base64'));
  }
  fs.writeFileSync(`${OUT}/${id}.txt`, String(Math.round(T * 1000 / n)));
  for (const a of [0, 60, 120, 180, 240, 300]) {
    const u = await p.evaluate(([d, x]) => { E.still(d, 360, 440, 0.25, x); return E.canvas.toDataURL('image/png'); }, [id, a * Math.PI / 180]);
    fs.writeFileSync(`${OUT}/turn-${id}-${String(a).padStart(3, '0')}.png`, Buffer.from(u.split(',')[1], 'base64'));
  }
  console.log(id, T.toFixed(2), n);
}
await b.close();
