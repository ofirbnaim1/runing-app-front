// Contact sheet of chosen drills: rows = moments of the cycle, columns = camera angles.
// OUT=<folder> node check.mjs swingSide lunge   ->  <folder>/<id>-sheet.png
import { chromium } from '../../qa/node_modules/@playwright/test/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
const OUT = process.env.OUT;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('ERR', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await p.setContent('<body style="margin:0;background:#1c1924"></body>');
await p.addScriptTag({ path: path.resolve(import.meta.dirname, '../../public/dyn/v1/kit.js') });
await p.evaluate(async () => { window.E = await DrillEngine.create(); });
const ANG = [0, 45, 90, 180];
const N = Number(process.env.N || 8);
for (const id of process.argv.slice(2)) {
  for (let i = 0; i < N; i++) for (const a of ANG) {
    const u = await p.evaluate(([d, x, an]) => { E.still(d, 240, 300, x, an * Math.PI / 180); return E.canvas.toDataURL('image/png'); }, [id, i / N, a]);
    fs.writeFileSync(`${OUT}/${id}-${i}-${a}.png`, Buffer.from(u.split(',')[1], 'base64'));
  }
  console.log(id, 'done');
}
await b.close();
