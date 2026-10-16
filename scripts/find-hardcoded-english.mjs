// Lists capitalised English phrases in src/*.ts(x) that are not wrapped in t()/tk()/tn(). Heuristic; review by hand.
// Usage: node scripts/find-hardcoded-english.mjs src/app
import fs from 'node:fs'; import path from 'node:path';
const files=[]; (function w(d){for(const n of fs.readdirSync(d)){const f=path.join(d,n); if(fs.statSync(f).isDirectory()){ if(n==='i18n')continue; w(f);} else if(/\.(ts|tsx)$/.test(n)&&!/\.test\./.test(n)) files.push(f);}})(process.argv[2]);
for(const f of files){
  fs.readFileSync(f,'utf8').split('\n').forEach((l,i)=>{
    const tr=l.trim(); if(/^(\/\/|\*|\/\*|import |export \{|export \* )/.test(tr)) return;
    for(const m of l.matchAll(/(['"])((?:(?!\1)[^\\n]|\.)*)\1/g)){
      const s=m[2]; if(!/^[A-Z][a-z]+( [A-Za-z0-9.,'’!?:;()\/-]+)+[.!?]?$/.test(s)||s.length<9) continue;
      if(/(^|[^\w])(t|tk|tn)\(\s*$/.test(l.slice(0,m.index))) continue;
      if(/className|class=|\bcase\b|console\.|from '|Error\(['"]\w+_|test\(/.test(l)) continue;
      console.log(`${f}:${i+1}: ${s}`);
    }
  });
}
